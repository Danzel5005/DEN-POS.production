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
  MEMBER: "Diskon MBR (member)",
  VOUCHER: "Diskon VCR (voucher)",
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

function isCashMethod(tx, settings) {
  const key = clean(tx?.metodeBayar).toLowerCase();
  if (key === "cash" || key === "tunai") return true;
  const label = methodLabelOf(tx, settings).toLowerCase();
  return label === "tunai" || label === "cash";
}

// Kategori item lewat tag (Makanan / Minuman non-alkohol / Alkohol).
function categoryOfItem(item, cats) {
  const snap = item?.modifierSnapshot || {};
  const tagKey = clean(snap.tagKey || item?.tagKey).toLowerCase();
  const tagLabel = clean(snap.tagLabel || item?.tagLabel).toLowerCase();
  const isAlcohol = (v) => v === "alkohol" || v.includes("alkohol");
  if (isAlcohol(tagKey) || isAlcohol(tagLabel)) return "alkohol";
  if (tagKey === "minuman" || tagLabel === "minuman") return "minuman";
  if (tagKey === "makanan" || tagLabel === "makanan") return "makanan";
  const cat = (Array.isArray(cats) ? cats : []).find((c) => clean(c?.key ?? c?.id) === clean(item?.kategori));
  const catLabel = clean(cat?.label || cat?.name || item?.kategori).toLowerCase();
  if (catLabel.includes("alkohol")) return "alkohol";
  if (catLabel.includes("minum") || catLabel.includes("drink")) return "minuman";
  return "makanan";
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

  const bucketSum = (list, key) => list.reduce((sum, t) => {
    for (const it of Array.isArray(t.items) ? t.items : []) {
      if (categoryOfItem(it, cats) === key) sum += itemGross(it);
    }
    return sum;
  }, 0);

  const normalSubtotal = normalTrx.reduce((s, t) => s + num(t.subtotal), 0);
  const normal = {
    trx: normalTrx.length,
    pax: normalTrx.reduce((s, t) => s + Math.max(0, Math.floor(num(t.pax))), 0),
    makanan: bucketSum(normalTrx, "makanan"),
    minumanNonAlkohol: bucketSum(normalTrx, "minuman"),
    alkohol: bucketSum(normalTrx, "alkohol"),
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
    sebelum: discSebelum,
    potongan,
    subtotal: discSubtotal,
  };

  const totalSales = normalSubtotal + discSubtotal;

  // PB1 & Service: pakai taxSnapshot per transaksi bila ada, fallback settings.
  // Tarif dihitung dari TOTAL SALES (tidak bertingkat).
  const settingsPb1 = safeSettings.pb1 || safeSettings.pajak || { enabled: false, rate: 0, value: 0 };
  const settingsService = safeSettings.service || { enabled: false, rate: 0, value: 0 };
  const fallbackPb1Rate = settingsPb1.enabled === false ? 0 : num(settingsPb1.rate ?? settingsPb1.value);
  const fallbackServiceRate = settingsService.enabled === false ? 0 : num(settingsService.rate ?? settingsService.value);
  let pb1Nilai = 0;
  let serviceNilai = 0;
  let pb1RateUsed = null;
  let serviceRateUsed = null;
  for (const t of salesTrx) {
    const net = Math.max(0, num(t.subtotal) - num(t.discount));
    const snap = t.taxSnapshot && typeof t.taxSnapshot === "object" ? t.taxSnapshot : null;
    const pb1Rate = snap && snap.pb1Rate !== undefined ? num(snap.pb1Rate) : fallbackPb1Rate;
    const serviceRate = snap && snap.serviceRate !== undefined ? num(snap.serviceRate) : fallbackServiceRate;
    pb1Nilai += net * pb1Rate / 100;
    serviceNilai += net * serviceRate / 100;
    if (pb1RateUsed === null) pb1RateUsed = pb1Rate;
    if (serviceRateUsed === null) serviceRateUsed = serviceRate;
  }
  const pb1Rate = pb1RateUsed === null ? fallbackPb1Rate : pb1RateUsed;
  const serviceRate = serviceRateUsed === null ? fallbackServiceRate : serviceRateUsed;
  const pb1 = { enabled: pb1Rate > 0, rate: pb1Rate, nilai: Math.round(pb1Nilai) };
  const service = { enabled: serviceRate > 0, rate: serviceRate, nilai: Math.round(serviceNilai) };
  const totalKotor = totalSales + pb1.nilai + service.nilai;

  // Pembayaran dikelompokkan per metode + batch.
  const payMap = new Map();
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
  let bahanSales = 0;
  let bahanNonSales = 0;
  const kategoriMap = { makanan: 0, minuman: 0, alkohol: 0 };
  const itemMap = new Map();
  const collect = (list, target) => {
    for (const t of list) {
      for (const it of Array.isArray(t.items) ? t.items : []) {
        const cost = itemCost(it);
        if (target === "sales") bahanSales += cost; else bahanNonSales += cost;
        const cat = categoryOfItem(it, cats);
        kategoriMap[cat] += cost;
        const nama = clean(it?.nama) || "-";
        const entry = itemMap.get(nama) || { nama, qty: 0, biaya: 0 };
        entry.qty += num(it?.qty);
        entry.biaya += cost;
        itemMap.set(nama, entry);
      }
    }
  };
  collect(salesTrx, "sales");
  collect(nonSalesTrx, "nonSales");
  const bahanTotal = bahanSales + bahanNonSales;
  const foodCostPct = totalSales > 0 ? Math.round((bahanSales / totalSales) * 1000) / 10 : 0;
  const bahan = {
    sales: Math.round(bahanSales),
    nonSales: Math.round(bahanNonSales),
    total: Math.round(bahanTotal),
    foodCostPct,
    lampiran: {
      kategori: [
        { nama: "Makanan", biaya: Math.round(kategoriMap.makanan) },
        { nama: "Minuman", biaya: Math.round(kategoriMap.minuman) },
        { nama: "Alkohol", biaya: Math.round(kategoriMap.alkohol) },
      ],
      item: [...itemMap.values()]
        .map((it) => ({ ...it, biaya: Math.round(it.biaya) }))
        .sort((a, b) => b.biaya - a.biaya || a.nama.localeCompare(b.nama, "id")),
    },
  };

  // Kas: tunai diterima - kas keluar (Petty Cash shift).
  const tunaiDiterima = salesTrx.reduce((s, t) => {
    if (!isCashMethod(t, safeSettings)) return s;
    if (Array.isArray(t.payments) && t.payments.length) {
      return s + t.payments.reduce((inner, p) => inner + (String(p?.metode || p?.label || "").toLowerCase().match(/cash|tunai/) ? num(p.nilai) : 0), 0);
    }
    return s + num(t.total);
  }, 0);
  const expenses = Array.isArray(shift.expenses) ? shift.expenses : [];
  const kasKeluar = expenses.reduce((s, e) => s + num(e?.jumlah), 0);
  const kas = {
    tunaiDiterima: Math.round(tunaiDiterima),
    kasKeluar: Math.round(kasKeluar),
    kasSeharusnya: Math.round(tunaiDiterima - kasKeluar),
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
    },
    nonSales,
    bahan,
    kas,
    footer: {
      printedAt: new Date().toISOString(),
      printNo: Number.isFinite(Number(shift.printCount)) ? Number(shift.printCount) : 0,
    },
  };
}

module.exports = { buildReportData, NON_SALES_CODES, DISCOUNT_LABELS };
