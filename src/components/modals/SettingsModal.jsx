import { useState } from "react";
import { G, W, BD, row, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../constants/design.js";
import {
  PrinterSettingsTab,
  WarungSettingsTab,
  PaymentSettingsTab,
  QrisSettingsTab,
  ReceiptSettingsTab,
  PricingSettingsTab,
  BackupSettingsTab,
  UsersSettingsTab,
  HostingSettingsTab,
  AdvancedSettingsTab,
  CloudSyncSettingsTab,
  KdsSettingsTab,
  RecycleBinSettingsTab,
  ModifierSettingsTab,
<<<<<<< HEAD
=======
  LicenseSettingsTab,
>>>>>>> Multi-Branch-Store
} from "./settings-tabs/index.js";
import { useDeviceSync } from "../../hooks/useDeviceSync.js";

const SETTINGS_TABS = [
  ["printer", "Printer"],
  ["warung", "Nama Warung"],
  ["payment", "Metode Bayar"],
  ["qris", "QRIS"],
  ["receipt", "Resi"],
  ["modifier", "Tag & Modifier"],
  ["pricing", "Harga"],
  ["backup", "Backup"],
  ["users", "Kelola Pengguna"],
  ["hosting", "Hosting LAN"],
  ["advanced", "Fitur Lanjutan"],
  ["cloud", "Sync Cloud"],
  ["kds", "KDS"],
  ["trash", "Tempat Sampah"],
<<<<<<< HEAD
=======
  ["license", "Status Lisensi"],
>>>>>>> Multi-Branch-Store
];

function SettingsTabButton({ tab, activeTab, onSelect, children }) {
  return <button onClick={() => onSelect(tab)} style={{ display: "flex", alignItems: "center", flexShrink: 0, width: "100%", boxSizing: "border-box", minHeight: 38, padding: "10px 13px", border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 11, fontWeight: 600, textAlign: "left", background: activeTab === tab ? "rgba(255,255,255,0.18)" : "transparent", color: W, borderLeft: activeTab === tab ? "3px solid #fff" : "3px solid transparent", transition: "all 0.15s" }}>{children}</button>;
}

function SettingsPanel({ tab, settingsH, authH, menu, cats, deviceH, historyH, applyStockView, advancedData }) {
  const panelProps = { settingsH, menu, cats, advancedData };
  switch (tab) {
    case "printer": return <PrinterSettingsTab {...panelProps} />;
    case "warung": return <WarungSettingsTab {...panelProps} />;
    case "payment": return <PaymentSettingsTab {...panelProps} />;
    case "qris": return <QrisSettingsTab {...panelProps} />;
    case "receipt": return <ReceiptSettingsTab {...panelProps} />;
  case "modifier": return <ModifierSettingsTab settingsH={settingsH} advancedData={advancedData} />;
    case "pricing": return <PricingSettingsTab {...panelProps} />;
    case "backup": return <BackupSettingsTab {...panelProps} />;
    case "users": return <UsersSettingsTab authH={authH} />;
<<<<<<< HEAD
<<<<<<< HEAD
    case "hosting": return <HostingSettingsTab authH={authH} />;
    case "advanced": return <AdvancedSettingsTab {...panelProps} />;
=======
=======
>>>>>>> Multi-Branch-Store
    case "advanced": return <AdvancedSettingsTab {...panelProps} authH={authH} />;
    case "cloud": return <CloudSyncSettingsTab authH={authH} deviceH={deviceH} />;
    case "kds": return <KdsSettingsTab settingsH={settingsH} cats={cats} deviceH={deviceH} />;
    case "trash": return <RecycleBinSettingsTab historyH={historyH} applyStockView={applyStockView} />;
<<<<<<< HEAD
>>>>>>> tags-for-foods
=======
    case "license": return <LicenseSettingsTab />;
>>>>>>> Multi-Branch-Store
    default: return null;
  }
}

export default function SettingsModal({ settingsH, authH, menu = [], cats = [], historyH = null, applyStockView = null, advancedData = null }) {
  const [tab, setTab] = useState("printer");
  const isAndroid = typeof window !== "undefined" && !!window.kasirAndroid;
  // Hook harus dipanggil di level komponen (bukan di dalam switch), dan hidup
  // selama modal terbuka. Auto-send 5 menit sendiri berjalan di main process.
  const deviceH = useDeviceSync({ toast_: settingsH?.toast_, isAdmin: true });
  const close = () => settingsH.setSettingsModal(false);

  return <div className="settings-modal-backdrop" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 700 }} onClick={(event) => event.target === event.currentTarget && close()}>
    <div className="settings-modal-panel" style={{ background: W, borderRadius: RADIUS.lg, padding: 20, width: "min(755px, calc(100vw - 24px))", height: "min(559px, calc(100dvh - 24px))", minWidth: 0, minHeight: 0, boxSizing: "border-box", boxShadow: "0 20px 60px rgba(0,0,0,0.3)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ ...row, marginBottom: 14 }}>
        <span style={{ fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700, color: G }}>Pengaturan</span>
        <button onClick={close} aria-label="Tutup pengaturan" style={{ background: "none", border: `1px solid ${BD}`, borderRadius: RADIUS.sm, width: 24, height: 24, cursor: "pointer", fontSize: TYPOGRAPHY.small.fontSize }}>&#10005;</button>
      </div>
      <div style={{ display: "flex", flex: 1, minHeight: 0, marginBottom: 14, border: `1px solid ${BD}`, borderRadius: RADIUS.md, overflow: "hidden" }}>
        <aside className="settings-modal-tabs" style={{ width: 146, minWidth: 146, boxSizing: "border-box", background: G, display: "flex", flexDirection: "column", flexShrink: 0, overflowY: "auto" }}>
          {SETTINGS_TABS.filter(([key]) => (!isAndroid || !["backup", "cloud"].includes(key))).map(([key, label]) => <SettingsTabButton key={key} tab={key} activeTab={tab} onSelect={setTab}>{label}</SettingsTabButton>)}
        </aside>
        <div className="settings-modal-content" style={{ flex: 1, overflowY: "auto", padding: 16, minWidth: 0 }}>
          <SettingsPanel tab={tab} settingsH={settingsH} authH={authH} menu={menu} cats={cats} deviceH={deviceH} historyH={historyH} applyStockView={applyStockView} advancedData={advancedData} />
        </div>
      </div>
      <div style={{ ...row }}><button onClick={close} style={{ marginLeft: "auto", padding: "8px 16px", background: COLOR_PALETTE.primaryLight, color: G, border: "none", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 700 }}>Tutup</button></div>
    </div>
  </div>;
}
