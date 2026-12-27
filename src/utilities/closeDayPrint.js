// closeDayPrint.js — alur cetak Laporan Tutup Hari (POS) yang dipakai
// ViewLaporan dan tombol "Tutup & Cetak" di CloseShiftModal.
// Renderer ESC/POS & HTML tetap di main (electron/close-day-renderer.cjs).

import { api } from "./utils.js";
import { getPrinterSelectionStatus } from "./printer.js";

async function fetchCloseDayReport(shiftId, { bump = true } = {}) {
  const res = await api.reportCloseDay(shiftId);
  if (!res?.ok || !res.data) throw new Error(res?.error || "Gagal memuat laporan tutup hari");
  const data = res.data;
  if (Array.isArray(shiftId)) return data; // Semua Shift: tanpa nomor cetakan
  if (bump) {
    // Cetakan ke-N: naikkan counter atomik SEBELUM render. Cetak gagal setelah
    // ini tetap menaikkan nomor (counter sudah terpakai) — sesuai kontrak.
    const counter = await api.nextCloseDayPrintNo(shiftId);
    if (!counter?.ok) throw new Error(counter?.error || "Gagal menaikkan nomor cetakan");
    data.footer = { ...(data.footer || {}), printNo: counter.printNo };
  } else {
    data.footer = { ...(data.footer || {}), printNo: Math.max(1, Number(data.footer?.printNo) || 1) };
  }
  return data;
}

async function renderCloseDayHtml(reportData, paperWidthMm) {
  const res = await api.renderCloseDayHtml({ reportData, paperWidthMm });
  if (!res?.ok) throw new Error(res?.error || "Gagal menyiapkan laporan");
  return res.html;
}

async function exportCloseDayPdf(reportData, { shiftLabel = "laporan", paperWidthMm = 80 } = {}) {
  const html = await renderCloseDayHtml(reportData, paperWidthMm);
  const safeShift = String(shiftLabel || "laporan").replace(/[^a-zA-Z0-9]+/g, "-");
  const res = await api.exportReportPdf({ html, defaultName: `Laporan-Tutup-Hari-${safeShift}.pdf`, paperWidthMm, paperFormat: "receipt" });
  if (res?.ok) return { ok: true, message: "Laporan PDF disimpan", filePath: res.filePath };
  if (res?.error === "Dibatalkan") return { ok: false, cancelled: true };
  return { ok: false, error: res?.error || "Gagal menyimpan PDF" };
}

// printCloseDay — pilih jalur sesuai tipe printer: thermal (ESC/POS), PDF,
// atau printer sistem (HTML). Mengembalikan { ok, error? }.
async function printCloseDay({ shiftId, shiftLabel, printerName, paperWidthMm = 80, printHTML, toast_, bump = true }) {
  if (!printerName) {
    toast_?.("Pilih printer di Pengaturan > Perangkat", "err");
    return { ok: false, error: "Printer belum dipilih" };
  }
  const selection = getPrinterSelectionStatus(printerName);
  const reportData = await fetchCloseDayReport(shiftId, { bump });
  if (selection.isThermal) {
    const result = await api.printCloseDayEscPos({ reportData, printerName, paperWidthMm });
    if (result?.ok) toast_?.("Laporan berhasil dicetak", "ok");
    else toast_?.(result?.error || "Gagal mencetak laporan", "err");
    return result || { ok: false };
  }
  if (selection.isPdf) {
    const res = await exportCloseDayPdf(reportData, { shiftLabel, paperWidthMm });
    if (res.ok) toast_?.(res.message, "ok");
    else if (!res.cancelled) toast_?.(res.error, "err");
    return res;
  }
  const html = await renderCloseDayHtml(reportData, paperWidthMm);
  if (typeof printHTML !== "function") {
    toast_?.("Gagal mencetak laporan", "err");
    return { ok: false, error: "printHTML tidak tersedia" };
  }
  return (await printHTML(html, "Laporan berhasil dicetak")) || { ok: true };
}

export { fetchCloseDayReport, renderCloseDayHtml, exportCloseDayPdf, printCloseDay };
