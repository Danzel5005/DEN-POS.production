import { useState } from "react";
import { COLOR_PALETTE, RADIUS } from "../constants/design.js";

// Strip tipis di bawah header: ikut alur layout, jadi tidak menutupi layar kasir.
export default function UpdateBanner({ state, blockReason, onInstall }) {
  const [dismissed, setDismissed] = useState(null);
  if (state?.status !== "downloaded" || dismissed === state.version) return null;
  const button = { border: `1px solid ${COLOR_PALETTE.info}`, borderRadius: RADIUS.sm, padding: "2px 9px", fontFamily: "inherit", fontSize: 11, fontWeight: 700 };
  return (
    <div role="status" style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "center", flexWrap: "wrap", flexShrink: 0, padding: "4px 14px", background: COLOR_PALETTE.infoLight, color: COLOR_PALETTE.info, fontSize: 11, fontWeight: 600 }}>
      <span>Versi {state.version} siap dipasang. Otomatis terpasang saat aplikasi ditutup.</span>
      <button type="button" onClick={onInstall} disabled={!!blockReason} title={blockReason || undefined} style={{ ...button, background: COLOR_PALETTE.info, color: COLOR_PALETTE.surface, cursor: blockReason ? "not-allowed" : "pointer", opacity: blockReason ? 0.5 : 1 }}>Restart &amp; Pasang</button>
      <button type="button" onClick={() => setDismissed(state.version)} style={{ ...button, background: "transparent", color: COLOR_PALETTE.info, cursor: "pointer" }}>Nanti</button>
    </div>
  );
}
