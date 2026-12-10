<<<<<<< HEAD
import { calcPrice } from "./calculations.js";
import { buildTagSections } from "./reportSections.js";
=======
import { calcPrice, isFreeTrx, trxNetRevenues } from "./calculations.js";
import { buildTagSections, resolveItemTag } from "./reportSections.js";
import { normalizeConfig } from "./categoryTags.js";
>>>>>>> Multi-Branch-Store
import { hasRecipeEffects } from "./resepHpp.js";
import {
  formatPettyCashDate,
  comparePettyCashShifts,
  getExpenseTimestamp,
  getPettyCashSummary,
  getShiftDateKey,
} from "./pettyCash.js";

// Helper to get category label from key
const getCategoryLabel = (catKey, categories = []) => {
  if (!catKey) return "Lainnya";
  if (categories && categories.length) {
    const found = categories.find(c => c.key === catKey);
    if (found) return found.label;
  }
  return catKey;
};

// Helper to get payment method label from key
const getPaymentMethodLabel = (key, paymentMethods = [], fallbackLabel = "") => {
  const normalizedKey = key || "cash";
  if (paymentMethods && paymentMethods.length) {
    const found = paymentMethods.find(m => String(m.key || "").trim() === String(normalizedKey).trim());
    if (found?.label) return found.label;
  }
  if (fallbackLabel && String(fallbackLabel).trim()) return String(fallbackLabel).trim();

  try {
    const savedSettings = JSON.parse(localStorage.getItem("ykk_settings") || "{}");
    const savedMethods = Array.isArray(savedSettings?.paymentMethods) ? savedSettings.paymentMethods : [];
    const foundSaved = savedMethods.find(m => String(m.key || "").trim() === String(normalizedKey).trim());
    if (foundSaved?.label) return foundSaved.label;
  } catch (_) {
    // ignore localStorage access errors in non-browser/test contexts
  }

  // Fallback to defaults
  const defaults = {
    "cash": "Tunai",
    "debit-bca": "Debit BCA",
    "debit-bni": "Debit BNI",
    "qris-bca": "QRIS BCA",
    "qris-bni": "QRIS BNI",
    "transfer-bca": "Debit BCA",
    "qris": "QRIS BCA"
  };
  return defaults[normalizedKey] ?? String(normalizedKey).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
};

// Field resi tambahan — filter SAMA PERSIS dengan useCart & receipt.js
// (buildAdditionalFields), supaya kolom CSV = field yang tampil di resi.
function receiptExtraFields(receiptAdditionals = []) {
  return (Array.isArray(receiptAdditionals) ? receiptAdditionals : [])
    .filter((field) => field && field.category === "receipt" && field.visible !== false);
}

// Sisipkan label field resi TEPAT SEBELUM kolom terakhir ("Waktu Unduh").
function headerWithExtra(header, extraFields = []) {
  const cells = header.split(",");
  return [
    ...cells.slice(0, -1),
    ...extraFields.map((field) => csvCell(field.label || field.key)),
    cells[cells.length - 1],
  ].join(",");
}

function trxHeaderWith(extraFields = []) {
  return extraFields.length ? headerWithExtra(TRX_HEADER, extraFields) : TRX_HEADER;
}

function csvByDay(trxs, header, rowFn, at, extraFields = []) {
  const chronological = [...trxs].sort((a,b)=>new Date(a.timestamp)-new Date(b.timestamp));
  if (!chronological.length) return "";
  const byDay = {};
  chronological.forEach(t=>{
    const k=`${t.hari}, ${t.tgl} ${t.bln} ${t.thn}`;
    if(!byDay[k]) byDay[k]=[];
    byDay[k].push(t);
  });
  const sections = Object.entries(byDay).map(([day,dayTrx])=>{
    const rows = dayTrx.flatMap(t=>rowFn(t,at));
    return [`===== ${day} =====`, header, ...rows, ""].join("\n");
  });
  // Rincian per transaksi (satu baris per TRX ID) diletakkan paling bawah file.
  const summaryHeader = extraFields.length ? headerWithExtra(TRX_SUMMARY_HEADER, extraFields) : TRX_SUMMARY_HEADER;
  const summary = ["===== RINCIAN PER TRANSAKSI =====", summaryHeader,
    ...chronological.map((t)=>trxSummaryRow(t,at,extraFields)), ""].join("\n");
  return [...sections, summary].join("\n");
}

<<<<<<< HEAD
const TRX_HEADER = "No.Trx,Hari,Tanggal,Jam,Metode,Nama Item,Kategori,Qty,Harga Jual,Modal,Subtotal Jual,Subtotal Modal,Laba Item,Subtotal Trx,Hasil Bersih (Subtotal),Total Biaya Service,Total Biaya Pajak,Total Trx,Bayar,Kembalian,Status,Alasan Void,Waktu Unduh";
function modalForItem(item, hppForItem = null) {
  const manual = Number(item.modal) || 0;
  if (manual > 0 || !hasRecipeEffects(item.modifierSnapshot) || !hppForItem) return manual;
  return Number(hppForItem(item)?.hpp) || 0;
}

function trxRow(t, at, categories = [], paymentMethods = [], hppForItem = null) {
  const total = Number(t.total ?? calcPrice(t.subtotal).total);
  const netSubtotal = Number(t.subtotal || 0) - Number(t.discount || 0);
=======
// Status baris: VOID menang atas GRATIS supaya transaksi batal tidak dianggap
// penjualan gratis.
function trxStatusLabel(t) {
>>>>>>> Multi-Branch-Store
  const isVoid = t.status === "voided" || t.voided === true;
  if (isVoid) return "VOID";
  return isFreeTrx(t) ? "GRATIS" : "LUNAS";
}

function trxSummaryRow(t, at, extraFields = []) {
  const isVoid = t.status === "voided" || t.voided === true;
  const netSubtotal = Number(t.subtotal || 0) - Number(t.discount || 0);
  const total = Number(t.total ?? calcPrice(t.subtotal).total);
  return [
    t.id, t.subtotal || 0, netSubtotal, t.service || 0, t.pajak || 0, total,
    t.bayar || 0, t.kembalian || 0, trxStatusLabel(t),
    csvCell(isVoid ? (t.voidReason || "") : ""),
    ...extraFields.map((field) => csvCell(t?.[field.key] ?? "")),
    at,
  ].join(",");
}

const TRX_HEADER = "No.Trx,Hari,Tanggal,Jam,Metode,Nama Item,Kategori,Qty,Harga Jual,Modal,Subtotal Jual,Subtotal Modal,Laba Item,Subtotal Trx,Hasil Bersih (Subtotal),Total Biaya Service,Total Biaya Pajak,Total Trx,Bayar,Kembalian,Status,Alasan Void,Waktu Unduh";
const TRX_SUMMARY_HEADER = "No.Trx,Subtotal Trx,Hasil Bersih (Subtotal),Total Biaya Service,Total Biaya Pajak,Total Trx,Bayar,Kembalian,Status,Alasan Void,Waktu Unduh";
function modalForItem(item, hppForItem = null) {
  const manual = Number(item.modal) || 0;
  if (manual > 0 || !hasRecipeEffects(item.modifierSnapshot) || !hppForItem) return manual;
  return Number(hppForItem(item)?.hpp) || 0;
}

function trxRow(t, at, categories = [], paymentMethods = [], hppForItem = null, extraFields = []) {
  const total = Number(t.total ?? calcPrice(t.subtotal).total);
  const netSubtotal = Number(t.subtotal || 0) - Number(t.discount || 0);
  const isVoid = t.status === "voided" || t.voided === true;
  const statusLabel = trxStatusLabel(t);
  // Alasan void itu teks bebas; tanpa kutip, satu koma merusak seluruh kolom.
  const voidReason = isVoid ? csvCell(t.voidReason || "") : "";
  // Field resi bernilai sama untuk semua baris item transaksi ini.
  const extraCells = extraFields.map((field) => csvCell(t?.[field.key] ?? ""));
  return t.items.map(item=>{
    const modal = modalForItem(item, hppForItem);
    const subJ=item.harga*item.qty; const subM=modal*item.qty;
    const metodeLabel = getPaymentMethodLabel(t.metodeBayar || "cash", paymentMethods, t.metodeBayarLabel);
    const catLabel = getCategoryLabel(item.kategori, categories);
<<<<<<< HEAD
    return [t.id,t.hari,`${t.tgl} ${t.bln} ${t.thn}`,`${t.jam}:${t.mnt}:${t.dtk}`,metodeLabel,`"${item.nama}"`,catLabel,item.qty,item.harga,modal,subJ,subM,subJ-subM,t.subtotal,netSubtotal,t.service||0,t.pajak||0,total,t.bayar||0,t.kembalian||0,statusLabel,voidReason,at].join(",");
=======
    return [t.id,t.hari,`${t.tgl} ${t.bln} ${t.thn}`,`${t.jam}:${t.mnt}:${t.dtk}`,metodeLabel,`"${item.nama}"`,catLabel,item.qty,item.harga,modal,subJ,subM,subJ-subM,t.subtotal,netSubtotal,t.service||0,t.pajak||0,total,t.bayar||0,t.kembalian||0,statusLabel,voidReason,...extraCells,at].join(",");
>>>>>>> Multi-Branch-Store
  });
}

const LAP_HEADER = "Hari,Tanggal,Jumlah Trx,Pendapatan Kotor (Rp),Total Bersih (Rp),Total Modal Item (Rp),Laba Kotor (Rp),Petty Cash Awal (Rp),Total Pengeluaran (Rp),Sisa Petty Cash (Rp),Laba Bersih (Rp),Keterangan,Waktu Unduh";
<<<<<<< HEAD
=======
// Versi ber-kolom gratis; dipakai hanya bila periode memuat transaksi diskon
// 100% supaya ekspor periode normal tetap identik byte-per-byte.
const LAP_HEADER_GRATIS = "Hari,Tanggal,Jumlah Trx,Jumlah Trx Gratis,Pendapatan Kotor (Rp),Total Bersih (Rp),Total Modal Item (Rp),Modal Barang Gratis (Rp),Laba Kotor (Rp),Petty Cash Awal (Rp),Total Pengeluaran (Rp),Sisa Petty Cash (Rp),Laba Bersih (Rp),Keterangan,Waktu Unduh";
>>>>>>> Multi-Branch-Store
function lapRow(t) { return [t]; } // placeholder, grouped below

function csvLaporan(trxs, at, meta = {}) {
  const modalOf = (item) => modalForItem(item, meta.hppForItem);
  const byDay={};
<<<<<<< HEAD
  const shiftTotals = new Map((meta.shifts || []).map((shift) => [shift.id, shift]));

  trxs.forEach(t=>{
    const k=`${t.hari}||${t.tgl} ${t.bln} ${t.thn}`;
    if(!byDay[k]) byDay[k]={hari:t.hari,tgl:`${t.tgl} ${t.bln} ${t.thn}`,trx:0,pendapatan:0,modal:0,shifts:new Set()};
    byDay[k].trx++;
    byDay[k].pendapatan+=Number(t.total)||0;
    if (t.shiftId != null) byDay[k].shifts.add(t.shiftId);
=======
  const hasFree = trxs.some(isFreeTrx);
  const shiftTotals = new Map((meta.shifts || []).map((shift) => [shift.id, shift]));
  // Modal barang gratis ikut masuk Total Modal (biayanya nyata), tapi dilaporkan
  // terpisah supaya laba tidak terlihat lebih baik gara-gara barang keluar cuma-cuma.
  const modalGratisOf = (t) => isFreeTrx(t)
    ? (t.items || []).reduce((sum, i) => sum + modalOf(i) * (Number(i.qty) || 0), 0)
    : 0;

  trxs.forEach(t=>{
    const k=`${t.hari}||${t.tgl} ${t.bln} ${t.thn}`;
    if(!byDay[k]) byDay[k]={hari:t.hari,tgl:`${t.tgl} ${t.bln} ${t.thn}`,trx:0,trxGratis:0,pendapatan:0,modal:0,modalGratis:0,shifts:new Set()};
    byDay[k].trx++;
    if (isFreeTrx(t)) byDay[k].trxGratis++;
    byDay[k].pendapatan+=Number(t.total)||0;
    if (t.shiftId != null) byDay[k].shifts.add(t.shiftId);
    const modalGratis = modalGratisOf(t);
    byDay[k].modalGratis += modalGratis;
>>>>>>> Multi-Branch-Store
    t.items.forEach(i=>{byDay[k].modal+=modalOf(i)*i.qty;});
  });

  const rows=Object.values(byDay).map(d=>{
    const totalRevenue = d.pendapatan;
    const grossProfit = totalRevenue - d.modal;
    const shifts = [...d.shifts].map((id) => shiftTotals.get(id)).filter(Boolean).sort(comparePettyCashShifts);
    const summaries = shifts.map(getPettyCashSummary);
    const openingCash = summaries.reduce((sum, summary) => sum + summary.openingCash, 0);
    const totalExpenses = summaries.reduce((sum, summary) => sum + summary.totalExpenses, 0);
    const cashFinal = summaries.length
      ? summaries[summaries.length - 1].remaining
      : openingCash - totalExpenses;
    const ket = d.modal === 0 ? "Modal belum diinput" : grossProfit - totalExpenses >= 0 ? "LABA" : "RUGI";
<<<<<<< HEAD
    return [d.hari,d.tgl,d.trx,d.pendapatan,totalRevenue,d.modal,grossProfit,openingCash,totalExpenses,cashFinal,grossProfit-totalExpenses,ket,at].join(",");
  });

  const tot={trx:0,pend:0,mod:0};
  trxs.forEach(t=>{tot.trx++;tot.pend+=Number(t.total)||0;t.items.forEach(i=>{tot.mod+=modalOf(i)*(Number(i.qty)||0);});});
=======
    // Kolom gratis disisipkan di posisi yang sama dengan headernya:
    // Jumlah Trx Gratis setelah Jumlah Trx, Modal Barang Gratis setelah Total Modal.
    return [
      d.hari, d.tgl, d.trx,
      ...(hasFree ? [d.trxGratis] : []),
      d.pendapatan, totalRevenue, d.modal,
      ...(hasFree ? [d.modalGratis] : []),
      grossProfit, openingCash, totalExpenses, cashFinal, grossProfit - totalExpenses, ket, at,
    ].join(",");
  });

  const tot={trx:0,trxGratis:0,pend:0,mod:0,modalGratis:0};
  trxs.forEach(t=>{tot.trx++;if (isFreeTrx(t)) tot.trxGratis++;tot.pend+=Number(t.total)||0;tot.modalGratis+=modalGratisOf(t);t.items.forEach(i=>{tot.mod+=modalOf(i)*(Number(i.qty)||0);});});
>>>>>>> Multi-Branch-Store
  const allShifts = [...new Set(trxs.map((t) => t.shiftId).filter((id) => id != null))].map((id) => shiftTotals.get(id)).filter(Boolean).sort(comparePettyCashShifts);
  const allSummaries = allShifts.map(getPettyCashSummary);
  const openingCash = allSummaries.length ? allSummaries.reduce((sum, summary) => sum + summary.openingCash, 0) : Number(meta.openingCash) || 0;
  const totalExpenses = allSummaries.length ? allSummaries.reduce((sum, summary) => sum + summary.totalExpenses, 0) : Number(meta.totalExpenses) || 0;
  const totGross = tot.pend;
  const totGrossProfit = totGross - tot.mod;
  const totCashFinal = allSummaries.length
    ? allSummaries[allSummaries.length - 1].remaining
    : openingCash - totalExpenses;
  const totNetProfit = totGrossProfit - totalExpenses;
  rows.push([
    "TOTAL", "", tot.trx,
    ...(hasFree ? [tot.trxGratis] : []),
    tot.pend, totGross, tot.mod,
    ...(hasFree ? [tot.modalGratis] : []),
    totGrossProfit, openingCash, totalExpenses, totCashFinal, totNetProfit,
    tot.mod === 0 ? "Modal belum diinput" : totCashFinal >= 0 ? "LABA" : "RUGI", at,
  ].join(","));
  return [hasFree ? LAP_HEADER_GRATIS : LAP_HEADER,...rows].join("\n");
}

const PETTY_CASH_HEADER = "Tanggal,Shift,Waktu,Jenis,Keterangan,Jumlah (Rp),Sisa Petty Cash (Rp)";

function csvCell(value) {
  let text = String(value ?? "");
  if (/^\s*[=+@-]\S/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csvPettyCashReport(shifts = [], dateRange = {}) {
  const from = String(dateRange?.from || "");
  const to = String(dateRange?.to || "");
  const selectedShifts = (Array.isArray(shifts) ? shifts : [])
    .filter((shift) => {
      const dateKey = getShiftDateKey(shift);
      return (!from || (dateKey && dateKey >= from)) && (!to || (dateKey && dateKey <= to));
    })
    .sort(comparePettyCashShifts);
  const rows = [PETTY_CASH_HEADER];

  for (const shift of selectedShifts) {
    const summary = getPettyCashSummary(shift);
    const shiftDate = getShiftDateKey(shift);
    const startedAt = shift?.startTime ? new Date(shift.startTime) : null;
    const openingTime = shift?.startJam || (
      startedAt && !Number.isNaN(startedAt.getTime())
        ? startedAt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        : "-"
    );
    const shiftLabel = shift?.shiftNum ? `Shift ${shift.shiftNum}` : "Shift -";
    const openingDescription = summary.carryIn
      ? `Modal awal termasuk sisa shift sebelumnya ${summary.carryIn}`
<<<<<<< HEAD
=======
        + (summary.additionalOpeningCash > 0 ? ` + ${summary.additionalOpeningCash}` : "")
>>>>>>> Multi-Branch-Store
      : "Modal awal shift";
    let remaining = summary.openingCash;

    rows.push([
      csvCell(shiftDate || formatPettyCashDate(null, shift)),
      csvCell(shiftLabel),
      csvCell(openingTime),
      csvCell("Modal awal"),
      csvCell(openingDescription),
      remaining,
      remaining,
    ].join(","));

    const shiftStart = startedAt && !Number.isNaN(startedAt.getTime()) ? startedAt.getTime() : 0;
    const expenses = (Array.isArray(shift?.expenses) ? shift.expenses : [])
      .map((expense, index) => ({ expense, index, timestamp: getExpenseTimestamp(expense) }))
      .sort((a, b) => (a.timestamp?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.timestamp?.getTime() ?? Number.MAX_SAFE_INTEGER) || a.index - b.index);

    for (const { expense, timestamp } of expenses) {
      const amount = Number(expense?.jumlah) || 0;
      remaining -= amount;
      rows.push([
        csvCell(formatPettyCashDate(timestamp, shift) || shiftDate),
        csvCell(shiftLabel),
        csvCell(timestamp ? timestamp.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "-"),
        csvCell("Pengeluaran"),
        csvCell(expense?.deskripsi || expense?.keterangan || "Catatan pengeluaran"),
        amount,
        remaining,
      ].join(","));
    }
  }

  return rows.join("\n");
}

<<<<<<< HEAD
function csvSalesRate(trxs, menuList, at, hppForItem = null) {
  const map={};
  menuList.forEach(m=>{ map[m.nama]={nama:m.nama,qty:0,rev:0,modal:0}; });
  trxs.forEach(t=>{t.items.forEach(i=>{
    if(!map[i.nama]) map[i.nama]={nama:i.nama,qty:0,rev:0,modal:0};
    const modal = modalForItem(i, hppForItem);
    map[i.nama].qty+=i.qty; map[i.nama].rev+=i.harga*i.qty; map[i.nama].modal+=modal*i.qty;
  });});
=======
function csvSalesRate(trxs, menuList, at, hppForItem = null, categories = [], categoryTags = null) {
  const map={};
  menuList.forEach(m=>{ map[m.nama]={nama:m.nama,qty:0,qtyGratis:0,rev:0,modal:0,kategori:m.kategori}; });
  trxs.forEach(t=>{
    const netRevenues = trxNetRevenues(t);
    (t.items || []).forEach((i, idx)=>{
      if(!map[i.nama]) map[i.nama]={nama:i.nama,qty:0,qtyGratis:0,rev:0,modal:0,kategori:i.kategori};
      const modal = modalForItem(i, hppForItem);
      // Pendapatan agregat selalu ternet diskon transaksi; item gratis jadi Rp 0
      // tapi qty-nya tetap dihitung sebagai barang terjual.
      map[i.nama].qty+=i.qty;
      if (isFreeTrx(t)) map[i.nama].qtyGratis+=i.qty;
      map[i.nama].rev+=netRevenues[idx] || 0;
      map[i.nama].modal+=modal*i.qty;
      if (map[i.nama].kategori == null && i.kategori != null) map[i.nama].kategori = i.kategori;
    });
  });
>>>>>>> Multi-Branch-Store
  const sorted=Object.values(map).sort((a,b)=>b.qty-a.qty);
  const h="Peringkat,Nama Menu,Total Qty,Pendapatan (Rp),Modal (Rp),Laba (Rp),Status,Waktu Unduh";
  const rowsFn=(list)=>list.map((m,i)=>[i+1,`"${m.nama}"`,m.qty,m.rev,m.modal,m.rev-m.modal,m.qty===0?"BELUM TERJUAL":"Terjual",at].join(","));
  const blocks=(list)=>[
    "TOP 10 MENU TERLAKU", h, ...rowsFn(list.slice(0,10)), "",
    "TOP 10 MENU PALING SEDIKIT TERJUAL", h, ...rowsFn([...list].reverse().slice(0,10)), "",
    // Section kosong disembunyikan supaya CSV tidak penuh header tanpa isi.
    ...(list.some((m)=>m.qty===0) ? ["MENU BELUM TERJUAL SAMA SEKALI", h, ...rowsFn(list.filter((m)=>m.qty===0))] : []),
  ];

  // Fallback format lama bila belum ada konfigurasi tag.
  const config = categoryTags ? normalizeConfig(categoryTags) : null;
  if (!config) return blocks(sorted).join("\n");

  // Satu section per tag (Makanan, Minuman, dst) supaya peringkat tidak
  // mencampur tag. Urutan section ikut registry; menu tanpa tag masuk Lainnya.
  const buckets = new Map(config.registry.map((tag) => [tag.key, { label: tag.label, rows: [] }]));
  sorted.forEach((m) => {
    const tag = resolveItemTag(m, categories, config);
    (buckets.get(tag.key) || buckets.get("lainnya") || { rows: [] }).rows.push(m);
  });
  const out = [];
  buckets.forEach((bucket) => {
    if (!bucket.rows.length) return;
    out.push(`=== TAG: ${bucket.label} ===`, ...blocks(bucket.rows), "");
  });
  return out.join("\n");
}

function csvPerMenu(trxs, menuList, at, categories = [], categoryTags = null, hppForItem = null) {
<<<<<<< HEAD
  const h="Nama Menu,Kategori,Harga Jual,Modal,Total Qty,Pendapatan,Total Modal,Laba,Margin (%),Status,Waktu Unduh";
  const map={};
  trxs.forEach(t=>{t.items.forEach(i=>{
    if(!map[i.nama]) map[i.nama]={qty:0,rev:0,modal:0};
    const modal = modalForItem(i, hppForItem);
    map[i.nama].qty+=i.qty; map[i.nama].rev+=i.harga*i.qty; map[i.nama].modal+=modal*i.qty;
  });});
  const rowOf = (m) => {
    const d=map[m.nama]||{qty:0,rev:0,modal:0};
    const laba=d.rev-d.modal; const margin=d.rev>0?((laba/d.rev)*100).toFixed(1):"N/A";
    const status=d.qty===0?"Belum Terjual":"Terjual";
    const catLabel = getCategoryLabel(m.kategori, categories);
    return [`"${m.nama}"`,catLabel,m.harga,m.modal||0,d.qty,d.rev,d.modal,laba,margin,status,at].join(",");
=======
  // Kolom "Qty Gratis" hanya muncul bila periode ini memuat transaksi gratis,
  // supaya ekspor data tanpa diskon tetap identik byte-per-byte.
  const hasFree = trxs.some(isFreeTrx);
  const h = hasFree
    ? "Nama Menu,Kategori,Harga Jual,Modal,Total Qty,Qty Gratis,Pendapatan,Total Modal,Laba,Margin (%),Status,Waktu Unduh"
    : "Nama Menu,Kategori,Harga Jual,Modal,Total Qty,Pendapatan,Total Modal,Laba,Margin (%),Status,Waktu Unduh";
  const map={};
  trxs.forEach(t=>{
    const netRevenues = trxNetRevenues(t);
    (t.items || []).forEach((i, idx)=>{
      if(!map[i.nama]) map[i.nama]={qty:0,qtyGratis:0,rev:0,modal:0};
      const modal = modalForItem(i, hppForItem);
      map[i.nama].qty+=i.qty;
      if (isFreeTrx(t)) map[i.nama].qtyGratis+=i.qty;
      map[i.nama].rev+=netRevenues[idx] || 0;
      map[i.nama].modal+=modal*i.qty;
    });
  });
  const gratisCells = (d) => hasFree ? [d.qtyGratis || 0] : [];
  const rowOf = (m) => {
    const d=map[m.nama]||{qty:0,qtyGratis:0,rev:0,modal:0};
    const rev = d.rev;
    const laba=rev-d.modal; const margin=rev>0?((laba/rev)*100).toFixed(1):"N/A";
    const status=d.qty===0?"Belum Terjual":"Terjual";
    const catLabel = getCategoryLabel(m.kategori, categories);
    return [`"${m.nama}"`,catLabel,m.harga,m.modal||0,d.qty,...gratisCells(d),rev,d.modal,laba,margin,status,at].join(",");
>>>>>>> Multi-Branch-Store
  };
  // Segmented rows memakai HARGA AKTUAL dari transaksi, bukan harga katalog:
  // modifier dan tier harga sudah masuk ke item.harga, jadi memakai harga
  // katalog akan membuat "Harga Satuan" tidak cocok dengan "Total".
  const soldRowOf = (row) => {
<<<<<<< HEAD
    const d = map[row.nama] || { qty: 0, rev: 0, modal: 0 };
    const laba = d.rev - d.modal;
    const margin = d.rev > 0 ? ((laba / d.rev) * 100).toFixed(1) : "N/A";
    const unitPrice = d.qty > 0 ? Math.round(d.rev / d.qty) : row.hargaSatuan;
    const unitModal = d.qty > 0 ? Math.round(d.modal / d.qty) : 0;
    return [`"${row.nama}"`,row.kategori,unitPrice,unitModal,d.qty,d.rev,Math.round(d.modal),laba,margin,"Terjual",at].join(",");
=======
    const d = map[row.nama] || { qty: 0, qtyGratis: 0, rev: 0, modal: 0 };
    const rev = d.rev;
    const laba = rev - d.modal;
    const margin = rev > 0 ? ((laba / rev) * 100).toFixed(1) : "N/A";
    const unitPrice = d.qty > 0 ? Math.round(rev / d.qty) : row.hargaSatuan;
    const unitModal = d.qty > 0 ? Math.round(d.modal / d.qty) : 0;
    return [`"${row.nama}"`,row.kategori,unitPrice,unitModal,d.qty,...gratisCells(d),rev,Math.round(d.modal),laba,margin,"Terjual",at].join(",");
>>>>>>> Multi-Branch-Store
  };
  const subtotalTotal = trxs.reduce((sum, trx) => sum + Number(trx.subtotal || 0) - Number(trx.discount || 0), 0);
  const serviceTotal = trxs.reduce((sum, trx) => sum + (Number(trx.service) || 0), 0);
  const pajakTotal = trxs.reduce((sum, trx) => sum + (Number(trx.pajak) || 0), 0);
  const ringkasan = ["","RINGKASAN TRANSAKSI","Komponen,Total (Rp)",`Hasil Bersih (Subtotal),${subtotalTotal}`,`Total Biaya Service,${serviceTotal}`,`Total Biaya Pajak,${pajakTotal}`];

  // Segmentasi per tag: menu dikelompokkan menurut tag kategorinya, urut
  // sesuai registry. Menu tanpa kategori dikenal masuk Lainnya. Bila
  // categoryTags tidak diberikan, format lama dipakai apa adanya.
  if (!categoryTags) return [h,...menuList.map(rowOf),...ringkasan].join("\n");
  const sections = buildTagSections(trxs, categories, categoryTags);
  if (!sections.length) return [h,...menuList.map(rowOf),...ringkasan].join("\n");
  const out = [];
  sections.forEach((section) => {
    out.push(`=== TAG: ${section.label} ===`);
    out.push(`No,${h}`);
    out.push(...(section.rows || []).map((row, index) => `${index + 1},${soldRowOf(row)}`));
<<<<<<< HEAD
    out.push(`TOTAL,${section.label},,,,${section.qty},${section.total},,,,,`);
=======
    out.push(`TOTAL,${section.label},,,,${section.qty},${hasFree ? `${section.rows.reduce((sum, r) => sum + (r.qtyGratis || 0), 0)},` : ""}${section.total},,,,,`);
>>>>>>> Multi-Branch-Store
    out.push("");
  });
  out.push(...ringkasan);
  return out.join("\n");
}

// Stock Report CSV - Laporan Stok
<<<<<<< HEAD
function csvStok(menuList, categories = [], at, bahanRows = null) {
  const h = "Nama Menu,Kategori,Harga Jual,Modal,Stok Tersedia,Status,Waktu Unduh";
  const rows = menuList.map(m => {
    const catLabel = getCategoryLabel(m.kategori, categories);
    const stok = m.stok === null ? "Tidak Dibatasi" : String(m.stok || 0);
    const status = m.stok === null ? "Tidak Dibatasi" : (m.stok <= 0 ? "HABIS" : m.stok <= 5 ? "RENDAH" : "TERSEDIA");
    return [`"${m.nama}"`, catLabel, m.harga, m.modal || 0, stok, status, at].join(",");
  });
    const out = [h, ...rows];
  if (bahanRows && bahanRows.length) {
    out.push("", "STOK BAHAN BAKU (RESEP HPP)",
      "Nama Bahan,Satuan,Stok Tersedia,Stok Minimum,Harga Satuan,Nilai Stok,Dipakai di Menu,Status,Waktu Unduh");
    bahanRows.forEach(b => {
      const status = b.stok <= 0 ? "HABIS" : (b.minStok > 0 && b.stok <= b.minStok) ? "RENDAH" : "TERSEDIA";
      out.push([`"${b.nama}"`, b.satuan, b.stok, b.minStok, b.hargaSatuan, b.stok * b.hargaSatuan, `"${b.dipakai.join("|")}"`, status, at].join(","));
=======
// Stok tersedia + barang keluar (terjual/gratis) dalam satu file, menggantikan
// CSV Barang Keluar. Bagian menu dipisah per tag; bahan resep HPP di akhir.
// Transaksi gratis tetap dihitung sebagai barang keluar supaya stok dan
// penjualan cocok. Kolom nilai memakai qty yang sama dengan kolom qty.
// ponytail: nilai menu = qty × modal KATALOG saat ini, bukan snapshot per
// transaksi; item bermodifier dengan recipeEffects bisa beda dari HPP aktual
// per trx. Upgrade path: agregasi modalForItem per baris trx.
function csvStok(menuList, categories = [], at, bahanRows = null, trxs = [], categoryTags = null, modalOf = null) {
  const modalFor = typeof modalOf === "function" ? modalOf : (m) => Number(m?.modal) || 0;
  // Agregasi qty keluar per nama menu. Menu yang sudah dihapus tidak
  // ditampilkan lagi walau ada penjualan lamanya (laporan ini tentang stok
  // katalog saat ini).
  // shortcut: penjualan menu terhapus tidak masuk total, tampilkan baris
  // "item tak dikenal" kalau nanti perlu rekonsiliasi qty penuh.
  const sold = new Map();
  (Array.isArray(trxs) ? trxs : []).forEach((t) => {
    const free = isFreeTrx(t);
    (t.items || []).forEach((i) => {
      const nama = String(i?.nama || "").trim();
      const qty = Number(i?.qty) || 0;
      if (!nama || !qty) return;
      const entry = sold.get(nama) || { qty: 0, qtyGratis: 0 };
      entry.qty += qty;
      if (free) entry.qtyGratis += qty;
      sold.set(nama, entry);
    });
  });

  const h = "Nama Menu,Kategori,Harga Jual,Modal,Stok Tersedia,Qty Terjual,Qty Gratis,Total Qty Keluar,Harga Terjual,Harga Gratis,Harga Total,Status,Waktu Unduh";
  const rowOf = (m) => {
    const d = sold.get(String(m.nama || "").trim()) || { qty: 0, qtyGratis: 0 };
    const catLabel = getCategoryLabel(m.kategori, categories);
    const stok = m.stok === null ? "Tidak Dibatasi" : String(m.stok || 0);
    const status = m.stok === null ? "Tidak Dibatasi" : (m.stok <= 0 ? "HABIS" : m.stok <= 5 ? "RENDAH" : "TERSEDIA");
    const terjual = d.qty - d.qtyGratis;
    const modal = modalFor(m);
    return [`"${m.nama}"`, catLabel, m.harga, modal, stok, terjual, d.qtyGratis, d.qty,
      Math.round(terjual * modal), Math.round(d.qtyGratis * modal), Math.round(d.qty * modal), status, at].join(",");
  };

  const out = [];
  const config = categoryTags ? normalizeConfig(categoryTags) : null;
  if (!config) {
    out.push(h, ...(menuList || []).map(rowOf));
  } else {
    const buckets = new Map(config.registry.map((tag) => [tag.key, { label: tag.label, rows: [] }]));
    (menuList || []).forEach((m) => {
      const tag = resolveItemTag(m, categories, config);
      (buckets.get(tag.key) || buckets.get("lainnya") || { rows: [] }).rows.push(m);
    });
    buckets.forEach((bucket) => {
      if (!bucket.rows.length) return;
      out.push(`=== TAG: ${bucket.label} ===`, h, ...bucket.rows.map(rowOf), "");
    });
  }

  if (bahanRows && bahanRows.length) {
    if (out.length && out[out.length - 1] !== "") out.push("");
    out.push("STOK BAHAN BAKU (RESEP HPP)",
      "Nama Bahan,Satuan,Stok Tersedia,Stok Minimum,Harga Satuan,Nilai Stok,Qty Terjual,Qty Gratis,Total Qty Keluar,Harga Terjual,Harga Gratis,Harga Total,Dipakai di Menu,Status,Waktu Unduh");
    bahanRows.forEach((b) => {
      const status = b.stok <= 0 ? "HABIS" : (b.minStok > 0 && b.stok <= b.minStok) ? "RENDAH" : "TERSEDIA";
      const qty = Number(b.qty) || 0;
      const gratis = Number(b.qtyGratis) || 0;
      const terjual = qty - gratis;
      const hargaSatuan = Number(b.hargaSatuan) || 0;
      // satuan bahan bisa pecahan (kg/liter) → rupiah dibulatkan.
      out.push([`"${b.nama}"`, b.satuan, b.stok, b.minStok, b.hargaSatuan, b.stok * b.hargaSatuan, terjual, gratis, qty,
        Math.round(terjual * hargaSatuan), Math.round(gratis * hargaSatuan), Math.round(qty * hargaSatuan),
        `"${(b.dipakai || []).join("|")}"`, status, at].join(","));
>>>>>>> Multi-Branch-Store
    });
  }
  return out.join("\n");
}

function csvMetodeBayar(trxs, at, paymentMethods = []) {
  const normalize = m => {
    if (!m || typeof m !== "string") return "cash";
    return m === "transfer-bca" ? "debit-bca" : m === "qris" ? "qris-bca" : m;
  };
  // Transaksi diskon 100% tidak punya nominal, jadi dipisah ke baris sendiri
  // supaya tetap terlihat jumlahnya tanpa mengotori pendapatan per metode.
  const GRATIS_KEY = "__gratis";
  const GRATIS_LABEL = "Gratis (Diskon 100%)";
  const keyOf = (t) => isFreeTrx(t) ? GRATIS_KEY : normalize(t.metodeBayar);
  const hasFree = trxs.some(isFreeTrx);

  const seenMethods = new Set();
  trxs.forEach(t => {
    const key = keyOf(t);
    seenMethods.add(key);
  });

  const METHODS = [
    ...new Set([
      ...paymentMethods.map(m => normalize(m.key)),
      ...Array.from(seenMethods),
      "cash",
      "debit-bca",
      "debit-bni",
      "qris-bca",
      "qris-bni",
      ...(hasFree ? [GRATIS_KEY] : []),
    ])
  ];

  const LABELS_M = Object.fromEntries([
    ...paymentMethods.map(m => [normalize(m.key), m.label]),
    ...trxs.map(t => [keyOf(t), keyOf(t) === GRATIS_KEY ? GRATIS_LABEL : getPaymentMethodLabel(t.metodeBayar, paymentMethods, t.metodeBayarLabel)])
  ]);

  const getLabel = (key) => key === GRATIS_KEY ? GRATIS_LABEL : (LABELS_M[key] ?? getPaymentMethodLabel(key, paymentMethods));

  // Per hari per metode
  const byDay = {};
  trxs.forEach(t => {
    const k = `${t.hari}||${t.tgl} ${t.bln} ${t.thn}`;
    const m = keyOf(t);
    if(!byDay[k]) byDay[k] = {hari:t.hari, tgl:`${t.tgl} ${t.bln} ${t.thn}`, data:{}};
    if(!byDay[k].data[m]) byDay[k].data[m] = {trx:0,total:0};
    byDay[k].data[m].trx++;
    byDay[k].data[m].total += t.total;
  });

  const h = "Hari,Tanggal,Metode Bayar,Jumlah Trx,Total Pendapatan (Rp),Waktu Unduh";
  const rows = [];
  Object.values(byDay).forEach(day => {
    METHODS.forEach(m => {
      const d = day.data[m];
      if(d) rows.push([day.hari, day.tgl, getLabel(m), d.trx, d.total, at].join(","));
    });
    rows.push("");
  });

  // Ringkasan total
  const sumRows = METHODS.map(m => {
    const filtered = trxs.filter(t => keyOf(t)===m);
    const tot = filtered.reduce((s,t)=>s+t.total,0);
    return ["TOTAL","Semua Hari", getLabel(m), filtered.length, tot, at].join(",");
  });
  const grandTotal = trxs.reduce((s,t)=>s+t.total,0);
  sumRows.push(["GRAND TOTAL","","Semua Metode",trxs.length,grandTotal,at].join(","));

return ["=== DETAIL PER HARI ===", h, ...rows, "=== RINGKASAN TOTAL ===", h, ...sumRows].join("\n");
}




// Restock Report CSV — daftar belanja untuk item yang habis / stok menipis.
function csvRestock(restockRows = [], at) {
  const h = "Nama Menu,Kategori,Stok Saat Ini,Status,Saran Restock (Qty),Waktu Unduh";
  const rows = restockRows.map((r) => {
    const status = r.level === "out" ? "HABIS" : "STOK MENIPIS";
    return [`"${r.nama}"`, r.kategori || "", r.stok, status, r.suggestQty, at].join(",");
  });
  return [h, ...rows].join("\n");
}

<<<<<<< HEAD
export {csvByDay,TRX_HEADER, LAP_HEADER, csvLaporan, csvPettyCashReport, csvSalesRate, csvPerMenu, csvMetodeBayar, csvStok, csvRestock, trxRow};
=======
export {csvByDay,TRX_HEADER, TRX_SUMMARY_HEADER, trxSummaryRow, receiptExtraFields, trxHeaderWith, LAP_HEADER, LAP_HEADER_GRATIS, csvLaporan, csvPettyCashReport, csvSalesRate, csvPerMenu, csvMetodeBayar, csvStok, csvRestock, trxRow};
>>>>>>> Multi-Branch-Store
