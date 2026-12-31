import { useState } from "react";
import { BD, MT, G, W, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../../constants/design.js";
import { version as APP_VERSION } from "../../../../package.json";
import ConfirmationModal from "../ConfirmationModal.jsx";

export function updateStatusText(state) {
  switch (state?.status) {
    case "checking": return "Memeriksa pembaruan...";
    case "available": return `Versi ${state.version} ditemukan, unduhan dimulai...`;
    case "downloading": return `Mengunduh versi ${state.version}: ${state.percent}%`;
    case "downloaded": return `Versi ${state.version} siap dipasang.`;
    case "not-available": return "Aplikasi sudah versi terbaru.";
    case "error": return state.error;
    case "disabled": return "Pembaruan otomatis hanya aktif di aplikasi yang sudah terpasang.";
    default: return "Pembaruan diperiksa otomatis di latar belakang.";
  }
}

export function UpdateSettingsTab({ update, blockReason, onInstall, settingsH }) {
  const [askBeta, setAskBeta] = useState(false);
  const { state, check } = update;
  const status = state?.status;
  const busy = ["checking", "available", "downloading"].includes(status);
  const beta = settingsH.settings.betaUpdates === true;
  const betaInstalled = (state?.currentVersion || APP_VERSION).includes("-");
  const chooseBeta = async (on) => { if (await settingsH.setBetaUpdates(on)) check(); };
  const canCheck = !!state && !busy && status !== "disabled";
  const label = { fontSize: TYPOGRAPHY.label.fontSize, color: MT, fontWeight: 600 };
  const button = (enabled) => ({ marginTop: 12, padding: "8px 16px", background: G, color: W, border: "none", borderRadius: RADIUS.md, cursor: enabled ? "pointer" : "not-allowed", opacity: enabled ? 1 : 0.5, fontFamily: "inherit", fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 700 });

  return <div>
    <div style={{ ...label, marginBottom: 10 }}>Pembaruan diunduh di latar belakang dan dipasang saat aplikasi ditutup. Data transaksi tidak berubah.</div>
    <div style={{ padding: 12, background: COLOR_PALETTE.primaryLight, borderRadius: RADIUS.md, border: `1px solid ${BD}` }}>
      <div style={label}>Versi saat ini</div>
      <div style={{ fontSize: TYPOGRAPHY.h2.fontSize, fontWeight: 700, color: G }}>{state?.currentVersion || APP_VERSION}</div>
      <div role="status" style={{ marginTop: 8, fontSize: TYPOGRAPHY.small.fontSize, color: status === "error" ? COLOR_PALETTE.danger : COLOR_PALETTE.textPrimary }}>{updateStatusText(state)}</div>
      {status === "downloading" && <progress aria-label="Progres unduhan" max={100} value={state.percent} style={{ width: "100%", marginTop: 8, accentColor: G }} />}
      {state?.checkedAt && <div style={{ ...label, marginTop: 6 }}>Terakhir diperiksa: {new Date(state.checkedAt).toLocaleString("id-ID")}</div>}
    </div>
    {status === "downloaded"
      ? <>
        <button type="button" onClick={onInstall} disabled={!!blockReason} style={button(!blockReason)}>Restart &amp; Pasang Pembaruan</button>
        {blockReason && <div style={{ ...label, marginTop: 6, color: COLOR_PALETTE.warning }}>{blockReason}</div>}
      </>
      : <button type="button" onClick={check} disabled={!canCheck} style={button(canCheck)}>Cek Pembaruan</button>}
    <div style={{ marginTop: 16, paddingTop: 12, borderTop: `1px solid ${BD}` }}>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 600 }}>
        <input type="checkbox" checked={beta} disabled={busy} onChange={(event) => (event.target.checked ? setAskBeta(true) : chooseBeta(false))} />
        <span>Ikut versi beta</span>
      </label>
      <div style={{ ...label, marginTop: 6 }}>{betaInstalled && !beta
        ? "Versi beta tetap terpasang sampai versi stabil yang lebih baru terbit."
        : "Versi beta berisi fitur baru yang masih diuji, jadi bisa bermasalah."}</div>
    </div>
    <ConfirmationModal isOpen={askBeta} title="Ikut versi beta?" confirmText="Ikut versi beta" cancelText="Batal"
      message="Anda mendapat fitur baru lebih dulu, tetapi versinya belum teruji penuh. Buat backup dulu di Pengaturan > Data > Backup. Anda bisa berhenti kapan saja, tetapi versi beta tetap terpasang sampai versi stabil yang lebih baru terbit."
      onConfirm={() => { setAskBeta(false); chooseBeta(true); }} onCancel={() => setAskBeta(false)} />
  </div>;
}
