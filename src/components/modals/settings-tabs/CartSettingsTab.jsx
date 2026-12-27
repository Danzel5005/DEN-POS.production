import { ReceiptSettingsTab } from "./ReceiptSettingsTab.jsx";
import { ReceiptPreview } from "./ReceiptPreview.jsx";
import { PricingSettingsTab } from "./PricingSettingsTab.jsx";

// Kategori Kasir: section "resi" = Struk, "harga" = Keranjang & Harga.
export function CartSettingsTab({ settingsH, menu, cats, section }) {
  return <div>
    {section === "resi"
      ? <div className="cart-settings-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 272px", gap: 14, alignItems: "start" }}>
        <ReceiptSettingsTab settingsH={settingsH} />
        <div className="receipt-preview" style={{ position: "sticky", top: 0 }}><ReceiptPreview settingsH={settingsH} menu={menu} cats={cats} /></div>
      </div>
      : <PricingSettingsTab settingsH={settingsH} menu={menu} cats={cats} />}
  </div>;
}
