import { useCallback, useEffect, useState } from "react";
import { LS } from "../utilities/utils.js";

// Restart membuang isi keranjang yang belum disimpan, jadi pemasangan ditahan
// selama kasir masih melayani pesanan. null = aman untuk restart.
export function updateBlockReason({ cartItems = 0, paying = false }) {
  if (paying) return "Selesaikan pembayaran yang sedang berlangsung dulu.";
  if (cartItems > 0) return "Selesaikan, simpan ke Open Bill, atau kosongkan keranjang dulu.";
  return null;
}

// Pesan sekali setelah versi berganti. null = versi sama atau pertama kali jalan.
export function takeUpdatedNotice(version) {
  const last = LS("denpos_last_version");
  if (!version || last === version) return null;
  LS("denpos_last_version", version);
  return last ? `DEN POS berhasil diperbarui ke v${version}` : null;
}

// Status updater dari main process (lihat electron/updater.cjs). `ready`
// memuat ulang status setelah lisensi valid, karena IPC terkunci sebelumnya.
export function useAppUpdate(ready, toast_) {
  const [state, setState] = useState(null);
  const accept = useCallback((next) => { if (next?.status) setState(next); return next; }, []);

  useEffect(() => window.kasirAPI?.onUpdateStatus?.(accept), [accept]);
  useEffect(() => {
    if (ready) window.kasirAPI?.getUpdateState?.().then(accept).catch(() => {});
  }, [ready, accept]);

  const version = state?.currentVersion;
  useEffect(() => {
    const notice = ready && takeUpdatedNotice(version);
    if (notice) toast_(notice, "ok", 6000);
  }, [ready, version, toast_]);

  const check = useCallback(() => window.kasirAPI?.checkForUpdates?.().then(accept).catch(() => {}), [accept]);
  return { state, check };
}
