import { useState } from "react";
import { G, W, BD, row, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../constants/design.js";
import {
  PrinterSettingsTab,
  WarungSettingsTab,
  PaymentSettingsTab,
  QrisSettingsTab,
  CartSettingsTab,
  BackupSettingsTab,
  UsersSettingsTab,
  AdvancedSettingsTab,
  CloudSyncSettingsTab,
  KdsSettingsTab,
  RecycleBinSettingsTab,
  ModifierSettingsTab,
  LicenseSettingsTab,
  UpdateSettingsTab,
  BugReportSettingsTab,
  DisplaySettingsTab,
} from "./settings-tabs/index.js";
import { useDeviceSync } from "../../hooks/useDeviceSync.js";
import Modal from "../Modal.jsx";

const SETTINGS_GROUPS = [
  ["Toko", [["warung", "Nama Warung"], ["payment", "Metode Bayar"], ["qris", "QRIS"]]],
  ["Kasir", [["cart", "Tampilan Keranjang"], ["modifier", "Tag & Modifier"], ["printer", "Printer"], ["kds", "KDS"]]],
  ["Data", [["backup", "Backup"], ["cloud", "Sync Cloud"], ["trash", "Tempat Sampah"]]],
  ["Akses", [["users", "Kelola Pengguna"]]],
  ["Aplikasi", [["display", "Ukuran Huruf"], ["advanced", "Fitur Lanjutan"], ["license", "Status Lisensi"], ["update", "Pembaruan Aplikasi"], ["bug", "Laporkan Bug"]]],
];

function SettingsTabButton({ tab, activeTab, onSelect, children }) {
  return <button onClick={() => onSelect(tab)} style={{ display: "flex", alignItems: "center", flexShrink: 0, width: "100%", boxSizing: "border-box", minHeight: 38, padding: "10px 13px", border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 600, textAlign: "left", background: activeTab === tab ? "rgba(255,255,255,0.18)" : "transparent", color: W, borderLeft: activeTab === tab ? "3px solid #fff" : "3px solid transparent", transition: "all 0.15s" }}>{children}</button>;
}

function SettingsPanel({ tab, settingsH, authH, menu, cats, deviceH, historyH, applyStockView, advancedData, updateProps }) {
  const panelProps = { settingsH, menu, cats, advancedData };
  switch (tab) {
    case "display": return <DisplaySettingsTab {...panelProps} />;
    case "printer": return <PrinterSettingsTab {...panelProps} />;
    case "warung": return <WarungSettingsTab {...panelProps} />;
    case "payment": return <PaymentSettingsTab {...panelProps} />;
    case "qris": return <QrisSettingsTab {...panelProps} />;
    case "cart": return <CartSettingsTab {...panelProps} />;
  case "modifier": return <ModifierSettingsTab settingsH={settingsH} advancedData={advancedData} />;
    case "backup": return <BackupSettingsTab {...panelProps} />;
    case "users": return <UsersSettingsTab authH={authH} />;
    case "advanced": return <AdvancedSettingsTab {...panelProps} authH={authH} />;
    case "cloud": return <CloudSyncSettingsTab authH={authH} deviceH={deviceH} />;
    case "kds": return <KdsSettingsTab settingsH={settingsH} cats={cats} deviceH={deviceH} />;
    case "trash": return <RecycleBinSettingsTab historyH={historyH} applyStockView={applyStockView} />;
    case "license": return <LicenseSettingsTab />;
    case "update": return <UpdateSettingsTab {...updateProps} />;
    case "bug": return <BugReportSettingsTab />;
    default: return null;
  }
}

export default function SettingsModal({ settingsH, authH, menu = [], cats = [], historyH = null, applyStockView = null, advancedData = null, updateProps = null }) {
  const [tab, setTab] = useState("warung");
  // Hanya berpengaruh di ponsel: daftar kelompok dulu, lalu isinya satu layar.
  const [showList, setShowList] = useState(true);
  const selectTab = (key) => { setTab(key); setShowList(false); };
  const isAndroid = typeof window !== "undefined" && !!window.kasirAndroid;
  // Hook harus dipanggil di level komponen (bukan di dalam switch), dan hidup
  // selama modal terbuka. Auto-send 5 menit sendiri berjalan di main process.
  const deviceH = useDeviceSync({ toast_: settingsH?.toast_, isAdmin: true });
  const close = () => settingsH.setSettingsModal(false);

  return <Modal label="Pengaturan" onClose={close} className="settings-modal-backdrop" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 700 }}>
    <div className="settings-modal-panel" data-view={showList ? "list" : "content"} style={{ background: W, borderRadius: RADIUS.lg, padding: 20, width: "min(920px, calc(100vw - 24px))", height: "min(640px, calc(100dvh - 24px))", minWidth: 0, minHeight: 0, boxSizing: "border-box", boxShadow: "0 20px 60px rgba(0,0,0,0.3)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ ...row, marginBottom: 14 }}>
        <span style={{ fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700, color: G }}>Pengaturan</span>
        <button onClick={close} aria-label="Tutup pengaturan" style={{ background: "none", border: `1px solid ${BD}`, borderRadius: RADIUS.sm, width: 40, height: 40, cursor: "pointer", fontSize: TYPOGRAPHY.small.fontSize }}>&#10005;</button>
      </div>
      <div style={{ display: "flex", flex: 1, minHeight: 0, marginBottom: 14, border: `1px solid ${BD}`, borderRadius: RADIUS.md, overflow: "hidden" }}>
        <aside className="settings-modal-tabs" style={{ width: 146, minWidth: 146, boxSizing: "border-box", background: G, display: "flex", flexDirection: "column", flexShrink: 0, overflowY: "auto" }}>
          {SETTINGS_GROUPS.map(([group, tabs]) => {
            const visible = tabs.filter(([key]) => (key !== "display" || !!window.kasirAPI?.setUiScale) && (!isAndroid || !["backup", "cloud", "update", "bug"].includes(key)));
            return visible.length > 0 && <div key={group}>
              <div style={{ padding: "10px 13px 4px", color: "#cfe5d8", fontSize: 12, fontWeight: 700 }}>{group}</div>
              {visible.map(([key, label]) => <SettingsTabButton key={key} tab={key} activeTab={tab} onSelect={selectTab}>{label}</SettingsTabButton>)}
            </div>;
          })}
        </aside>
        <div className="settings-modal-content" style={{ flex: 1, overflowY: "auto", padding: 16, minWidth: 0 }}>
          <button type="button" className="btn btn-ghost settings-back" onClick={() => setShowList(true)}>‹ Daftar pengaturan</button>
          <SettingsPanel tab={tab} settingsH={settingsH} authH={authH} menu={menu} cats={cats} deviceH={deviceH} historyH={historyH} applyStockView={applyStockView} advancedData={advancedData} updateProps={updateProps} />
        </div>
      </div>
      <div style={{ ...row }}><button onClick={close} style={{ marginLeft: "auto", padding: "8px 16px", background: COLOR_PALETTE.primaryLight, color: G, border: "none", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 700 }}>Tutup</button></div>
    </div>
  </Modal>;
}
