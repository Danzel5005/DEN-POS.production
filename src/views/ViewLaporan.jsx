import { memo, useEffect, useMemo, useState } from "react";
import { csvByDay, trxRow, csvLaporan, csvPettyCashReport, csvSalesRate, csvPerMenu, csvMetodeBayar, csvStok, receiptExtraFields, trxHeaderWith } from "../utilities/csvbuild.js";
import { isFreeTrx } from "../utilities/calculations.js";
import { fmt, fmtNum } from "../utilities/receipt.js";
import { METODE_LABELS } from "../constants/payments.js";
import { G, OR, W, LT, BD, TX, MT, METODE_COLORS } from "../constants/design.js";
import { isVoided, isNonSales, api } from "../utilities/utils.js";
import { buildInsights, buildOmsetSummary } from "../utilities/insights.js";
import { buildCashFlow } from "../utilities/cashflow.js";
import { buildTagSections, latestRows } from "../utilities/reportSections.js";
import { isAdmin } from "../utilities/permissions.js";
import { logReportExport } from "../utilities/reportLog.js";
import ReportExportLog from "../components/ReportExportLog.jsx";
import CashFlowShifts from "../components/CashFlowShifts.jsx";
import { sortShiftsActiveFirst } from "../utilities/shiftState.js";
import { fetchCloseDayReport, exportCloseDayPdf, printCloseDay } from "../utilities/closeDayPrint.js";
import { hasCustomRecipe, bahanStockRows, effectiveModal } from "../utilities/resepHpp.js";
import { stokMenuResep } from "../../electron/bahan-logic.js";
import { bahanOutflow, filterTrxByDate, hasLegacyStock, menuOutflow, withLegacyOutflow } from "../utilities/stockReport.js";
import { comparePettyCashShifts, formatPettyCashDate, getExpenseTimestamp, getPettyCashSummary, getShiftDateKey } from "../utilities/pettyCash.js";
import Modal from "../components/Modal.jsx";
import ConfirmationModal from "../components/modals/ConfirmationModal.jsx";
import MoreMenu from "../components/MoreMenu.jsx";
import Select from "../components/controls/Select.jsx";
import DatePicker from "../components/controls/DatePicker.jsx";

const TAG_PREVIEW_ROWS = 5;

function TagTable({ section, rows }) {
  return (
    <div style={{overflowX:"auto"}}>
      <table style={{width:"100%",minWidth:420,borderCollapse:"collapse",fontSize:12}}>
        <thead>
          <tr>
            {["No","Kategori","Nama Item","Jumlah Terjual","Harga Satuan","Total"].map((label) => (
              <th key={label} style={{padding:"5px 6px",textAlign:["No","Jumlah Terjual","Harga Satuan","Total"].includes(label) ? "right" : "left",borderBottom:`1px solid ${BD}`,color:MT,fontWeight:700}}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.kategori}-${row.nama}-${index}`}>
              <td style={{padding:"4px 6px",textAlign:"right",color:MT}}>{index + 1}</td>
              <td style={{padding:"4px 6px"}}>{row.kategori}</td>
              <td style={{padding:"4px 6px"}}>{row.nama}</td>
              <td style={{padding:"4px 6px",textAlign:"right"}}>{fmtNum(row.qty)}</td>
              {/* Harga satuan diturunkan dari pendapatan ternet supaya
                  kolom Harga × Qty = Total (diskon sudah dialokasikan). */}
              <td style={{padding:"4px 6px",textAlign:"right"}}>{fmt(row.qty > 0 ? Math.round(row.total / row.qty) : row.hargaSatuan)}</td>
              <td style={{padding:"4px 6px",textAlign:"right",fontWeight:700}}>{fmt(row.total)}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={5} style={{padding:"5px 6px",textAlign:"right",borderTop:`1px solid ${BD}`,fontWeight:700}}>{rows.length < section.rows.length ? `Total ${section.rows.length} item` : "Total"}</td>
            <td style={{padding:"5px 6px",textAlign:"right",borderTop:`1px solid ${BD}`,fontWeight:700,color:G}}>{fmt(section.total)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function ReportModal({ title, onClose, children }) {
  return (
    <Modal label={title} onClose={onClose}
      style={{position:"fixed",inset:0,background:"rgba(17,24,39,0.45)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:500,padding:16}}>
      <div style={{width:"min(760px, 100%)",maxHeight:"100%",boxSizing:"border-box",background:W,borderRadius:12,padding:"14px 16px",display:"flex",flexDirection:"column"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,marginBottom:10}}>
          <div style={{fontSize:14,fontWeight:700,color:G}}>{title}</div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Tutup</button>
        </div>
        <div style={{overflowY:"auto",minHeight:0,padding:3}}>{children}</div>
      </div>
    </Modal>
  );
}

function AttendanceReportSection({ toast_, currentUser }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    let alive = true;
    api.deviceAttendanceExchange({ action: "attendance-log" }).then((result) => {
      if (alive && result?.ok) setRows(result.data?.rows || []);
      if (alive) setLoading(false);
    }).catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  const exportPdf = async () => {
    setExporting(true);
    const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
    const body = rows.map((row) => `<tr><td>${escapeHtml(row.attendance_shifts?.shift_num || "-")}</td><td>${escapeHtml(row.user_label)}</td><td>${escapeHtml(new Date(row.checked_in_at).toLocaleString("id-ID"))}</td><td>${escapeHtml(row.checked_out_at ? new Date(row.checked_out_at).toLocaleString("id-ID") : "Belum presensi keluar")}</td><td>${escapeHtml(row.checkout_overwritten ? "Ditutup admin DEN POS" : row.status)}</td></tr>`).join("");
    const html = `<!doctype html><meta charset="utf-8"><h1>Log Presensi</h1><p>Dicetak ${escapeHtml(new Date().toLocaleString("id-ID"))}</p><table border="1" cellspacing="0" cellpadding="6"><thead><tr><th>Shift</th><th>Pengguna</th><th>Masuk</th><th>Keluar</th><th>Status</th></tr></thead><tbody>${body}</tbody></table>`;
    try {
      const result = await api.exportReportPdf({ html, defaultName: "Log-Presensi.pdf" });
      if (result?.ok) {
        toast_?.("Log presensi PDF disimpan", "ok");
        await logReportExport(currentUser, { report: "Log Presensi", format: "pdf", filename: "Log-Presensi.pdf", filePath: result.filePath, count: rows.length });
      }
      else if (result?.error && result.error !== "Dibatalkan") toast_?.(result.error, "err");
    } catch (error) { toast_?.(error.message || "Gagal mengekspor log presensi", "err"); }
    finally { setExporting(false); }
  };
  return <section style={{ borderTop: `1px solid ${BD}`, paddingTop: 14, marginTop: 18 }}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}><div><b style={{ color: G, fontSize: 12 }}>Log Presensi</b><div style={{ color: MT, fontSize: 12 }}>{loading ? "Memuat…" : `${rows.length} catatan terbaru`}</div></div><button type="button" disabled={!rows.length || exporting} onClick={exportPdf} style={{ background: G, color: W, border: 0, borderRadius: 8, padding: "8px 12px", fontWeight: 700, cursor: rows.length ? "pointer" : "not-allowed" }}>{exporting ? "Menyiapkan…" : "Ekspor PDF"}</button></div>
    <div style={{ overflowX: "auto", background: W, border: `1px solid ${BD}` }}><table style={{ width: "100%", minWidth: 640, borderCollapse: "collapse", fontSize: 12 }}><thead><tr>{["Shift", "Pengguna", "Masuk", "Keluar", "Status"].map((label) => <th key={label} style={{ padding: 8, textAlign: "left", borderBottom: `1px solid ${BD}` }}>{label}</th>)}</tr></thead><tbody>{rows.slice(0, 100).map((item) => <tr key={item.id}><td style={{ padding: 8 }}>Shift {item.attendance_shifts?.shift_num || "-"}</td><td style={{ padding: 8 }}>{item.user_label}</td><td style={{ padding: 8 }}>{new Date(item.checked_in_at).toLocaleString("id-ID")}</td><td style={{ padding: 8 }}>{item.checked_out_at ? new Date(item.checked_out_at).toLocaleString("id-ID") : "Belum keluar"}</td><td style={{ padding: 8 }}>{item.checkout_overwritten ? "Ditutup admin" : item.status}</td></tr>)}</tbody></table>{!loading && !rows.length && <p style={{ padding: 10, color: MT, fontSize: 12 }}>Belum ada log presensi.</p>}</div>
  </section>;
}

// ViewLaporan — laporan keuangan & penjualan per shift, dengan CSV export.
function ViewLaporan({
  selectedShiftId, setSelectedShiftId,   // authH
  shifts, activeShift,                   // authH
  history,                                // historyH
  menu,                                   // menuH.menu (array)
  menuH,                                  // menuH (hook object with cats)
  doCSV, at, loadAllForReport,            // historyH
  paymentMethods,                         // settingsH
  expenseCategories = [],
  totalExpenses = 0,
  onOpenExpenseModal,
  onOpenCashModal, advancedFeatures, isAdvancedActive, receiptPaxEnabled = false, warungName, warungAddress, warungPhone, currentUser, toast_, advancedData, stokResep = {},
  printerName = "", receiptPaperWidthMm = 80, printHTML,
  categoryTags = null,
  receiptAdditionals = [],
}) {
  const selShift = shifts.find(s=>s.id===selectedShiftId) || activeShift;
  const reportShiftId = selectedShiftId === "all" ? undefined : selectedShiftId || activeShift?.id;
  // Semua transaksi non-void. Non-Sales tetap disimpan karena memotong stok.
  const [activeTrx, setActiveTrx] = useState([]);
  // Non-Sales bukan pendapatan: tidak ikut total Sales di laporan ini.
  const shiftTrx = useMemo(() => activeTrx.filter((t) => !isNonSales(t)), [activeTrx]);
  const [isReportLoading, setIsReportLoading] = useState(true);
  // Satu rentang tanggal untuk tabel Petty Cash dan semua tarikan CSV.
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");

  useEffect(() => {
    let cancelled = false;
    setIsReportLoading(true);
    loadAllForReport(reportShiftId).then((transactions) => {
      if (cancelled) return;
      // Voids are excluded from every financial total below, but counted so the
      // report can disclose how many sales were cancelled in the period.
      setActiveTrx((transactions || []).filter((t) => !isVoided(t)));
      setIsReportLoading(false);
    });
    return () => { cancelled = true; };
  }, [loadAllForReport, reportShiftId]);

  const shiftLabel = selectedShiftId==="all"
    ? "Semua Shift"
    : selShift
      ? `Shift ${selShift.shiftNum} — ${selShift.hari} ${selShift.tgl} ${selShift.bln} ${selShift.thn} · ${selShift.operator}`
      : "Pilih shift di atas";

  const paidOf=(t)=>{const total=Number(t?.total||0);const bayar=t?.bayar??t?.paid;const paid=bayar==null?total:Number(bayar);return Math.max(0,Math.min(paid,total));};
const revList=shiftTrx.reduce((s,t)=>s+Number(t?.total||0),0);
const rev=shiftTrx.reduce((s,t)=>s+paidOf(t),0);
  const totalPax = shiftTrx.reduce((sum, trx) => sum + Math.max(0, Math.floor(Number(trx?.pax) || 0)), 0);
  const spendPerPax = totalPax ? Math.floor(rev / totalPax) : 0;
  const showPaxMetrics = receiptPaxEnabled === true;
  const mod=shiftTrx.reduce((s,t)=>{t.items.forEach(i=>{s+=(i.modal||0)*i.qty;});return s;},0);
  const sub=shiftTrx.reduce((s,t)=>s+t.subtotal,0);
  const laba=revList-mod;
  // Transaksi diskon 100% tidak menambah pendapatan, tapi modal barangnya nyata.
  const freeTrxList = shiftTrx.filter(isFreeTrx);
  const freeModal = freeTrxList.reduce((sum, t) => sum + (t.items || []).reduce((inner, i) => inner + (Number(i.modal) || 0) * (Number(i.qty) || 0), 0), 0);
  const hasModal=shiftTrx.some(t=>t.items.some(i=>i.modal>0));
  const shiftsWithActive = activeShift?.id && !shifts.some((shift) => shift.id === activeShift.id)
    ? [...shifts, activeShift]
    : shifts;
  const orderedShifts = sortShiftsActiveFirst(shiftsWithActive);
  const selectedShiftList = selectedShiftId === "all"
    ? orderedShifts
    : selShift
      ? [selShift]
      : activeShift
        ? [activeShift]
        : [];
  const reportTotalExpenses = selectedShiftList.reduce((sum, shift) => sum + Number((shift?.expenses || []).reduce((inner, item) => inner + Number(item.jumlah || 0), 0)), 0) || Number(totalExpenses || 0);
  const netProfit = laba - reportTotalExpenses;
  const chronologicalShifts = [...selectedShiftList].sort(comparePettyCashShifts);
  const pettyCashReportShifts = chronologicalShifts.filter((shift) => {
    const dateKey = getShiftDateKey(shift);
    return (!reportFrom || (dateKey && dateKey >= reportFrom))
      && (!reportTo || (dateKey && dateKey <= reportTo));
  });
  const cashSummaryShift = activeShift || (
    selectedShiftId === "all"
      ? chronologicalShifts[chronologicalShifts.length - 1]
      : selShift
  );
  const pettyCashSummary = getPettyCashSummary(cashSummaryShift);
  const cashBalance = pettyCashSummary.remaining;
  const invalidReportRange = !!reportFrom && !!reportTo && reportFrom > reportTo;
  const csvTrx = invalidReportRange ? [] : filterTrxByDate(shiftTrx, { from: reportFrom, to: reportTo });
  const hasReportRange = !!(reportFrom || reportTo);
  const advFeatures = advancedFeatures || {};
  const advOn = (key) => (advFeatures.enabled === true) && (advFeatures[key] === true);
  const showPdfReport = advOn("pdfReport");
  const showInsights = advOn("insights");
  const canViewCost=!advOn("canViewCost")||(currentUser&&currentUser.role==="admin");
  const showResepHpp=advOn("resepHpp");
  // Estimasi HPP dari resep (untuk item yang belum punya modal manual).
  const resepMissingCount={n:0};
  const hppResep=showResepHpp&&advancedData&&advancedData.hppFor
    ? shiftTrx.reduce((s,t)=>{
        (t.items||[]).forEach(it=>{
          const manual=Number(it.modal||0);
          if(manual>0)return;
          const entry = hasCustomRecipe(it) && advancedData.hppForItem
            ? advancedData.hppForItem(it)
            : { hpp: advancedData.hppFor(it.id) };
          if(entry.hpp==null || (hasCustomRecipe(it) && entry.missing?.length)){resepMissingCount.n++;return;}
          s+=Number(entry.hpp||0)*Number(it.qty||0);
        });
        return s;
      },0)
    : 0;
  const hasHppResep=showResepHpp&&hppResep>0;
  // Modal efektif item katalog untuk kolom Modal & nilai di Laporan Stok:
  // HPP resep bila fitur aktif & resep valid; null = modal manual (lama).
  const modalOfMenu = !showResepHpp ? null : (m) => effectiveModal(m, {
    enabled: true,
    resep: advancedData?.resep || {},
    bahanList: advancedData?.bahanBaku || [],
  });
  const showCashFlow = advOn("cashFlow");
  // Field resi tambahan (sama dengan filter useCart/receipt.js) untuk ekspor
  // "Semua Transaksi Detail"; kosong = CSV identik dengan versi lama.
  const extraFields = receiptExtraFields(receiptAdditionals);
  const labelOf = (key) => {
    const k = String(key || "cash").trim();
    const m = (paymentMethods || []).find((x) => String(x.key || "").trim() === k);
    if (m && m.label) return m.label;
    return METODE_LABELS[k] || k;
  };
  const insights = showInsights ? buildInsights(shiftTrx, { labelOf }) : null;
  const omsetSummary = buildOmsetSummary(shiftTrx, { labelOf });
  // Section penjualan per tag (Makanan/Minuman/Lainnya, dst). Section kosong
  // sudah disaring di buildTagSections.
  const tagSections = buildTagSections(shiftTrx, menuH?.cats || [], categoryTags);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isPrintingReport, setIsPrintingReport] = useState(false);
  const canViewLog = isAdmin(currentUser);
  const [showLog, setShowLog] = useState(false);
  // Detail log penarikan yang sama untuk semua laporan di layar ini.
  const exportLog = (report, extra) => ({
    report,
    shiftId: selectedShiftId === "all" ? "all" : selShift?.id || null,
    shiftLabel,
    count: shiftTrx.length,
    ...extra,
  });
  // Laporan Tutup Hari (POS): satu shift, atau gabungan "Semua Shift" (mengikuti
  // filter Dari/Sampai) dengan format yang sama. null = belum ada yang bisa dicetak.
  const allShifts = selectedShiftId === "all";
  const reportName = allShifts ? "Laporan Tutup Hari Semua Shift" : "Laporan Tutup Hari";
  const closeDayTarget = () => {
    if (!allShifts) return selShift?.id || null;
    const ids = invalidReportRange ? [] : pettyCashReportShifts.map((shift) => shift.id);
    return ids.length ? ids : null;
  };
  const noTargetMessage = allShifts ? "Tidak ada shift pada rentang tanggal ini" : "Pilih shift terlebih dahulu";
  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    const target = closeDayTarget();
    if (!target) { toast_?.(noTargetMessage, "err"); return; }
    setIsExportingPdf(true);
    try {
      const data = await fetchCloseDayReport(target, { bump: false });
      const res = await exportCloseDayPdf(data, { shiftLabel });
      if (res.ok) {
        toast_?.(res.message, "ok");
        await logReportExport(currentUser, exportLog(reportName, { format: "pdf", filePath: res.filePath }));
      } else if (!res.cancelled) toast_?.(res.error, "err");
    } catch (err) {
      toast_?.(err.message || "Gagal menyimpan PDF", "err");
    } finally {
      setIsExportingPdf(false);
    }
  };
  const handlePrintReport = async () => {
    if (isPrintingReport) return;
    if (!printerName) {
      toast_?.("Pilih printer di Pengaturan > Perangkat", "err");
      return;
    }
    const target = closeDayTarget();
    if (!target) { toast_?.(noTargetMessage, "err"); return; }
    setIsPrintingReport(true);
    try {
      const res = await printCloseDay({
        shiftId: target,
        shiftLabel,
        printerName,
        paperWidthMm: receiptPaperWidthMm,
        printHTML,
        toast_,
      });
      // Printer PDF virtual menyimpan file; jalur lain mencetak ke kertas.
      if (res?.ok) await logReportExport(currentUser, exportLog(reportName, { format: res.filePath ? "pdf" : "print", filePath: res.filePath }));
    } catch (err) {
      toast_?.(err?.message || "Gagal mencetak laporan", "err");
    } finally {
      setIsPrintingReport(false);
    }
  };
  const [detailType, setDetailType] = useState(null);
  const [selectedExpenseCategory, setSelectedExpenseCategory] = useState(null);
  const [selectedIncomeMethod, setSelectedIncomeMethod] = useState(null);
  const [settleAsk, setSettleAsk] = useState(null);
  const [showPettyCash, setShowPettyCash] = useState(false);
  const [openTagKey, setOpenTagKey] = useState(null);
  const openTag = tagSections.find((section) => section.key === openTagKey);

  const getExpenseCategoryLabel = (key) => {
    const normalizedKey = String(key || "lainnya").trim();
    const found = expenseCategories.find((cat) => String(cat.key || "").trim() === normalizedKey);
    return found?.label || normalizedKey;
  };
  const cashFlow = showCashFlow ? buildCashFlow(shiftTrx, selectedShiftList, getExpenseCategoryLabel, labelOf) : null;
//Pelunasan manual (buku hutang): tandai piutang pelanggan jadi lunas.
  const handleSettleDebt = async (debt) => {
    setSettleAsk(null);
    const name = String(debt?.name || "").trim();
    if (!name) return;
    const targets = (shiftTrx || []).filter((t) => {
      if (!t || isVoided(t)) return false;
      const tName = String(t.customerNama || t.customer || "Pelanggan Umum").trim() || "Pelanggan Umum";
      if (tName !== name) return false;
      const total = Number(t.total || 0);
      const bayar = Number(t.bayar ?? t.paid ?? total);
      return total - bayar > 0;
    });
    if (!targets.length) { if (toast_) toast_("Tidak ada piutang untuk ditandai lunas.", "info"); return; }
    try {
      for (const t of targets) {
        await api.settleTrx(t.id, currentUser?.username || null);
      }
      const reloaded = await loadAllForReport(reportShiftId);
      setActiveTrx((reloaded || []).filter((t) => !isVoided(t)));
      if (toast_) toast_(`Piutang "${name}" ditandai lunas.`, "success");
    } catch (e) {
      if (toast_) toast_(`Gagal melunasi: ${e?.message || e}`, "error");
    }
  };


  const resolvePaymentMethodLabel = (trx) => {
    const key = String(trx?.metodeBayar || "cash").trim();
    const transactionLabel = String(trx?.metodeBayarLabel || "").trim();
    if (transactionLabel) return transactionLabel;

    const methodFromSettings = paymentMethods.find((m) => String(m.key || "").trim() === key);
    if (methodFromSettings?.label) return methodFromSettings.label;

    try {
      const savedSettings = JSON.parse(localStorage.getItem("ykk_settings") || "{}");
      const savedMethod = (savedSettings?.paymentMethods || []).find((m) => String(m.key || "").trim() === key);
      if (savedMethod?.label) return savedMethod.label;
    } catch (_) {
      // ignore missing localStorage in non-browser/test contexts
    }

    const defaults = {
      cash: "Tunai",
      "debit-bca": "Debit BCA",
      "debit-bni": "Debit BNI",
      "qris-bca": "QRIS BCA",
      "qris-bni": "QRIS BNI",
      "transfer-bca": "Debit BCA",
      qris: "QRIS BCA",
    };

    return defaults[key] || key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const incomeBreakdown = shiftTrx.length
    ? shiftTrx.reduce((acc, trx) => {
        const key = String(trx?.metodeBayar || "cash").trim();
        const label = resolvePaymentMethodLabel(trx);
        const existing = acc.find((entry) => entry.key === key || entry.label === label);
        const total = paidOf(trx);

        if (existing) {
          existing.total += total;
          existing.count += 1;
          existing.items.push(trx);
          return acc;
        }

        acc.push({ key, label, total, count: 1, items: [trx] });
        return acc;
      }, []).filter((item) => item.total > 0)
    : [{ key: "none", label: "Tidak ada metode bayar", total: rev, count: shiftTrx.length, items: shiftTrx }];

  const expenseEntries = selectedShiftList.flatMap((shift) => (shift?.expenses || []).map((item) => {
    const categoryKey = String(item?.kategori || item?.category || "lainnya");
    const timestamp = getExpenseTimestamp(item);
    const dateTimeLabel = timestamp
      ? `${formatPettyCashDate(timestamp, shift)} ${timestamp.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
      : `${getShiftDateKey(shift) || "Tanggal shift tidak tercatat"} · waktu pengeluaran lama tidak tercatat`;
    return {
      ...item,
      categoryKey,
      categoryLabel: getExpenseCategoryLabel(categoryKey),
      shiftLabel: shift?.shiftNum ? `Shift ${shift.shiftNum}` : "Shift aktif",
      operator: shift?.operator || "-",
      dateTimeLabel,
    };
  }));

  const expenseBreakdown = expenseEntries.reduce((acc, item) => {
    const key = item?.categoryKey || "lainnya";
    const label = item?.categoryLabel || getExpenseCategoryLabel(key);
    const jumlah = Number(item?.jumlah || 0);
    const existing = acc.find((entry) => entry.key === key);
    if (existing) {
      existing.total += jumlah;
      existing.items.push(item);
    } else {
      acc.push({ key, label, total: jumlah, count: 1, items: [item] });
    }
    return acc;
  }, []).filter((item) => item.total > 0);

  // Nama file, isi, dan log semua CSV mengikuti shift + rentang tanggal.
  const csvName = (base) => `${base}_${selectedShiftId === "all" ? "Semua" : `Shift${selShift?.shiftNum || ""}`}${hasReportRange ? `_${reportFrom || "Awal"}_sd_${reportTo || "Akhir"}` : ""}`;
  const csvLog = (report, extra) => exportLog(report, { from: reportFrom || null, to: reportTo || null, count: csvTrx.length, ...extra });

  const exportSalesReport = async () => {
    // Tetap memakai action lama sales_report_export (satu catatan per unduhan).
    await doCSV(csvName("Rangkuman_Per_Menu"), csvPerMenu(csvTrx, menu, at(), menuH?.cats || [], categoryTags, advancedData?.hppForItem),
      csvLog("Per Item", { action: "sales_report_export", selectedShiftId, transactionCount: csvTrx.length }));
  };

  const exportStok = async () => {
    try {
      const resep = advancedData?.resep || {};
      // Transaksi yang baru dipulihkan dari Tempat Sampah masih memakai resep lama.
      const dihitung = showResepHpp ? await advancedData?.hitungUlangResep?.() : null;
      if (dihitung?.ok === false) throw new Error("Gagal menghitung ulang pemakaian bahan. Laporan Stok tidak diunduh.");
      const stokOtomatis = dihitung?.ingredients ? stokMenuResep(resep, dihitung.ingredients) : stokResep;
      // Stok selalu dari awal sampai sekarang: filter shift & tanggal tidak berlaku.
      const stockTrx = (await loadAllForReport(undefined, { throwOnError: true })).filter((t) => !isVoided(t));
      let [menuSummary, bahanSummary] = await Promise.all([
        api.stockSummary("menu"),
        showResepHpp ? api.stockSummary("bahan") : null,
      ]);
      // Bahan baku: label menu (bukan id) + qty keluar.
      const bahanRows = !showResepHpp ? null : bahanStockRows({ resep, bahanBaku: advancedData?.bahanBaku || [], menu, trxs: stockTrx });
      if (hasLegacyStock(menuSummary)) menuSummary = withLegacyOutflow(menuSummary, stockTrx, menuOutflow(menu));
      if (hasLegacyStock(bahanSummary)) bahanSummary = withLegacyOutflow(bahanSummary, stockTrx, bahanOutflow(resep));
      // Menu ber-resep: Stok Tersedia = angka otomatis dari bahan; stok awal &
      // restok manualnya tidak berlaku ("-"), lihat bagian bahan baku.
      if (menuSummary) menuSummary = Object.fromEntries(Object.entries(menuSummary).filter(([id]) => !stokOtomatis[id]));
      const menuStok = menu.map((m) => (stokOtomatis[String(m.id)] ? { ...m, stok: stokOtomatis[String(m.id)].stok } : m));
      await doCSV("Laporan_Stok",
        csvStok(menuStok, menuH?.cats || [], at(), bahanRows, stockTrx, categoryTags, modalOfMenu, { menu: menuSummary, bahan: bahanSummary }),
        csvLog("Stok", { shiftId: "all", from: null, to: null, count: stockTrx.length }));
    } catch (err) {
      toast_?.(err?.message || "Gagal menyiapkan Laporan Stok", "err");
    }
  };

  if (canViewLog && showLog) return <ReportExportLog onBack={() => setShowLog(false)} />;

  return (
    <div style={{flex:1,overflowY:"auto",padding:"16px 20px"}}>
      <div className="page-toolbar" style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10,marginBottom:12}}>
        <div>
          <div style={{fontSize:14,fontWeight:700,color:G,marginBottom:3}}>Laporan Keuangan & Penjualan</div>
          <div style={{fontSize:12,color:MT}}>CSV diunduh terpisah per hari. Isi harga modal di Kelola Menu untuk laporan laba/rugi.</div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",justifyContent:"flex-end"}}>
          <button onClick={onOpenExpenseModal} disabled={!activeShift} style={{padding:"8px 12px",background:G,color:W,border:`1px solid ${G}`,borderRadius:8,cursor:activeShift?"pointer":"not-allowed",opacity:activeShift?1:0.65,fontFamily:"inherit",fontSize:12,fontWeight:700}}>
            Catat Pengeluaran
          </button>
          <MoreMenu>
          {canViewLog && (
            <button type="button" onClick={() => setShowLog(true)} style={{padding:"8px 12px",background:W,color:G,border:`1px solid ${BD}`,borderRadius:8,cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700}}>
              Log Penarikan
            </button>
          )}
          <button onClick={onOpenCashModal} disabled={!activeShift} style={{padding:"8px 12px",background:"#e8f5ee",color:G,border:`1px solid #a8d5b8`,borderRadius:8,cursor:activeShift?"pointer":"not-allowed",opacity:activeShift?1:0.65,fontFamily:"inherit",fontSize:12,fontWeight:700}}>
            Sisa Petty Cash Shift {cashSummaryShift?.shiftNum || ""}: {fmt(cashBalance)}
          </button>
        {showPdfReport && (
          <>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExportingPdf || isPrintingReport}
              style={{padding:"8px 12px",background:W,color:G,border:`1px solid ${G}`,borderRadius:8,cursor:isExportingPdf?"wait":"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700,opacity:isExportingPdf?0.7:1}}
            >
              {isExportingPdf ? "Menyiapkan..." : "Ekspor PDF"}
            </button>
            <button
              type="button"
              onClick={handlePrintReport}
              disabled={isPrintingReport || isExportingPdf}
              style={{padding:"8px 12px",background:W,color:G,border:`1px solid ${G}`,borderRadius:8,cursor:isPrintingReport?"wait":"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700,opacity:isPrintingReport?0.7:1}}
            >
              {isPrintingReport ? "Mencetak..." : "Cetak Laporan"}
            </button>
          </>
        )}
          </MoreMenu>
        </div>
      </div>

      {/* ── Selector Shift ── */}
      <div style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px",marginBottom:18}}>
        <label htmlFor="report-shift" style={{display:"block",fontSize:12,fontWeight:700,color:TX,marginBottom:6}}>Pilih Shift</label>
        <Select id="report-shift" value={selectedShiftId || "all"} onChange={(e)=>setSelectedShiftId(e.target.value==="all" ? "all" : orderedShifts.find((x)=>String(x.id)===e.target.value)?.id)} style={{width:"100%",maxWidth:420,minHeight:40,padding:"0 10px",border:`1px solid ${BD}`,borderRadius:8,background:W,fontFamily:"inherit",fontSize:14}}>
          <option value="all">Semua Shift</option>
          {orderedShifts.map((x)=><option key={x.id} value={x.id}>Shift {x.shiftNum} · {x.tgl} {x.bln} {x.thn} · {x.startJam}{x.endJam?`–${x.endJam}`:""} · {x.operator}{x.status==="open"?" (Aktif)":""}</option>)}
        </Select>
      </div>

      <div style={{fontSize:12,fontWeight:700,color:G,marginBottom:10}}>{shiftLabel} — {isReportLoading ? "memuat..." : `${shiftTrx.length} transaksi`}</div>
      {showPaxMetrics && <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(170px,1fr))",gap:10,marginBottom:12}}>
        {[{l:"Total Pax",v:isReportLoading?"Memuat...":fmtNum(totalPax),s:"jumlah pengunjung dari transaksi ber-Pax"},{l:"Rata-rata Belanja / Pax",v:totalPax?fmt(spendPerPax):"—",s:"pendapatan dibagi jumlah Pax"}].map(card=><div key={card.l} style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px"}}><div style={{fontSize:12,color:MT,marginBottom:4}}>{card.l}</div><div style={{fontSize:15,fontWeight:700,color:G}}>{card.v}</div><div style={{fontSize:12,color:MT,marginTop:2}}>{card.s}</div></div>)}
      </div>}
      {(() => {
        const stats = [
          {l:"Total Pendapatan",v:fmt(rev),c:TX,s:`dari ${shiftTrx.length} trx`,key:"income"},
          {l:"Penjualan setelah diskon",v:fmt(omsetSummary.netSubtotal),c:TX,s:"subtotal dikurangi diskon",key:"net-subtotal"},
          {l:"Total Biaya Service",v:fmt(omsetSummary.service),c:TX,s:"akumulasi service transaksi",key:"service"},
          {l:"Total Biaya Pajak",v:fmt(omsetSummary.pajak),c:TX,s:"akumulasi pajak transaksi",key:"tax"},
          {l:"Total Pengeluaran",v:fmt(reportTotalExpenses),c:"#c62828",s:`${(selShift?.expenses || []).length || 0} catatan`,key:"expense"},
          {l:"Total Modal",v:hasModal?fmt(mod):"Belum diinput",c:TX,s:hasModal?`dari sub ${fmt(sub)}`:"-",key:"modal"},
          {l:"Laba Bersih",v:fmt(netProfit),c:netProfit>=0?TX:"#c62828",s:hasModal?`margin ${sub>0?((netProfit/(sub||1))*100).toFixed(1):0}%`:"-",key:"profit"},
            ...(freeTrxList.length?[{l:"Trx Gratis",v:`${freeTrxList.length} trx`,c:TX,s:`Modal gratis ${fmt(freeModal)} · tidak masuk pendapatan`,key:"free-trx"}]:[]),
            ...(showResepHpp?[{l:"HPP dari Resep",v:hasHppResep?fmt(hppResep):"Belum ada resep",c:TX,s:hasHppResep?`${resepMissingCount.n>0?`${resepMissingCount.n} item tanpa resep`:"estimasi otomatis"}`:"-",key:"hppresep"}]:[]),
        ];
        const headline = ["income", "expense", "profit"];
        const toggle = (key) => setDetailType(detailType === key ? null : key);
        return <>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:10,marginBottom:10}}>
            {headline.map((key) => stats.find((s) => s.key === key)).map((s) => {
              const Tag_ = s.key === "profit" ? "div" : "button";
              const selected = detailType === s.key;
              return <Tag_ key={s.key} {...(Tag_ === "button" ? { type: "button", "aria-pressed": selected, onClick: () => toggle(s.key) } : {})}
                style={{background:W,border:`2px solid ${selected ? G : BD}`,borderRadius:8,padding:"14px 16px",textAlign:"left",fontFamily:"inherit",cursor:Tag_ === "button" ? "pointer" : "default"}}>
                <div style={{fontSize:12,color:MT,marginBottom:4}}>{s.l}</div>
                <div style={{fontSize:24,fontWeight:700,color:s.c}}>{s.v}</div>
                <div style={{fontSize:12,color:MT,marginTop:2}}>{s.s}</div>
              </Tag_>;
            })}
          </div>
          <dl style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"4px 16px",marginBottom:20}}>
            {stats.filter((s) => !headline.includes(s.key)).map((s) => <div key={s.key} style={{display:"flex",justifyContent:"space-between",gap:12,padding:"8px 0",borderBottom:`1px solid ${LT}`}}>
              <dt style={{fontSize:14}}>{s.l} <span style={{fontSize:12,color:MT}}>{s.s}</span></dt>
              <dd style={{fontSize:14,fontWeight:700,color:s.c,whiteSpace:"nowrap"}}>{s.v}</dd>
            </div>)}
          </dl>
        </>;
      })()}

      <section style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px",marginBottom:20,display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
        <div>
          <div style={{fontSize:12,fontWeight:700,color:G}}>Ringkasan Petty Cash per Shift</div>
          <div style={{fontSize:12,color:MT,marginTop:2}}>{pettyCashReportShifts.length ? `${pettyCashReportShifts.length} shift` : "Belum ada data"}{hasReportRange ? " pada rentang tanggal terpilih" : ""}</div>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => setShowPettyCash(true)}>Lihat Ringkasan</button>
      </section>

      {detailType && (
        <div style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px",marginBottom:20}}>
          <div style={{fontSize:12,fontWeight:700,color:TX,marginBottom:8}}>
            {detailType === "income" ? "Rincian Total Pendapatan" : "Rincian Total Pengeluaran"}
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))",gap:8}}>
            {(detailType === "income" ? incomeBreakdown : expenseBreakdown).length ? (
              (detailType === "income" ? incomeBreakdown : expenseBreakdown).map((item, index) => {
                const card = (
                  <div style={{background:detailType === "income" ? "#eef8f0" : "#fff1f1", border:`1px solid ${detailType === "income" ? "#cfead6" : "#f5c5c5"}`, borderRadius:8, padding:"10px 12px"}}>
                    <div style={{fontSize:12,color:MT,marginBottom:4}}>{item.label}</div>
                    <div style={{fontSize:13,fontWeight:700,color:detailType === "income" ? G : "#c62828"}}>{fmt(item.total)}</div>
                    <div style={{fontSize:12,color:MT,marginTop:2}}>{item.count || 0} {detailType === "income" ? "transaksi" : "catatan"}</div>
                  </div>
                );

                if (detailType === "expense") {
                  return (
                    <button key={index} type="button" onClick={() => setSelectedExpenseCategory({ key: item.key, label: item.label })} style={{background:"transparent", border:"none", padding:0, textAlign:"left", cursor:"pointer", fontFamily:"inherit"}}>
                      {card}
                    </button>
                  );
                }

                return (
                  <button key={index} type="button" onClick={() => setSelectedIncomeMethod(item.label)} style={{background:"transparent", border:"none", padding:0, textAlign:"left", cursor:"pointer", fontFamily:"inherit"}}>
                    {card}
                  </button>
                );
              })
            ) : (
              <div style={{fontSize:12,color:MT,gridColumn:"1/-1"}}>
                {detailType === "income" ? "Belum ada pendapatan untuk shift ini." : "Belum ada pengeluaran untuk shift ini."}
              </div>
            )}
          </div>
        </div>
      )}

      {tagSections.length > 0 && (
        <div style={{marginBottom:20}}>
          <div style={{fontSize:12,fontWeight:700,color:G,marginBottom:10}}>Penjualan per Tag</div>
          <div style={{display:"grid",gap:12}}>
            {tagSections.map((section) => (
              <div key={section.key} style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px"}}>
                <div style={{fontSize:12,fontWeight:700,color:TX,marginBottom:8}}>Tag: {section.label}{section.rows.length > TAG_PREVIEW_ROWS && <span style={{fontWeight:400,color:MT}}> · {TAG_PREVIEW_ROWS} terbaru dari {section.rows.length} item</span>}</div>
                <TagTable section={section} rows={latestRows(section.rows, TAG_PREVIEW_ROWS)} />
                {section.rows.length > TAG_PREVIEW_ROWS && (
                  <button type="button" className="btn btn-ghost" aria-label={`Lihat semua item tag ${section.label}`} style={{marginTop:10}} onClick={() => setOpenTagKey(section.key)}>Lihat Semua</button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {showInsights && insights && (
        <div style={{marginBottom:20}}>
          <div style={{fontSize:12,fontWeight:700,color:G,marginBottom:10}}>Analitik Penjualan</div>
          {!insights.hasData ? (
            <div style={{fontSize:12,color:MT}}>Belum ada transaksi untuk dianalisis pada periode ini.</div>
          ) : (
            <div style={{display:"grid",gap:12}}>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))",gap:8}}>
                <div style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px"}}>
                  <div style={{fontSize:12,color:MT,marginBottom:4}}>Jam Ramai</div>
                  <div style={{fontSize:15,fontWeight:700,color:G}}>{insights.busiest ? `${insights.busiest.label}` : "-"}</div>
                  <div style={{fontSize:12,color:MT,marginTop:2}}>{insights.busiest ? `${insights.busiest.count} transaksi` : ""}</div>
                </div>
                <div style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px"}}>
                  <div style={{fontSize:12,color:MT,marginBottom:4}}>Rata-rata / Order</div>
                  <div style={{fontSize:15,fontWeight:700,color:G}}>{fmt(insights.average.average)}</div>
                  <div style={{fontSize:12,color:MT,marginTop:2}}>{insights.average.count} transaksi</div>
                </div>
              </div>
              {insights.mix && insights.mix.length > 0 && (
                <div style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px"}}>
                  <div style={{fontSize:12,fontWeight:700,color:TX,marginBottom:8}}>Metode Pembayaran</div>
                  <div style={{display:"grid",gap:6}}>
                    {insights.mix.map((m) => (
                      <div key={m.key} style={{display:"flex",justifyContent:"space-between",gap:10,fontSize:12,color:TX}}>
                        <span>{m.label}</span>
                        <span style={{color:MT}}>{m.count}x · {fmt(m.revenue)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {insights.top && insights.top.length > 0 && (
                <div style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px"}}>
                  <div style={{fontSize:12,fontWeight:700,color:TX,marginBottom:8}}>Menu Terlaris</div>
                  <div style={{display:"grid",gap:6}}>
                    {insights.top.map((item, idx) => (
                      <div key={idx} style={{display:"flex",justifyContent:"space-between",gap:10,fontSize:12,color:TX}}>
                        <span>{idx + 1}. {item.nama}</span>
                        <span style={{color:MT}}>{item.qty}x · {fmt(item.revenue)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {showCashFlow && <CashFlowShifts shifts={shifts} activeShift={activeShift} loadAllForReport={loadAllForReport} labelExpense={getExpenseCategoryLabel} labelIncome={labelOf} refreshKey={shiftTrx} />}
      {showCashFlow && (
        <div style={{marginBottom:20}}>
          <div style={{fontSize:12,fontWeight:700,color:G,marginBottom:10}}>Buku Hutang</div>
          {!cashFlow || cashFlow.debts.length === 0 ? (
            <div style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px",color:MT,fontSize:12}}>Tidak ada piutang pada periode ini. Semua transaksi tunai sudah lunas.</div>
          ) : (
            <div style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px"}}>
              <div style={{display:"flex",justifyContent:"space-between",fontSize:12,fontWeight:700,color:TX,marginBottom:8}}>
                <span>Piutang per Pelanggan</span>
                <span style={{color:"#dc2626"}}>{fmt(cashFlow.outstanding)}</span>
              </div>
              <div style={{display:"grid",gap:6}}>
                {cashFlow.debts.map((d, idx) => (
                  <div key={idx} style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:12,color:TX,gap:8}}>
                    <span>
                      {d.name}
                      <span style={{color:MT}}> ({d.count} transaksi)</span>
                    </span>
                    <span style={{display:"flex",alignItems:"center",gap:8}}>
                      <span style={{color:"#dc2626"}}>{fmt(d.total)}</span>
                      <button
                        type="button"
                        onClick={() => setSettleAsk(d)}
                        style={{background:G,color:"#fff",border:"none",borderRadius:8,padding:"4px 10px",fontSize:12,fontWeight:600,cursor:"pointer"}}
                      >Tandai Lunas</button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {advOn("attendance") && <AttendanceReportSection toast_={toast_} currentUser={currentUser} />}


      {showPettyCash && (
        <ReportModal title="Ringkasan Petty Cash per Shift" onClose={() => setShowPettyCash(false)}>
          <div data-nodirty style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",fontSize:12,color:MT,marginBottom:10}}>
            <label>Dari <DatePicker aria-label="Dari tanggal Petty Cash" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} style={{padding:5,border:`1px solid ${BD}`,borderRadius:8,fontFamily:"inherit"}} /></label>
            <label>Sampai <DatePicker aria-label="Sampai tanggal Petty Cash" value={reportTo} onChange={(event) => setReportTo(event.target.value)} style={{padding:5,border:`1px solid ${BD}`,borderRadius:8,fontFamily:"inherit"}} /></label>
          </div>
          {invalidReportRange ? (
            <div role="alert" style={{fontSize:12,color:"#b42318"}}>Tanggal awal tidak boleh melewati tanggal akhir.</div>
          ) : pettyCashReportShifts.length ? (
            <div style={{overflowX:"auto"}}>
              <table style={{width:"100%",minWidth:570,borderCollapse:"collapse",fontSize:12}}>
                <thead><tr>{["Tanggal","Shift","Petty Cash awal","Total pengeluaran","Sisa Petty Cash"].map((label) => <th key={label} style={{padding:"7px 6px",textAlign:["Petty Cash awal","Total pengeluaran","Sisa Petty Cash"].includes(label)?"right":"left",borderBottom:`1px solid ${BD}`,color:MT}}>{label}</th>)}</tr></thead>
                <tbody>{pettyCashReportShifts.map((shift) => {
                  const summary = getPettyCashSummary(shift);
                  return <tr key={shift.id}>
                    <td style={{padding:"7px 6px"}}>{getShiftDateKey(shift) || "-"}</td>
                    <td style={{padding:"7px 6px"}}>Shift {shift.shiftNum || "-"}</td>
                    <td style={{padding:"7px 6px",textAlign:"right"}}>{fmt(summary.openingCash)}</td>
                    <td style={{padding:"7px 6px",textAlign:"right"}}>{fmt(summary.totalExpenses)}</td>
                    <td style={{padding:"7px 6px",textAlign:"right",fontWeight:700,color:summary.remaining < 0 ? "#b42318" : G}}>{fmt(summary.remaining)}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
          ) : <div style={{fontSize:12,color:MT}}>Belum ada data Petty Cash untuk shift atau rentang tanggal ini.</div>}
        </ReportModal>
      )}

      {openTag && (
        <ReportModal title={`Penjualan tag ${openTag.label}`} onClose={() => setOpenTagKey(null)}>
          <TagTable section={openTag} rows={openTag.rows} />
        </ReportModal>
      )}

      {selectedExpenseCategory && (
        <Modal label="Rincian pengeluaran" onClose={() => setSelectedExpenseCategory(null)}
          style={{position:"fixed", inset:0, background:"rgba(17,24,39,0.28)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:50, padding:16}}>
          <div onClick={(e) => e.stopPropagation()} style={{width:"min(420px, 92vw)", background:W, border:`1px solid ${BD}`, borderRadius:12, boxShadow:"0 18px 50px rgba(0,0,0,0.18)", padding:"14px 16px"}}>
            <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10}}>
              <div style={{fontSize:12,fontWeight:700,color:TX}}>{selectedExpenseCategory.label}</div>
              <button type="button" onClick={() => setSelectedExpenseCategory(null)} style={{background:"transparent", border:"none", color:MT, cursor:"pointer", fontSize:16, fontWeight:700, fontFamily:"inherit"}}>×</button>
            </div>
            <div style={{display:"grid", gap:8, maxHeight:260, overflowY:"auto"}}>
              {(expenseEntries.filter((item) => (item.categoryKey || "lainnya") === selectedExpenseCategory.key) || []).map((entry, idx) => (
                <div key={`${entry.id || idx}-${entry.createdAt || idx}`} style={{background:"#fff7f7", border:`1px solid #f3d0d0`, borderRadius:8, padding:"10px 12px"}}>
                  <div style={{fontSize:12,color:MT,marginBottom:4}}>{entry.shiftLabel} · {entry.operator} · {entry.dateTimeLabel}</div>
                  <div style={{fontSize:12,fontWeight:700,color:TX}}>{entry.deskripsi || "Catatan pengeluaran"}</div>
                  <div style={{fontSize:12,color:"#c62828", fontWeight:700, marginTop:4}}>{fmt(Number(entry.jumlah || 0))}</div>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {selectedIncomeMethod && (
        <Modal label="Rincian pemasukan" onClose={() => setSelectedIncomeMethod(null)}
          style={{position:"fixed", inset:0, background:"rgba(17,24,39,0.28)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:50, padding:16}}>
          <div onClick={(e) => e.stopPropagation()} style={{width:"min(420px, 92vw)", background:W, border:`1px solid ${BD}`, borderRadius:12, boxShadow:"0 18px 50px rgba(0,0,0,0.18)", padding:"14px 16px"}}>
            <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10}}>
              <div style={{fontSize:12,fontWeight:700,color:TX}}>{selectedIncomeMethod}</div>
              <button type="button" onClick={() => setSelectedIncomeMethod(null)} style={{background:"transparent", border:"none", color:MT, cursor:"pointer", fontSize:16, fontWeight:700, fontFamily:"inherit"}}>×</button>
            </div>
            <div style={{display:"grid", gap:8, maxHeight:260, overflowY:"auto"}}>
              {(incomeBreakdown.find((item) => item.label === selectedIncomeMethod)?.items || []).map((trx, idx) => (
                <div key={`${trx.id || idx}-${trx.createdAt || idx}`} style={{background:"#eef8f0", border:`1px solid #cfead6`, borderRadius:8, padding:"10px 12px"}}>
                  <div style={{fontSize:12,color:MT,marginBottom:4}}>{trx.hari || "-"} · {trx.tgl || "-"} {trx.bln || "-"} {trx.thn || ""}</div>
                  <div style={{fontSize:12,fontWeight:700,color:TX}}>{resolvePaymentMethodLabel(trx)}</div>
                  <div style={{fontSize:12,color:G, fontWeight:700, marginTop:4}}>{fmt(paidOf(trx))}</div>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* Breakdown per metode - dynamic from settings */}
      <div style={{marginBottom:20}}>
        <div style={{fontSize:12,fontWeight:700,color:TX,marginBottom:8}}>Pendapatan per Metode Bayar</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(145px,1fr))",gap:8}}>
          {paymentMethods && paymentMethods.length > 0 ? paymentMethods.map((m) => {
            const mTrxs = shiftTrx.filter(t=>t.metodeBayar===m.key);
            const mTotal = mTrxs.reduce((s,t)=>s+t.total,0);
            const mc = METODE_COLORS[m.key]||{bg:LT,tc:MT};
            return(
              <div key={m.key} style={{background:mc.bg,border:`1px solid ${BD}`,borderRadius:8,padding:"11px 13px",boxShadow:"0 1px 4px rgba(0,0,0,0.04)"}}>
                <div style={{fontSize:12,fontWeight:700,color:mc.tc,marginBottom:4}}>{m.label}</div>
                <div style={{fontSize:14,fontWeight:700,color:TX}}>{fmt(mTotal)}</div>
                <div style={{fontSize:12,color:MT,marginTop:2}}>{mTrxs.length} transaksi</div>
              </div>
            );
          }) : (
            <div style={{fontSize:12,color:MT,gridColumn:"1/-1",textAlign:"center"}}>Tidak ada metode bayar di setting</div>
          )}
        </div>
      </div>

      {/* Filter tanggal untuk semua CSV di bawah */}
      <section style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"12px 14px",marginBottom:12}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
          <div style={{fontSize:12,fontWeight:700,color:G}}>Filter Tanggal CSV</div>
          <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",fontSize:12,color:MT}}>
            <label>Dari <DatePicker aria-label="Dari tanggal CSV" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} style={{padding:5,border:`1px solid ${BD}`,borderRadius:8,fontFamily:"inherit"}} /></label>
            <label>Sampai <DatePicker aria-label="Sampai tanggal CSV" value={reportTo} onChange={(event) => setReportTo(event.target.value)} style={{padding:5,border:`1px solid ${BD}`,borderRadius:8,fontFamily:"inherit"}} /></label>
            {hasReportRange && <button type="button" onClick={() => { setReportFrom(""); setReportTo(""); }} style={{padding:"5px 10px",background:W,color:G,border:`1px solid ${BD}`,borderRadius:8,cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700}}>Hapus Filter</button>}
          </div>
        </div>
        {invalidReportRange ? (
          <div role="alert" style={{fontSize:12,color:"#b42318",marginTop:8}}>Tanggal awal tidak boleh melewati tanggal akhir.</div>
        ) : (
          <div style={{fontSize:12,color:MT,marginTop:8}}>
            {isReportLoading ? "Memuat transaksi..." : `${shiftLabel}: ${csvTrx.length} transaksi akan diunduh.`}
            {hasReportRange && selectedShiftId !== "all" && " Pilih Semua Shift agar semua shift dalam rentang ini ikut."}
          </div>
        )}
      </section>

      {/* CSV cards */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(220px,1fr))",gap:12}}>
        {[
          {title:"Petty Cash Report",
            desc:"Rincian modal awal, waktu dan keterangan pengeluaran, serta sisa Petty Cash per shift. Gunakan rentang tanggal di atas.",
            btn:"Unduh Petty Cash Report CSV",
            canExport:pettyCashReportShifts.length > 0 && !invalidReportRange,
            fn:()=>doCSV(csvName("Petty_Cash_Report"),
              csvPettyCashReport(pettyCashReportShifts, { from:reportFrom, to:reportTo }),
              csvLog("Petty Cash", { count:pettyCashReportShifts.length }))},
          {title:"Sales Rate",
            desc:"Top 10 terlaku, top 10 paling sedikit, dan menu belum terjual — dipisah per tag (Makanan, Minuman, dll).",
            btn:"Unduh CSV Sales Rate",
              fn:()=>doCSV(csvName("Sales_Rate"),
              csvSalesRate(csvTrx,menu,at(), advancedData?.hppForItem, menuH?.cats || [], categoryTags), csvLog("Sales Rate"))},
          {title:"Sales Report",
            desc:"Total qty, pendapatan, modal, laba, margin %, serta biaya service dan pajak transaksi.",
            btn:"Unduh CSV Per Item",
            fn:exportSalesReport},
          {title:"Laporan Stok",
            desc:`Stok awal, restok, akumulasi, qty keluar, dan stok tersedia (akumulasi - qty keluar) untuk menu${showResepHpp ? " dan bahan baku resep" : ""}. Selalu dihitung dari awal sampai sekarang, tidak mengikuti filter shift dan tanggal.`,
            btn:"Unduh CSV Stok",
            canExport:true,
            fn:exportStok},
          {title:"Semua Transaksi Detail",
            desc:"Detail setiap transaksi, terpisah per hari dalam file CSV. Termasuk metode bayar.",
            btn:"Unduh CSV Transaksi",
              fn:()=>doCSV(csvName("Transaksi"),
                csvByDay(csvTrx,trxHeaderWith(extraFields),(t, at) => trxRow(t, at, menuH?.cats || [], paymentMethods, advancedData?.hppForItem, extraFields), at(), extraFields), csvLog("Transaksi"))},
          {title:"Laporan Per Metode Bayar",
            desc:"Rincian jumlah transaksi dan total pendapatan per metode pembayaran",
            btn:"Unduh CSV Metode Bayar",
              fn:()=>doCSV(csvName("Metode_Bayar"),
              csvMetodeBayar(csvTrx,at()), csvLog("Metode Bayar"))},
        ].map((c,i)=>(
          <div key={i} style={{background:W,border:`1px solid ${BD}`,borderRadius:8,padding:"14px 16px",boxShadow:"0 1px 4px rgba(0,0,0,0.04)"}}>
            <div style={{fontSize:12,fontWeight:700,marginBottom:5}}>{c.title}</div>
            <div style={{fontSize:12,color:MT,marginBottom:12,lineHeight:1.6}}>{c.desc}</div>
            <button onClick={c.fn} disabled={c.canExport === undefined ? !csvTrx.length : !c.canExport} style={{width:"100%",padding:"9px 0",background:(c.canExport === undefined ? !!csvTrx.length : c.canExport)?G:LT,color:(c.canExport === undefined ? !!csvTrx.length : c.canExport)?W:MT,border:"none",borderRadius:8,cursor:(c.canExport === undefined ? !!csvTrx.length : c.canExport)?"pointer":"not-allowed",fontFamily:"inherit",fontSize:12,fontWeight:700}}>
              {c.btn}
            </button>
          </div>
        ))}
      </div>
      <ConfirmationModal isOpen={!!settleAsk} message={settleAsk ? `Tandai lunas piutang "${settleAsk.name}" sebesar ${fmt(settleAsk.total)}?` : ""}
        onConfirm={() => handleSettleDebt(settleAsk)} onCancel={() => setSettleAsk(null)} />
    </div>
  );
}

export default memo(ViewLaporan);
