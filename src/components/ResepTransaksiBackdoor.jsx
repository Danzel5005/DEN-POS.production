import { useEffect, useState } from "react";
import ConfirmationModal from "./modals/ConfirmationModal.jsx";

/** Pintasan tersembunyi; hanya ditulis di README dan Tutorial. */
export const isResepShortcut = (event) => event.ctrlKey && event.shiftKey && !event.altKey && event.code === "KeyL";

// ResepTransaksiBackdoor — saklar "perubahan resep ikut mengubah transaksi lama".
// Dipasang App.jsx di halaman Laporan, hanya untuk admin.
export default function ResepTransaksiBackdoor({ on, onToggle, toast_ }) {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    const onKey = (event) => { if (isResepShortcut(event)) { event.preventDefault(); setAsk(true); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ubah = async () => {
    setAsk(false);
    try {
      const res = await onToggle(!on);
      if (res?.ok) toast_(on ? "Resep baru tidak lagi mengubah transaksi lama" : "Resep baru mengubah transaksi lama", "ok");
    } catch (err) {
      toast_(err?.message || "Pilihan gagal disimpan", "err");
    }
  };

  return (
    <ConfirmationModal isOpen={ask} onConfirm={ubah} onCancel={() => setAsk(false)}
      title={on ? "Matikan Resep untuk Transaksi Lama" : "Nyalakan Resep untuk Transaksi Lama"}
      message={on
        ? "Pemakaian bahan semua transaksi dan stok bahan kembali ke resep saat dibayar. Perubahan resep hanya berlaku untuk penjualan berikutnya."
        : "Pemakaian bahan semua transaksi dihitung ulang dengan resep sekarang, dan stok bahan ikut berubah."} />
  );
}
