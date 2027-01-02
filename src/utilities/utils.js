import { safeIpc } from "./ipc-guard.js";
import { applyBahanDelta as applyBahanDeltaPure } from "./bahanBaku.js";
import { bahanDeltasFromItems } from "./resepHpp.js";

const LS = (k,v) => v===undefined ? JSON.parse(localStorage.getItem(k)||"null") : localStorage.setItem(k,JSON.stringify(v));

// mergeBahanKeepingStok — jalur fallback browser meniru aturan main process:
// stok baris yang sudah ada tidak ditimpa oleh simpan daftar biasa, dan baris
// yang tidak ada lagi di daftar ikut dihapus.
const mergeBahanKeepingStok = (prev, next) => {
  const before = Array.isArray(prev) ? prev : [];
  const byId = new Map(before.map((b) => [String(b.id), b]));
  return (Array.isArray(next) ? next : []).map((item) => {
    if (!item || item.id === undefined || item.id === null) return null;
    const old = byId.get(String(item.id));
    return old ? { ...item, stok: old.stok } : item;
  }).filter(Boolean);
};

// healVoidedTrx — repairs transactions whose payload was clobbered by the old
// trx-void handler (which overwrote the whole JSON with only void metadata).
// Such rows carry status:"voided" but lost total/items; we rebuild the minimal
// shape so reports and the history view never choke on them.
const healVoidedTrx = (t) => {
  if (!t || t.status !== "voided") return t;
  return {
    ...t,
    voided: true,
    total: Number.isFinite(t.total) ? t.total : 0,
    subtotal: Number.isFinite(t.subtotal) ? t.subtotal : 0,
    kembalian: Number.isFinite(t.kembalian) ? t.kembalian : 0,
    items: Array.isArray(t.items) ? t.items : [],
  };
};

// mergeVoidStatus — merges a void patch onto an existing transaction without
// discarding the original sale data.
const mergeVoidStatus = (t, patch) => (String(t.id) === String(patch.id) ? { ...t, ...patch.data } : t);

// isVoided — single source of truth for "this sale was cancelled".
// Accepts both the current `status` flag and the legacy `voided` boolean.
const isVoided = (t) => !!t && (t.status === "voided" || t.voided === true);

// isNonSales — transaksi Non-Sales (bukan pendapatan; tanpa pembayaran).
// Data lama tanpa `type` = SALES.
const isNonSales = (t) => !!t && t.type === "NON_SALES";

// nonVoided — filter helper for any sales total that must exclude voids.
const nonVoided = (list) => (Array.isArray(list) ? list.filter((t) => !isVoided(t)) : []);

// salesSummary — total rupiah dan pax dari transaksi yang tidak di-void.
const salesSummary = (list) => nonVoided(list).reduce(
  (sum, t) => ({ total: sum.total + (t.total || 0), pax: sum.pax + (t.pax || 0) }),
  { total: 0, pax: 0 },
);

// stockDeltasFromTrxBrowser — mirror of main process stockDeltasFromTrx for the
// localStorage fallback (Langkah 2b). Unit per item memakai baseQty ?? qty dan
// item tanpa id / qty 0 dilewati.
const stockDeltasFromTrxBrowser = (trx, sign = 1) => {
  const deltas = {};
  for (const it of trx?.items || []) {
    const qty = Math.abs(Number(it.baseQty ?? it.qty) || 0);
    if (!it?.id || qty === 0) continue;
    deltas[it.id] = (deltas[it.id] || 0) + sign * qty;
  }
  return deltas;
};

// Nomor transaksi yang dihapus bisa dipakai ulang oleh transaksi baru. Saat
// dipulihkan, geser nomor urut +100, +1000, ... sampai tidak bentrok.
// shortcut: +100 bukan skema permanen, ganti ke counter monoton kalau ID
// harian sudah melewati transaksi ke-100.
const freeTrxIdBrowser = (trx, isTaken) => {
  const match = /^TRX-(\d{6})(\d+)$/.exec(String(trx?.id || ""));
  if (!match) return trx;
  const prefix = `TRX-${match[1]}`;
  const sequence = Number(match[2]);
  let candidate = String(trx.id);
  for (let bump = 100; isTaken(candidate); bump *= 10) candidate = `${prefix}${sequence + bump}`;
  const renumbered = { ...trx, id: candidate };
  if (trx.kdsSourceRef === trx.id) renumbered.kdsSourceRef = candidate;
  return renumbered;
};

// Tempat sampah transaksi untuk mode browser (desktop memakai tabel
// `trx_deleted` di main process). Aturan sama: disimpan 30 hari.
const TRASH_DAYS = 30;
const TRASH_KEY = "ykk_trx_trash";
const trashExpiry = (deletedAt) => new Date(new Date(deletedAt).getTime() + TRASH_DAYS * 86400000).toISOString();
const readTrash = () => {
  const cutoff = new Date(Date.now() - TRASH_DAYS * 86400000).toISOString();
  const rows = LS(TRASH_KEY) || [];
  const kept = rows.filter((row) => String(row.deletedAt) >= cutoff);
  if (kept.length !== rows.length) LS(TRASH_KEY, kept);
  return kept;
};
const pushTrash = (trx, stockRestored) => {
  if (!trx || trx.id === undefined || trx.id === null) return;
  const rows = readTrash();
  if (rows.some((row) => String(row.id) === String(trx.id))) return;
  LS(TRASH_KEY, [{ id: String(trx.id), trx, deletedAt: new Date().toISOString(), stockRestored: !!stockRestored }, ...rows]);
};



const api = {
  // Jangan dipakai di jalur startup: handler trx-load membaca SELURUH tabel
  // sekaligus. Startup memakai loadTrxFiltered halaman 0 (useHistory.loadInitial).
  async loadTrx()         { return window.kasirAPI ? (await window.kasirAPI.loadTrx() || []).map(healVoidedTrx) : (LS("ykk_trx")||[]).map(healVoidedTrx); },
  async saveTrx(t)        { if(window.kasirAPI) return window.kasirAPI.saveTrx(t); const a=LS("ykk_trx")||[]; a.push(t); LS("ykk_trx",a); LS(TRASH_KEY, (LS(TRASH_KEY)||[]).filter((row) => String(row.id) !== String(t.id))); },
  // Langkah 2b: opts.restoreStock meminta main menambah stok saat transaksi
  // dihapus. Di mode browser kita hitung sendiri delta positif dari item.
  async setTrxKode(id, data) {
    if (window.kasirAPI) return window.kasirAPI.setTrxKode ? window.kasirAPI.setTrxKode(id, data) : { ok: false, error: "Hanya tersedia di aplikasi desktop" };
    let trx = null;
    LS("ykk_trx", (LS("ykk_trx") || []).map((t) => String(t.id) === String(id) ? (trx = { ...t, ...data.patch }) : t));
    return trx ? { ok: true, trx } : { ok: false, error: "Transaksi tidak ditemukan" };
  },
  async sandboxBegin() { return window.kasirAPI?.sandboxBegin ? window.kasirAPI.sandboxBegin() : { ok: false, error: "Mode uji coba hanya tersedia di aplikasi desktop" }; },
  async sandboxEnd() { return window.kasirAPI?.sandboxEnd ? window.kasirAPI.sandboxEnd() : { ok: true, restored: false }; },
  //Pelunasan (settlement): tandai piutang transaksi jadi lunas (bayar = total).
  //Tidak mengubah total pendapatan (penjualan sudah tercatat saat transaksi dibuat).
  async settleTrx(id, actor) {
    if (window.kasirAPI && window.kasirAPI.settleTrx) return window.kasirAPI.settleTrx(id, actor);
    const all = LS("ykk_trx") || [];
    const updated = all.map((t) => String(t.id) === String(id)
      ? { ...t, bayar: Number(t.total || 0), settled: true, settledAt: new Date().toISOString(), settledBy: actor || null }
      : t);
    LS("ykk_trx", updated);
    return { ok: true };
  },

async deleteTrx(id, opts) {
    if (window.kasirAPI) return window.kasirAPI.deleteTrx(id, opts);
    const all = LS("ykk_trx") || [];
    const trx = all.find((t) => String(t.id) === String(id)) || null;
    LS("ykk_trx", all.filter((t) => String(t.id) !== String(id)));
    let applied = {};
    if (opts?.restoreStock && trx && !isVoided(trx)) {
      const r = await api.applyStock(stockDeltasFromTrxBrowser(trx, 1), { type: "trx-delete", ref: id });
      applied = r?.stock || {};
    }
    pushTrash(trx, opts?.restoreStock && !!trx && !isVoided(trx));
    return { ok: true, trx, applied };
  },
  async restoreTrx(list)  { if(window.kasirAPI) return window.kasirAPI.restoreTrx(list); LS("ykk_trx",list); },
  async clearTrx(opts)    {
    if (window.kasirAPI) return window.kasirAPI.clearTrx(opts);
    const all = (LS("ykk_trx") || []).map(healVoidedTrx);
    let applied = {};
    if (opts?.restoreStock) {
      const agg = {};
      for (const t of all) {
        if (isVoided(t)) continue;
        for (const [id, d] of Object.entries(stockDeltasFromTrxBrowser(t, 1))) {
          agg[id] = (agg[id] || 0) + d;
        }
      }
      const r = await api.applyStock(agg, { type: "trx-clear" });
      applied = r?.stock || {};
    }
    LS("ykk_trx", []);
    for (const t of all) pushTrash(t, opts?.restoreStock && !isVoided(t));
    return { ok: true, backupFile: null, applied, cleared: all };
  },
  // Langkah 2b: baca-saja — jumlah transaksi & unit yang akan dikembalikan,
  // supaya modal konfirmasi bisa menampilkan "+N unit dari M transaksi".
  async restorePreview(q) {
    if (window.kasirAPI) return window.kasirAPI.restorePreview(q);
    const all = (LS("ykk_trx") || []);
    const pool = q?.all ? all : all.filter((t) => String(t.id) === String(q?.id));
    let trxCount = 0, totalQty = 0, skipped = 0;
    for (const t of pool) {
      if (!t || isVoided(t)) { skipped += 1; continue; }
      const deltas = stockDeltasFromTrxBrowser(t, 1);
      const qty = Object.values(deltas).reduce((s, n) => s + Math.abs(n), 0);
      if (qty === 0) { skipped += 1; continue; }
      trxCount += 1;
      totalQty += qty;
    }
    return { ok: true, trxCount, totalQty, skipped };
  },
  // Undo "Hapus Semua": main process menyimpan snapshot penuh sebelum DELETE,
  // renderer hanya menunjuk file-nya (localStorage tak punya file, jadi no-op).
  async restoreClearedTrx(backupFile) {
    if (window.kasirAPI) return window.kasirAPI.restoreClearedTrx(backupFile);
    return { ok: false, error: "Tidak tersedia di mode browser" };
  },
  // Tempat sampah transaksi: daftar, pulihkan, hapus permanen (30 hari).
  async loadTrash() {
    if (window.kasirAPI?.loadTrash) return safeIpc("Tempat sampah", () => window.kasirAPI.loadTrash(), { fallback: { items: [] } });
    return {
      ok: true,
      items: readTrash()
        .map((row) => ({ id: row.id, trx: row.trx, deletedAt: row.deletedAt, expiresAt: trashExpiry(row.deletedAt), stockRestored: row.stockRestored }))
        .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt))),
    };
  },
  async restoreTrash(id) {
    if (window.kasirAPI?.restoreTrash) return safeIpc("Pulihkan transaksi", () => window.kasirAPI.restoreTrash(id));
    const rows = readTrash();
    const row = rows.find((item) => String(item.id) === String(id));
    if (!row) return { ok: false, error: "Transaksi tidak ada di tempat sampah" };
    const all = LS("ykk_trx") || [];
    const trx = freeTrxIdBrowser(row.trx, (candidate) => all.some((item) => String(item?.id) === candidate));
    LS("ykk_trx", [trx, ...all]);
    let applied = {};
    if (row.stockRestored) {
      const r = await api.applyStock(stockDeltasFromTrxBrowser(trx, -1), { type: "trx-restore", ref: id });
      applied = r?.stock || {};
    }
    LS(TRASH_KEY, rows.filter((item) => String(item.id) !== String(row.id)));
    return { ok: true, trx, applied, restored: true, stockRestored: !!row.stockRestored };
  },
  async deleteTrash(id) {
    if (window.kasirAPI?.deleteTrash) return safeIpc("Hapus permanen", () => window.kasirAPI.deleteTrash(id));
    LS(TRASH_KEY, readTrash().filter((item) => String(item.id) !== String(id)));
    return { ok: true };
  },
  async voidTrx(id, { reason, actor, note, approvedBy } = {}) {
    if(window.kasirAPI) return window.kasirAPI.voidTrx(id, { reason, actor, note, approvedBy });
    const all = (LS("ykk_trx") || []).map(healVoidedTrx);
    const patch = { status: "voided", voided: true, voidedAt: new Date().toISOString(), voidedBy: actor || null, voidReason: reason || null, voidNote: note || "", ...(approvedBy ? { void: { approvedBy } } : {}) };
    const updated = all.map(t => mergeVoidStatus(t, { id, data: patch }));
    LS("ykk_trx", updated);
    const found = all.find((t) => String(t.id) === String(id));
    return { ok: true, items: Array.isArray(found?.items) ? found.items : [] };
  },
  
  // New: Filtered & paginated transactions (localStorage fallback)
  async loadTrxFiltered({ fFrom, fTo, shiftId, page = 0, pageSize = 100, sort = "desc" }) {
    if (window.kasirAPI) {
      const res = await window.kasirAPI.loadTrxFiltered({ fFrom, fTo, shiftId, page, pageSize, sort });
      // Healing baris void dipusatkan di wrapper ini supaya SEMUA caller
      // (halaman riwayat, export, laporan) menerima data yang sudah dirapikan —
      // jalur IPC tidak lewat healVoidedTrx seperti halnya fallback localStorage.
      return res ? { ...res, transactions: (res.transactions || []).map(healVoidedTrx) } : res;
    }
    // Fallback to localStorage filtering
    const all = (LS("ykk_trx") || []).map(healVoidedTrx);
    let filtered = all.filter(t => {
      const d = new Date(t.timestamp);
      if (fFrom && d < new Date(fFrom)) return false;
      if (fTo && d > new Date(fTo + "T23:59:59")) return false;
      if (shiftId && t.shiftId !== shiftId) return false;
      return true;
    });
    filtered.sort((a, b) => {
      const ta = new Date(a.timestamp).getTime() || 0;
      const tb = new Date(b.timestamp).getTime() || 0;
      return sort === "asc" ? ta - tb : tb - ta;
    });
    const total = filtered.length;
    const transactions = filtered.slice(page * pageSize, (page + 1) * pageSize);
    return { transactions, total, page, pageSize };
  },
  
  async getTrxDailyStats({ fFrom, fTo, shiftId }) {
    if (window.kasirAPI) return window.kasirAPI.getTrxDailyStats({ fFrom, fTo, shiftId });
    // Fallback - compute from localStorage
    const all = LS("ykk_trx") || [];
    const filtered = all.filter(t => {
      const d = new Date(t.timestamp);
      if (fFrom && d < new Date(fFrom)) return false;
      if (fTo && d > new Date(fTo + "T23:59:59")) return false;
      if (shiftId && t.shiftId !== shiftId) return false;
      return true;
    });
    const byDate = {};
    filtered.forEach(t => {
      const date = t.timestamp.slice(0, 10);
      if (!byDate[date]) byDate[date] = { count: 0, total: 0, pax: 0, subtotal: 0 };
      byDate[date].count++;
      byDate[date].total += t.total || 0;
      byDate[date].pax += t.pax || 0;
      byDate[date].subtotal += t.subtotal || 0;
    });
    return Object.entries(byDate).map(([date, stats]) => ({ date, ...stats })).sort((a, b) => b.date.localeCompare(a.date));
  },
  
  async getTrxShiftIds() {
    if (window.kasirAPI) return window.kasirAPI.getTrxShiftIds();
    const all = LS("ykk_trx") || [];
    const ids = [...new Set(all.map(t => t.shiftId).filter(Boolean))];
    return ids.sort().reverse();
  },

  async loadBills()       { return window.kasirAPI ? await window.kasirAPI.loadBills()        : (LS("ykk_bills")||[]); },
  async saveBills(list)   { if(window.kasirAPI) return window.kasirAPI.saveBills(list); LS("ykk_bills",list); },
  async restoreBills(l)   { if(window.kasirAPI) return window.kasirAPI.restoreBills(l); LS("ykk_bills",l); },
  async clearBills()      { if(window.kasirAPI) return window.kasirAPI.clearBills(); LS("ykk_bills",[]); },
  async loadMenu()        { return window.kasirAPI ? await window.kasirAPI.loadMenu()         : LS("ykk_menu"); },
  // Langkah 2: menu pindah ke tabel `products` di main process. Upsert TIDAK
  // menimpa stok baris yang sudah ada; stok hanya berubah lewat applyStock.
  async upsertMenu(item)  {
    if (window.kasirAPI?.upsertMenu) return window.kasirAPI.upsertMenu(item);
    const list = LS("ykk_menu") || [];
    const idx = list.findIndex((m) => String(m.id) === String(item?.id));
    if (idx >= 0) list[idx] = { ...item, stok: list[idx].stok }; else list.push(item);
    LS("ykk_menu", list);
    return { ok: true };
  },
  async deleteMenu(id)    {
    if (window.kasirAPI?.deleteMenu) return window.kasirAPI.deleteMenu(id);
    LS("ykk_menu", (LS("ykk_menu") || []).filter((m) => String(m.id) !== String(id)));
    return { ok: true };
  },
  async replaceMenu(list) {
    if (window.kasirAPI?.replaceMenu) return window.kasirAPI.replaceMenu(list);
    LS("ykk_menu", list || []);
    return { ok: true };
  },
  // Import Excel: upsert banyak item sekaligus (fallback browser). Sama seperti
  // upsertMenu: baris existing tidak menimpa stok, baris baru set stok apa adanya.
  async bulkUpsertMenu(items) {
    if (window.kasirAPI?.bulkUpsertMenu) return window.kasirAPI.bulkUpsertMenu(items);
    const list = LS("ykk_menu") || [];
    const byId = new Map(list.map((m) => [String(m.id), m]));
    let applied = 0;
    let skipped = 0;
    for (const item of Array.isArray(items) ? items : []) {
      if (!item || item.id === undefined || item.id === null) { skipped += 1; continue; }
      const key = String(item.id);
      const existing = byId.get(key);
      byId.set(key, existing ? { ...item, stok: existing.stok } : item);
      applied += 1;
    }
    LS("ykk_menu", [...byId.values()]);
    return { ok: true, applied, skipped };
  },
  // Satu pintu stok. Deltas = { [menuId]: delta }. Mengembalikan { ok, stock:{id:stok} }.
  async applyStock(deltas, meta) {
    if (window.kasirAPI?.applyStock) return window.kasirAPI.applyStock(deltas, meta);
    const list = LS("ykk_menu") || [];
    const stock = {};
    Object.entries(deltas || {}).forEach(([id, delta]) => {
      const it = list.find((m) => String(m.id) === String(id));
      if (!it || it.stok === null || it.stok === undefined) return;
      const d = Number(delta) || 0;
      if (!d) return;
      it.stok = Math.max(0, Number(it.stok) + d);
      stock[id] = it.stok;
    });
    LS("ykk_menu", list);
    return { ok: true, stock };
  },
  // Alias eksplisit supaya pemanggil tidak perlu tahu `applyStock`.
  async adjustStock(deltas, meta) { return this.applyStock(deltas, meta); },
  // Stok masuk (restock). Browser fallback: tambah stok + catat mutasi di LS.
  async stockIn({ id, qty, modalBaru, note, actor } = {}) {
    if (window.kasirAPI?.stockIn) return window.kasirAPI.stockIn({ id, qty, modalBaru, note, actor });
    const addQty = Number(qty) || 0;
    if (!id || addQty <= 0) return { ok: false, error: "qty tidak valid" };
    const list = LS("ykk_menu") || [];
    const it = list.find((m) => String(m.id) === String(id));
    if (!it) return { ok: false, error: "item tak ada" };
    if (it.stok === null || it.stok === undefined) return { ok: false, error: "stok tak terbatas" };
    const before = Number(it.stok);
    const after = Math.max(0, before + addQty);
    it.stok = after;
    if (modalBaru !== undefined && modalBaru !== null && modalBaru !== "") {
      const m = parseInt(modalBaru); if (!Number.isNaN(m) && m >= 0) it.modal = m;
    }
    LS("ykk_menu", list);
    this.logMovementLS({ productId: id, nama: it.nama, type: "in", delta: after - before, stokAfter: after, note, actor });
    return { ok: true, stock: { [id]: after }, menu: list };
  },
  // Stok masuk BANYAK menu sekaligus (restock massal). Browser fallback
  // memakai aturan yang sama: delta di stok TERKINI + mutasi "in" per baris.
  async stockInBatch({ rows, note, actor } = {}) {
    if (window.kasirAPI?.stockInBatch) return window.kasirAPI.stockInBatch({ rows, note, actor });
    const list = LS("ykk_menu") || [];
    const stock = {};
    const skipped = [];
    for (const r of Array.isArray(rows) ? rows : []) {
      const addQty = Number(r?.qty) || 0;
      if (r?.id === undefined || r?.id === null || addQty <= 0) { skipped.push({ id: r?.id ?? null, reason: "qty tidak valid" }); continue; }
      const it = list.find((m) => String(m.id) === String(r.id));
      if (!it || it.stok === null || it.stok === undefined) { skipped.push({ id: r.id, reason: "item tak ada atau stok tak terbatas" }); continue; }
      const before = Number(it.stok);
      const after = Math.max(0, before + addQty);
      it.stok = after;
      if (r.modalBaru !== undefined && r.modalBaru !== null && r.modalBaru !== "") {
        const m = parseInt(r.modalBaru); if (!Number.isNaN(m) && m >= 0) it.modal = m;
      }
      stock[r.id] = after;
      this.logMovementLS({ productId: r.id, nama: it.nama, type: "in", delta: after - before, stokAfter: after, note, actor });
    }
    if (!Object.keys(stock).length) return { ok: false, error: "Tidak ada baris yang bisa diproses", skipped };
    LS("ykk_menu", list);
    return { ok: true, stock, skipped, menu: list };
  },
  // Set stok langsung tanpa log (peralihan null <-> angka). Browser fallback.
  async stockSet(id, stok) {
    if (window.kasirAPI?.stockSet) return window.kasirAPI.stockSet({ id, stok });
    const list = LS("ykk_menu") || [];
    const it = list.find((m) => String(m.id) === String(id));
    if (!it) return { ok: false, error: "item tak ada" };
    const value = stok === null || stok === "" ? null : Number(stok);
    if (value !== null && (Number.isNaN(value) || value < 0)) return { ok: false, error: "stok tidak valid" };
    it.stok = value; LS("ykk_menu", list);
    return { ok: true, stock: { [id]: value }, menu: list };
  },
  // Opname: set stok fisik, catat selisih sebagai mutasi "opname". Browser fallback.
  async stockOpname(rows, meta) {
    if (window.kasirAPI?.stockOpname) return window.kasirAPI.stockOpname(rows, meta);
    const list = LS("ykk_menu") || [];
    const stock = {};
    (Array.isArray(rows) ? rows : []).forEach((r) => {
      if (!r || r.id === undefined || r.id === null) return;
      const it = list.find((m) => String(m.id) === String(r.id));
      if (!it || it.stok === null || it.stok === undefined) return;
      const counted = Number(r.counted); if (Number.isNaN(counted) || counted < 0) return;
      const delta = counted - Number(it.stok);
      it.stok = counted; stock[r.id] = counted;
      if (delta !== 0) this.logMovementLS({ productId: r.id, nama: it.nama, type: "opname", delta, stokAfter: counted, ...(meta || {}) });
    });
    LS("ykk_menu", list);
    return { ok: true, stock, menu: list };
  },
  // Riwayat mutasi. Browser fallback membaca LS.
  async stockMovements(q) {
    if (window.kasirAPI?.stockMovements) return window.kasirAPI.stockMovements(q);
    const all = LS("ykk_stock_movements") || [];
    const { productId = null, limit = 200 } = q || {};
    const filtered = productId != null ? all.filter((m) => String(m.productId) === String(productId)) : all;
    return filtered.slice(0, Math.max(1, Number(limit) || 200));
  },
  // Agregat Stok Awal & Total Restok (Laporan Stok), dihitung di main process.
  // itemType: "menu" | "bahan". null = tidak tersedia (kolom CSV diisi "-").
  async stockSummary(itemType) {
    if (!window.kasirAPI?.stockSummary) return null;
    const res = await safeIpc("Muat ringkasan stok", () => window.kasirAPI.stockSummary(itemType));
    if (!res?.ok) { console.error("[stockSummary]", res?.error); return null; }
    return res.items || null;
  },
  logMovementLS(m) {
    const all = LS("ykk_stock_movements") || [];
    all.unshift({ ...m, createdAt: new Date().toISOString() });
    LS("ykk_stock_movements", all.slice(0, 2000));
  },
  async loadLogo()        { return window.kasirAPI ? await window.kasirAPI.loadLogo()         : LS("ykk_logo"); },
  async saveLogo(data)    { if(window.kasirAPI) return window.kasirAPI.saveLogo(data); LS("ykk_logo",data); },
  async loadCats()        { return window.kasirAPI ? await window.kasirAPI.loadCats()         : (LS("ykk_cats")||[]); },
  async saveCats(list) { if(window.kasirAPI) return window.kasirAPI.saveCats(list); LS("ykk_cats",list); },

  async loadResep(){ if(window.kasirAPI?.loadResep) return await window.kasirAPI.loadResep(); return (LS("ykk_resep") || {}); },
  async saveResep(v){ if(window.kasirAPI?.saveResep) return window.kasirAPI.saveResep(v); LS("ykk_resep", v); return { ok: true }; },
  async hitungUlangResep(){ return window.kasirAPI?.hitungUlangResep ? window.kasirAPI.hitungUlangResep() : { ok: true, changed: 0 }; },
  async loadBahanBaku(){ if(window.kasirAPI?.loadBahanBaku) return await window.kasirAPI.loadBahanBaku(); return (LS("ykk_bahan_baku") || []); },
  async saveBahanBaku(list){ if(window.kasirAPI?.saveBahanBaku) return window.kasirAPI.saveBahanBaku(list); LS("ykk_bahan_baku", mergeBahanKeepingStok(LS("ykk_bahan_baku") || [], list)); return { ok: true }; },
  // Impor Excel lama: menimpa stok bahan existing dari snapshot renderer.
  // Dipakai HANYA oleh sheet BahanBaku (set stok eksplisit). Jalur restock
  // memakai setBahanStockBatch supaya aman saat ada penjualan berjalan.
  async saveBahanBakuOverwrite(list){ if(window.kasirAPI?.saveBahanBakuOverwrite) return window.kasirAPI.saveBahanBakuOverwrite(list); LS("ykk_bahan_baku", Array.isArray(list) ? list : []); return { ok: true }; },
  // Restock massal / set stok banyak baris. `deltas` = tambahan qty,
  // `sets` = stok akhir eksplisit, `harga` = harga satuan baru. Diterapkan
  // atomik per baris (bukan menulis ulang seluruh daftar).
  async setBahanStockBatch({ deltas, sets, harga } = {}){
    if(window.kasirAPI?.setBahanStockBatch) return window.kasirAPI.setBahanStockBatch({ deltas, sets, harga });
    const list = LS("ykk_bahan_baku") || [];
    const map = {};
    for(const [id, qty] of Object.entries(deltas || {})){
      const d = Number(qty);
      if(Number.isFinite(d) && d !== 0) map[String(id)] = (map[String(id)] || 0) + d;
    }
    for(const row of Array.isArray(sets) ? sets : []){
      const idx = list.findIndex((b) => String(b.id) === String(row?.id));
      const v = Number(row?.stok);
      if(idx < 0 || !Number.isFinite(v) || v < 0) continue;
      // Sama seperti main process: delta restock ditambahkan DI ATAS nilai set.
      map[String(row.id)] = (map[String(row.id)] || 0) + (v - (Number(list[idx].stok) || 0));
    }
    let next = applyBahanDeltaPure(list, map, new Date().toISOString()).list;
    for(const row of Array.isArray(harga) ? harga : []){
      const v = Number(row?.hargaSatuan);
      if(!Number.isFinite(v) || v < 0) continue;
      next = next.map((b) => (String(b.id) === String(row?.id) ? { ...b, hargaSatuan: Math.round(v) } : b));
    }
    LS("ykk_bahan_baku", next);
    return { ok: true, ingredients: next };
  },
  // Stok bahan baku lewat satu pintu di main process. Fallback browser
  // memotong di localStorage dengan aturan yang sama (clamp >= 0).
  async applyBahanDelta(deltas){
    if(window.kasirAPI?.applyBahanDelta) return window.kasirAPI.applyBahanDelta(deltas);
    const before = LS("ykk_bahan_baku") || [];
    const { list } = applyBahanDeltaPure(before, deltas, new Date().toISOString());
    LS("ykk_bahan_baku", list);
    return { ok: true, ingredients: list, applied: deltas };
  },
  async applyBahanUsage(items, sign = -1){
    if(window.kasirAPI?.applyBahanUsage) return window.kasirAPI.applyBahanUsage({ items, sign });
    const resep = LS("ykk_resep") || {};
    const deltas = bahanDeltasFromItems(items, resep, sign);
    const before = LS("ykk_bahan_baku") || [];
    const { list } = applyBahanDeltaPure(before, deltas, new Date().toISOString());
    LS("ykk_bahan_baku", list);
    return { ok: true, ingredients: list, applied: deltas };
  },
  async setBahanStock({ id, stok } = {}){
    if(window.kasirAPI?.setBahanStock) return window.kasirAPI.setBahanStock({ id, stok });
    const list = LS("ykk_bahan_baku") || [];
    const target = list.find((b) => String(b.id) === String(id));
    if(!target) return { ok: false, error: "bahan tak ada" };
    const value = stok === null || stok === "" ? 0 : Number(stok);
    if(!Number.isFinite(value) || value < 0) return { ok: false, error: "stok tidak valid" };
    target.stok = value;
    LS("ykk_bahan_baku", list);
    return { ok: true, ingredients: list };
  },
  async loadSupplier(){ if(window.kasirAPI?.loadSupplier) return await window.kasirAPI.loadSupplier(); return (LS("ykk_supplier") || []); },
  async saveSupplier(list){ if(window.kasirAPI?.saveSupplier) return window.kasirAPI.saveSupplier(list); LS("ykk_supplier", list); return { ok: true }; },
  async loadLoyaltyTiers(){ if(window.kasirAPI?.loadLoyaltyTiers) return await window.kasirAPI.loadLoyaltyTiers(); return (LS("ykk_loyalty_tiers") || []); },
  async saveLoyaltyTiers(list){ if(window.kasirAPI?.saveLoyaltyTiers) return window.kasirAPI.saveLoyaltyTiers(list); LS("ykk_loyalty_tiers", list); return { ok: true }; },
  // Total belanja kumulatif per pelanggan (untuk loyalty tier basis "lifetime").
  // Fallback browser: agregasi dari ykk_trx bila IPC tidak tersedia.
  async loadCustomerTotals(){
    if(window.kasirAPI?.customerTotals) return await window.kasirAPI.customerTotals();
    const map = {};
    for(const t of (LS("ykk_trx") || [])){
      const cid = t?.customerId;
      if(!cid) continue;
      map[cid] = (map[cid] || 0) + (Number(t?.total) || 0);
    }
    return Object.keys(map).map((customerId) => ({ customerId, total: map[customerId] }));
  },
  async loadSettings()    { return window.kasirAPI ? await window.kasirAPI.loadSettings()     : (LS("ykk_settings")||{}); },
  async saveSettings(d)   { if(window.kasirAPI) return window.kasirAPI.saveSettings(d); LS("ykk_settings",d); },
  async getDataPath()     { return window.kasirAPI ? await window.kasirAPI.getDataPath()      : "localStorage"; },
  async saveCSV(data)     {
    if(window.kasirAPI) return window.kasirAPI.saveCSV(data);
    if(window.kasirAndroid?.saveCSV) return JSON.parse(window.kasirAndroid.saveCSV(data.filename, data.content));
    const blob=new Blob(["\uFEFF"+data.content],{type:"text/csv;charset=utf-8;"}); const url=URL.createObjectURL(blob);
    const a=document.createElement("a"); a.href=url; a.download=data.filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return {ok:true,path:`Unduhan browser/${data.filename}`};
  },
  // Backup & Restore — hanya tersedia di aplikasi desktop (butuh akses folder data)
  isDesktop()             { return !!window.kasirAPI; },
  async backupStats()     { return window.kasirAPI?.backupStats ? safeIpc("Backup stats", () => window.kasirAPI.backupStats()) : { ok:false, error:"Hanya tersedia di aplikasi desktop" }; },
  async backupCreate(t)   { return window.kasirAPI?.backupCreate ? safeIpc("Backup", () => window.kasirAPI.backupCreate(t)) : { ok:false, error:"Hanya tersedia di aplikasi desktop" }; },
  async backupPreview(c)  { return window.kasirAPI?.backupPreview ? safeIpc("Pratinjau backup", () => window.kasirAPI.backupPreview(c)) : { ok:false, error:"Hanya tersedia di aplikasi desktop" }; },
  async backupSummary(c)  { return window.kasirAPI?.backupSummary ? safeIpc("Ringkasan backup", () => window.kasirAPI.backupSummary(c)) : { ok:false, error:"Hanya tersedia di aplikasi desktop" }; },
  async backupRestore(c)  { return window.kasirAPI?.backupRestore ? safeIpc("Pemulihan data", () => window.kasirAPI.backupRestore(c)) : { ok:false, error:"Hanya tersedia di aplikasi desktop" }; },
  async backupListInternal() { return window.kasirAPI?.backupListInternal ? safeIpc("Daftar backup internal", () => window.kasirAPI.backupListInternal(), { fallback:{ backups:[] } }) : { ok:false, backups:[] }; },
  async backupOpenFolder(){ return window.kasirAPI?.backupOpenFolder ? safeIpc("Buka folder data", () => window.kasirAPI.backupOpenFolder()) : { ok:false, error:"Hanya tersedia di aplikasi desktop" }; },
  async backupRelaunch()  { return window.kasirAPI?.backupRelaunch ? safeIpc("Muat ulang aplikasi", () => window.kasirAPI.backupRelaunch()) : { ok:false, error:"Hanya tersedia di aplikasi desktop" }; },
  async getPrinters()     { return window.kasirAPI ? await window.kasirAPI.getPrinters()      : []; },
  async openCashDrawer(data) {
    return window.kasirAPI?.openCashDrawer
      ? safeIpc("Buka cash drawer", () => window.kasirAPI.openCashDrawer(data))
      : { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async appendActivityLog(data) {
    return window.kasirAPI?.activityLogAppend
      ? safeIpc("Catat log aktivitas", () => window.kasirAPI.activityLogAppend(data))
      : { ok: true, skipped: true };
  },
  async listActivityLog(query) {
    return window.kasirAPI?.activityLogList
      ? safeIpc("Muat log aktivitas", () => window.kasirAPI.activityLogList(query), { fallback: { entries: [] } })
      : { ok: true, entries: [] };
  },
  async printReceipt(d)   { return window.kasirAPI ? await window.kasirAPI.printReceipt(d)    : {ok:false,error:"Hanya tersedia di aplikasi desktop"}; },
  async printReportEscPos(d) { return window.kasirAPI ? await window.kasirAPI.printReportEscPos(d) : {ok:false,error:"Hanya tersedia di aplikasi desktop"}; },
  async reportCloseDay(shiftId) { return window.kasirAPI?.reportCloseDay ? await window.kasirAPI.reportCloseDay(shiftId) : {ok:false,error:"Hanya tersedia di aplikasi desktop"}; },
  async nextCloseDayPrintNo(shiftId) { return window.kasirAPI?.nextCloseDayPrintNo ? await window.kasirAPI.nextCloseDayPrintNo(shiftId) : {ok:false,error:"Hanya tersedia di aplikasi desktop"}; },
  async printCloseDayEscPos(d) { return window.kasirAPI?.printCloseDayEscPos ? await window.kasirAPI.printCloseDayEscPos(d) : {ok:false,error:"Hanya tersedia di aplikasi desktop"}; },
  async renderCloseDayHtml(d) { return window.kasirAPI?.renderCloseDayHtml ? await window.kasirAPI.renderCloseDayHtml(d) : {ok:false,error:"Hanya tersedia di aplikasi desktop"}; },

  async exportReportPdf(d) { return (window.kasirAPI) ? await window.kasirAPI.exportReportPdf(d) : { ok: false, error: "Hanya tersedia aplikasi desktop" }; },
  async loadShifts()      { return window.kasirAPI ? await window.kasirAPI.loadShifts?.()     : (LS("ykk_shifts")||[]); },
  async saveShifts(list)  { if(window.kasirAPI&&window.kasirAPI.saveShifts) return window.kasirAPI.saveShifts(list); LS("ykk_shifts",list); },
  // Atomic payment — tulis trx + potong stok + hapus bill sekaligus
  async processPayment(data) {
    if(window.kasirAPI) return window.kasirAPI.processPayment(data);
    // Fallback localStorage (dev browser mode)
    const { trx, activeBillId } = data;
    const a = LS("ykk_trx")||[];
    const match = /^TRX-(\d{6})\d+$/.exec(String(trx?.id || ""));
    let savedTrx = trx;
    if (match) {
      const prefix = `TRX-${match[1]}`;
      const maxSequence = a.reduce((max, item) => {
        const id = String(item?.id || "");
        const suffix = id.startsWith(prefix) ? id.slice(prefix.length) : "";
        return /^\d+$/.test(suffix) ? Math.max(max, Number(suffix)) : max;
      }, 0);
      const id = `${prefix}${maxSequence + 1}`;
      savedTrx = { ...trx, id };
      if (trx.kdsSourceRef === trx.id) savedTrx.kdsSourceRef = id;
    }
    a.unshift(savedTrx); LS("ykk_trx", a);
    if(activeBillId) LS("ykk_bills", (LS("ykk_bills")||[]).filter(b=>b.id!==activeBillId));
    // Potong stok kalau bukan dari open bill (stok sudah dipotong saat hold).
    const stock = {};
    if(!activeBillId && Array.isArray(savedTrx?.items)) {
      const deltas = {};
      savedTrx.items.forEach(it => {
        if(it?.id === undefined || it?.id === null) return;
        const qty = Number(it.baseQty ?? it.qty) || 0;
        if(!qty) return;
        deltas[String(it.id)] = (deltas[String(it.id)] || 0) - qty;
      });
      const r = await this.applyStock(deltas, { type: "sale", ref: savedTrx?.id });
      Object.assign(stock, r?.stock || {});
    }
    return { ok: true, stock, trx: savedTrx };
  },
  // ── Device identity & cloud sync (PLAN-WEBSYNC) ────────────────────────────
  // Desktop-only. Di browser semua mengembalikan { ok:false } agar UI bisa
  // menampilkan pesan "hanya tersedia di aplikasi desktop" tanpa crash.
  deviceAvailable() { return !!window.kasirAPI?.deviceStatus; },
  async deviceStatus() {
    if (window.kasirAPI?.deviceStatus) return safeIpc("Status perangkat", () => window.kasirAPI.deviceStatus());
    return { ok: false, error: "Hanya tersedia di aplikasi desktop", identity: null, baseUrl: "" };
  },
  async deviceSetBaseUrl(url) {
    if (window.kasirAPI?.deviceSetBaseUrl) return safeIpc("Simpan URL backend", () => window.kasirAPI.deviceSetBaseUrl(url));
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async deviceSetMonitoring(enabled) {
    if (window.kasirAPI?.deviceSetMonitoring) return safeIpc("DEN POS Monitoring", () => window.kasirAPI.deviceSetMonitoring(enabled));
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async deviceSetShopLocation(value) {
    if (window.kasirAPI?.deviceSetShopLocation) return safeIpc("Simpan titik presensi", () => window.kasirAPI.deviceSetShopLocation(value));
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async deviceRegister(opts) {
    if (window.kasirAPI?.deviceRegister) return safeIpc("Daftarkan perangkat", () => window.kasirAPI.deviceRegister(opts));
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async deviceCheckPairing() {
    if (window.kasirAPI?.deviceCheckPairing) return safeIpc("Cek pairing", () => window.kasirAPI.deviceCheckPairing());
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async devicePushSync(batch) {
    if (window.kasirAPI?.devicePushSync) return safeIpc("Kirim data sync", () => window.kasirAPI.devicePushSync(batch));
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async devicePendingCount() {
    if (window.kasirAPI?.devicePendingCount) return safeIpc("Jumlah data tertunda", () => window.kasirAPI.devicePendingCount());
    return 0;
  },
  async deviceAttendanceExchange(payload) {
    if (window.kasirAPI?.deviceAttendanceExchange) return safeIpc("Sinkronisasi presensi", () => window.kasirAPI.deviceAttendanceExchange(payload));
    return { ok: false, error: "Sinkronisasi presensi hanya tersedia di aplikasi desktop" };
  },
  async kdsSend(tickets) {
    if (window.kasirAPI?.kdsSend) return safeIpc("Kirim tiket KDS", () => window.kasirAPI.kdsSend(tickets));
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async kdsCancel(sourceRef) {
    if (window.kasirAPI?.kdsCancel) return safeIpc("Batalkan tiket KDS", () => window.kasirAPI.kdsCancel(sourceRef));
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async kdsStatus() {
    if (window.kasirAPI?.kdsStatus) return safeIpc("Status antrean KDS", () => window.kasirAPI.kdsStatus());
    return { pendingCount: 0, error: null, offline: false };
  },
  async kdsRetry() {
    if (window.kasirAPI?.kdsRetry) return safeIpc("Ulangi pengiriman KDS", () => window.kasirAPI.kdsRetry());
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async devicePushTransactions() {
    if (window.kasirAPI?.devicePushTransactions) return safeIpc("Kirim transaksi", () => window.kasirAPI.devicePushTransactions());
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  // onDeviceSyncEvent — langganan peringatan hasil auto-sync dari main process.
  // Return fungsi unsubscribe (no-op di browser).
  onDeviceSyncEvent(callback) {
    if (window.kasirAPI?.onDeviceSyncEvent) return window.kasirAPI.onDeviceSyncEvent(callback);
    return () => {};
  },
  async deviceCredential() {
    if (window.kasirAPI?.deviceCredential) return safeIpc("Kredensial perangkat", () => window.kasirAPI.deviceCredential());
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async deviceRotateCredential() {
    if (window.kasirAPI?.deviceRotateCredential) return safeIpc("Regenerasi kredensial", () => window.kasirAPI.deviceRotateCredential());
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  async deviceSetName(name) {
    if (window.kasirAPI?.deviceSetName) return safeIpc("Ubah nama perangkat", () => window.kasirAPI.deviceSetName(name));
    return { ok: false, error: "Hanya tersedia di aplikasi desktop" };
  },
  // QRIS — simpan terpisah dari settings supaya tidak bloat settings.json
  async loadQris()        { return window.kasirAPI ? await window.kasirAPI.loadQris?.()       : (LS("ykk_qris")||{}); },
  async loadUsers()       { return window.kasirAPI?.loadUsers ? await window.kasirAPI.loadUsers() : (LS("ykk_users")||[]); },
  async saveUsers(list)   { if(window.kasirAPI?.saveUsers) return window.kasirAPI.saveUsers(list); LS("ykk_users",list); },

  // --- Auth (password di-hash scrypt di main process) -----------------------
  // Di browser dev (tanpa Electron) tidak ada main process: verifikasi dilakukan
  // apa adanya terhadap localStorage supaya UI tetap bisa dicoba.
  async authLogin({ username, password } = {}) {
    if (window.kasirAPI?.authLogin) return safeIpc("Login", () => window.kasirAPI.authLogin({ username, password }));
    const users = LS("ykk_users") || [];
    const uname = String(username ?? "").trim();
    const found = users.find(u => String(u?.username ?? "").trim() === uname && u?.password === password);
    if (!found) return { ok: false, reason: "wrong-password" };
    const { password: _pw, ...safeUser } = found;
    return { ok: true, user: safeUser, migrated: false };
  },
  async authSessionClear() { return window.kasirAPI?.authSessionClear?.(); },
  async authCreateUser({ user } = {}) {
    if (window.kasirAPI?.authCreateUser) return safeIpc("Tambah pengguna", () => window.kasirAPI.authCreateUser({ user }));
    const users = LS("ykk_users") || [];
    const uname = String(user?.username ?? "").trim();
    if (!uname || users.some(u => String(u?.username ?? "").trim() === uname)) return { ok: false, reason: "duplicate" };
    LS("ykk_users", [...users, { ...user, username: uname }]);
    return { ok: true };
  },
  async authSetPassword({ username, newPassword } = {}) {
    if (window.kasirAPI?.authSetPassword) return safeIpc("Ubah password", () => window.kasirAPI.authSetPassword({ username, newPassword }));
    const uname = String(username ?? "").trim();
    const users = (LS("ykk_users") || []).map(u => String(u?.username ?? "").trim() === uname ? { ...u, password: newPassword } : u);
    LS("ykk_users", users);
    return { ok: true };
  },
  async authChangePassword({ username, oldPassword, newPassword } = {}) {
    if (window.kasirAPI?.authChangePassword) return safeIpc("Ganti password", () => window.kasirAPI.authChangePassword({ username, oldPassword, newPassword }));
    const uname = String(username ?? "").trim();
    const users = LS("ykk_users") || [];
    const found = users.find(u => String(u?.username ?? "").trim() === uname);
    if (!found || found.password !== oldPassword) return { ok: false, reason: "wrong-password" };
    LS("ykk_users", users.map(u => String(u?.username ?? "").trim() === uname ? { ...u, password: newPassword } : u));
    return { ok: true };
  },
  async loadCustomers()   { return window.kasirAPI?.loadCustomers ? await window.kasirAPI.loadCustomers() : (LS("ykk_customers")||[]); },
  async saveCustomers(list) { if(window.kasirAPI?.saveCustomers) return window.kasirAPI.saveCustomers(list); LS("ykk_customers",list); return { ok: true }; },
  async saveQris(map)     { if(window.kasirAPI?.saveQris) return window.kasirAPI.saveQris(map); LS("ykk_qris",map); },
  async deleteQris(key)   { if(window.kasirAPI?.deleteQris) return window.kasirAPI.deleteQris(key); const m=LS("ykk_qris")||{}; delete m[key]; LS("ykk_qris",m); },
};

export { LS, api, isVoided, isNonSales, nonVoided, salesSummary, healVoidedTrx };