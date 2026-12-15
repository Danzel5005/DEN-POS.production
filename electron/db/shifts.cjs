// Domain module — dipindah apa adanya dari electron/db.cjs (Fase 8).
// Dependensi bersama masuk lewat `ctx` yang dirakit ./index.cjs.

function create(ctx) {
  // Padanan untuk shifts: created_at dari shift.startTime (ISO UTC di useAuth).
  function insertShift(shift, { ignoreExisting = false } = {}) {
    const createdAt = ctx.toSqlUtc(shift?.startTime) ?? ctx.toSqlUtc(new Date());
    const verb = ignoreExisting ? "INSERT OR IGNORE" : "INSERT";
    return ctx.db.prepare(`${verb} INTO shifts (id, data, created_at) VALUES (?, ?, ?)`)
      .run(shift?.id || null, JSON.stringify(shift), createdAt);
  }

  function loadShifts() {
    if (!ctx.db) return null;
    try { return ctx.db.prepare("SELECT id, data FROM shifts ORDER BY created_at DESC").all().map((row) => JSON.parse(row.data)); }
    catch (err) { console.error("[loadShifts] Error:", err.message); return null; }
  }

  function register(ipcMain) {
    ipcMain.handle("shifts-load", () => {
      if (!ctx.db) return [];
      try { return ctx.db.prepare("SELECT id, data FROM shifts ORDER BY created_at DESC").all().map((row) => JSON.parse(row.data)); }
      catch (err) { console.error("[shifts-load] Error:", err.message); return []; }
    });
    ipcMain.handle("shifts-save", (_e, list) => {
      if (!ctx.db) { ctx.atomicWrite(ctx.files.shifts, list); return { ok: true }; }
      // ponytail: tulis ulang SEMUA shift O(n) tiap buka shift; aman untuk
      // ribuan shift. Upgrade path = upsert per shift (hanya id yang baru).
      try { ctx.replaceAll("shifts", list, (item) => insertShift(item)); return { ok: true }; }
      catch (err) { console.error("[shifts-save] Error:", err.message); return { ok: false, error: err.message }; }
    });

  }

  return { insertShift, loadShifts, register };
}

module.exports = { create };
