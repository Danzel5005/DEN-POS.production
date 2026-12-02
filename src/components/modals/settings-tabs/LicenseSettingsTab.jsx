import { useEffect, useState } from "react";
import { BD, MT, G, W, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../../constants/design.js";

const TYPE_LABEL = { week: "1 minggu", month: "1 bulan", year: "1 tahun", lifetime: "Lifetime" };

// "Hari" tampil sebagai jam:countdown supaya user melihat waktu bergerak.
export function formatRemaining(ms) {
  if (ms <= 0) return "00:00:00";
  const total = Math.floor(ms / 1000);
  const days = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return days > 0 ? `${days} hari ${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function LicenseSettingsTab() {
  const [status, setStatus] = useState(null);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    let alive = true;
    window.kasirAPI?.licenseState?.().then((res) => { if (alive) setStatus(res); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!status?.expiresAt) return undefined;
    const tick = () => setRemaining(Date.parse(status.expiresAt) - Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [status?.expiresAt]);

  const card = { padding: 12, background: COLOR_PALETTE.primaryLight, borderRadius: RADIUS.md, border: `1px solid ${BD}` };
  const label = { fontSize: TYPOGRAPHY.label.fontSize, color: MT, fontWeight: 600 };

  let body;
  if (!status) body = <div style={{ ...card, color: MT }}>Memuat status lisensi...</div>;
  else if (!status.valid) body = <div style={card}>
    <div style={{ fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700, color: COLOR_PALETTE.danger }}>Lisensi tidak aktif</div>
    <div style={{ ...label, marginTop: 6 }}>{status.reason || "Aktivasi diperlukan."}</div>
    <div style={{ ...label, marginTop: 6 }}>Hardware ID: <code>{status.displayId || status.hardwareId}</code></div>
  </div>;
  else if (status.tipe === "lifetime") body = <div style={card}>
    <div style={{ fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700, color: G }}>Perangkat ini memiliki Lisensi Lifetime</div>
    <div style={{ ...label, marginTop: 6 }}>Berlaku tanpa batas waktu.</div>
  </div>;
  else body = <div style={card}>
    <div style={{ ...label, marginBottom: 4 }}>Sisa waktu lisensi:</div>
    <div style={{ fontSize: 24, fontWeight: 800, fontFamily: "monospace", color: remaining <= 0 ? COLOR_PALETTE.danger : G }}>
      {formatRemaining(remaining)}
    </div>
    <div style={{ ...label, marginTop: 8 }}>
      {TYPE_LABEL[status.tipe] || status.tipe} · berakhir {status.expiresAt ? new Date(status.expiresAt).toLocaleString("id-ID") : "-"}
    </div>
  </div>;

  return <div>
    <div style={{ ...label, marginBottom: 10 }}>Status lisensi perangkat ini.</div>
    {body}
    <div style={{ ...label, marginTop: 12 }}>Hardware ID: <code>{status?.displayId || status?.hardwareId || "-"}</code></div>
  </div>;
}
