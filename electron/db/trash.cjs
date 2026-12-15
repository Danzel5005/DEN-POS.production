// Domain module — dipindah apa adanya dari electron/db.cjs (Fase 8).
// Dependensi bersama masuk lewat `ctx` yang dirakit ./index.cjs.
const path = require("path");

function create(ctx) {
  // ── Tempat sampah transaksi (Pengaturan → Tempat Sampah).
  // Transaksi yang dihapus disimpan TRASH_RETENTION_DAYS hari, lalu dibuang
  // otomatis. `stock_restored` mengingat apakah stok sudah dikembalikan saat
  // dihapus, supaya restore membaliknya persis (stok tidak dobel).
  const TRASH_RETENTION_DAYS = 30;
  const trashFile = () => ctx.files.trxTrash || path.join(ctx.files.dataDir, "transactions-trash.json");
  const trashExpiry = (deletedAt) => new Date(new Date(deletedAt).getTime() + TRASH_RETENTION_DAYS * 86400000).toISOString();

  function purgeTrash() {
    const cutoff = new Date(Date.now() - TRASH_RETENTION_DAYS * 86400000).toISOString();
    if (!ctx.db) {
      const rows = ctx.rJSON(trashFile()) || [];
      const kept = rows.filter((row) => String(row.deletedAt) >= cutoff);
      if (kept.length !== rows.length) ctx.atomicWrite(trashFile(), kept);
      return;
    }
    try { ctx.db.prepare("DELETE FROM trx_deleted WHERE deleted_at < ?").run(cutoff); }
    catch (err) { console.error("[trash] purge failed:", err.message); }
  }

  // Catat ke tempat sampah. Dipanggil di dalam transaksi DB yang sama dengan
  // DELETE, jadi baris tidak bisa hilang tanpa jejak.
  function trashPut(trx, meta = {}) {
    if (!trx || trx.id === undefined || trx.id === null) return;
    const deletedAt = meta.deletedAt || new Date().toISOString();
    const stockRestored = meta.stockRestored ? 1 : 0;
    if (!ctx.db) {
      const rows = ctx.rJSON(trashFile()) || [];
      if (rows.some((row) => String(row.id) === String(trx.id))) return;
      ctx.atomicWrite(trashFile(), [{ id: String(trx.id), data: trx, deletedAt, stockRestored: !!stockRestored }, ...rows]);
      return;
    }
    ctx.db.prepare("INSERT OR REPLACE INTO trx_deleted (id, data, deleted_at, stock_restored) VALUES (?, ?, ?, ?)")
      .run(String(trx.id), JSON.stringify(trx), deletedAt, stockRestored);
  }

  // Hapus satu id dari tempat sampah (dipakai saat transaksi kembali ke riwayat).
  function trashDrop(id) {
    if (!ctx.db) {
      const rows = ctx.rJSON(trashFile()) || [];
      const kept = rows.filter((row) => String(row.id) !== String(id));
      if (kept.length !== rows.length) ctx.atomicWrite(trashFile(), kept);
      return;
    }
    ctx.db.prepare("DELETE FROM trx_deleted WHERE id = ?").run(String(id));
  }

  function trashRows() {
    purgeTrash();
    if (!ctx.db) return (ctx.rJSON(trashFile()) || []).map((row) => ({ ...row, data: row.data }));
    const rows = ctx.db.prepare("SELECT id, data, deleted_at, stock_restored FROM trx_deleted ORDER BY deleted_at DESC").all();
    return rows.map((row) => {
      let data = null;
      try { data = JSON.parse(row.data); } catch { data = { id: row.id }; }
      return { id: row.id, data, deletedAt: row.deleted_at, stockRestored: !!row.stock_restored };
    });
  }

  function register(ipcMain) {
    // `trash-load` mengembalikan transaksi yang dihapus beserta sisa harinya.
    ipcMain.handle("trash-load", () => {
      try {
        return {
          ok: true,
          items: trashRows()
            .map((row) => ({ id: row.id, trx: row.data, deletedAt: row.deletedAt, expiresAt: trashExpiry(row.deletedAt), stockRestored: row.stockRestored }))
            .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt))),
        };
      } catch (err) {
        console.error("[trash-load] Error:", err.message);
        return { ok: false, error: err.message, items: [] };
      }
    });
    // `trash-restore` mengembalikan transaksi ke riwayat dan menahan stok lagi
    // bila stok sempat dikembalikan saat dihapus (supaya stok tidak dobel).
    ipcMain.handle("trash-restore", (_e, id) => {
      try {
        if (!ctx.db) {
          const rows = ctx.rJSON(trashFile()) || [];
          const row = rows.find((item) => String(item.id) === String(id));
          if (!row) return { ok: false, error: "Transaksi tidak ada di tempat sampah" };
          const all = ctx.rJSON(ctx.files.trx) || [];
          let applied = {};
          const saved = ctx.freeTrxId(row.data, (candidate) => all.some((item) => String(item?.id) === candidate));
          all.unshift(saved);
          ctx.atomicWrite(ctx.files.trx, all);
          if (row.stockRestored) {
            const { menu } = ctx.restoreStockFromTrx(saved);
            if (menu && menu.length) ctx.atomicWrite(ctx.files.menu, menu);
            applied = ctx.stockDeltasFromTrx(saved, -1);
          }
          ctx.atomicWrite(trashFile(), rows.filter((item) => String(item.id) !== String(row.id)));
          return { ok: true, trx: saved, applied, restored: true, stockRestored: !!row.stockRestored };
        }
        const trash = ctx.db.prepare("SELECT id, data, deleted_at, stock_restored FROM trx_deleted WHERE id = ?").get(String(id));
        if (!trash) return { ok: false, error: "Transaksi tidak ada di tempat sampah" };
        let applied = {};
        let saved = null;
        const run = ctx.db.transaction(() => {
          saved = ctx.freeTrxId(JSON.parse(trash.data), (candidate) => !!ctx.db.prepare("SELECT id FROM transactions WHERE id = ?").get(candidate));
          const insert = ctx.insertTransaction(saved, { ignoreExisting: true });
          if (!insert.changes) throw new Error("Gagal memulihkan transaksi: id masih bentrok");
          trashDrop(id);
          if (trash.stock_restored) {
            applied = ctx.applyStockDelta(ctx.stockDeltasFromTrx(saved, -1), { type: "trx-restore", ref: saved.id });
          }
        });
        run();
        return { ok: true, trx: saved, applied, restored: true, stockRestored: !!trash.stock_restored };
      } catch (err) {
        console.error("[trash-restore] Error:", err.message);
        return { ok: false, error: err.message };
      }
    });
    // `trash-delete` menghapus permanen satu baris (tidak bisa di-undo).
    ipcMain.handle("trash-delete", (_e, id) => {
      try {
        if (!ctx.db) {
          const rows = ctx.rJSON(trashFile()) || [];
          ctx.atomicWrite(trashFile(), rows.filter((item) => String(item.id) !== String(id)));
          return { ok: true };
        }
        ctx.db.prepare("DELETE FROM trx_deleted WHERE id = ?").run(String(id));
        return { ok: true };
      } catch (err) {
        console.error("[trash-delete] Error:", err.message);
        return { ok: false, error: err.message };
      }
    });

  }

  return { TRASH_RETENTION_DAYS, trashFile, trashExpiry, purgeTrash, trashPut, trashDrop, trashRows, register };
}

module.exports = { create };
