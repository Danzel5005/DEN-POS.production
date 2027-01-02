// Domain module — dipindah apa adanya dari electron/db.cjs (Fase 8).
// Dependensi bersama masuk lewat `ctx` yang dirakit ./index.cjs.
const fs = require("fs");

function create(ctx) {
  // bahan-logic.js adalah ESM (dipakai juga renderer), jadi tidak bisa
  // di-require dari main process. Dimuat sekali lewat dynamic import lalu
  // dipakai bersama oleh semua handler bahan baku.
  let bahanLogicPromise = null;
  function bahanLogic() {
    if (!bahanLogicPromise) bahanLogicPromise = import("../bahan-logic.js");
    return bahanLogicPromise;
  }

  // Resep dibaca dari store JSON yang sudah ada (electron/main.cjs FILES).
  function resepStore() {
    try { return ctx.rJSON(ctx.files.resep) || {}; } catch { return {}; }
  }

  // Gate fitur bahan baku — SAMA dengan gate yang dipakai device-sync-service
  // (main.cjs stockSnapshotProvider). Fitur mati = tidak ada perubahan stok
  // bahan sama sekali, sekalipun resep lama masih tersimpan.
  function ingredientsEnabled() {
    try {
      const settings = ctx.rJSON(ctx.files.settings) || {};
      const adv = settings.advancedFeatures || {};
      // Resep & Bahan Baku satu fitur; "atau" untuk settings.json lama yang
      // baru menyalakan salah satunya.
      return adv.enabled === true && (adv.bahanBaku === true || adv.resepHpp === true);
    } catch { return false; }
  }

  // Id menu yang stoknya otomatis dari resep (stok manualnya terkunci).
  // Cermin sinkron dari punyaResep() di bahan-logic.js.
  function recipeMenuIds() {
    if (!ingredientsEnabled()) return new Set();
    return new Set(Object.entries(resepStore())
      .filter(([, lines]) => Array.isArray(lines) && lines.some((l) => String(l?.bahanId || "").trim() && Number(l?.qty) > 0))
      .map(([menuId]) => String(menuId)));
  }

  // { [menuId]: { stok, kurang } } untuk snapshot cloud; {} bila fitur mati.
  async function recipeMenuStock() {
    if (!ingredientsEnabled()) return {};
    return (await bahanLogic()).stokMenuResep(resepStore(), loadBahanList());
  }

  // { [bahanId]: [menuId] } untuk snapshot cloud.
  async function ingredientMenus(menuIds) {
    return (await bahanLogic()).menuPerBahan(resepStore(), menuIds);
  }

  // Delta bahan untuk satu transaksi penjualan, atau {} bila fitur mati.
  function saleIngredientDeltas(logic, items) {
    if (!ingredientsEnabled()) return {};
    return logic.bahanDeltasFromItems(items, resepStore(), -1);
  }

  // Simpan pemakaian bahan di tiap item saat bayar. Fitur mati = {} (tidak ada
  // yang dipotong), supaya tidak dihitung keluar bila fitur dinyalakan kemudian.
  // shortcut: bill memakai resep saat dibayar, simpan saat bill dibuat bila resep sering berubah di tengah bill.
  function simpanBahanTerpakai(logic, items) {
    const resep = ingredientsEnabled() ? resepStore() : null;
    return (Array.isArray(items) ? items : []).map((it) => ({
      ...it, bahanTerpakai: resep ? logic.bahanDeltasFromItems([{ ...it, bahanTerpakai: undefined }], resep, 1) : {},
    }));
  }

  // ── Bahan baku: pindah dari bahan-baku.json ke tabel `ingredients`.
  // Pola sama dengan `products`: `stok` jadi kolom supaya bisa di-update
  // tanpa parsing JSON, sisa field tersimpan di `data`. File JSON TIDAK
  // dihapus (rollback & restore backup v1 masih membutuhkannya).
  function rowToBahan(row) {
    if (!row) return null;
    let extra = {};
    try { extra = row.data ? JSON.parse(row.data) : {}; } catch { extra = {}; }
    return { ...extra, id: row.id ?? extra.id, stok: row.stok === null || row.stok === undefined ? (extra.stok ?? null) : row.stok };
  }

  function loadBahanList() {
    if (!ctx.db) return ctx.rJSON(ctx.files.bahanBaku) || [];
    try { return ctx.db.prepare("SELECT id, stok, data, updated_at FROM ingredients ORDER BY rowid ASC").all().map(rowToBahan).filter(Boolean); }
    catch (err) { console.error("[bahan-baku-load] Error:", err.message); return []; }
  }

  // Catat mutasi bahan di stock_movements (item_type 'bahan'). Dipanggil di
  // dalam transaksi perubahan stok. Kegagalan mencatat TIDAK boleh membatalkan
  // stok/pembayaran, jadi hanya di-log.
  function logBahanMovement(id, data, type, delta, stokAfter, ref = null) {
    if (!delta && type !== "initial" && type !== "excel") return;
    try {
      let nama = id;
      try { nama = JSON.parse(data || "{}").nama || id; } catch { /* pakai id */ }
      ctx.db.prepare("INSERT INTO stock_movements (product_id, nama, type, delta, stok_after, ref, item_type) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(String(id), String(nama), type, delta, stokAfter, ref === null ? null : String(ref), "bahan");
    } catch (err) { console.error("[bahan-movement] Error:", err.message); }
  }

  // Simpan satu bahan. Seperti upsertMenuRow: baris existing TIDAK menimpa
  // stok kecuali `overwriteStock` diminta eksplisit, supaya simpan dari form
  // tidak menghapus pemotongan penjualan yang berjalan bersamaan.
  function upsertBahanRow(item, { overwriteStock = false } = {}) {
    if (!item || item.id === undefined || item.id === null) return false;
    const id = String(item.id);
    const stok = item.stok === null || item.stok === undefined || item.stok === ""
      ? 0 : Number(item.stok);
    const value = Number.isFinite(stok) ? stok : 0;
    const data = JSON.stringify(item);
    const existing = ctx.db.prepare("SELECT id, stok, data FROM ingredients WHERE id = ?").get(id);
    if (!existing) {
      ctx.db.prepare("INSERT INTO ingredients (id, stok, data, updated_at) VALUES (?, ?, ?, ?)")
        .run(id, value, data, item.updatedAt || null);
      logBahanMovement(id, data, "initial", value, value);
      return true;
    }
    // Stok existing dipertahankan kecuali overwriteStock diminta.
    const nextStok = overwriteStock ? value : (existing.stok === null || existing.stok === undefined ? value : existing.stok);
    ctx.db.prepare("UPDATE ingredients SET stok = ?, data = ?, updated_at = ? WHERE id = ?")
      .run(nextStok, data, item.updatedAt || null, id);
    if (overwriteStock) logBahanMovement(id, data, "adjust", nextStok - (Number(existing.stok) || 0), nextStok);
    return true;
  }

  // Ganti SELURUH tabel ingredients (dipakai impor awal & restore v1).
  // Satu transaksi: crash di tengah tidak meninggalkan tabel kosong.
  function replaceBahanList(list) {
    if (!ctx.db) { ctx.atomicWrite(ctx.files.bahanBaku, Array.isArray(list) ? list : []); return; }
    ctx.replaceAll("ingredients", list, (item) => {
      if (!item || item.id === undefined || item.id === null) return;
      const id = String(item.id);
      const stok = item.stok === null || item.stok === undefined || item.stok === ""
        ? 0 : Number(item.stok);
      ctx.db.prepare("INSERT INTO ingredients (id, stok, data, updated_at) VALUES (?, ?, ?, ?)")
        .run(id, Number.isFinite(stok) ? stok : 0, JSON.stringify(item), item.updatedAt || null);
    });
  }

  // Simpan daftar dari renderer. Renderer masih mengirim daftar LENGKAP, jadi
  // baris yang tidak ada di daftar = dihapus. Tapi stok baris existing TIDAK
  // ditimpa (pola upsertMenuRow) — kalau tidak, simpan form akan menghapus
  // pemotongan penjualan yang berjalan bersamaan. `overwriteStock: true`
  // dipakai jalur yang memang menimpa stok (impor Excel).
  // ponytail: O(n) per simpan karena daftar dikirim utuh; upgrade path =
  // kirim delta per baris begitu UI berhenti mengirim seluruh koleksi.
  function saveBahanList(list, { overwriteStock = false } = {}) {
    const items = (Array.isArray(list) ? list : []).filter((item) => item && item.id !== undefined && item.id !== null);
    const keep = new Set(items.map((item) => String(item.id)));
    if (!ctx.db) {
      const existing = ctx.rJSON(ctx.files.bahanBaku) || [];
      const byId = new Map(existing.map((row) => [String(row.id), row]));
      for (const id of [...byId.keys()]) if (!keep.has(id)) byId.delete(id);
      for (const item of items) {
        const prev = byId.get(String(item.id));
        byId.set(String(item.id), overwriteStock || !prev ? item : { ...item, stok: prev.stok });
      }
      ctx.atomicWrite(ctx.files.bahanBaku, [...byId.values()]);
      return { ok: true };
    }
    ctx.db.transaction(() => {
      for (const row of ctx.db.prepare("SELECT id FROM ingredients").all()) {
        if (!keep.has(String(row.id))) ctx.db.prepare("DELETE FROM ingredients WHERE id = ?").run(String(row.id));
      }
      for (const item of items) upsertBahanRow(item, { overwriteStock });
    })();
    return { ok: true };
  }

  // applyIngredientDelta — satu pintu perubahan stok bahan baku di main.
  // Mengembalikan daftar bahan terbaru supaya renderer tinggal mengganti state.
  // SINKRON: dipanggil di dalam ctx.db.transaction process-payment. Jalur fallback
  // (!ctx.db) ditangani pemanggil dengan applyBahanDelta dari bahan-logic.js.
  // `meta` ({ type, ref }) hanya untuk log mutasi, tidak memengaruhi stok.
  function applyIngredientDelta(deltas, meta = {}) {
    if (!ctx.db) return ctx.rJSON(ctx.files.bahanBaku) || [];
    const map = deltas && typeof deltas === "object" ? deltas : {};
    const now = new Date().toISOString();
    const getRow = ctx.db.prepare("SELECT id, stok, data FROM ingredients WHERE id = ?");
    const setRow = ctx.db.prepare("UPDATE ingredients SET stok = ?, updated_at = ? WHERE id = ?");
    ctx.db.transaction(() => {
      for (const id of Object.keys(map)) {
        const delta = Number(map[id]) || 0;
        if (delta === 0) continue;
        const row = getRow.get(String(id));
        if (!row) continue; // bahan sudah dihapus
        // Boleh minus, sama seperti applyBahanDelta di bahan-logic.js.
        const next = Math.round(((Number(row.stok) || 0) + delta) * 1e6) / 1e6;
        if (next === Number(row.stok)) continue;
        setRow.run(next, now, String(id));
        logBahanMovement(id, row.data, meta.type || "adjust", next - (Number(row.stok) || 0), next, meta.ref ?? null);
      }
    })();
    return loadBahanList();
  }

  // Jalur fallback JSON (SQLite gagal dibuka): jaring pengaman tetap memotong
  // stok di bahan-baku.json memakai applyBahanDelta yang SAMA dengan renderer.
  function applyIngredientDeltaJson(deltas, applyDelta) {
    const current = ctx.rJSON(ctx.files.bahanBaku) || [];
    const { list } = applyDelta(current, deltas, new Date().toISOString());
    ctx.atomicWrite(ctx.files.bahanBaku, list);
    return list;
  }

  // applyBahanStockBatch — restock/koreksi BANYAK bahan dalam SATU transaksi
  // SQLite. payload:
  //   deltas: { [bahanId]: qty }   qty = TAMBAHAN (dijumlahkan dengan stok saat
  //                                ini di dalam transaksi, jadi penjualan yang
  //                                terjadi selama daftar disiapkan tidak hilang)
  //   sets:   [{ id, stok }]       STOK SAAT INI yang baru (sheet BahanBaku,
  //                                "Timpa"): stok akhir & Stok Awal = angka di
  //                                Excel, Total Restok dihitung ulang dari 0.
  //   harga:  [{ id, hargaSatuan }] perbarui harga beli/satuan
  // Hanya baris yang disebut di payload yang disentuh — pengganti
  // `overwriteStock` yang dulu menimpa stok SELURUH daftar.
  function applyBahanStockBatch({ deltas, sets, harga } = {}) {
    if (!ctx.db) return null; // pemanggil memakai jalur JSON
    const addMap = deltas && typeof deltas === "object" ? deltas : {};
    const now = new Date().toISOString();
    // Satukan tiga bentuk payload per id supaya satu bahan = satu UPDATE.
    const ops = new Map();
    const op = (id) => {
      const key = String(id);
      if (!ops.has(key)) ops.set(key, { add: 0, set: null, harga: undefined });
      return ops.get(key);
    };
    for (const [id, qty] of Object.entries(addMap)) {
      const d = Number(qty);
      if (Number.isFinite(d) && d !== 0) op(id).add += d;
    }
    for (const row of Array.isArray(sets) ? sets : []) {
      const v = Number(row?.stok);
      if (row?.id !== undefined && row?.id !== null && Number.isFinite(v) && v >= 0) op(row.id).set = v;
    }
    for (const row of Array.isArray(harga) ? harga : []) {
      const v = Number(row?.hargaSatuan);
      if (row?.id !== undefined && row?.id !== null && Number.isFinite(v) && v >= 0) op(row.id).harga = Math.round(v);
    }

    const getRow = ctx.db.prepare("SELECT id, stok, data FROM ingredients WHERE id = ?");
    const setStok = ctx.db.prepare("UPDATE ingredients SET stok = ?, updated_at = ? WHERE id = ?");
    const setFull = ctx.db.prepare("UPDATE ingredients SET stok = ?, data = ?, updated_at = ? WHERE id = ?");
    const skipped = [];
    ctx.db.transaction(() => {
      for (const [id, o] of ops) {
        const row = getRow.get(id);
        if (!row) { skipped.push(id); continue; }
        const base = Number(row.stok) || 0;
        // `set` = stok pengganti, `add` = restock delta di atasnya.
        const start = o.set !== null ? o.set : base;
        const next = Math.round((start + o.add) * 1e6) / 1e6;
        // "excel" = titik awal baru Laporan Stok, dicatat walau angkanya sama.
        if (o.set !== null) logBahanMovement(id, row.data, "excel", start - base, start);
        logBahanMovement(id, row.data, o.add > 0 ? "in" : "adjust", next - start, next);
        if (o.harga === undefined) {
          if (next !== base) setStok.run(next, now, id);
          continue;
        }
        let data = {};
        try { data = JSON.parse(row.data || "{}"); } catch { data = {}; }
        data.hargaSatuan = o.harga;
        setFull.run(next, JSON.stringify(data), now, id);
      }
    })();
    return { ingredients: loadBahanList(), skipped };
  }

  // Impor sekali dari bahan-baku.json saat tabel masih kosong (pola
  // migrateMenuToProducts). Setelah restore v1 file JSON sudah ditulis ulang
  // dan tabel dibangun ulang kosong, jadi impor ini ikut memulihkan bahan.
  function migrateBahanToIngredients() {
    if (!ctx.db) return { migrated: 0 };
    try {
      const existing = ctx.db.prepare("SELECT COUNT(*) as total FROM ingredients").get();
      if (existing && existing.total > 0) return { migrated: 0, skipped: true };
      if (!ctx.files.bahanBaku || !fs.existsSync(ctx.files.bahanBaku)) return { migrated: 0 };
      const list = ctx.rJSON(ctx.files.bahanBaku) || [];
      if (!Array.isArray(list) || !list.length) return { migrated: 0 };
      replaceBahanList(list);
      if (!fs.existsSync(ctx.files.jsonBackups)) fs.mkdirSync(ctx.files.jsonBackups, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      fs.copyFileSync(ctx.files.bahanBaku, `${ctx.files.jsonBackups}/bahan-baku_${stamp}.json`);
      console.log(`[Migration] Bahan baku migrated to SQLite ingredients table (${list.length} items).`);
      return { migrated: list.length };
    } catch (err) {
      console.error("[Migration] Error migrating bahan baku:", err.message);
      return { migrated: 0, error: err.message };
    }
  }

  // Transaksi sebelum v1.6.7 belum menyimpan pemakaian bahannya: dikunci dari
  // resep saat ini (ditandai perkiraan), termasuk yang ada di Tempat Sampah,
  // supaya sesudahnya tidak berubah oleh resep maupun impor Excel.
  async function kunciPemakaianLama() {
    if (!ctx.db) return false;
    const resep = ctx.rJSON(ctx.files.resep);
    if (!resep && fs.existsSync(ctx.files.resep)) return false; // gagal dibaca: jangan kunci angka kosong
    const logic = await bahanLogic();
    ctx.db.transaction(() => {
      for (const table of ["transactions", "trx_deleted"]) {
        const save = ctx.db.prepare(`UPDATE ${table} SET data = ? WHERE id = ?`);
        for (const row of ctx.db.prepare(`SELECT id, data FROM ${table} WHERE data NOT LIKE '%"bahanTerpakai"%'`).all()) {
          const trx = JSON.parse(row.data);
          if (!Array.isArray(trx.items) || !trx.items.length) continue;
          const items = trx.items.map((it) => ({ ...it, bahanTerpakai: logic.bahanDeltasFromItems([it], resep || {}, 1) }));
          save.run(JSON.stringify({ ...trx, items, bahanPerkiraan: true }), row.id);
        }
      }
    })();
    return true;
  }

  // Sebelum v1.6.0 stok bahan berhenti di 0 dan pemakaian sesudahnya hilang.
  // Sekali saja: bahan lama yang stoknya tidak pernah diisi dijadikan minus
  // sebesar seluruh pemakaiannya (transaksi non-void + open bill).
  async function koreksiBahanNol() {
    if (!(await kunciPemakaianLama()) || !ingredientsEnabled() || ctx.sandboxActive()) return;
    const logic = await bahanLogic(); // sebelum cek tabel: panggilan bersamaan tidak boleh sama-sama lolos
    if (!ctx.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get("koreksi_bahan_nol")) return;
    ctx.db.transaction(() => {
      const trxs = ctx.db.prepare("SELECT data FROM transactions").all().map((row) => JSON.parse(row.data)).filter((trx) => !ctx.isTrxVoided(trx));
      const items = [...trxs, ...(ctx.rJSON(ctx.files.bills) || [])].flatMap((row) => row?.items || []);
      const keluar = logic.bahanDeltasFromItems(items, resepStore(), 1);
      const summary = ctx.stockSummary("bahan");
      for (const bahan of loadBahanList()) {
        const s = summary[bahan.id];
        const stok = Number(bahan.stok) || 0;
        const next = -Math.round((keluar[bahan.id] || 0) * 1e6) / 1e6;
        if (!s?.legacy || s.stokAwal !== 0 || s.totalRestok !== 0 || stok > 0 || next >= stok) continue;
        ctx.db.prepare("UPDATE ingredients SET stok = ?, updated_at = ? WHERE id = ?").run(next, new Date().toISOString(), String(bahan.id));
        // "initial" 0: Laporan Stok menampilkan Stok Awal 0, bukan angka turunan.
        logBahanMovement(bahan.id, JSON.stringify(bahan), "initial", 0, 0);
        logBahanMovement(bahan.id, JSON.stringify(bahan), "koreksi", next - stok, next);
      }
      ctx.db.exec("DROP TABLE koreksi_bahan_nol");
    })();
  }

  // Saklar tersembunyi Ctrl+Shift+L di Laporan; menyala bila belum pernah diubah.
  const resepIkutTransaksi = () => (ctx.rJSON(ctx.files.settings) || {}).resepIkutTransaksi !== false;

  // Samakan pemakaian bahan semua transaksi dengan resep SEKARANG, lalu koreksi
  // stok bahan sebesar selisihnya. `bahanTerpakai` = pemakaian yang sudah
  // memotong stok, `bahanAwal` = pemakaian saat dibayar (dipakai lagi bila
  // saklar dimatikan). Item yang dulu tidak memakai bahan ({}) tetap nol.
  // Aman diulang: panggilan kedua tidak menemukan selisih.
  // shortcut: membaca semua transaksi tiap kali, saring per menu bila riwayat sudah ratusan ribu.
  async function hitungUlangPemakaian() {
    if (!ctx.db || !ingredientsEnabled()) return { ok: true, changed: 0 };
    await koreksiBahanNol();
    const logic = await bahanLogic();
    const resep = ctx.rJSON(ctx.files.resep);
    if (!resep) return { ok: true, changed: 0 }; // belum ada atau gagal dibaca: jangan nolkan pemakaian
    const ikut = resepIkutTransaksi();
    const deltas = {};
    let changed = 0;
    ctx.db.transaction(() => {
      const save = ctx.db.prepare("UPDATE transactions SET data = ? WHERE id = ?");
      const rows = ctx.db.prepare(`SELECT id, data FROM transactions WHERE data LIKE '%"bahanTerpakai":{"%' OR data LIKE '%"bahanAwal":{"%'`).all();
      for (const row of rows) {
        const trx = JSON.parse(row.data);
        const items = trx.items.map((it) => {
          const { bahanAwal, ...rest } = it;
          const awal = bahanAwal || it.bahanTerpakai;
          if (!awal || !Object.keys(awal).length) return it;
          const baru = ikut ? logic.bahanDeltasFromItems([{ ...rest, bahanTerpakai: undefined }], resep, 1) : awal;
          if (JSON.stringify(baru) === JSON.stringify(it.bahanTerpakai)) return it;
          return ikut ? { ...rest, bahanTerpakai: baru, bahanAwal: awal } : { ...rest, bahanTerpakai: baru };
        });
        if (items.every((it, i) => it === trx.items[i])) continue;
        save.run(JSON.stringify({ ...trx, items }), row.id);
        changed += 1;
        if (ctx.isTrxVoided(trx)) continue; // stoknya sudah dikembalikan saat void
        for (const [list, sign] of [[trx.items, 1], [items, -1]]) {
          for (const [id, qty] of Object.entries(logic.bahanDeltasFromItems(list, {}, sign))) deltas[id] = (deltas[id] || 0) + qty;
        }
      }
      applyIngredientDelta(deltas, { type: "resep" });
    })();
    return { ok: true, changed, ingredients: loadBahanList() };
  }

  // Open bill belum menyimpan pemakaiannya, jadi stoknya digeser sebesar selisih
  // resep lama ke baru tepat saat resep disimpan.
  async function simpanResep(resepBaru) {
    const logic = await bahanLogic();
    const resepLama = resepStore();
    ctx.atomicWrite(ctx.files.resep, resepBaru);
    if (!ctx.db || !ingredientsEnabled() || !resepIkutTransaksi()) return;
    const items = (ctx.rJSON(ctx.files.bills) || []).flatMap((bill) => bill?.items || []);
    const deltas = logic.bahanDeltasFromItems(items, resepLama, 1);
    for (const [id, qty] of Object.entries(logic.bahanDeltasFromItems(items, resepBaru, -1))) deltas[id] = (deltas[id] || 0) + qty;
    applyIngredientDelta(deltas, { type: "resep" });
  }

  function claimIngredientRestock(event = {}) {
    if (!ctx.db) return { ok: false, error: "database belum siap" };
    const eventId = String(event.id || event.eventId || "");
    const itemId = String(event.item_id || event.itemId || "");
    const qty = Number(event.qty);
    if (!eventId || !itemId || !Number.isFinite(qty) || qty <= 0 || qty > 1000000) {
      return { ok: false, error: "Data restock tidak valid", rejected: true };
    }
    const result = ctx.db.prepare(
      "INSERT OR IGNORE INTO remote_restock_events (event_id, item_type, item_id, item_name, qty, status) VALUES (?, 'ingredient', ?, ?, ?, 'claimed')"
    ).run(eventId, itemId, String(event.item_name || event.itemName || itemId), qty);
    const existing = result.changes ? "claimed" : ctx.db.prepare("SELECT status FROM remote_restock_events WHERE event_id = ?").get(eventId)?.status;
    return { ok: true, duplicate: result.changes === 0, status: existing };
  }

  function completeIngredientRestock(eventId) {
    if (!ctx.db || !eventId) return { ok: false, error: "Event tidak valid" };
    const result = ctx.db.prepare("UPDATE remote_restock_events SET status = 'applied' WHERE event_id = ? AND item_type = 'ingredient' AND status = 'claimed'")
      .run(String(eventId));
    return { ok: result.changes > 0 };
  }


  function register(ipcMain) {
    ipcMain.handle("resep-save", async (_e, data) => {
      try { await simpanResep(data); return { ok: true }; }
      catch (err) { console.error("[resep-save] Error:", err.message); return { ok: false, error: err.message }; }
    });
    ipcMain.handle("resep-hitung-ulang", async () => {
      try { return await hitungUlangPemakaian(); }
      catch (err) { console.error("[resep-hitung-ulang] Error:", err.message); return { ok: false, error: err.message }; }
    });
    // ── Bahan baku IPC. Kontrak sama seperti dulu: load -> array,
    // save(list) -> { ok }. Fallback !ctx.db tetap menulis bahan-baku.json.
    ipcMain.handle("bahan-baku-load", () => loadBahanList());
    ipcMain.handle("bahan-baku-save", (_e, { list, overwriteStock = false } = {}) => {
      try { return saveBahanList(list, { overwriteStock }); }
      catch (err) { console.error("[bahan-baku-save] Error:", err.message); return { ok: false, error: err.message }; }
    });
    // `bahan-apply-usage` — potong/kembalikan stok bahan menurut resep.
    // Dipakai open bill, void, hapus/restore transaksi. `sign` -1 potong,
    // +1 kembalikan.
    // `bahan-apply-usage` — satu pintu perubahan stok bahan baku.
    // Dua bentuk payload (channel tetap satu supaya kontrak preload sederhana):
    //   { items, sign }  hitung delta dari item penjualan lewat resep
    //                    (sign -1 potong, +1 kembalikan).
    //   { deltas }       delta bahan eksplisit (restock: +qty per bahanId).
    // ponytail: untuk void/hapus/restore transaksi, pemulihan stok bahan masih
    // IPC terpisah dari trx-delete/trx-void (caller di renderer). Crash di antara
    // keduanya bisa membuat stok bahan drift; upgrade path = pindahkan
    // pemulihan ke dalam transaksi handler hapus/void seperti process-payment.
    ipcMain.handle("bahan-apply-usage", async (_e, { items, sign = -1, deltas } = {}) => {
      try {
        const map = deltas && typeof deltas === "object"
          ? deltas
          : (await bahanLogic()).bahanDeltasFromItems(items, resepStore(), sign);
        if (!Object.keys(map).length) return { ok: true, ingredients: loadBahanList(), applied: {} };
        // Payload { deltas } hanya dipakai restock web (RestockInbox).
        const type = map === deltas ? "web-restock" : Number(sign) > 0 ? "void" : "sale";
        return { ok: true, ingredients: applyIngredientDelta(map, { type }), applied: map };
      } catch (err) {
        console.error("[bahan-apply-usage] Error:", err.message);
        return { ok: false, error: err.message, ingredients: loadBahanList() };
      }
    });
    // `bahan-stock-set` — user mengetik stok di form. Sengaja terpisah dari
    // bahan-baku-save supaya simpan form biasa tidak menimpa stok yang baru
    // dipotong penjualan.
    ipcMain.handle("bahan-stock-set", (_e, { id, stok } = {}) => {
      if (!ctx.db) return { ok: false, error: "database belum siap" };
      if (id === undefined || id === null) return { ok: false, error: "id wajib" };
      try {
        const value = stok === null || stok === "" ? 0 : Number(stok);
        if (!Number.isFinite(value) || value < 0) return { ok: false, error: "stok tidak valid" };
        const now = new Date().toISOString();
        const row = ctx.db.prepare("SELECT id, stok, data FROM ingredients WHERE id = ?").get(String(id));
        if (!row) return { ok: false, error: "bahan tak ada" };
        ctx.db.transaction(() => {
          ctx.db.prepare("UPDATE ingredients SET stok = ?, updated_at = ? WHERE id = ?").run(value, now, String(id));
          // "edit" dihitung sebagai restok di Laporan Stok; Stok Awal tidak berubah.
          logBahanMovement(id, row.data, "edit", value - (Number(row.stok) || 0), value);
        })();
        return { ok: true, ingredients: loadBahanList() };
      } catch (err) { console.error("[bahan-stock-set] Error:", err.message); return { ok: false, error: err.message }; }
    });
    // `bahan-stock-batch` — restock massal (impor Excel sheet Restock) dan
    // penyetelan stok eksplisit dari sheet BahanBaku, semuanya lewat delta di
    // dalam satu transaksi. Aman dijalankan saat kasir sedang melayani: stok
    // dibaca ulang di dalam transaksi, bukan dari snapshot renderer.
    ipcMain.handle("bahan-stock-batch", async (_e, payload = {}) => {
      const { deltas, sets, harga } = payload || {};
      try {
        if (ctx.db) {
          const res = applyBahanStockBatch({ deltas, sets, harga });
          const skipped = res.skipped || [];
          if (skipped.length) return { ok: false, error: `Bahan tidak ditemukan: ${skipped.join(", ")}`, ingredients: res.ingredients };
          return { ok: true, ingredients: res.ingredients };
        }
        // Fallback JSON: logika yang sama, memakai applyBahanDelta murni.
        const applyDelta = (await bahanLogic()).applyBahanDelta;
        const current = ctx.rJSON(ctx.files.bahanBaku) || [];
        const map = {};
        for (const [id, qty] of Object.entries(deltas || {})) {
          const d = Number(qty);
          if (Number.isFinite(d) && d !== 0) map[String(id)] = (map[String(id)] || 0) + d;
        }
        for (const row of Array.isArray(sets) ? sets : []) {
          const idx = current.findIndex((b) => String(b.id) === String(row?.id));
          const v = Number(row?.stok);
          if (idx < 0 || !Number.isFinite(v) || v < 0) continue;
          // Sama seperti jalur SQLite: delta restock ditambahkan DI ATAS nilai set.
          map[String(row.id)] = (map[String(row.id)] || 0) + (v - (Number(current[idx].stok) || 0));
        }
        let list = applyDelta(current, map, new Date().toISOString()).list;
        for (const row of Array.isArray(harga) ? harga : []) {
          const v = Number(row?.hargaSatuan);
          if (!Number.isFinite(v) || v < 0) continue;
          list = list.map((b) => (String(b.id) === String(row?.id) ? { ...b, hargaSatuan: Math.round(v) } : b));
        }
        ctx.atomicWrite(ctx.files.bahanBaku, list);
        return { ok: true, ingredients: list };
      } catch (err) {
        console.error("[bahan-stock-batch] Error:", err.message);
        return { ok: false, error: err.message };
      }
    });

  }

  return { bahanLogic, resepStore, ingredientsEnabled, recipeMenuIds, recipeMenuStock, ingredientMenus, saleIngredientDeltas, simpanBahanTerpakai, koreksiBahanNol, hitungUlangPemakaian, rowToBahan, loadBahanList, upsertBahanRow, replaceBahanList, saveBahanList, applyIngredientDelta, applyIngredientDeltaJson, applyBahanStockBatch, migrateBahanToIngredients, claimIngredientRestock, completeIngredientRestock, register };
}

module.exports = { create };
