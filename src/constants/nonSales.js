// Kode Non-Sales (transaksi tanpa pembayaran). Kode yang sama dipakai laporan
// tutup hari di electron/reportBuilder.cjs (NON_SALES_CODES).
export const NON_SALES_CODES = [
  { kode: "OWN", label: "Pemilik" },
  { kode: "KRY", label: "Karyawan" },
  { kode: "TST", label: "Testing / uji coba" },
  { kode: "KMP", label: "Komplain" },
  { kode: "PRM", label: "Promo / endorse" },
  { kode: "LNY", label: "Lainnya" },
];

export const EMPTY_NON_SALES = { active: false, kode: "", approvedBy: "", note: "" };

export const isNonSalesCode = (kode) => NON_SALES_CODES.some((entry) => entry.kode === kode);
