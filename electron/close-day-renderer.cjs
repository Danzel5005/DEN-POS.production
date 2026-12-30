// close-day-renderer.cjs — renderer Laporan Tutup Hari (POS).
// Input HANYA ReportData (tanpa akses DB). Satu layout teks bersama untuk
// jalur ESC/POS dan HTML supaya isi & angka kedua jalur identik.

const rupiah = (n) => {
  const value = Math.round(Number(n) || 0);
  const abs = Math.abs(value).toLocaleString("id-ID");
  return value < 0 ? `(${abs})` : abs;
};
const pct = (n) => `${String(Number(n) || 0).replace(".", ",")}%`;
const taxLabel = (name, rate) => (rate === null ? name : `${name} ${pct(rate)}`);
const colsForWidth = (paperWidth) => (Number(paperWidth) <= 58 ? 32 : 48);

const JENIS_TEXT = {
  NORMAL: "NORMAL",
  TANPA_TRANSAKSI: "TANPA TRANSAKSI",
  PERBAIKAN_UJI_COBA: "PERBAIKAN–UJI COBA",
  CAMPURAN: "CAMPURAN",
};

function wrapText(text, width) {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= width) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      if (word.length <= width) line = word;
      else {
        for (let i = 0; i < word.length; i += width) lines.push(word.slice(i, i + width));
        line = "";
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

// Baris kiri-kanan: label di-wrap, angka tetap rata kanan. Tidak ada baris > cols.
function kvLines(label, value, cols) {
  const v = String(value ?? "");
  const labelWidth = cols - v.length - 1;
  if (labelWidth >= 8) {
    const wrapped = wrapText(label, labelWidth);
    return wrapped.map((line, idx) => {
      if (idx < wrapped.length - 1) return line;
      const pad = Math.max(1, cols - line.length - v.length);
      return `${line}${" ".repeat(pad)}${v}`;
    });
  }
  return [...wrapText(label, cols), ...wrapText(v, cols).map((line) => line.padStart(cols, " "))];
}

// Tengahkan terhadap lebar ISI laporan (cols). Jangan digabung dengan
// alignCenter printer / text-align HTML: center dua kali menggeser header ke kanan.
function padCenter(line, cols) {
  return `${" ".repeat(Math.max(0, Math.floor((cols - line.length) / 2)))}${line}`;
}

// layoutReport — daftar blok { type, text } untuk dua jalur render.
// type: "center" | "bold-center" | "kv" | "bold-kv" | "line" | "double" | "small" | "blank"
function layoutReport(reportData, paperWidth) {
  const r = reportData || {};
  const cols = colsForWidth(paperWidth);
  const blocks = [];
  const center = (text, bold = false) => wrapText(text, cols).forEach((t) => blocks.push({ type: bold ? "bold-center" : "center", text: t }));
  const kv = (label, value, bold = false) => kvLines(label, value, cols).forEach((t) => blocks.push({ type: bold ? "bold-kv" : "kv", text: t }));
  const line = (text = "") => wrapText(text, cols).forEach((t) => blocks.push({ type: "text", text: t }));
  const small = (text) => wrapText(text, cols).forEach((t) => blocks.push({ type: "small", text: t }));
  const sep = (type) => blocks.push({ type, text: type === "double" ? "=".repeat(cols) : "-".repeat(cols) });

  const header = r.header || {};
  const meta = r.meta || {};
  center(header.storeName || "Warung", true);
  if (header.address) center(header.address);
  center(header.title || "LAPORAN TUTUP HARI (POS)", true);
  if (header.subtitle) center(header.subtitle, true);
  blocks.push({ type: "blank", text: "" });
  kv("Tanggal", `${meta.tanggal || "-"}${meta.hari ? ` (${meta.hari})` : ""}`);
  kv("Shift No.", String(meta.shiftNo ?? "-"));
  if (meta.jumlahShift) kv("Jumlah shift", String(meta.jumlahShift));
  kv("Buka / tutup POS", `${meta.buka || "-"} / ${meta.tutup || "-"}`);
  kv("Kasir buka / tutup", `${meta.kasirBuka || "-"} / ${meta.kasirTutup || "-"}`);
  kv("Jenis shift", JENIS_TEXT[meta.jenisShift] || "NORMAL");
  sep("double");

  // A. SALES
  const sales = r.sales || {};
  const normal = sales.normal || {};
  const diskon = sales.diskon || {};
  blocks.push({ type: "bold", text: "A. SALES" });
  line("A1. Sales normal");
  kv("Table / Pax", `${Number(normal.trx) || 0} / ${Number(normal.pax) || 0}`);
  for (const tag of Array.isArray(normal.tags) ? normal.tags : []) kv(tag.label, rupiah(tag.nilai));
  kv("Subtotal normal", rupiah(normal.subtotal), true);
  sep("line");
  line("A2. Sales dengan diskon");
  kv("Table / Pax", `${Number(diskon.trx) || 0} / ${Number(diskon.pax) || 0}`);
  for (const tag of Array.isArray(diskon.tags) ? diskon.tags : []) kv(tag.label, rupiah(tag.nilai));
  kv("Harga menu sebelum diskon", rupiah(diskon.sebelum));
  for (const p of Array.isArray(diskon.potongan) ? diskon.potongan : []) {
    kv(p.label || `Diskon ${p.jenis || ""}`, `(${rupiah(Math.abs(Number(p.nilai) || 0))})`);
  }
  kv("Subtotal setelah diskon", rupiah(diskon.subtotal), true);
  sep("line");
  kv("TOTAL SALES", rupiah(sales.totalSales), true);
  if (sales.service?.enabled) {
    kv(taxLabel("Service charge", sales.service.rate), rupiah(sales.service.nilai));
    kv("Total sales + service", rupiah(sales.totalSales + sales.service.nilai));
  }
  if (sales.pb1?.enabled) kv(taxLabel("PB1", sales.pb1.rate), rupiah(sales.pb1.nilai));
  kv("TOTAL KOTOR", rupiah(sales.totalKotor), true);
  sep("line");
  for (const p of Array.isArray(sales.pembayaran) ? sales.pembayaran : []) {
    kv(p.batch ? `${p.metode} (batch ${p.batch})` : p.metode, rupiah(p.nilai));
  }
  kv("TOTAL BAYAR", rupiah(sales.totalBayar), true);
  if (sales.selisih) kv("Selisih vs total kotor", rupiah(sales.selisih));
  sep("line");
  kv("Jumlah transaksi (bill)", String(Number(sales.bill) || 0));
  kv("Rata-rata / bill (table)", rupiah(sales.rataBill));
  kv("Rata-rata / pax", rupiah(sales.rataPax));
  sep("double");

  // B. NON-SALES
  const nonSales = r.nonSales || {};
  blocks.push({ type: "bold", text: "B. NON-SALES" });
  small("Bukan pendapatan. Tanpa PB1 dan service charge.");
  small("Angka: harga menu | modal bahan.");
  for (const row of Array.isArray(nonSales.rows) ? nonSales.rows : []) {
    const label = `${row.kode} ${row.label || ""} (${Number(row.qty) || 0})`;
    kv(label, `${rupiah(row.harga)} | ${rupiah(row.biaya)}`);
  }
  kv("TOTAL NON-SALES", `${rupiah(nonSales.total?.harga)} | ${rupiah(nonSales.total?.biaya)}`, true);
  small("Setiap baris wajib: nama penyetuju + keterangan.");
  sep("line");
  const voidInfo = nonSales.void || {};
  kv("Void jumlah / nilai", `${Number(voidInfo.qty) || 0} / ${rupiah(voidInfo.nilai)}`);
  kv("Disetujui oleh", voidInfo.approvedBy || "-");
  sep("double");

  // C. PEMAKAIAN BAHAN BAKU
  const bahan = r.bahan || {};
  blocks.push({ type: "bold", text: "C. PEMAKAIAN BAHAN BAKU" });
  kv("Untuk sales", rupiah(bahan.sales));
  kv("Untuk non-sales", rupiah(bahan.nonSales));
  kv("TOTAL BIAYA BAHAN", rupiah(bahan.total), true);
  kv("Food cost % sales", pct(bahan.foodCostPct));
  sep("double");

  // D. PETTY CASH
  const petty = r.pettyCash || {};
  blocks.push({ type: "bold", text: "D. PETTY CASH" });
  kv("Saldo bawaan shift sebelumnya", rupiah(petty.saldoBawaan));
  kv("Tambahan modal", rupiah(petty.tambahanModal));
  kv("Total modal", rupiah(petty.totalModal));
  kv("Pengeluaran", `(${rupiah(petty.pengeluaran)})`);
  if (petty.tidakTerbawa) kv("Tidak terbawa antar shift", rupiah(-petty.tidakTerbawa));
  kv("SISA PETTY CASH", rupiah(petty.sisa), true);
  sep("double");

  // Footer
  const footer = r.footer || {};
  const printedAt = footer.printedAt ? new Date(footer.printedAt) : new Date();
  const pad2 = (n) => String(n).padStart(2, "0");
  const stamp = `${pad2(printedAt.getDate())}/${pad2(printedAt.getMonth() + 1)}/${printedAt.getFullYear()} ${pad2(printedAt.getHours())}:${pad2(printedAt.getMinutes())}`;
  center(footer.printNo === null ? `Dicetak ${stamp}` : `Dicetak ${stamp} | Cetakan ke-${Number(footer.printNo) || 1}`, true);

  return blocks;
}

// renderText — representasi teks murni (untuk self-check / debug).
function renderText(reportData, paperWidth = 80) {
  const cols = colsForWidth(paperWidth);
  return layoutReport(reportData, paperWidth)
    .map((b) => (b.type === "center" || b.type === "bold-center" ? padCenter(b.text, cols) : b.text)).join("\n");
}

// renderEscPos — tulis langsung ke instance ThermalPrinter yang sudah ada
// (jalur print-receipt-escpos), TANPA executeEscPosInChunks.
function renderEscPos(reportData, printer, paperWidth = 80) {
  if (!printer) throw new Error("Printer ESC/POS tidak tersedia");
  const cols = colsForWidth(paperWidth);
  printer.alignLeft();
  for (const block of layoutReport(reportData, paperWidth)) {
    switch (block.type) {
      case "center":
        printer.println(padCenter(block.text, cols)); break;
      case "bold-center":
        printer.bold(true); printer.println(padCenter(block.text, cols)); printer.bold(false); break;
      case "bold":
        printer.bold(true); printer.println(block.text); printer.bold(false); break;
      case "bold-kv":
        printer.bold(true); printer.println(block.text); printer.bold(false); break;
      case "small":
        if (typeof printer.setTextNormal === "function") printer.setTextNormal();
        printer.println(block.text);
        break;
      case "blank":
        printer.println(""); break;
      default:
        printer.println(block.text);
    }
  }
  printer.cut();
  return true;
}

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// renderHtml — dokumen HTML untuk jalur HTML/print-receipt.
// format "a4" (simpan PDF): layout 48 kolom, font 11pt, di tengah halaman A4.
function renderHtml(reportData, paperWidth = 80, format = "receipt") {
  const a4 = format === "a4";
  if (a4) paperWidth = 80;
  const width = Math.min(210, Math.max(30, Math.round(Number(paperWidth) || 80)));
  const blocks = layoutReport(reportData, paperWidth);
  // Lebar karakter Courier New = 0,6em: font dihitung agar satu baris penuh muat
  // di area cetak (lebar - padding 2x3mm) dan kolom angka tidak patah.
  const fontMm = Math.floor(((width - 6) / (colsForWidth(paperWidth) * 0.602)) * 100) / 100;
  const body = [];
  for (const block of blocks) {
    if (block.type === "blank") { body.push('<div class="blank"></div>'); continue; }
    if (block.type === "line") { body.push('<div class="sep-dash">' + "-".repeat(colsForWidth(paperWidth)) + "</div>"); continue; }
    if (block.type === "double") { body.push('<div class="sep-double">' + "=".repeat(colsForWidth(paperWidth)) + "</div>"); continue; }
    const cls = block.type === "center" ? "center" : block.type === "bold-center" ? "center bold" : block.type === "bold" || block.type === "bold-kv" ? "bold" : block.type === "small" ? "small" : "row";
    body.push(`<div class="${cls}">${escapeHtml(block.text)}</div>`);
  }
  const pageCss = a4
    ? `@page { size:A4; margin:14mm; }
  body { font-family:'Courier New',ui-monospace,Menlo,monospace; font-size:11pt; width:${colsForWidth(paperWidth) * 0.602}em; margin:0 auto; color:#1c1c1c; background:#fff; }`
    : `body { font-family:'Courier New',ui-monospace,Menlo,monospace; font-size:${fontMm}mm; width:${width}mm; padding:3mm; color:#1c1c1c; background:#fff; }
  @media print { @page { size:${width}mm auto; margin:0; } body { width:${width}mm; padding:3mm; } }`;
  return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><title>LAPORAN TUTUP HARI (POS)</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  ${pageCss}
  .row, .center, .bold, .small, .sep-dash, .sep-double, .blank { white-space:pre-wrap; overflow-wrap:anywhere; line-height:1.35; }
  .center { text-align:center; }
  .bold { font-weight:700; }
  .small { font-size:.85em; }
  .sep-dash, .sep-double { white-space:pre; overflow:hidden; }
  .blank { height:4px; }
</style></head>
<body>
${body.join("\n")}
</body></html>`;
}

module.exports = { layoutReport, renderText, renderEscPos, renderHtml, rupiah, pct, colsForWidth, wrapText };
