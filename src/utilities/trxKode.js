// trxKode.js — hitung perubahan Kode & Kategori satu transaksi (dua arah).
// Murni: tidak menulis apa pun. Main process (trx-set-kode) yang menyimpan;
// nilai null di patch berarti "hapus field itu".
import { calcPrice, discountBreakdown, isFreeTrx } from "./calculations.js";
import { isNonSalesCode } from "../constants/nonSales.js";

const isNonSalesTrx = (trx) => trx?.type === "NON_SALES";
const rateOf = (config) => (config && config.enabled !== false ? Number(config.value) || 0 : 0);

// Angka penjualan yang disimpan saat Normal -> Kode, supaya bisa kembali persis.
const SNAPSHOT_FIELDS = ["pajak", "service", "discount", "total", "taxSnapshot", "discounts", "payments", "metodeBayar", "metodeBayarLabel", "bayar", "kembalian", "isFree"];

function salesNumbers(trx, settings = {}) {
  if (trx.salesSnapshot) return { ...trx.salesSnapshot };
  // Sejak awal dibuat memakai kode: belum pernah punya angka penjualan, jadi
  // dihitung dengan diskon, PB1, dan service dari pengaturan saat ini.
  const items = trx.items?.length ? trx.items : null;
  const manualDiscount = { value: trx.manualDiscountValue ?? "", type: trx.manualDiscountType, jenis: trx.manualDiscountJenis };
  const discounts = settings.discounts || [];
  const calc = calcPrice(trx.subtotal, { items, discounts, manualDiscount, pajak: settings.pajak, service: settings.service });
  return {
    pajak: calc.pajak, service: calc.service, discount: calc.discount, total: calc.total,
    taxSnapshot: { pb1Rate: rateOf(settings.pajak), serviceRate: rateOf(settings.service) },
    discounts: items ? discountBreakdown(items, discounts, manualDiscount) : [],
  };
}

// buildKodePatch — kode "" berarti Normal. Mengembalikan { patch } atau { error }.
function buildKodePatch(trx, { kode = "", approvedBy = "", note = "", metode = "", metodeLabel = "" } = {}, settings = {}) {
  if (kode) {
    if (!isNonSalesCode(kode)) return { error: "Kode tidak dikenal" };
    const nonSales = { kode, approvedBy: String(approvedBy).trim(), note: String(note).trim() };
    if (!nonSales.approvedBy) return { error: "Pilih penyetuju" };
    if (!nonSales.note) return { error: "Isi keterangan" };
    if (isNonSalesTrx(trx)) return { patch: { type: "NON_SALES", nonSales } };
    const salesSnapshot = Object.fromEntries(SNAPSHOT_FIELDS.filter((key) => trx[key] !== undefined).map((key) => [key, trx[key]]));
    return { patch: {
      type: "NON_SALES", nonSales, salesSnapshot,
      pajak: 0, service: 0, discount: 0, total: 0,
      taxSnapshot: { pb1Rate: 0, serviceRate: 0 },
      discounts: [], payments: [], bayar: 0, kembalian: 0, isFree: null,
    } };
  }
  if (!isNonSalesTrx(trx)) return { error: "Transaksi sudah Normal" };
  if (!metode) return { error: "Pilih metode pembayaran" };
  const sales = salesNumbers(trx, settings);
  const base = { isFree: isFreeTrx({ ...sales, isFree: undefined, subtotal: trx.subtotal }) || null, ...sales, type: "SALES", nonSales: null, salesSnapshot: null };
  if (sales.metodeBayar === metode && sales.payments) return { patch: base }; // kembali persis seperti semula
  return { patch: {
    ...base,
    metodeBayar: metode, metodeBayarLabel: metodeLabel || metode,
    payments: [{ metode, label: metodeLabel || metode, batch: null, nilai: sales.total }],
    bayar: sales.total, kembalian: 0,
  } };
}

export { buildKodePatch, salesNumbers };
