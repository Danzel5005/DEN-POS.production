// Domain module — dipindah apa adanya dari electron/db.cjs (Fase 8).
// Dependensi bersama masuk lewat `ctx` yang dirakit ./index.cjs.
const fs = require("fs");
const path = require("path");

function create(ctx) {
  // Satu pintu INSERT transaksi. created_at = waktu TRANSAKSI asli (UTC),
  // bukan waktu INSERT seperti DEFAULT CURRENT_TIMESTAMP — kalau memakai
  // default, restore backup/undo "Hapus Semua" menggeser tanggal semua baris.
  function insertTransaction(trx, { syncedAt = null, ignoreExisting = false } = {}) {
    const createdAt = ctx.toSqlUtc(trx?.timestamp) ?? ctx.toSqlUtc(trx?.createdAt) ?? ctx.toSqlUtc(new Date());
    const verb = ignoreExisting ? "INSERT OR IGNORE" : "INSERT";
    // Penjualan yang pernah dihapus kembali (undo, Tempat Sampah, restore):
    // diberi syncRev lebih baru supaya cloud menghitungnya lagi.
    const key = [String(trx?.id), createdAt];
    const deleted = ctx.db.prepare("SELECT data FROM trx_sync_deleted WHERE id = ? AND created_at = ?").get(...key);
    const row = deleted ? { ...trx, syncRev: nextSyncRev(JSON.parse(deleted.data)) } : trx;
    const result = ctx.db.prepare(`${verb} INTO transactions (id, data, created_at, synced_at) VALUES (?, ?, ?, ?)`)
      .run(trx?.id || null, JSON.stringify(row), createdAt, deleted ? null : syncedAt);
    if (deleted && result.changes) ctx.db.prepare("DELETE FROM trx_sync_deleted WHERE id = ? AND created_at = ?").run(...key);
    return result;
  }

  // Selalu lebih baru dari revisi sebelumnya, walau jam PC mundur.
  function nextSyncRev(trx) {
    const previous = Date.parse(trx?.syncRev) || 0;
    return new Date(Math.max(Date.now(), previous + 1)).toISOString();
  }

  // Catatan "sudah dihapus" untuk cloud, terpisah dari Tempat Sampah (yang
  // dibuang setelah 30 hari). Berbentuk transaksi void supaya web-app tidak
  // menghitungnya. Server hanya memakainya untuk baris yang sudah ada di cloud.
  function queueCloudDelete(id) {
    const row = ctx.db.prepare("SELECT data, created_at FROM transactions WHERE id = ?").get(id);
    if (!row) return;
    const trx = JSON.parse(row.data);
    const data = {
      ...trx, status: "voided", voided: true, deletedInPos: true, syncRev: nextSyncRev(trx),
      voidedAt: trx.voidedAt || new Date().toISOString(), voidReason: trx.voidReason || "Dihapus di POS",
    };
    ctx.db.prepare("INSERT OR REPLACE INTO trx_sync_deleted (id, created_at, data, synced_at) VALUES (?, ?, ?, NULL)")
      .run(String(id), row.created_at, JSON.stringify(data));
  }


  function migrateJSONToSQLite() {
    if (!ctx.db) return;
    try {
      ctx.ensureDir();
      if (!fs.existsSync(ctx.files.jsonBackups)) fs.mkdirSync(ctx.files.jsonBackups, { recursive: true });
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      for (const [file, table, label] of [[ctx.files.trx, "transactions", "Transactions"], [ctx.files.shifts, "shifts", "Shifts"]]) {
        if (!fs.existsSync(file)) continue;
        const list = ctx.rJSON(file) || [];
        if (!list.length) continue;
        const insertRow = table === "transactions" ? (item) => insertTransaction(item, { ignoreExisting: true }) : (item) => ctx.insertShift(item, { ignoreExisting: true });
        ctx.db.transaction((items) => items.forEach(insertRow))(list);
        const backupPath = `${ctx.files.jsonBackups}/${label.toLowerCase()}_${timestamp}.json`;
        fs.copyFileSync(file, backupPath);
        console.log(`[Migration] ${label} migrated to SQLite. Backup: ${backupPath}`);
      }
      ctx.migrateMenuToProducts();
      ctx.migrateBahanToIngredients();
    } catch (err) {
      console.error("[Migration] Error during JSON to SQLite migration:", err.message);
    }
  }

  // Transaksi void dilewati untuk semua operasi stok (Langkah 2b): stok sudah
  // kembali saat void (Langkah 1), kalau tidak akan dobel.
  function isTrxVoided(trx) {
    return !!trx && (trx.status === "voided" || trx.voided === true);
  }

  // Deltas stok dari item transaksi. Baris satuan memakai baseQty.
  // Item `additionals` tidak memotong stok (bukan SKU).
  function stockDeltasFromTrx(trx, sign) {
    const deltas = {};
    const items = Array.isArray(trx?.items) ? trx.items : [];
    for (const it of items) {
      if (!it || it.id === undefined || it.id === null) continue;
      const qty = Number(it.baseQty ?? it.qty) || 0;
      if (qty === 0) continue;
      deltas[String(it.id)] = (deltas[String(it.id)] || 0) + sign * qty;
    }
    return deltas;
  }

  function allocateTrxId(trx, existingIds) {
    const match = /^TRX-(\d{6})\d+$/.exec(String(trx?.id || ""));
    if (!match) return trx;
    const prefix = `TRX-${match[1]}`;
    let maxSequence = 0;
    for (const existingId of existingIds) {
      const id = String(existingId || "");
      const suffix = id.startsWith(prefix) ? id.slice(prefix.length) : "";
      if (/^\d+$/.test(suffix)) maxSequence = Math.max(maxSequence, Number(suffix));
    }
    const id = `${prefix}${maxSequence + 1}`;
    const allocated = { ...trx, id };
    if (trx.kdsSourceRef === trx.id) allocated.kdsSourceRef = id;
    return allocated;
  }

  // Nomor transaksi yang dihapus bisa dipakai ulang oleh transaksi baru
  // (alokasi hanya melihat tabel transactions). Saat dipulihkan, geser nomor
  // urut +100, lalu +1000, +10000, ... sampai tidak bentrok.
  // shortcut: lompatan +100 ini bukan skema permanen, ganti ke counter
  // monoton kalau ID harian sudah melewati transaksi ke-100.
  function freeTrxId(trx, isTaken) {
    const match = /^TRX-(\d{6})(\d+)$/.exec(String(trx?.id || ""));
    if (!match) return trx;
    const prefix = `TRX-${match[1]}`;
    const sequence = Number(match[2]);
    let candidate = String(trx.id);
    for (let bump = 100; isTaken(candidate); bump *= 10) candidate = `${prefix}${sequence + bump}`;
    const renumbered = { ...trx, id: candidate };
    if (trx.kdsSourceRef === trx.id) renumbered.kdsSourceRef = candidate;
    return renumbered;
  }


  // Perubahan pada transaksi yang mungkin sudah terkirim (void, Kode & Kategori,
  // pelunasan) diberi `syncRev` baru dan diantrekan ulang. Server hanya menimpa
  // data cloud kalau syncRev lebih baru, jadi data lama tidak bisa membatalkannya.
  function updateAndRequeue(id, trx) {
    const next = { ...trx, syncRev: nextSyncRev(trx) };
    ctx.db.prepare("UPDATE transactions SET data = ? WHERE id = ?").run(JSON.stringify(next), id);
    ctx.db.prepare("UPDATE transactions SET synced_at = ? WHERE id = ?").run(null, id);
    return next;
  }

  // loadTrx / loadShifts — baca LANGSUNG dari SQLite (bukan JSON) untuk
  // dipakai layanan backup (Bug #5: transaksi & shift hidup di SQLite, jadi
  // file JSON lama sering kosong/basi). Mengembalikan null kalau DB/mesin
  // tidak tersedia supaya pemanggil bisa jatuh ke JSON.
  function loadTrx() {
    if (!ctx.db) return null;
    try { return ctx.db.prepare("SELECT id, data FROM transactions ORDER BY created_at DESC").all().map((row) => JSON.parse(row.data)); }
    catch (err) { console.error("[loadTrx] Error:", err.message); return null; }
  }

  // ── Sync helpers (dipakai auto-sync di main process) ──────────────────────
  // Penjualan/revisi yang belum terkirim + hapus yang belum terkirim.
  const unsyncedCount = () => ["transactions", "trx_sync_deleted"]
    .reduce((sum, table) => sum + (ctx.db.prepare(`SELECT COUNT(*) as total FROM ${table} WHERE synced_at IS NULL`).get().total || 0), 0);
  function countUnsyncedTransactions() {
    if (!ctx.db) return 0;
    try { return unsyncedCount(); }
    catch (err) { console.error("[countUnsyncedTransactions] Error:", err.message); return 0; }
  }
  function listUnsyncedTransactions(limit = 2000) {
    if (!ctx.db) return [];
    try {
      // Transaksi baru didahulukan: revisi yang masih menunggu server versi baru
      // tidak boleh memenuhi batch dan menahan penjualan baru.
      const rows = ctx.db.prepare("SELECT id, data, created_at FROM transactions WHERE synced_at IS NULL ORDER BY json_extract(data, '$.syncRev') IS NOT NULL, created_at ASC LIMIT ?").all(limit);
      // Hapus mengisi sisa batch, di belakang penjualan baru.
      rows.push(...ctx.db.prepare("SELECT id, data, created_at FROM trx_sync_deleted WHERE synced_at IS NULL LIMIT ?").all(limit - rows.length));
      return rows.map((row) => {
        let parsed = {};
        try { parsed = JSON.parse(row.data); } catch { parsed = { id: row.id }; }
        return { id: row.id, occurredAt: parsed?.createdAt || row.created_at, payload: parsed };
      });
    } catch (err) { console.error("[listUnsyncedTransactions] Error:", err.message); return []; }
  }
  // `revisions` = {id: [syncRev yang dikirim]}. Baris yang berubah lagi selama
  // upload berjalan tetap belum terkirim.
  function markTransactionsSynced(ids = [], syncedAt, revisions) {
    if (!ctx.db) return { ok: true, updated: 0 };
    try {
      if (!Array.isArray(ids) || ids.length === 0) return { ok: true, updated: 0 };
      const stamp = syncedAt || new Date().toISOString();
      const stmt = ctx.db.prepare("UPDATE transactions SET synced_at = ? WHERE id = ? AND synced_at IS NULL");
      const changedSinceSent = (id) => {
        if (!revisions) return false;
        const row = ctx.db.prepare("SELECT data FROM transactions WHERE id = ?").get(id);
        return !!row && !(revisions[id] || []).includes(JSON.parse(row.data).syncRev || null);
      };
      // Hapus hanya ditandai terkirim kalau memang ikut di batch ini.
      const markDeletes = (id) => {
        let changes = 0;
        for (const syncRev of revisions?.[id] || []) {
          if (!syncRev) continue;
          changes += ctx.db.prepare("UPDATE trx_sync_deleted SET synced_at = ? WHERE id = ? AND synced_at IS NULL AND json_extract(data, '$.syncRev') = ?")
            .run(stamp, id, syncRev).changes;
        }
        return changes;
      };
      let updated = 0;
      ctx.db.transaction((list) => { for (const id of new Set(list.map(String))) { if (!changedSinceSent(id)) updated += stmt.run(stamp, id).changes; updated += markDeletes(id); } })(ids);
      return { ok: true, updated };
    } catch (err) { console.error("[markTransactionsSynced] Error:", err.message); return { ok: false, error: err.message, updated: 0 }; }
  }

  function register(ipcMain) {
    ipcMain.handle("trx-load", () => {
      // SELECT + JSON.parse SELURUH transaksi: jangan dipanggil di jalur startup
      // (renderer memakai trx-load-filtered). Dipertahankan untuk mode browser /
      // pemulihan manual dan terdaftar di ctx.db.test.cjs.
      if (!ctx.db) return [];
      try { return ctx.db.prepare("SELECT id, data FROM transactions ORDER BY created_at DESC").all().map((row) => JSON.parse(row.data)); }
      catch (err) { console.error("[trx-load] Error:", err.message); return []; }
    });

    ipcMain.handle("trx-load-filtered", (_e, { fFrom, fTo, shiftId, page = 0, pageSize = 100, sort = "desc" }) => {
      if (!ctx.db) return { transactions: [], total: 0, page, pageSize };
      try {
        const { where, params } = filter(fFrom, fTo, shiftId);
        const { total } = ctx.db.prepare(`SELECT COUNT(*) as total FROM transactions ${where}`).get(...params);
        const order = sort === "asc" ? "ASC" : "DESC";
        const rows = ctx.db.prepare(`SELECT id, data, created_at FROM transactions ${where} ORDER BY created_at ${order} LIMIT ? OFFSET ?`).all(...params, pageSize, page * pageSize);
        return { transactions: rows.map((row) => JSON.parse(row.data)), total, page, pageSize };
      } catch (err) { console.error("[trx-load-filtered] Error:", err.message); return { transactions: [], total: 0, page, pageSize }; }
    });

    // Filter tanggal memakai RENTANG UTC hasil ctx.localDayRangeUtc: created_at
    // disimpan UTC, batasnya 00:00 lokal s/d 00:00 lokal hari berikutnya
    // (eksklusif). Jadi transaksi 00:00–06:59 WIB tidak lagi "mundur" sehari
    // dan kondisi ini masih bisa memakai index idx_trx_created.
    function filter(fFrom, fTo, shiftId) {
      const conditions = []; const params = [];
      const { from, to } = ctx.localDayRangeUtc(fFrom, fTo);
      // Tanggal berasal dari <input type="date"> (YYYY-MM-DD). Kalau tidak
      // terbaca, jangan diam-diam menampilkan LEBIH banyak data: hasil kosong.
      if (fFrom) { conditions.push(from ? "created_at >= ?" : "0"); if (from) params.push(from); }
      if (fTo) { conditions.push(to ? "created_at < ?" : "0"); if (to) params.push(to); }
      if (shiftId) { conditions.push("json_extract(data, '$.shiftId') = ?"); params.push(shiftId); }
      return { where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "", params };
    }
    ipcMain.handle("trx-get-daily-stats", (_e, { fFrom, fTo, shiftId }) => {
      if (!ctx.db) return [];
      try { const { where, params } = filter(fFrom, fTo, shiftId); return ctx.db.prepare(`SELECT date(created_at, 'localtime') as date, COUNT(*) as count, SUM(json_extract(data, '$.total')) as total, SUM(json_extract(data, '$.pax')) as pax, SUM(json_extract(data, '$.subtotal')) as subtotal FROM transactions ${where} GROUP BY date(created_at, 'localtime') ORDER BY date(created_at, 'localtime') DESC`).all(...params); }
      catch (err) { console.error("[trx-get-daily-stats] Error:", err.message); return []; }
    });
    ipcMain.handle("trx-get-shift-ids", () => {
      if (!ctx.db) return [];
      try { return ctx.db.prepare("SELECT DISTINCT json_extract(data, '$.shiftId') as shiftId FROM transactions WHERE json_extract(data, '$.shiftId') IS NOT NULL ORDER BY shiftId DESC").all().map((row) => row.shiftId).filter(Boolean); }
      catch (err) { console.error("[trx-get-shift-ids] Error:", err.message); return []; }
    });

    // Total belanja kumulatif per pelanggan (untuk loyalty tier basis "lifetime").
    // Dihitung dari `total` transaksi yang punya customerId. Transaksi void
    // (voided/void) tetap disertakan apa adanya — healing void dilakukan di
    // renderer (healVoidedTrx) dan tidak memengaruhi agregat ini secara material.
    ipcMain.handle("customer-totals", () => {
      if (!ctx.db) return [];
      try {
        return ctx.db.prepare(
          `SELECT json_extract(data, '$.customerId') as customerId,
                  SUM(json_extract(data, '$.total')) as total
           FROM transactions
           WHERE json_extract(data, '$.customerId') IS NOT NULL
           GROUP BY json_extract(data, '$.customerId')`
        ).all().filter((row) => row.customerId);
      } catch (err) { console.error("[customer-totals] Error:", err.message); return []; }
    });

    ipcMain.handle("trx-save", (_e, trx) => {
      if (!ctx.db) { const list = ctx.rJSON(ctx.files.trx) || []; list.unshift(trx); ctx.atomicWrite(ctx.files.trx, list); ctx.trashDrop(trx.id); return { ok: true }; }
      try { insertTransaction(trx); ctx.trashDrop(trx.id); return { ok: true }; }
      catch (err) { console.error("[trx-save] Error:", err.message); return { ok: false, error: err.message }; }
    });

    // ── Cloud sync bookkeeping (PLAN-WEBSYNC) ────────────────────────────────
    // Transaksi dianggap "belum terkirim" selama synced_at IS NULL.
    ipcMain.handle("trx-count-unsynced", () => {
      if (!ctx.db) return 0;
      try { return unsyncedCount(); }
      catch (err) { console.error("[trx-count-unsynced] Error:", err.message); return 0; }
    });

    // Ambil batch transaksi yang belum disinkronkan sebagai payload ringan:
    // { id, occurredAt, payload }. Non-void DAN void tetap dikirim (web-app
    // perlu tahu koreksi/void), jadi tidak ada filter status di sini.
    ipcMain.handle("trx-list-unsynced", (_e, { limit = 2000 } = {}) => listUnsyncedTransactions(limit));

    // Tandai transaksi sudah terkirim. `syncedAt` = ISO timestamp dari renderer
    // (atau sekarang). Hanya baris dengan synced_at NULL yang disentuh supaya
    // retry tidak menimpa waktu sync sebelumnya.
    ipcMain.handle("trx-mark-synced", (_e, { ids = [], syncedAt } = {}) => markTransactionsSynced(ids, syncedAt));
    ipcMain.handle("trx-delete", (_e, id, { restoreStock = false } = {}) => {
      // Langkah 2b: opsi mengembalikan stok saat transaksi dihapus. Transaksi
      // void SELALU dilewati (stoknya sudah kembali saat void, Langkah 1).
      // `applied` = peta {id: stok_akhir} untuk undo (dinegasikan oleh renderer).
      if (!ctx.db) {
        const all = ctx.rJSON(ctx.files.trx) || [];
        const trx = all.find((item) => String(item.id) === String(id)) || null;
        ctx.atomicWrite(ctx.files.trx, all.filter((item) => String(item.id) !== String(id)));
        let applied = {};
        if (restoreStock && trx && !isTrxVoided(trx)) {
          const { menu } = ctx.restoreStockFromTrx(trx);
          if (menu && menu.length) ctx.atomicWrite(ctx.files.menu, menu);
          applied = stockDeltasFromTrx(trx, 1);
        }
        ctx.trashPut(trx, { stockRestored: restoreStock && !!trx && !isTrxVoided(trx) });
        return { ok: true, trx, applied };
      }
      try {
        const row = ctx.db.prepare("SELECT data FROM transactions WHERE id = ?").get(id);
        const trx = row ? JSON.parse(row.data) : null;
        let applied = {};
        const run = ctx.db.transaction(() => {
          queueCloudDelete(id);
          ctx.db.prepare("DELETE FROM transactions WHERE id = ?").run(id);
          if (restoreStock && trx && !isTrxVoided(trx)) {
            applied = ctx.applyStockDelta(stockDeltasFromTrx(trx, 1), { type: "trx-delete", ref: id });
          }
          ctx.trashPut(trx, { stockRestored: restoreStock && !!trx && !isTrxVoided(trx) });
        });
        run();
        return { ok: true, trx, applied };
      } catch (err) { console.error("[trx-delete] Error:", err.message); return { ok: false, error: err.message }; }
    });
    ipcMain.handle("trx-void", (_e, id, { reason, actor, note, approvedBy } = {}) => {
      const approver = approvedBy || null;
      const patch = { status: "voided", voidedAt: new Date().toISOString(), voidedBy: actor || null, voidReason: reason || null, voidNote: note || "", ...(approver ? { void: { approvedBy: approver } } : {}) };
      if (!ctx.db) {
        const all = ctx.rJSON(ctx.files.trx) || [];
        const found = all.find((t) => String(t.id) === String(id));
        if (!found) return { ok: false, error: "Transaksi tidak ditemukan" };
        // Cegah restore stok ganda: void dua kali hanya menandai sekali.
        if (found.status === "voided" || found.voided === true) {
          return { ok: false, error: "Transaksi sudah void" };
        }
        const { menu } = ctx.restoreStockFromTrx(found);
        if (menu && menu.length) ctx.atomicWrite(ctx.files.menu, menu);
        const updated = all.map(t => String(t.id) === String(id) ? { ...t, ...patch } : t);
        ctx.atomicWrite(ctx.files.trx, updated);
        return { ok: true, menu, items: Array.isArray(found.items) ? found.items : [], sourceRef: found.kdsSourceRef || found.id, kdsTicketSent: found.kdsTicketSent === true };
      }
      try {
        const row = ctx.db.prepare("SELECT data FROM transactions WHERE id = ?").get(id);
        if (!row) return { ok: false, error: "Transaksi tidak ditemukan" };
        const current = JSON.parse(row.data);
        if (current.status === "voided" || current.voided === true) {
          return { ok: false, error: "Transaksi sudah void" };
        }
        const merged = { ...current, ...patch, ...(approver ? { void: { ...(current.void && typeof current.void === "object" ? current.void : {}), approvedBy: approver } } : {}) };
        let menu = null;
        const run = ctx.db.transaction(() => {
          updateAndRequeue(id, merged);
          // Void mengembalikan stok (Langkah 1) — lewat satu pintu ctx.applyStockDelta.
          ctx.applyStockDelta(stockDeltasFromTrx(current, 1), { type: "void", ref: id });
        });
        run();
        menu = ctx.loadMenuList();
        ctx.atomicWrite(ctx.files.menu, menu); // cermin untuk backup lama & fallback
        return { ok: true, menu, items: Array.isArray(current.items) ? current.items : [], sourceRef: current.kdsSourceRef || current.id, kdsTicketSent: current.kdsTicketSent === true };
      } catch (err) {
        console.error("[trx-void] Error:", err.message);
        return { ok: false, error: err.message };
      }
    });
    // Ubah Kode & Kategori (Normal <-> kode). Angka dihitung renderer
    // (src/utilities/trxKode.js); di sini hanya field yang dikenal yang ditulis.
    // Stok tidak berubah: barangnya tetap keluar, hanya statusnya yang pindah.
    const KODE_FIELDS = ["type", "nonSales", "salesSnapshot", "pajak", "service", "discount", "total", "taxSnapshot", "discounts", "payments", "metodeBayar", "metodeBayarLabel", "bayar", "kembalian", "isFree"];
    ipcMain.handle("trx-set-kode", (_e, id, { patch, actor } = {}) => {
      if (!ctx.isAdminSession()) return { ok: false, error: "Hanya admin yang dapat mengubah Kode & Kategori" };
      if (!ctx.db) return { ok: false, error: "Database tidak tersedia" };
      if (!patch || !["SALES", "NON_SALES"].includes(patch.type)) return { ok: false, error: "Data Kode & Kategori tidak valid" };
      try {
        const row = ctx.db.prepare("SELECT data FROM transactions WHERE id = ?").get(id);
        if (!row) return { ok: false, error: "Transaksi tidak ditemukan" };
        const current = JSON.parse(row.data);
        if (isTrxVoided(current)) return { ok: false, error: "Transaksi sudah void" };
        const merged = { ...current };
        for (const key of KODE_FIELDS) {
          if (!(key in patch)) continue;
          if (patch[key] === null) delete merged[key]; else merged[key] = patch[key];
        }
        const kodeOf = (t) => (t.type === "NON_SALES" ? t.nonSales?.kode || "LNY" : "NORMAL");
        let saved = merged;
        ctx.db.transaction(() => {
          saved = updateAndRequeue(id, merged);
          ctx.db.prepare("INSERT INTO activity_log (ts, actor, action, detail) VALUES (?, ?, ?, ?)")
            .run(new Date().toISOString(), String(actor || "admin").slice(0, 100), "trx_kode_edit",
              JSON.stringify({ trxId: String(id), shiftId: current.shiftId || null, shiftNum: current.shiftNum || null, from: kodeOf(current), to: kodeOf(merged), totalFrom: Number(current.total) || 0, totalTo: Number(merged.total) || 0 }));
        })();
        return { ok: true, trx: saved };
      } catch (err) {
        console.error("[trx-set-kode] Error:", err.message);
        return { ok: false, error: err.message };
      }
    });
    ipcMain.handle("trx-settle", (_e, id, actor) => {
  const patch = { settled: true, settledAt: new Date().toISOString(), settledBy: actor != null ? actor : null };
  if (!ctx.db) {
    const all = ctx.rJSON(ctx.files.trx) || [];
    const found = all.find((t) => String(t.id) === String(id));
    if (!found) return { ok: false, error: "Transaksi tidak ditemukan" };
    if (found.status === "voided" || found.voided === true) return { ok: false, error: "Transaksi sudah void" };
    const updated = all.map((t) => String(t.id) === String(id) ? Object.assign({}, t, patch, { bayar: Number(t.total || 0) }) : t);
    ctx.atomicWrite(ctx.files.trx, updated);
    return { ok: true };
  }
  try {
    const row = ctx.db.prepare("SELECT data FROM transactions WHERE id = ?").get(id);
    if (!row) return { ok: false, error: "Transaksi tidak ditemukan" };
    const current = JSON.parse(row.data);
    if (current.status === "voided" || current.voided === true) return { ok: false, error: "Transaksi sudah void" };
    const merged = Object.assign({}, current, patch, { bayar: Number(current.total || 0) });
    ctx.db.transaction(() => { updateAndRequeue(id, merged); })();
    return { ok: true };
  } catch (err) {
    console.error("[trx-settle] Error:", err.message);
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("trx-restore", (_e, list) => {
      if (!ctx.db) { ctx.atomicWrite(ctx.files.trx, list); (list || []).forEach((item) => ctx.trashDrop(item?.id)); return { ok: true }; }
      try {
        // ctx.trashDrop per item ikut di transaksi yang sama dengan replace penuh.
        ctx.replaceAll("transactions", list, (item) => { insertTransaction(item); ctx.trashDrop(item.id); });
        return { ok: true };
      }
      catch (err) { console.error("[trx-restore] Error:", err.message); return { ok: false, error: err.message }; }
    });

    ipcMain.handle("trx-clear", (_e, { restoreStock = false } = {}) => {
      // Snapshot SELURUH transaksi ke file dulu, supaya undo "Hapus Semua" tidak
      // bergantung pada satu halaman riwayat di renderer. File juga jadi jaring
      // pengaman setelah jendela undo 9 detik lewat.
      let backupFile = null;
      let all = [];
      try {
        ctx.ensureDir();
        all = ctx.db
          ? ctx.db.prepare("SELECT id, data FROM transactions ORDER BY created_at DESC").all().map((row) => JSON.parse(row.data))
          : (ctx.rJSON(ctx.files.trx) || []);
        if (all.length) {
          if (!fs.existsSync(ctx.files.jsonBackups)) fs.mkdirSync(ctx.files.jsonBackups, { recursive: true });
          const stamp = new Date().toISOString().replace(/[:.]/g, "-");
          backupFile = `${ctx.files.jsonBackups}/trx-cleared-${stamp}.json`;
          ctx.atomicWrite(backupFile, all);
        }
      } catch (err) { console.error("[trx-clear] Snapshot error:", err.message); }
      // Agregasi stok untuk SEMUA transaksi non-void (bukan cuma satu halaman
      // history), lalu kembalikan lewat satu pintu ctx.applyStockDelta.
      const aggregateDeltas = () => {
        const total = {};
        for (const t of all) {
          if (!t || isTrxVoided(t)) continue;
          for (const [id, qty] of Object.entries(stockDeltasFromTrx(t, 1))) {
            total[id] = (total[id] || 0) + qty;
          }
        }
        return total;
      };
      if (!ctx.db) {
        let applied = {};
        if (restoreStock) {
          const deltas = aggregateDeltas();
          const menu = ctx.rJSON(ctx.files.menu) || [];
          const byId = new Map(menu.map((m) => [String(m.id), { ...m }]));
          applied = {};
          for (const [id, qty] of Object.entries(deltas)) {
            const m = byId.get(String(id));
            if (!m) continue;
            if (m.stok === null || m.stok === undefined) continue;
            m.stok = Math.max(0, Number(m.stok) + qty);
            applied[id] = m.stok;
          }
          if (menu.length) ctx.atomicWrite(ctx.files.menu, [...byId.values()]);
        }
        ctx.atomicWrite(ctx.files.trx, []);
        for (const t of all) ctx.trashPut(t, { stockRestored: restoreStock && !isTrxVoided(t) });
        return { ok: true, backupFile, applied, cleared: all };
      }
      try {
        let applied = {};
        const run = ctx.db.transaction(() => {
          if (restoreStock) applied = ctx.applyStockDelta(aggregateDeltas(), { type: "trx-clear" });
          ctx.db.exec("DELETE FROM transactions");
          for (const t of all) ctx.trashPut(t, { stockRestored: restoreStock && !isTrxVoided(t) });
        });
        run();
        // `cleared` dipakai renderer untuk memulihkan stok bahan baku (bahan
        // baku ada di renderer, bukan di main process).
        return { ok: true, backupFile, applied, cleared: all };
      }
      catch (err) { console.error("[trx-clear] Error:", err.message); return { ok: false, error: err.message }; }
    });
    // Langkah 2b: preview baca-saja untuk teks konfirmasi ("+N unit dari M
    // transaksi"). `skipped` = jumlah transaksi yang dilewati (void).
    ipcMain.handle("trx-restore-preview", (_e, { id, all: allFlag } = {}) => {
      try {
        const list = ctx.db
          ? ctx.db.prepare("SELECT id, data FROM transactions ORDER BY created_at DESC").all().map((row) => JSON.parse(row.data))
          : (ctx.rJSON(ctx.files.trx) || []);
        const pool = allFlag ? list : list.filter((t) => String(t.id) === String(id));
        let trxCount = 0, totalQty = 0, skipped = 0;
        for (const t of pool) {
          if (!t || isTrxVoided(t)) { skipped += 1; continue; }
          const deltas = stockDeltasFromTrx(t, 1);
          const qty = Object.values(deltas).reduce((s, n) => s + Math.abs(n), 0);
          if (qty === 0) { skipped += 1; continue; }
          trxCount += 1;
          totalQty += qty;
        }
        return { ok: true, trxCount, totalQty, skipped };
      } catch (err) {
        console.error("[trx-restore-preview] Error:", err.message);
        return { ok: false, error: err.message, trxCount: 0, totalQty: 0, skipped: 0 };
      }
    });
    ipcMain.handle("trx-restore-cleared", (_e, backupFile) => {
      // Hanya boleh membaca file di dalam jsonBackups (cegah path traversal).
      try {
        if (!backupFile) return { ok: false, error: "File backup tidak diberikan" };
        const base = path.resolve(ctx.files.jsonBackups);
        const target = path.resolve(String(backupFile));
        if (target !== base && !target.startsWith(base + path.sep)) return { ok: false, error: "File di luar folder backup" };
        if (!fs.existsSync(target)) return { ok: false, error: "File backup tidak ditemukan" };
        const list = ctx.rJSON(target);
        if (!Array.isArray(list)) return { ok: false, error: "Isi backup tidak valid" };
        if (!ctx.db) {
          const all = ctx.rJSON(ctx.files.trx) || [];
          const seen = new Set(all.map((t) => String(t.id)));
          const merged = [...all, ...list.filter((t) => t && !seen.has(String(t.id)))];
          ctx.atomicWrite(ctx.files.trx, merged);
          list.forEach((t) => { if (t) ctx.trashDrop(t.id); });
          return { ok: true, restored: merged.length - all.length };
        }
        const info = ctx.db.transaction((items) => {
          let n = 0;
          items.forEach((item) => { if (item) { const c = insertTransaction(item, { ignoreExisting: true }).changes; n += c; if (c) ctx.trashDrop(item.id); } });
          return n;
        })(list);
        return { ok: true, restored: info };
      } catch (err) {
        console.error("[trx-restore-cleared] Error:", err.message);
        return { ok: false, error: err.message };
      }
    });


    ipcMain.handle("process-payment", async (_e, { trx: paidTrx, updatedMenu, activeBillId }) => {
      try {
        // bahan-logic.js sengaja ESM (dipakai juga renderer), jadi dimuat lewat
        // dynamic import dan di-cache. Di-await SEBELUM transaksi supaya badan
        // ctx.db.transaction tetap sinkron (syarat better-sqlite3).
        const logic = await ctx.bahanLogic();
        const trx = { ...paidTrx, items: ctx.simpanBahanTerpakai(logic, paidTrx?.items) };
        // Jenis shift TANPA TRANSAKSI: satu pintu penolakan untuk semua jalur bayar.
        if (trx?.shiftId && (ctx.loadShifts?.() || []).find((s) => s?.id === trx.shiftId)?.jenis === "TANPA_TRANSAKSI") {
          return { ok: false, error: "Jenis shift TANPA TRANSAKSI tidak menerima pembayaran" };
        }
        if (!ctx.db) {
          const allTrx = ctx.rJSON(ctx.files.trx) || [];
          const savedTrx = allocateTrxId(trx, allTrx.map((item) => item?.id));
          allTrx.unshift(savedTrx); ctx.atomicWrite(ctx.files.trx, allTrx);
          if (updatedMenu) ctx.atomicWrite(ctx.files.menu, updatedMenu);
          if (activeBillId) ctx.atomicWrite(ctx.files.bills, (ctx.rJSON(ctx.files.bills) || []).filter((bill) => String(bill.id) !== String(activeBillId)));
          // Tanpa SQLite tidak ada transaksi atomik; tetap potong stok bahan di
          // JSON supaya fitur bahan baku tidak diam-diam berhenti bekerja.
          const ingredients = activeBillId
            ? ctx.rJSON(ctx.files.bahanBaku) || []
            : applyIngredientDeltaJson(ctx.saleIngredientDeltas(logic, savedTrx.items), logic.applyBahanDelta);
          return { ok: true, stock: {}, trx: savedTrx, ingredients };
        }
        // INSERT transaksi + potong stok dalam SATU transaksi SQLite. Kalau
        // bayar dari open bill, stok sudah dipotong saat bill dibuat -> skip.
        let stock = {};
        let savedTrx = trx;
        const run = ctx.db.transaction(() => {
          const match = /^TRX-(\d{6})\d+$/.exec(String(trx?.id || ""));
          if (match) {
            const prefix = `TRX-${match[1]}`;
            const ids = ctx.db.prepare("SELECT id FROM transactions WHERE id LIKE ?").all(`${prefix}%`).map((row) => row.id);
            savedTrx = allocateTrxId(trx, ids);
          }
          ctx.walAppend(savedTrx);
          insertTransaction(savedTrx);
          if (!activeBillId) {
            stock = ctx.applyStockDelta(stockDeltasFromTrx(savedTrx, -1), { type: "sale", ref: savedTrx?.id });
            // Bahan baku dipotong di transaksi yang SAMA: kalau INSERT gagal,
            // stok bahan ikut ter-rollback (dulu renderer memotongnya terpisah
            // dari transaksi, jadi bisa drift). Aturan open bill sama seperti
            // stok produk: stok bill sudah dipotong saat bill dibuat, jadi
            // jangan potong lagi. Fitur mati -> tidak ada perubahan stok.
            ctx.applyIngredientDelta(ctx.saleIngredientDeltas(logic, savedTrx.items), { type: "sale", ref: savedTrx?.id });
          }
        });
        run();
        if (activeBillId) ctx.atomicWrite(ctx.files.bills, (ctx.rJSON(ctx.files.bills) || []).filter((bill) => String(bill.id) !== String(activeBillId)));
        ctx.walClear();
        return { ok: true, stock, trx: savedTrx, ingredients: ctx.ingredientsEnabled() ? ctx.loadBahanList() : undefined };
      } catch (err) { console.error("[process-payment] Error:", err.message); return { ok: false, error: err.message }; }
    });

  }

  return { insertTransaction, migrateJSONToSQLite, isTrxVoided, stockDeltasFromTrx, allocateTrxId, freeTrxId, loadTrx, countUnsyncedTransactions, listUnsyncedTransactions, markTransactionsSynced, register };
}

module.exports = { create };
