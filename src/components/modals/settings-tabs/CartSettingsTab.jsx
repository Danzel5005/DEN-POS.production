import { useState } from "react";
import { BD, G, W, MT, RADIUS, TYPOGRAPHY } from "../../../constants/design.js";
import { ReceiptSettingsTab } from "./ReceiptSettingsTab.jsx";
import { ReceiptPreview } from "./ReceiptPreview.jsx";
import { PricingSettingsTab } from "./PricingSettingsTab.jsx";

// CartSettingsTab — "Tampilan Keranjang": gabungan tab Resi dan Harga.
export function CartSettingsTab({ settingsH, menu, cats }) {
  const [section, setSection] = useState("resi");
  return <div>
    <div role="tablist" style={{ display: "flex", gap: 6, marginBottom: 14 }}>
      {[["resi", "Struk"], ["harga", "Keranjang & Harga"]].map(([key, label]) => (
        <button key={key} role="tab" aria-selected={section === key} onClick={() => setSection(key)} style={{ flex: 1, padding: "9px 10px", background: section === key ? G : W, color: section === key ? W : MT, border: `1px solid ${section === key ? G : BD}`, borderRadius: RADIUS.sm, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 700 }}>{label}</button>
      ))}
    </div>
    {section === "resi"
      ? <div className="cart-settings-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 272px", gap: 14, alignItems: "start" }}>
        <ReceiptSettingsTab settingsH={settingsH} />
        <div className="receipt-preview" style={{ position: "sticky", top: 0 }}><ReceiptPreview settingsH={settingsH} menu={menu} cats={cats} /></div>
      </div>
      : <PricingSettingsTab settingsH={settingsH} menu={menu} cats={cats} />}
  </div>;
}
