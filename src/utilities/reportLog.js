import { api } from "./utils.js";

const baseName = (path) => String(path || "").split(/[\\/]/).pop();

// logReportExport — catat satu penarikan laporan ke activity_log. Panggil HANYA
// setelah ekspor/cetak sukses. Tidak pernah melempar: gagal mencatat tidak boleh
// menggagalkan unduhan.
//   entry: { report, format: "csv"|"pdf"|"print", filename, filePath, shiftId,
//            shiftLabel, from, to, count, action }
// `filePath` (hasil dialog simpan) menang atas `filename` karena user bisa
// mengganti nama file di dialog.
async function logReportExport(user, { action = "report_export", filePath, filename, ...detail }) {
  try {
    const res = await api.appendActivityLog({
      actor: user?.username || user?.name || "Kasir",
      action,
      detail: { ...detail, filename: baseName(filePath) || filename || null },
    });
    if (!res?.ok) console.error("[logReportExport]", res?.error);
  } catch (err) {
    console.error("[logReportExport]", err?.message || err);
  }
}

export { logReportExport };
