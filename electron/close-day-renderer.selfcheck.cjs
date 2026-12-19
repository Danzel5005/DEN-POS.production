// Self-check W6 — renderer ESC/POS + HTML dengan fixture ReportData.
// Jalankan: node electron/close-day-renderer.selfcheck.cjs
const assert = require("node:assert/strict");
const { layoutReport, renderText, renderHtml, renderEscPos, colsForWidth } = require("./close-day-renderer.cjs");

const report = {
  header: { storeName: "WARUNG UJI", address: "Jl. Contoh No. 1", title: "LAPORAN TUTUP HARI (POS)" },
  meta: { tanggal: "18/12/2026", hari: "Jumat", shiftNo: 7, buka: "11:02", tutup: "21:10", kasirBuka: "Sari", kasirTutup: "Sari", jenisShift: "NORMAL" },
  sales: {
    normal: { trx: 14, pax: 33, makanan: 1700000, minumanNonAlkohol: 1500000, alkohol: 300000, subtotal: 3500000 },
    diskon: { trx: 4, pax: 8, sebelum: 1200000, potongan: [{ jenis: "MEMBER", label: "Diskon MBR (member)", nilai: 80000 }, { jenis: "VOUCHER", label: "Diskon VCR (voucher)", nilai: 40000 }], subtotal: 1080000 },
    totalSales: 4580000,
    pb1: { enabled: true, rate: 10, nilai: 458000 },
    service: { enabled: true, rate: 6.6, nilai: 302280 },
    totalKotor: 5340280,
    pembayaran: [{ metode: "Tunai", batch: null, nilai: 3080000 }, { metode: "Debit BCA", batch: "B001", nilai: 1500000 }],
    totalBayar: 4580000,
    selisih: -760280,
  },
  nonSales: {
    rows: [
      { kode: "OWN", label: "Pemilik", qty: 1, harga: 570000, biaya: 175000 },
      { kode: "KRY", label: "Karyawan", qty: 0, harga: 0, biaya: 0 },
      { kode: "TST", label: "Testing / uji coba", qty: 0, harga: 0, biaya: 0 },
      { kode: "KMP", label: "Komplain", qty: 0, harga: 0, biaya: 0 },
      { kode: "PRM", label: "Promo / endorse", qty: 0, harga: 0, biaya: 0 },
      { kode: "LNY", label: "Lainnya", qty: 0, harga: 0, biaya: 0 },
    ],
    total: { harga: 570000, biaya: 175000 },
    void: { qty: 1, nilai: 45000, approvedBy: "Manajer" },
  },
  bahan: {
    sales: 1135000, nonSales: 175000, total: 1310000, foodCostPct: 24.8,
    lampiran: { kategori: [{ nama: "Makanan", biaya: 900000 }, { nama: "Minuman", biaya: 400000 }, { nama: "Alkohol", biaya: 10000 }], item: [{ nama: "Nasi", qty: 14, biaya: 1135000 }] },
  },
  kas: { tunaiDiterima: 3080000, kasKeluar: 50000, kasSeharusnya: 3030000 },
  footer: { printedAt: "2026-12-18T21:15:00.000Z", printNo: 2 },
};

for (const width of [80, 58]) {
  const cols = colsForWidth(width);
  assert.equal(cols, width === 58 ? 32 : 48);
  const blocks = layoutReport(report, width);
  assert.ok(blocks.length > 40, "blok tidak kosong");
  for (const b of blocks) {
    if (["line", "double", "cut", "blank"].includes(b.type)) continue;
    assert.ok(b.text.length <= cols, `baris > ${cols} kolom (${b.text.length}): ${b.text}`);
  }
  const text = renderText(report, width);
  for (const must of ["LAPORAN TUTUP HARI (POS)", "A. SALES (ADA PEMBAYARAN)", "B. NON-SALES (TANPA PEMBAYARAN)", "C. PEMAKAIAN BAHAN BAKU", "D. KAS TUNAI MENURUT SISTEM", "LAMPIRAN", "4.580.000", "458.000", "302.280", "5.340.280", "570.000 | 175.000", "1.310.000", "24,8%", "3.030.000", "Cetakan ke-2", "Debit BCA (batch B001)"]) {
    assert.ok(text.includes(must), `tidak ada teks: ${must}`);
  }
  assert.ok(!text.includes("Contoh ilustrasi"), "teks contoh ilustrasi tidak boleh dicetak");
  // angka sejajar kanan: baris KV bernilai uang/angka berakhir dengan angka atau kurung
  const kv = blocks.filter((b) => b.type === "kv" || b.type === "bold-kv");
  assert.ok(kv.length > 20);
  const moneyKv = kv.filter((b) => /\)$/.test(b.text) || /[\d.]$/.test(b.text.trim()));
  assert.ok(moneyKv.length > 15);
  for (const b of moneyKv) {
    const last = b.text.trim().split(/\s+/).pop();
    assert.ok(/[\d)]$/.test(last), `nilai tidak rata kanan: ${b.text}`);
  }
  for (const b of kv) assert.ok(b.text.length <= cols, `kv > ${cols}: ${b.text}`);
  const html = renderHtml(report, width);
  assert.ok(html.includes(`width:${width}mm`));
  assert.ok(html.includes("LAPORAN TUTUP HARI (POS)"));
  assert.ok(html.includes("✂"));
}

// renderEscPos menulis ke printer tiruan tanpa executeEscPosInChunks
const calls = [];
const fakePrinter = {
  alignCenter: () => calls.push("center"),
  alignLeft: () => calls.push("left"),
  bold: (v) => calls.push(`bold:${v}`),
  println: (t) => calls.push(`print:${t}`),
  drawLine: () => calls.push("line"),
  cut: () => calls.push("cut"),
};
renderEscPos(report, fakePrinter, 80);
assert.ok(calls.includes("cut"));
assert.ok(calls.some((c) => c.includes("LAPORAN TUTUP HARI (POS)")));
assert.ok(calls.some((c) => c.includes("LAMPIRAN")));

// Service/PB1 off -> baris disembunyikan
const off = JSON.parse(JSON.stringify(report));
off.sales.pb1.enabled = false; off.sales.service.enabled = false;
const offText = renderText(off, 80);
assert.ok(!offText.includes("PB1 10%"));
assert.ok(!offText.includes("Service charge"));

console.log("W6 self-check OK");
