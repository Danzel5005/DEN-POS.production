// close-day-renderer.cjs — renderer Laporan Tutup Hari (POS).
// Input HANYA ReportData (tanpa akses DB). Satu layout teks bersama untuk
// jalur ESC/POS dan HTML supaya isi & angka kedua jalur identik.

const rupiah = (n) => {
  const value = Math.round(Number(n) || 0);
  const abs = Math.abs(value).toLocaleString("id-ID");
  return value < 0 ? `(${abs})` : abs;
};
const pct = (n) => `${String(Number(n) || 0).replace(".", ",")}%`;
const colsForWidth = (paperWidth) => (Number(paperWidth) <= 58 ? 32 : 48);

const JENIS_TEXT = {
  NORMAL: "NORMAL",
  TANPA_TRANSAKSI: "TANPA TRANSAKSI",
  PERBAIKAN_UJI_COBA: "PERBAIKAN–UJI COBA",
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

function centerLines(text, cols) {
  return wrapText(text, cols).map((line) => {
    const left = Math.floor((cols - line.length) / 2);
    return `${" ".repeat(Math.max(0, left))}${line}`;
  });
}

// layoutReport — daftar blok { type, text } untuk dua jalur render.
// type: "center" | "bold-center" | "kv" | "bold-kv" | "line" | "double" | "small" | "blank"
function layoutReport(reportData, paperWidth) {
  const r = reportData || {};
  const cols = colsForWidth(paperWidth);
  const blocks = [];
  const center = (text, bold = false) => centerLines(text, cols).forEach((t) => blocks.push({ type: bold ? "bold-center" : "center", text: t }));
  const kv = (label, value, bold = false) => kvLines(label, value, cols).forEach((t) => blocks.push({ type: bold ? "bold-kv" : "kv", text: t }));
  const line = (text = "") => wrapText(text, cols).forEach((t) => blocks.push({ type: "text", text: t }));
  const small = (text) => wrapText(text, cols).forEach((t) => blocks.push({ type: "small", text: t }));
  const sep = (type) => blocks.push({ type, text: type === "double" ? "=".repeat(cols) : "-".repeat(cols) });

  const header = r.header || {};
  const meta = r.meta || {};
  center(header.storeName || "Warung", true);
  if (header.address) center(header.address);
  center(header.title || "LAPORAN TUTUP HARI (POS)", true);
  blocks.push({ type: "blank", text: "" });
  kv("Tanggal", `${meta.tanggal || "-"} (${meta.hari || "-"})`);
  kv("Shift No.", String(meta.shiftNo ?? "-"));
  kv("Buka / tutup POS", `${meta.buka || "-"} / ${meta.tutup || "-"}`);
  kv("Kasir buka / tutup", `${meta.kasirBuka || "-"} / ${meta.kasirTutup || "-"}`);
  kv("Jenis shift", meta.jenisShift || "NORMAL");
  small(`(${JENIS_TEXT[meta.jenisShift] || "NORMAL"})`);
  sep("double");

  // A. SALES
  const sales = r.sales || {};
  const normal = sales.normal || {};
  const diskon = sales.diskon || {};
  blocks.push({ type: "bold", text: "A. SALES (ADA PEMBAYARAN)" });
  line("A1. Sales normal");
  kv("Transaksi / tamu", `${Number(normal.trx) || 0} / ${Number(normal.pax) || 0}`);
  kv("Makanan", rupiah(normal.makanan));
  kv("Minuman non-alkohol", rupiah(normal.minumanNonAlkohol));
  kv("Alkohol", rupiah(normal.alkohol));
  kv("Subtotal normal", rupiah(normal.subtotal), true);
  sep("line");
  line("A2. Sales dengan diskon");
  kv("Transaksi / tamu", `${Number(diskon.trx) || 0} / ${Number(diskon.pax) || 0}`);
  kv("Harga menu sebelum diskon", rupiah(diskon.sebelum));
  for (const p of Array.isArray(diskon.potongan) ? diskon.potongan : []) {
    kv(p.label || `Diskon ${p.jenis || ""}`, `(${rupiah(Math.abs(Number(p.nilai) || 0))})`);
  }
  kv("Subtotal setelah diskon", rupiah(diskon.subtotal), true);
  sep("line");
  kv("TOTAL SALES (harga menu bersih)", rupiah(sales.totalSales), true);
  if (sales.pb1?.enabled) kv(`PB1 ${pct(sales.pb1.rate)}`, rupiah(sales.pb1.nilai));
  if (sales.service?.enabled) kv(`Service charge ${pct(sales.service.rate)}`, rupiah(sales.service.nilai));
  kv("TOTAL KOTOR", rupiah(sales.totalKotor), true);
  sep("line");
  for (const p of Array.isArray(sales.pembayaran) ? sales.pembayaran : []) {
    kv(p.batch ? `${p.metode} (batch ${p.batch})` : p.metode, rupiah(p.nilai));
  }
  kv("TOTAL BAYAR", rupiah(sales.totalBayar), true);
  kv("Selisih vs total kotor", rupiah(sales.selisih));
  sep("double");

  // B. NON-SALES
  const nonSales = r.nonSales || {};
  blocks.push({ type: "bold", text: "B. NON-SALES (TANPA PEMBAYARAN)" });
  small("Bukan pendapatan. Tanpa PB1 dan service charge.");
  for (const row of Array.isArray(nonSales.rows) ? nonSales.rows : []) {
    const label = `${row.kode} ${row.label || ""} (${Number(row.qty) || 0})`;
    kv(label, `${rupiah(row.harga)} | ${rupiah(row.biaya)}`);
  }
  kv("TOTAL NON-SALES", `${rupiah(nonSales.total?.harga)} | ${rupiah(nonSales.total?.biaya)}`, true);
  small("Setiap baris wajib: nama penyetuju + keterangan.");
  sep("line");
  const voidInfo = nonSales.void || {};
  kv("Void (dibatalkan) Jumlah / nilai", `${Number(voidInfo.qty) || 0} / ${rupiah(voidInfo.nilai)}`);
  kv("Disetujui oleh", voidInfo.approvedBy || "-");
  sep("double");

  // C. PEMAKAIAN BAHAN BAKU
  const bahan = r.bahan || {};
  blocks.push({ type: "bold", text: "C. PEMAKAIAN BAHAN BAKU" });
  kv("Untuk sales", rupiah(bahan.sales));
  kv("Untuk non-sales", rupiah(bahan.nonSales));
  kv("TOTAL BIAYA BAHAN", rupiah(bahan.total), true);
  kv("Food cost % sales", pct(bahan.foodCostPct));
  small("Per kategori (makanan / minuman / alkohol) dan per item: lihat lampiran.");
  sep("double");

  // D. KAS TUNAI
  const kas = r.kas || {};
  blocks.push({ type: "bold", text: "D. KAS TUNAI MENURUT SISTEM" });
  kv("Tunai diterima", rupiah(kas.tunaiDiterima));
  kv("Kas keluar tercatat di POS", rupiah(kas.kasKeluar));
  kv("KAS SEHARUSNYA", rupiah(kas.kasSeharusnya), true);
  small("(belum termasuk modal kasir awal)");
  sep("double");

  // Footer
  const footer = r.footer || {};
  const printedAt = footer.printedAt ? new Date(footer.printedAt) : new Date();
  const pad2 = (n) => String(n).padStart(2, "0");
  const stamp = `${pad2(printedAt.getDate())}/${pad2(printedAt.getMonth() + 1)}/${printedAt.getFullYear()} ${pad2(printedAt.getHours())}:${pad2(printedAt.getMinutes())}`;
  center(`Dicetak ${stamp} | Cetakan ke-${Number(footer.printNo) || 1}`, true);

  // LAMPIRAN — dipisah jelas (potong kertas / pemisah).
  const lampiran = bahan.lampiran || {};
  blocks.push({ type: "cut", text: "" });
  center("LAMPIRAN — PEMAKAIAN BAHAN BAKU", true);
  line("Per kategori:");
  for (const k of Array.isArray(lampiran.kategori) ? lampiran.kategori : []) {
    kv(k.nama, rupiah(k.biaya));
  }
  sep("line");
  line("Per item:");
  for (const it of Array.isArray(lampiran.item) ? lampiran.item : []) {
    kv(`${it.nama} (${Number(it.qty) || 0})`, rupiah(it.biaya));
  }
  kv("TOTAL BIAYA BAHAN", rupiah(bahan.total), true);
  blocks.push({ type: "cut", text: "" });
  return blocks;
}

// renderText — representasi teks murni (untuk self-check / debug).
function renderText(reportData, paperWidth = 80) {
  return layoutReport(reportData, paperWidth).map((b) => b.text).join("\n");
}

// renderEscPos — tulis langsung ke instance ThermalPrinter yang sudah ada
// (jalur print-receipt-escpos), TANPA executeEscPosInChunks.
function renderEscPos(reportData, printer, paperWidth = 80) {
  if (!printer) throw new Error("Printer ESC/POS tidak tersedia");
  for (const block of layoutReport(reportData, paperWidth)) {
    switch (block.type) {
      case "center":
        printer.alignCenter(); printer.println(block.text); printer.alignLeft(); break;
      case "bold-center":
        printer.alignCenter(); printer.bold(true); printer.println(block.text); printer.bold(false); printer.alignLeft(); break;
      case "bold":
        printer.bold(true); printer.println(block.text); printer.bold(false); break;
      case "bold-kv":
        printer.bold(true); printer.println(block.text); printer.bold(false); break;
      case "small":
        if (typeof printer.setTextNormal === "function") printer.setTextNormal();
        printer.println(block.text);
        break;
      case "line":
        printer.drawLine(); break;
      case "double":
        printer.println(block.text); break;
      case "cut":
        printer.cut(); break;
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
function renderHtml(reportData, paperWidth = 80) {
  const width = Math.min(210, Math.max(30, Math.round(Number(paperWidth) || 80)));
  const blocks = layoutReport(reportData, paperWidth);
  const body = [];
  for (const block of blocks) {
    if (block.type === "cut") { body.push('<div class="cut">✂ - - - - - - - - - - - - - - - - - - - -</div>'); continue; }
    if (block.type === "blank") { body.push('<div class="blank"></div>'); continue; }
    if (block.type === "line") { body.push('<div class="sep-dash">' + "-".repeat(colsForWidth(paperWidth)) + "</div>"); continue; }
    if (block.type === "double") { body.push('<div class="sep-double">' + "=".repeat(colsForWidth(paperWidth)) + "</div>"); continue; }
    const cls = block.type === "center" ? "center" : block.type === "bold-center" ? "center bold" : block.type === "bold" || block.type === "bold-kv" ? "bold" : block.type === "small" ? "small" : "row";
    body.push(`<div class="${cls}">${escapeHtml(block.text)}</div>`);
  }
  return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><title>LAPORAN TUTUP HARI (POS)</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:'Courier New',ui-monospace,Menlo,monospace; font-size:12px; width:${width}mm; padding:3mm; color:#1c1c1c; background:#fff; }
  @media print { @page { size:${width}mm auto; margin:0; } body { width:${width}mm; padding:3mm; } }
  .row, .center, .bold, .small, .sep-dash, .sep-double, .cut, .blank { white-space:pre-wrap; overflow-wrap:anywhere; line-height:1.35; }
  .center { text-align:center; }
  .bold { font-weight:700; }
  .small { font-size:10px; }
  .sep-dash, .sep-double { white-space:pre; overflow:hidden; }
  .blank { height:4px; }
  .cut { text-align:center; margin:6px 0; color:#666; }
</style></head>
<body>
${body.join("\n")}
</body></html>`;
}

module.exports = { layoutReport, renderText, renderEscPos, renderHtml, rupiah, pct, colsForWidth, wrapText };
