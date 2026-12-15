// Domain module — dipindah apa adanya dari electron/db.cjs (Fase 8).
// Dependensi bersama masuk lewat `ctx` yang dirakit ./index.cjs.

function create(ctx) {
  function loadActivityLog() {
    if (!ctx.db) return null;
    try {
      return ctx.db.prepare("SELECT id, ts, actor, action, detail FROM activity_log ORDER BY ts ASC, id ASC").all()
        .map((row) => ({ ...row, detail: JSON.parse(row.detail) }));
    } catch (err) { console.error("[loadActivityLog] Error:", err.message); return null; }
  }
  function restoreActivityLog(entries) {
    if (!ctx.db) throw new Error("Database tidak tersedia");
    if (!Array.isArray(entries)) throw new Error("Data log aktivitas backup tidak valid");
    const actions = new Set(["sales_report_export", "cash_drawer_manual_open"]);
    const rows = entries.map((entry) => {
      if (!entry || typeof entry.ts !== "string" || typeof entry.actor !== "string" ||
          !actions.has(entry.action)) throw new Error("Data log aktivitas backup tidak valid");
      const detail = typeof entry.detail === "string" ? JSON.parse(entry.detail) : entry.detail;
      if (!detail || typeof detail !== "object" || Array.isArray(detail)) throw new Error("Detail log aktivitas backup tidak valid");
      return [entry.ts, entry.actor, entry.action, JSON.stringify(detail)];
    });
    const insert = ctx.db.prepare("INSERT INTO activity_log (ts, actor, action, detail) VALUES (?, ?, ?, ?)");
    ctx.db.transaction((items) => { for (const row of items) insert.run(...row); })(rows);
    return rows.length;
  }

  function register(ipcMain) {
    ipcMain.handle("activity-log-append", (_e, entry) => {
      if (!ctx.db) return { ok: false, error: "Database tidak tersedia" };
      const actions = new Set(["sales_report_export", "cash_drawer_manual_open"]);
      if (!entry || !actions.has(entry.action)) return { ok: false, error: "Aksi log aktivitas tidak valid" };
      const actor = typeof entry.actor === "string" ? entry.actor.trim() : "";
      if (!actor || actor.length > 100) return { ok: false, error: "Aktor log aktivitas tidak valid" };
      try {
        const detail = entry.detail && typeof entry.detail === "object" && !Array.isArray(entry.detail) ? entry.detail : {};
        const serialized = JSON.stringify(detail);
        if (serialized.length > 16000) return { ok: false, error: "Detail log aktivitas terlalu besar" };
        const result = ctx.db.prepare("INSERT INTO activity_log (ts, actor, action, detail) VALUES (?, ?, ?, ?)")
          .run(new Date().toISOString(), actor, entry.action, serialized);
        return { ok: true, id: Number(result.lastInsertRowid) };
      } catch (err) {
        console.error("[activity-log-append] Error:", err.message);
        return { ok: false, error: err.message };
      }
    });
    ipcMain.handle("activity-log-list", (_e, requestedLimit) => {
      if (!ctx.db) return { ok: false, error: "Database tidak tersedia", entries: [] };
      try {
        const limit = Number.isFinite(Number(requestedLimit))
          ? Math.max(1, Math.min(200, Math.floor(Number(requestedLimit))))
          : 200;
        const entries = ctx.db.prepare("SELECT id, ts, actor, action, detail FROM activity_log ORDER BY ts DESC, id DESC LIMIT ?").all(limit)
          .map((row) => ({ ...row, detail: JSON.parse(row.detail) }));
        return { ok: true, entries };
      } catch (err) {
        console.error("[activity-log-list] Error:", err.message);
        return { ok: false, error: err.message, entries: [] };
      }
    });

  }

  return { loadActivityLog, restoreActivityLog, register };
}

module.exports = { create };
