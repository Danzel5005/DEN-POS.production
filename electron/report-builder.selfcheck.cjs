// Self-check W5 — fixture kontrak laporan tutup hari.
// Jalankan: node electron/report-builder.selfcheck.cjs
const assert = require("node:assert/strict");
const { buildReportData, buildCombinedReportData } = require("./reportBuilder.cjs");

const settings = {
  warungName: "Warung Uji",
  warungAddress: "Jl. Contoh 1",
  pb1: { enabled: true, rate: 10 },
  service: { enabled: true, rate: 6.6 },
  categoryTags: { registry: [{ key: "makanan", label: "Makanan" }, { key: "minuman", label: "Minuman" }, { key: "alkohol", label: "Alkohol" }, { key: "rokok", label: "Rokok" }, { key: "lainnya", label: "Lainnya", locked: true }] },
  paymentMethods: [
    { key: "cash", label: "Tunai", category: "cash" },
    { key: "debit-bca", label: "Debit BCA", category: "debit" },
  ],
};

const item = (nama, kategori, harga, qty, modal, tag) => ({
  id: nama, nama, kategori, harga, qty, modal,
  modifierSnapshot: tag ? { tagKey: tag, tagLabel: tag } : undefined,
});

// A1 normal: 3.500.000 (makanan 1.700.000, minuman 1.500.000, alkohol 300.000)
// 14 transaksi, 33 pax; total biaya bahan sales termasuk diskon.
const normalTrx = [
  {
    id: "T1", shiftId: "S1", type: "SALES", subtotal: 1700000, discount: 0, total: 1700000,
    pax: 4, metodeBayar: "cash", metodeBayarLabel: "Tunai", taxSnapshot: { pb1Rate: 10, serviceRate: 6.6 },
    items: [item("Nasi", "makanan", 1700000, 1, 500000, "makanan")],
  },
  {
    id: "T2", shiftId: "S1", type: "SALES", subtotal: 1500000, discount: 0, total: 1500000,
    pax: 20, metodeBayar: "debit-bca", metodeBayarLabel: "Debit BCA", taxSnapshot: { pb1Rate: 10, serviceRate: 6.6 },
    payments: [{ metode: "debit-bca", label: "Debit BCA", batch: "B001", nilai: 1500000 }],
    items: [item("Es Teh", "minuman", 1500000, 1, 400000, "minuman")],
  },
  {
    id: "T3", shiftId: "S1", type: "SALES", subtotal: 300000, discount: 0, total: 300000,
    pax: 9, metodeBayar: "cash", metodeBayarLabel: "Tunai", taxSnapshot: { pb1Rate: 10, serviceRate: 6.6 },
    items: [item("Bir", "alkohol", 300000, 1, 100000, "alkohol")],
  },
];

// A2 diskon: sebelum 1.200.000, MBR 80.000, VCR 40.000 -> subtotal 1.080.000
const discTrx = [
  {
    id: "T4", shiftId: "S1", type: "SALES", subtotal: 1200000, discount: 120000, total: 1080000,
    pax: 8, metodeBayar: "cash", metodeBayarLabel: "Tunai", taxSnapshot: { pb1Rate: 10, serviceRate: 6.6 },
    discounts: [{ jenis: "MEMBER", nilai: 80000 }, { jenis: "VOUCHER", nilai: 40000 }],
    items: [item("Paket", "makanan", 1200000, 1, 135000, "makanan")],
  },
];

// Non-sales: harga 570.000 | biaya 175.000
const nonSalesTrx = [
  {
    id: "T5", shiftId: "S1", type: "NON_SALES", subtotal: 570000, discount: 0, total: 0,
    taxSnapshot: { pb1Rate: 0, serviceRate: 0 },
    nonSales: { kode: "OWN", approvedBy: "Manajer", note: "uji coba" },
    items: [item("Nasi", "makanan", 570000, 1, 175000, "makanan")],
  },
];

// Void: 1 transaksi 45.000
const voidTrx = [
  { id: "T6", shiftId: "S1", type: "SALES", status: "voided", total: 45000, subtotal: 45000, void: { approvedBy: "Manajer" }, items: [] },
];

const shift = {
  id: "S1", shiftNum: 7, jenis: "NORMAL", printCount: 0,
  dateKey: "2026-12-18", hari: "Jumat", startJam: "11:02", endJam: "21:10",
  operator: "Sari", username: "sari", status: "closed",
  pettyCashCarryIn: 100000, openingCash: 200000,
  expenses: [{ id: "e1", jumlah: 50000, deskripsi: "Beli gula" }],
};

const r = buildReportData({ shift, transactions: [...normalTrx, ...discTrx, ...nonSalesTrx, ...voidTrx], cats: [] }, settings);

// Total sales 4.580.000
assert.equal(r.sales.totalSales, 4580000, "totalSales");
assert.equal(r.sales.pb1.nilai, 488228, "PB1 = 10% x (sales + service)");
assert.equal(r.sales.service.nilai, 302280, "service");
assert.equal(r.sales.totalKotor, 5370508, "totalKotor");
assert.equal(r.sales.normal.subtotal, 3500000, "normal subtotal");
assert.deepEqual(r.sales.normal.tags, [
  { key: "makanan", label: "Makanan", nilai: 1700000 },
  { key: "minuman", label: "Minuman", nilai: 1500000 },
  { key: "alkohol", label: "Alkohol", nilai: 300000 },
  { key: "rokok", label: "Rokok", nilai: 0 },
  { key: "lainnya", label: "Lainnya", nilai: 0 },
], "A1 semua tag sesuai urutan registry walau 0");
assert.deepEqual(r.sales.diskon.tags.map((t) => [t.key, t.nilai]), [["makanan", 1200000], ["minuman", 0], ["alkohol", 0], ["rokok", 0], ["lainnya", 0]], "A2 semua tag");
assert.equal(r.sales.diskon.tags.reduce((s, t) => s + t.nilai, 0), r.sales.diskon.sebelum, "jumlah tag A2 = harga sebelum diskon");
assert.equal(r.sales.normal.tags.reduce((s, t) => s + t.nilai, 0), r.sales.normal.subtotal, "jumlah tag = subtotal normal");
// Tanpa snapshot: tag diambil dari kategori; tag yatim masuk Lainnya.
const byCat = buildReportData({ shift, cats: [{ key: "c1", label: "Rokok Kretek", tags: ["rokok"] }, { key: "c2", label: "X", tags: ["sudah-dihapus"] }], transactions: [
  { id: "C1", subtotal: 30000, total: 30000, items: [{ nama: "A", kategori: "c1", harga: 20000, qty: 1 }, { nama: "B", kategori: "c2", harga: 10000, qty: 1 }] },
] }, settings);
assert.equal(byCat.sales.normal.tags.find((t) => t.key === "rokok").nilai, 20000);
assert.equal(byCat.sales.normal.tags.find((t) => t.key === "lainnya").nilai, 10000);
assert.equal(r.sales.diskon.sebelum, 1200000, "sebelum diskon");
assert.equal(r.sales.diskon.subtotal, 1080000, "subtotal setelah diskon");
assert.deepEqual(r.sales.diskon.potongan, [
  { jenis: "MEMBER", label: "Diskon MBR", nilai: 80000 },
  { jenis: "VOUCHER", label: "Diskon VCR", nilai: 40000 },
]);

// Non-sales
assert.equal(r.nonSales.rows.length, 6, "6 kode non-sales tetap tampil");
assert.equal(r.nonSales.total.harga, 570000, "non-sales harga");
assert.equal(r.nonSales.total.biaya, 175000, "non-sales biaya");
assert.equal(r.nonSales.void.qty, 1, "void qty");
assert.equal(r.nonSales.void.nilai, 45000, "void nilai");
assert.equal(r.nonSales.void.approvedBy, "Manajer", "void approvedBy");

// Bahan: sales 1.135.000 + non-sales 175.000 = 1.310.000; food cost 24,8
assert.equal(r.bahan.sales, 1135000, "bahan sales");
assert.equal(r.bahan.nonSales, 175000, "bahan non-sales");
assert.equal(r.bahan.total, 1310000, "bahan total");
assert.equal(r.bahan.foodCostPct, 24.8, "foodCostPct");

assert.equal(r.bahan.lampiran, undefined, "tanpa lampiran");

// Petty Cash: 100.000 + 200.000 - 50.000 = 250.000 (tidak memuat tunai penjualan)
assert.deepEqual(r.pettyCash, { saldoBawaan: 100000, tambahanModal: 200000, totalModal: 300000, pengeluaran: 50000, sisa: 250000 });

// Pembayaran per metode + batch
const debit = r.sales.pembayaran.find((p) => p.metode === "Debit BCA");
assert.equal(debit.batch, "B001");
assert.equal(debit.nilai, 1500000);
assert.equal(r.sales.totalBayar, 4580000, "total bayar = jumlah total transaksi sales");
assert.equal(r.sales.selisih, 4580000 - 5370508, "selisih = total bayar - total kotor");

// Contoh laporan pelanggan 29/12: 5 bill, 12 pax, service 6%, PB1 10%, tanpa tunai.
const trx2912 = [[395000, "BCA", 8], [100000, "QRIS Switching", 1], [30000, "QRIS Debit", 1], [20000, "Visa", 1], [15000, "MasterCard", 1]].map(([subtotal, label, pax], i) => ({
  id: `D${i}`, subtotal, discount: 0, total: subtotal * 1.166, pax, metodeBayar: `custom_${i}`, metodeBayarLabel: label,
  taxSnapshot: { pb1Rate: 10, serviceRate: 6 }, items: [],
}));
const s2912 = buildReportData({ shift, transactions: trx2912 }, settings).sales;
assert.deepEqual([s2912.totalSales, s2912.service.nilai, s2912.pb1.nilai, s2912.totalKotor, s2912.totalBayar, s2912.selisih], [560000, 33600, 59360, 652960, 652960, 0]);
assert.deepEqual(s2912.pembayaran.map((p) => [p.metode, p.nilai]), [["BCA", 460570], ["QRIS Switching", 116600], ["QRIS Debit", 34980], ["Visa", 23320], ["MasterCard", 17490], ["Tunai", 0]], "tiap metode baris sendiri, Tunai tampil walau 0");
assert.deepEqual([s2912.bill, s2912.rataBill, s2912.rataPax], [5, 130592, 54413]);
const empty = buildReportData({ shift, transactions: [] }, settings).sales;
assert.deepEqual([empty.bill, empty.rataBill, empty.rataPax, empty.pembayaran.length], [0, 0, 0, 1], "shift tanpa transaksi tidak NaN");

// Header/meta
assert.equal(r.header.title, "LAPORAN TUTUP HARI (POS)");
assert.equal(r.meta.tanggal, "18/12/2026");
assert.equal(r.meta.jenisShift, "NORMAL");

// Data lama tanpa field baru tetap jalan (default 0/kosong)
const old = buildReportData({ shift: { id: "S0", shiftNum: 1, startJam: "08:00", endJam: "10:00", operator: "A" }, transactions: [{ id: "O1", shiftId: "S0", subtotal: 10000, total: 10000, items: [{ nama: "X", harga: 10000, qty: 1 }] }], cats: [] }, {});
assert.equal(old.meta.jenisShift, "NORMAL");
assert.equal(old.sales.normal.subtotal, 10000);
assert.equal(old.sales.pb1.nilai, 0);
assert.equal(old.nonSales.total.harga, 0);
assert.equal(old.bahan.total, 0);
assert.equal(old.pettyCash.sisa, 0);

// PB1/service off: nilai 0 & enabled false
const off = buildReportData({ shift: { id: "S2", shiftNum: 2, operator: "A" }, transactions: [{ id: "P1", shiftId: "S2", subtotal: 100000, discount: 0, total: 100000, taxSnapshot: { pb1Rate: 0, serviceRate: 0 }, items: [] }], cats: [] }, { pb1: { enabled: false, rate: 10 }, service: { enabled: false, rate: 5 } });
assert.equal(off.sales.pb1.enabled, false);
assert.equal(off.sales.pb1.nilai, 0);
assert.equal(off.sales.service.nilai, 0);
assert.equal(off.sales.totalKotor, 100000);

// Semua Shift: satu laporan gabungan, format sama.
const shift2 = { ...shift, id: "S2", shiftNum: 8, dateKey: "2026-12-19", startJam: "10:00", endJam: "20:00", operator: "Budi", pettyCashCarryIn: 250000, openingCash: 50000, expenses: [{ jumlah: 20000 }] };
const trx2 = { id: "T7", shiftId: "S2", type: "SALES", subtotal: 100000, discount: 0, total: 100000, pax: 2, metodeBayar: "cash", metodeBayarLabel: "Tunai", taxSnapshot: { pb1Rate: 11, serviceRate: 0 }, items: [item("Rokok", "rokok", 100000, 1, 80000, "rokok")] };
const all = buildCombinedReportData({ shifts: [shift, shift2], transactions: [...normalTrx, ...discTrx, ...nonSalesTrx, ...voidTrx, trx2], cats: [] }, settings);
assert.equal(all.sales.totalSales, 4680000);
assert.deepEqual(all.sales.pb1, { enabled: true, rate: null, nilai: 499228 }, "tarif campuran tanpa persen, nilai tetap benar");
assert.deepEqual(all.sales.service, { enabled: true, rate: 6.6, nilai: 302280 }, "tarif 0 di satu shift tidak menghilangkan baris");
assert.deepEqual(all.pettyCash, { saldoBawaan: 100000, tambahanModal: 250000, totalModal: 350000, pengeluaran: 70000, tidakTerbawa: 0, sisa: 280000 });
assert.deepEqual([all.meta.tanggal, all.meta.shiftNo, all.meta.jumlahShift, all.meta.buka, all.meta.tutup, all.meta.kasirBuka, all.meta.kasirTutup], ["18/12/2026 - 19/12/2026", "7 - 8", 2, "11:02", "20:00", "Sari", "Budi"]);
const { renderText } = require("./close-day-renderer.cjs");
for (const width of [58, 80]) {
  const heads = (data) => renderText(data, width).split("\n").filter((l) => /^([A-D]\.|A\d\.|TOTAL|SISA|Subtotal)/.test(l)).map((l) => l.replace(/ {2,}.*/, ""));
  assert.deepEqual(heads(all).map((l) => l.replace(/[\d.| ]+$/, "")), heads(r).map((l) => l.replace(/[\d.| ]+$/, "")), "bagian laporan gabungan sama dengan satu shift");
  for (const l of renderText(all, width).split("\n")) assert.ok(l.length <= (width === 58 ? 32 : 48), l);
}

console.log("W5 self-check OK");
