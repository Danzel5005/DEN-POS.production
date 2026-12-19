// Self-check W5 — fixture kontrak laporan tutup hari.
// Jalankan: node electron/report-builder.selfcheck.cjs
const assert = require("node:assert/strict");
const { buildReportData } = require("./reportBuilder.cjs");

const settings = {
  warungName: "Warung Uji",
  warungAddress: "Jl. Contoh 1",
  pb1: { enabled: true, rate: 10 },
  service: { enabled: true, rate: 6.6 },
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
  expenses: [{ id: "e1", jumlah: 50000, deskripsi: "Beli gula" }],
};

const r = buildReportData({ shift, transactions: [...normalTrx, ...discTrx, ...nonSalesTrx, ...voidTrx], cats: [] }, settings);

// Total sales 4.580.000
assert.equal(r.sales.totalSales, 4580000, "totalSales");
assert.equal(r.sales.pb1.nilai, 458000, "PB1");
assert.equal(r.sales.service.nilai, 302280, "service");
assert.equal(r.sales.totalKotor, 5340280, "totalKotor");
assert.equal(r.sales.normal.subtotal, 3500000, "normal subtotal");
assert.equal(r.sales.normal.makanan, 1700000, "makanan");
assert.equal(r.sales.normal.minumanNonAlkohol, 1500000, "minuman");
assert.equal(r.sales.normal.alkohol, 300000, "alkohol");
assert.equal(r.sales.diskon.sebelum, 1200000, "sebelum diskon");
assert.equal(r.sales.diskon.subtotal, 1080000, "subtotal setelah diskon");
assert.deepEqual(r.sales.diskon.potongan, [
  { jenis: "MEMBER", label: "Diskon MBR (member)", nilai: 80000 },
  { jenis: "VOUCHER", label: "Diskon VCR (voucher)", nilai: 40000 },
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

// Kas: tunai = 1.700.000 + 300.000 + 1.080.000 = 3.080.000; keluar 50.000
assert.equal(r.kas.tunaiDiterima, 3080000, "tunai diterima");
assert.equal(r.kas.kasKeluar, 50000, "kas keluar");
assert.equal(r.kas.kasSeharusnya, 3030000, "kas seharusnya");

// Pembayaran per metode + batch
const debit = r.sales.pembayaran.find((p) => p.metode === "Debit BCA");
assert.equal(debit.batch, "B001");
assert.equal(debit.nilai, 1500000);
assert.equal(r.sales.totalBayar, 4580000, "total bayar = jumlah total transaksi sales");
assert.equal(r.sales.selisih, 4580000 - 5340280, "selisih = total bayar - total kotor");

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
assert.equal(old.kas.kasSeharusnya, 10000);

// PB1/service off: nilai 0 & enabled false
const off = buildReportData({ shift: { id: "S2", shiftNum: 2, operator: "A" }, transactions: [{ id: "P1", shiftId: "S2", subtotal: 100000, discount: 0, total: 100000, taxSnapshot: { pb1Rate: 0, serviceRate: 0 }, items: [] }], cats: [] }, { pb1: { enabled: false, rate: 10 }, service: { enabled: false, rate: 5 } });
assert.equal(off.sales.pb1.enabled, false);
assert.equal(off.sales.pb1.nilai, 0);
assert.equal(off.sales.service.nilai, 0);
assert.equal(off.sales.totalKotor, 100000);

console.log("W5 self-check OK");
