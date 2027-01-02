import { useState, useEffect, useCallback, useRef } from "react";
import { api } from "../utilities/utils.js";

// ── useDeviceSync — state & aksi Sync Cloud (PLAN-WEBSYNC) ──────────────────
//
// Membungkus `api.device*` (main process) menjadi state React. Aman dipakai di
// browser/dev (tanpa Electron): `available` = false dan semua aksi no-op.
//
// Main process pemilik status pairing, kode, dan semua timer (device-sync-service).
// Hook ini hanya menampilkan status itu, jadi kode pairing tidak hilang saat
// modal Settings ditutup.

const CHECK_MS = 10000;

function useDeviceSync({ toast_, isAdmin = true } = {}) {
  const available = api.deviceAvailable();

  const [status, setStatus] = useState(null); // balasan device-status
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [credential, setCredential] = useState(null); // { deviceId, deviceSecret } — sementara
  const [lastSync, setLastSync] = useState(null); // { ok, sent, at, error }

  const credTimerRef = useRef(null);
  const statusRef = useRef(null);

  const applyStatus = useCallback((next) => {
    statusRef.current = { ...statusRef.current, ...next };
    setStatus(statusRef.current);
  }, []);

  const refresh = useCallback(async () => {
    if (!available) return null;
    setLoading(true);
    try {
      const res = await api.deviceStatus();
      if (res?.ok) {
        applyStatus(res);
        setPendingCount(Number(res.pendingCount) || 0);
      }
      return res;
    } finally {
      setLoading(false);
    }
  }, [available, applyStatus]);

  // Muat saat mount + saat tab dibuka kembali.
  useEffect(() => {
    refresh();
    return () => { if (credTimerRef.current) clearTimeout(credTimerRef.current); };
  }, [refresh]);

  // Langganan peringatan hasil auto-sync dari main process.
  useEffect(() => {
    if (!available) return undefined;
    const off = api.onDeviceSyncEvent((payload) => {
      if (!payload) return;
      if (payload.kind === "sync-failed") {
        // Peringatan tiap gagal kirim — toast merah + simpan status untuk banner.
        toast_?.(payload.message || "Sinkronisasi cloud gagal", "err");
        setLastSync({ ok: false, at: payload.at || new Date().toISOString(), error: payload.message });
      } else if (payload.kind === "sync-ok") {
        setLastSync({ ok: true, sent: payload.sent, at: payload.at || new Date().toISOString() });
      } else if (payload.kind === "stock-sync-failed") {
        toast_?.(payload.message || "Sinkronisasi stok cloud gagal", "err");
      } else if (payload.kind === "pairing-changed") {
        const before = statusRef.current;
        applyStatus(payload);
        if (before?.status === "waiting" && payload.status === "paired") toast_?.("Perangkat berhasil dipasangkan", "ok");
        else if (before?.pairing && !payload.pairing && Date.parse(before.pairing.expiresAt) <= Date.now()) {
          toast_?.("Kode pairing kedaluwarsa. Minta kode baru.", "err");
        }
      }
      // Segarkan jumlah tertunda supaya badge akurat setelah auto-sync.
      api.devicePendingCount().then((n) => setPendingCount(Number(n) || 0)).catch(() => {});
    });
    return off;
  }, [available, toast_, applyStatus]);

  const changeBaseUrl = useCallback(async (url) => {
    if (!available) return { ok: false };
    setSaving(true);
    try {
      const res = await api.deviceSetBaseUrl(url);
      if (res?.ok) {
        applyStatus(res);
        toast_?.("URL backend disimpan", "ok");
      } else {
        toast_?.(res?.error || "Gagal menyimpan URL", "err");
      }
      return res;
    } finally {
      setSaving(false);
    }
  }, [available, toast_, applyStatus]);

  // Server yang menentukan status. Selama Pengaturan terbuka dicek lebih sering
  // supaya pencabutan di Web-App langsung terlihat.
  useEffect(() => {
    if (!available || !status?.monitoringEnabled) return undefined;
    const check = () => { api.deviceCheckPairing().catch(() => {}); };
    check();
    const interval = setInterval(check, CHECK_MS);
    return () => clearInterval(interval);
  }, [available, status?.monitoringEnabled]);

  const setMonitoring = useCallback(async (enabled) => {
    if (!available) return { ok: false };
    setSaving(true);
    try {
      const res = await api.deviceSetMonitoring(enabled);
      if (res?.ok) applyStatus(res);
      if (!res?.ok || res.error) toast_?.(res?.error || "Gagal mengubah Monitoring", "err");
      else toast_?.(enabled ? "DEN POS Monitoring aktif" : "DEN POS Monitoring dihentikan", "ok");
      return res;
    } finally {
      setSaving(false);
    }
  }, [available, toast_, applyStatus]);

  const register = useCallback(async () => {
    if (!available) return { ok: false };
    setRegistering(true);
    try {
      const res = await api.deviceRegister({ deviceName: statusRef.current?.identity?.deviceName });
      if (res?.ok) toast_?.("Kode pairing dibuat. Masukkan di Web-App.", "ok");
      else toast_?.(res?.error || "Gagal mendaftarkan perangkat", "err");
      await refresh();
      return res;
    } finally {
      setRegistering(false);
    }
  }, [available, refresh, toast_]);

  const pushNow = useCallback(async () => {
    if (!available) return { ok: false };
    setPushing(true);
    try {
      const res = await api.devicePushTransactions();
      if (res?.ok) {
        setLastSync({ ok: true, sent: res.sent, at: new Date().toISOString() });
        if (res.sent > 0) toast_?.(`${res.sent} transaksi terkirim`, "ok");
        else if (res.held > 0) toast_?.(`${res.held} perubahan menunggu pembaruan server cloud`, "warn");
        else toast_?.("Tidak ada data baru untuk dikirim", "ok");
      } else {
        setLastSync({ ok: false, at: new Date().toISOString(), error: res?.error });
        toast_(res?.error || "Gagal mengirim data", "err");
      }
      await refresh();
      return res;
    } finally {
      setPushing(false);
    }
  }, [available, refresh, toast_]);

  const rotate = useCallback(async () => {
    if (!available) return { ok: false };
    setLoading(true);
    try {
      const res = await api.deviceRotateCredential();
      if (res?.ok) {
        toast_?.("Kredensial diperbarui. Perangkat perlu dipasangkan ulang.", "ok");
        await refresh();
      } else {
        toast_(res?.error || "Gagal memperbarui kredensial", "err");
      }
      return res;
    } finally {
      setLoading(false);
    }
  }, [available, refresh, toast_]);

  const rename = useCallback(async (name) => {
    if (!available) return { ok: false };
    const res = await api.deviceSetName(name);
    if (res?.ok) { applyStatus({ identity: res.identity || null }); toast_?.("Nama perangkat disimpan", "ok"); }
    else toast_(res?.error || "Gagal menyimpan nama", "err");
    return res;
  }, [available, toast_, applyStatus]);

  // revealCredential — tampilkan secret 8 detik lalu auto-hide (satu-satunya
  // jalur secret ke UI, dan hanya saat admin memintanya secara eksplisit).
  const revealCredential = useCallback(async () => {
    if (!available) return null;
    const res = await api.deviceCredential();
    if (res?.ok) {
      setCredential({ deviceId: res.deviceId, deviceSecret: res.deviceSecret });
      if (credTimerRef.current) clearTimeout(credTimerRef.current);
      credTimerRef.current = setTimeout(() => setCredential(null), 8000);
    } else {
      toast_(res?.error || "Gagal membaca kredensial", "err");
    }
    return res;
  }, [available, toast_]);

  const hideCredential = useCallback(() => {
    if (credTimerRef.current) clearTimeout(credTimerRef.current);
    setCredential(null);
  }, []);

  return {
    available,
    isAdmin,
    // state
    identity: status?.identity || null,
    baseUrl: status?.baseUrl || "",
    isDefaultUrl: status?.isDefaultUrl !== false,
    loaded: Boolean(status),
    monitoringEnabled: Boolean(status?.monitoringEnabled),
    status: status?.status || "off",
    storeName: status?.storeName || null,
    checkError: status?.checkError || null,
    pairing: status?.pairing || null,
    paired: status?.status === "paired",
    pendingCount, loading, saving, registering, pushing, credential, lastSync,
    // aksi
    refresh, changeBaseUrl, setMonitoring, register, pushNow, rotate, rename,
    revealCredential, hideCredential,
  };
}

export { useDeviceSync };
