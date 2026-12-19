// report-print-counter.cjs — counter "Cetakan ke-N" per shift, atomik (+1).
// Disimpan di shift.printCount (JSON di tabel shifts). Transaksi SQLite
// memastikan baca+naik+tulis tidak balapan antar panggilan.

function createPrintCounterService({ ipcMain, getDB, rJSON, atomicWrite, files }) {
  function bump(shiftId) {
    if (typeof shiftId !== "string" || !shiftId.trim()) return { ok: false, error: "shiftId tidak valid" };
    const id = shiftId.trim();
    const db = typeof getDB === "function" ? getDB() : null;
    if (db) {
      try {
        const run = db.transaction(() => {
          const row = db.prepare("SELECT data FROM shifts WHERE id = ?").get(id);
          if (!row) return null;
          const shift = JSON.parse(row.data);
          const next = (Number.isFinite(Number(shift.printCount)) ? Number(shift.printCount) : 0) + 1;
          const updated = { ...shift, printCount: next };
          db.prepare("UPDATE shifts SET data = ? WHERE id = ?").run(JSON.stringify(updated), id);
          return next;
        });
        const printNo = run();
        if (printNo === null) return { ok: false, error: "Shift tidak ditemukan" };
        return { ok: true, printNo };
      } catch (err) {
        console.error("[report-close-day] bump printCount error:", err.message);
        return { ok: false, error: err.message };
      }
    }
    const list = (rJSON && rJSON(files?.shifts)) || [];
    const index = list.findIndex((s) => String(s?.id) === id);
    if (index < 0) return { ok: false, error: "Shift tidak ditemukan" };
    const current = list[index];
    const next = (Number.isFinite(Number(current.printCount)) ? Number(current.printCount) : 0) + 1;
    const updated = list.map((s, i) => (i === index ? { ...s, printCount: next } : s));
    if (atomicWrite) atomicWrite(files.shifts, updated);
    return { ok: true, printNo: next };
  }

  function register(ipc) {
    ipc.handle("report-close-day:next-print", (_e, shiftId) => bump(shiftId));
  }

  if (ipcMain) register(ipcMain);
  return { bump, register };
}

module.exports = { createPrintCounterService };
