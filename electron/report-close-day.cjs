// IPC handler report-close-day:get(shiftId) — memuat SEMUA transaksi shift
// lewat query khusus (bukan state paginasi) lalu memanggil buildReportData.

const { buildReportData, buildCombinedReportData } = require("./reportBuilder.cjs");

function createReportCloseDayService({ ipcMain, getDB, rJSON, files }) {
  function loadShift(shiftId) {
    const db = typeof getDB === "function" ? getDB() : null;
    if (db) {
      try {
        const row = db.prepare("SELECT data FROM shifts WHERE id = ?").get(shiftId);
        return row ? JSON.parse(row.data) : null;
      } catch (err) {
        console.error("[report-close-day] load shift error:", err.message);
      }
    }
    const list = (rJSON && rJSON(files?.shifts)) || [];
    return list.find((s) => String(s?.id) === String(shiftId)) || null;
  }

  function loadShiftTransactions(shiftId) {
    const db = typeof getDB === "function" ? getDB() : null;
    if (db) {
      try {
        return db.prepare("SELECT data FROM transactions WHERE json_extract(data, '$.shiftId') = ? ORDER BY created_at ASC")
          .all(shiftId).map((row) => JSON.parse(row.data));
      } catch (err) {
        console.error("[report-close-day] load trx error:", err.message);
        return [];
      }
    }
    const list = (rJSON && rJSON(files?.trx)) || [];
    return list.filter((t) => String(t?.shiftId) === String(shiftId));
  }

  // Laporan gabungan "Semua Shift": urutan id dari renderer (terlama dulu).
  function getCombinedReport(shiftIds) {
    const shifts = shiftIds.map((id) => loadShift(String(id))).filter(Boolean);
    if (!shifts.length) return { ok: false, error: "Tidak ada shift pada rentang ini" };
    // ponytail: satu query per shift; cukup untuk ratusan shift. Upgrade path =
    // satu query semua transaksi lalu saring per id.
    const transactions = shifts.flatMap((shift) => loadShiftTransactions(shift.id));
    const settings = (rJSON && rJSON(files?.settings)) || {};
    const cats = (rJSON && rJSON(files?.cats)) || [];
    return { ok: true, data: buildCombinedReportData({ shifts, transactions, cats }, settings) };
  }

  function getReport(shiftId) {
    if (Array.isArray(shiftId)) return getCombinedReport(shiftId);
    if (typeof shiftId !== "string" || !shiftId.trim()) return { ok: false, error: "shiftId tidak valid" };
    const id = shiftId.trim();
    const shift = loadShift(id);
    if (!shift) return { ok: false, error: "Shift tidak ditemukan" };
    const transactions = loadShiftTransactions(id);
    const settings = (rJSON && rJSON(files?.settings)) || {};
    const cats = (rJSON && rJSON(files?.cats)) || [];
    return { ok: true, data: buildReportData({ shift, transactions, cats }, settings) };
  }

  function register(ipc) {
    ipc.handle("report-close-day:get", (_e, shiftId) => getReport(shiftId));
  }

  if (ipcMain) register(ipcMain);
  return { getReport, getCombinedReport, register };
}

module.exports = { createReportCloseDayService };
