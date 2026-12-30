// reportBuilder.cjs — modul MURNI data -> ReportData untuk Laporan Tutup Hari (POS).
// Tidak menyentuh DB/IPC. Dipakai handler IPC report-close-day:get dan self-check.

const NON_SALES_CODES = [
  { kode: "OWN", label: "Pemilik" },
  { kode: "KRY", label: "Karyawan" },
  { kode: "TST", label: "Testing / uji coba" },
  { kode: "KMP", label: "Komplain" },
  { kode: "PRM", label: "Promo / endorse" },
  { kode: "LNY", label: "Lainnya" },
];

const DISCOUNT_LABELS = {
  MEMBER: "Diskon MBR",
  VOUCHER: "Diskon VCR",
  LAINNYA: "Diskon lainnya",
};

const FALLBACK_METHOD_LABELS = {
  cash: "Tunai",
  "debit-bca": "Debit BCA",
  "debit-bni": "Debit BNI",
  "qris-bca": "QRIS BCA",
  "qris-bni": "QRIS BNI",
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const isVoided = (t) => !!t && (t.status === "voided" || t.voided === true);
const isNonSales = (t) => t?.type === "NON_SALES";
const clean = (v) => String(v ?? "").trim();

function normalizeDiscountJenis(value) {
  const key = clean(value).toUpperCase();
  return key === "MEMBER" || key === "VOUCHER" ? key : "LAINNYA";
}

function methodLabelOf(tx, settings) {
  const direct = clean(tx?.metodeBayarLabel);
  if (direct) return direct;
  const key = clean(tx?.metodeBayar) || "cash";
  const fromSettings = (Array.isArray(settings?.paymentMethods) ? settings.paymentMethods : [])
    .find((m) => clean(m?.key) === key);
  if (fromSettings?.label) return clean(fromSettings.label);
  return FALLBACK_METHOD_LABELS[key] || key;
}

// Tag item untuk A1. Urutan prioritas sama dengan tagOf() di
// src/utilities/reportSections.js: snapshot transaksi -> tag kategori -> Lainnya.
const FALLBACK_TAG = { key: "lainnya", label: "Lainnya" };
const DEFAULT_TAGS = [{ key: "makanan", label: "Makanan" }, { key: "minuman", label: "Minuman" }, FALLBACK_TAG];
const slug = (v) => clean(v).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

function tagRegistryOf(settings) {
  const raw = settings?.categoryTags?.registry;
  const list = (Array.isArray(raw) ? raw : DEFAULT_TAGS)
    .map((t) => ({ key: slug(t?.key) || slug(t?.label), label: clean(t?.label) || clean(t?.key) }))
    .filter((t, i, all) => t.key && all.findIndex((x) => x.key === t.key) === i);
  const fallback = list.find((t) => t.key === FALLBACK_TAG.key) || FALLBACK_TAG;
  return [...list.filter((t) => t.key !== FALLBACK_TAG.key), fallback];
}

function findTag(value, registry) {
  const key = slug(value);
  if (!key) return null;
  return registry.find((t) => t.key === key)
    || registry.find((t) => t.label.toLowerCase() === clean(value).toLowerCase())
    || (key === "drinks" ? registry.find((t) => t.key === "minuman") : null)
    || null;
}

function tagKeyOfItem(item, cats, registry) {
  const snapKey = item?.modifierSnapshot?.tagKey;
  if (snapKey) return findTag(snapKey, registry)?.key || FALLBACK_TAG.key;
  const cat = (Array.isArray(cats) ? cats : []).find((c) => clean(c?.key ?? c?.id) === clean(item?.kategori));
  const raw = Array.isArray(cat?.tags) ? cat.tags[0] : cat?.tags;
  return findTag(raw, registry)?.key || FALLBACK_TAG.key;
}

function itemCost(item) {
  return num(item?.modal) * num(item?.qty);
}

function itemGross(item) {
  return num(item?.harga) * num(item?.qty);
}

function datePartsOf(shift) {
  const key = clean(shift?.dateKey);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (m) return { tanggal: `${m[3]}/${m[2]}/${m[1]}` };
  if (shift?.tgl && shift?.blnNum && shift?.thn) {
    return { tanggal: `${String(shift.tgl).padStart(2, "0")}/${String(shift.blnNum).padStart(2, "0")}/${shift.thn}` };
  }
  const d = shift?.startTime ? new Date(shift.startTime) : null;
  if (d && !Number.isNaN(d.getTime())) {
    return { tanggal: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` };
  }
  return { tanggal: "-" };
}

const pettyCashLeft = (shift) => num(shift?.pettyCashCarryIn) + num(shift?.openingCash)
  - (Array.isArray(shift?.expenses) ? shift.expenses : []).reduce((s, e) => s + num(e?.jumlah), 0);

// buildCombinedReportData — beberapa shift (urut dari terlama) jadi SATU laporan
// dengan format yang sama. Penjualan dihitung dari semua transaksi sekaligus;
// Petty Cash: saldo bawaan shift pertama, sisa dari shift terakhir.
function buildCombinedReportData({ shifts = [], transactions = [], cats = [] } = {}, settings = {}) {
  const first = shifts[0] || {};
  const last = shifts[shifts.length - 1] || {};
  const jenis = new Set(shifts.map((s) => s?.jenis || "NORMAL"));
  const report = buildReportData({ shift: {
    ...first,
    endJam: last.endJam,
    closedBy: clean(last.closedBy) || last.operator,
    openingCash: shifts.reduce((sum, s) => sum + num(s?.openingCash), 0),
    expenses: shifts.flatMap((s) => (Array.isArray(s?.expenses) ? s.expenses : [])),
  }, transactions, cats }, settings);
  const range = (a, b) => (a === b ? String(a) : `${a} - ${b}`);
  report.header.subtitle = "SEMUA SHIFT";
  Object.assign(report.meta, {
    tanggal: range(report.meta.tanggal, datePartsOf(last).tanggal),
    hari: "",
    shiftNo: range(first.shiftNum ?? "-", last.shiftNum ?? "-"),
    jumlahShift: shifts.length,
    jenisShift: jenis.size > 1 ? "CAMPURAN" : [...jenis][0] || "NORMAL",
  });
  // Sisa shift yang tidak diteruskan ke shift berikutnya (mis. data lama) dibuat
  // terlihat, supaya angka di bagian Petty Cash tetap bisa dijumlahkan.
  const sisa = pettyCashLeft(last);
  report.pettyCash.tidakTerbawa = report.pettyCash.sisa - sisa;
  report.pettyCash.sisa = sisa;
  report.footer.printNo = null; // nomor cetakan hanya dihitung per shift
  return report;
}

function buildReportData(shiftData = {}, settings = {}) {
  const shift = shiftData.shift || shiftData || {};
  const allTransactions = Array.isArray(shiftData.transactions) ? shiftData.transactions : [];
  const cats = Array.isArray(shiftData.cats) ? shiftData.cats : [];
  const safeSettings = settings && typeof settings === "object" ? settings : {};

  const active = allTransactions.filter((t) => !isVoided(t));
  const salesTrx = active.filter((t) => !isNonSales(t));
  const nonSalesTrx = active.filter((t) => isNonSales(t));
  const voidedTrx = allTransactions.filter((t) => isVoided(t));

  const normalTrx = salesTrx.filter((t) => num(t.discount) <= 0);
  const discTrx = salesTrx.filter((t) => num(t.discount) > 0);

  const registry = tagRegistryOf(safeSettings);
  // Semua tag selalu tampil walau 0, termasuk Lainnya. Tag baru ikut otomatis.
  const tagRowsOf = (list) => {
    const totals = new Map(registry.map((t) => [t.key, 0]));
    for (const t of list) {
      for (const it of Array.isArray(t.items) ? t.items : []) {
        const key = tagKeyOfItem(it, cats, registry);
        totals.set(key, totals.get(key) + itemGross(it));
      }
    }
    return registry.map((t) => ({ ...t, nilai: Math.round(totals.get(t.key)) }));
  };

  const normalSubtotal = normalTrx.reduce((s, t) => s + num(t.subtotal), 0);
  const normal = {
    trx: normalTrx.length,
    pax: normalTrx.reduce((s, t) => s + Math.max(0, Math.floor(num(t.pax))), 0),
    tags: tagRowsOf(normalTrx),
    subtotal: normalSubtotal,
  };

  // Diskon: sebelum = subtotal, potongan per jenis, subtotal setelah diskon.
  const discSebelum = discTrx.reduce((s, t) => s + num(t.subtotal), 0);
  const discSubtotal = discTrx.reduce((s, t) => s + Math.max(0, num(t.subtotal) - num(t.discount)), 0);
  const potonganMap = new Map();
  for (const t of discTrx) {
    const list = Array.isArray(t.discounts) && t.discounts.length
      ? t.discounts
      : [{ jenis: "LAINNYA", nilai: num(t.discount) }];
    for (const d of list) {
      const jenis = normalizeDiscountJenis(d?.jenis);
      const nilai = num(d?.nilai);
      if (nilai <= 0) continue;
      potonganMap.set(jenis, (potonganMap.get(jenis) || 0) + nilai);
    }
  }
  const potongan = ["MEMBER", "VOUCHER", "LAINNYA"]
    .filter((jenis) => potonganMap.has(jenis))
    .map((jenis) => ({ jenis, label: DISCOUNT_LABELS[jenis], nilai: Math.round(potonganMap.get(jenis)) }));
  const diskon = {
    trx: discTrx.length,
    pax: discTrx.reduce((s, t) => s + Math.max(0, Math.floor(num(t.pax))), 0),
    tags: tagRowsOf(discTrx), // harga menu, sebelum potongan
    sebelum: discSebelum,
    potongan,
    subtotal: discSubtotal,
  };

  const totalSales = normalSubtotal + discSubtotal;

  // PB1 & Service: pakai taxSnapshot per transaksi bila ada, fallback settings.
  // Bertingkat, sama dengan calcPrice(): service dari sales, PB1 dari sales + service.
  const settingsPb1 = safeSettings.pb1 || safeSettings.pajak || { enabled: false, rate: 0, value: 0 };
  const settingsService = safeSettings.service || { enabled: false, rate: 0, value: 0 };
  const fallbackPb1Rate = settingsPb1.enabled === false ? 0 : num(settingsPb1.rate ?? settingsPb1.value);
  const fallbackServiceRate = settingsService.enabled === false ? 0 : num(settingsService.rate ?? settingsService.value);
  let pb1Nilai = 0;
  let serviceNilai = 0;
  const pb1Rates = new Set();
  const serviceRates = new Set();
  for (const t of salesTrx) {
    const net = Math.max(0, num(t.subtotal) - num(t.discount));
    const snap = t.taxSnapshot && typeof t.taxSnapshot === "object" ? t.taxSnapshot : null;
    const pb1Rate = snap && snap.pb1Rate !== undefined ? num(snap.pb1Rate) : fallbackPb1Rate;
    const serviceRate = snap && snap.serviceRate !== undefined ? num(snap.serviceRate) : fallbackServiceRate;
    const serviceTrx = net * serviceRate / 100;
    serviceNilai += serviceTrx;
    pb1Nilai += (net + serviceTrx) * pb1Rate / 100;
    pb1Rates.add(pb1Rate);
    serviceRates.add(serviceRate);
  }
  // Tarif bisa berubah di antara transaksi (terutama laporan Semua Shift). Lebih
  // dari satu tarif aktif = rate null: baris tetap tampil, tanpa angka persen.
  const taxLine = (rates, fallbackRate, nilai) => {
    const used = (rates.size ? [...rates] : [fallbackRate]).filter((rate) => rate > 0);
    return { enabled: used.length > 0, rate: used.length > 1 ? null : used[0] || 0, nilai: Math.round(nilai) };
  };
  const pb1 = taxLine(pb1Rates, fallbackPb1Rate, pb1Nilai);
  const service = taxLine(serviceRates, fallbackServiceRate, serviceNilai);
  const totalKotor = totalSales + pb1.nilai + service.nilai;

  // Pembayaran dikelompokkan per metode + batch. Tunai selalu tampil walau 0.
  const tunai = methodLabelOf({ metodeBayar: "cash" }, safeSettings);
  const payMap = new Map([[`${tunai}||`, { metode: tunai, batch: null, nilai: 0 }]]);
  for (const t of salesTrx) {
    const label = methodLabelOf(t, safeSettings);
    const list = Array.isArray(t.payments) && t.payments.length
      ? t.payments
      : [{ metode: label, label, batch: null, nilai: num(t.total) }];
    for (const p of list) {
      const metode = clean(p?.label) || clean(p?.metode) || label;
      const batch = clean(p?.batch) || null;
      const key = `${metode}||${batch || ""}`;
      const entry = payMap.get(key) || { metode, batch, nilai: 0 };
      entry.nilai += num(p?.nilai);
      payMap.set(key, entry);
    }
  }
  const pembayaran = [...payMap.values()].map((p) => ({ ...p, nilai: Math.round(p.nilai) }))
    .sort((a, b) => b.nilai - a.nilai || a.metode.localeCompare(b.metode, "id"));
  const totalBayar = pembayaran.reduce((s, p) => s + p.nilai, 0);
  const selisih = totalBayar - totalKotor;

  // Rata-rata memakai basis Laporan di layar (buildOmsetSummary): total bayar, dibulatkan ke bawah.
  const bill = salesTrx.length;
  const pax = normal.pax + diskon.pax;
  const rataBill = bill > 0 ? Math.floor(totalBayar / bill) : 0;
  const rataPax = pax > 0 ? Math.floor(totalBayar / pax) : 0;

  // Non-sales: 6 kode tetap tampil walau qty 0.
  const nonSalesMap = new Map(NON_SALES_CODES.map((c) => [c.kode, { kode: c.kode, label: c.label, qty: 0, harga: 0, biaya: 0 }]));
  for (const t of nonSalesTrx) {
    const kode = clean(t.nonSales?.kode).toUpperCase();
    const row = nonSalesMap.get(kode) || nonSalesMap.get("LNY");
    row.qty += 1;
    for (const it of Array.isArray(t.items) ? t.items : []) {
      row.harga += itemGross(it);
      row.biaya += itemCost(it);
    }
  }
  const rows = NON_SALES_CODES.map((c) => {
    const row = nonSalesMap.get(c.kode);
    return { ...row, harga: Math.round(row.harga), biaya: Math.round(row.biaya) };
  });
  const nonSalesTotal = {
    harga: rows.reduce((s, r) => s + r.harga, 0),
    biaya: rows.reduce((s, r) => s + r.biaya, 0),
  };
  const approvers = [...new Set(voidedTrx.map((t) => clean(t.void?.approvedBy)).filter(Boolean))];
  const nonSales = {
    rows,
    total: nonSalesTotal,
    void: {
      qty: voidedTrx.length,
      nilai: voidedTrx.reduce((s, t) => s + num(t.total), 0),
      approvedBy: approvers.length ? approvers.join(", ") : "-",
    },
  };

  // Bahan baku: cost = modal * qty (modal sudah efektif HPP resep di transaksi).
  const costOf = (list) => list.reduce((sum, t) =>
    sum + (Array.isArray(t.items) ? t.items : []).reduce((s, it) => s + itemCost(it), 0), 0);
  const bahanSales = costOf(salesTrx);
  const bahanNonSales = costOf(nonSalesTrx);
  const bahanTotal = bahanSales + bahanNonSales;
  const foodCostPct = totalSales > 0 ? Math.round((bahanSales / totalSales) * 1000) / 10 : 0;
  const bahan = {
    sales: Math.round(bahanSales),
    nonSales: Math.round(bahanNonSales),
    total: Math.round(bahanTotal),
    foodCostPct,
  };

  // Petty Cash shift: rumus sama dengan getPettyCashSummary()
  // (src/utilities/pettyCash.js). Terpisah dari uang tunai penjualan.
  const saldoBawaan = num(shift.pettyCashCarryIn);
  const tambahanModal = num(shift.openingCash);
  const pengeluaran = (Array.isArray(shift.expenses) ? shift.expenses : []).reduce((s, e) => s + num(e?.jumlah), 0);
  const pettyCash = {
    saldoBawaan,
    tambahanModal,
    totalModal: saldoBawaan + tambahanModal,
    pengeluaran,
    sisa: saldoBawaan + tambahanModal - pengeluaran,
  };

  const { tanggal } = datePartsOf(shift);
  const jenisShift = ["NORMAL", "TANPA_TRANSAKSI", "PERBAIKAN_UJI_COBA"].includes(shift?.jenis) ? shift.jenis : "NORMAL";

  return {
    header: {
      storeName: clean(safeSettings.warungName) || clean(shift.storeName) || "Warung",
      address: clean(safeSettings.warungAddress) || clean(shift.storeAddress) || "",
      title: "LAPORAN TUTUP HARI (POS)",
    },
    meta: {
      tanggal,
      hari: clean(shift.hari),
      shiftNo: shift.shiftNum ?? "-",
      buka: clean(shift.startJam) || "-",
      tutup: clean(shift.endJam) || "-",
      kasirBuka: clean(shift.operator) || "-",
      kasirTutup: clean(shift.closedBy) || clean(shift.operator) || "-",
      jenisShift,
    },
    sales: {
      normal,
      diskon,
      totalSales,
      pb1,
      service,
      totalKotor,
      pembayaran,
      totalBayar,
      selisih,
      bill,
      rataBill,
      rataPax,
    },
    nonSales,
    bahan,
    pettyCash,
    footer: {
      printedAt: new Date().toISOString(),
      printNo: Number.isFinite(Number(shift.printCount)) ? Number(shift.printCount) : 0,
    },
  };
}

module.exports = { buildReportData, buildCombinedReportData, NON_SALES_CODES, DISCOUNT_LABELS };
