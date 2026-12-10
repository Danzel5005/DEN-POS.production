import { useState, useCallback, useEffect } from "react";

// useLicense — status & aktivasi lisensi. Keputusan valid/expired selalu dari
// main process; hook ini hanya menampilkan dan meneruskan aksi.
function useLicense() {
  const [licenseStatus, setLicenseStatus] = useState(null);
  const [licKey, setLicKey]               = useState("");
  const [licErr, setLicErr]               = useState("");
  const [licLoad, setLicLoad]             = useState(false);
  const [copied, setCopied]               = useState(false);

  const checkLicenseOnLoad = useCallback(async () => {
<<<<<<< HEAD
    if (window.kasirAPI?.checkLicense) {
      const [status, hostStatus, hwid] = await Promise.all([
        window.kasirAPI.checkLicense(),
        window.kasirAPI.hostLicenseStatus?.() || { activated: false },
        window.kasirAPI.getHardwareId(),
      ]);
      setHardwareId(hwid || "");
      setLicenseStatus(hostStatus?.activated ? { valid: true, viaHost: true, ...hostStatus } : status);
=======
    if (window.kasirAPI?.licenseState) {
      setLicenseStatus(await window.kasirAPI.licenseState());
>>>>>>> Multi-Branch-Store
    } else {
      // Dev mode (browser biasa) — skip license
      setLicenseStatus({ valid: true, hardwareId: "DEV", displayId: "DEV", epoch: 1 });
    }
  }, []);

  // Penguncian berkala dari main process langsung mengubah layar tanpa reload.
  useEffect(() => {
    if (!window.kasirAPI?.onLicenseStatus) return undefined;
    return window.kasirAPI.onLicenseStatus((status) => {
      setLicenseStatus((current) => (current?.valid !== status.valid ? status : current));
    });
  }, []);

  const doActivate = useCallback(async () => {
    if (!licKey.trim()) return false;
    setLicLoad(true);
    setLicErr("");
    const r = await window.kasirAPI.activateLicense(licKey.trim());
    if (r?.ok) {
      setLicenseStatus(r.status);
      setLicKey("");
    } else {
      setLicErr(r?.error || "Aktivasi gagal");
    }
    setLicLoad(false);
    return Boolean(r?.ok);
  }, [licKey]);

  // Hanya meminta epoch baru; token untuk epoch itu tetap harus diterbitkan
  // dan disetujui owner lewat aplikasi generator Android.
  const requestRegenerate = useCallback(async () => {
    setLicErr("");
    const r = await window.kasirAPI.regenerateLicense();
    if (!r?.ok) {
      setLicErr(r?.error || "Regenerate gagal");
      return false;
    }
    setLicenseStatus((current) => ({ ...current, displayId: r.hardwareId, canRegenerate: false }));
    return true;
  }, []);

  const copyHwid = useCallback(() => {
    navigator.clipboard.writeText(licenseStatus?.displayId || licenseStatus?.hardwareId || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [licenseStatus]);

  return {
    licenseStatus, licKey, licErr, licLoad, copied,
    setLicKey, setLicErr,
    checkLicenseOnLoad, doActivate, requestRegenerate, copyHwid,
  };
}

export { useLicense };

