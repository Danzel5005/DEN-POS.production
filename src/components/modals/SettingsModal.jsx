import { useState } from "react";
import { G, W, BD, TX, row, RADIUS, TYPOGRAPHY } from "../../constants/design.js";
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
import Icon from "../Icon.jsx";
import Modal from "../Modal.jsx";

// [nama kategori, ikon, [[kunci tab, label]]]
const SETTINGS_CATEGORIES = [
  ["Warung", "store", [["warung", "Warung"]]],
  ["Pembayaran", "payment", [["payment", "Metode Bayar"], ["qris", "QRIS"]]],
  ["Kasir", "receipt", [["receipt", "Struk"], ["pricing", "Keranjang & Harga"], ["modifier", "Tag & Modifier"]]],
  ["Perangkat", "printer", [["printer", "Printer"], ["kds", "KDS"]]],
  ["Pengguna", "user", [["users", "Pengguna"]]],
  ["Data", "data", [["backup", "Backup"], ["cloud", "Sync Cloud"], ["trash", "Tempat Sampah"]]],
  ["Tampilan & Fitur", "screen", [["display", "Ukuran Huruf"], ["advanced", "Fitur Lanjutan"]]],
  ["Pembaruan & Bantuan", "help", [["update", "Pembaruan"], ["license", "Lisensi"], ["bug", "Laporkan Bug"]]],
];

function SettingsPanel({ tab, settingsH, authH, menu, cats, deviceH, historyH, applyStockView, advancedData, updateProps }) {
  const panelProps = { settingsH, menu, cats, advancedData };
  switch (tab) {
    case "display": return <DisplaySettingsTab {...panelProps} />;
    case "printer": return <PrinterSettingsTab {...panelProps} />;
    case "warung": return <WarungSettingsTab {...panelProps} />;
    case "payment": return <PaymentSettingsTab {...panelProps} />;
    case "qris": return <QrisSettingsTab {...panelProps} />;
    case "receipt": return <CartSettingsTab {...panelProps} section="resi" />;
    case "pricing": return <CartSettingsTab {...panelProps} section="harga" />;
    case "modifier": return <ModifierSettingsTab settingsH={settingsH} advancedData={advancedData} />;
    case "backup": return <BackupSettingsTab {...panelProps} />;
    case "users": return <UsersSettingsTab authH={authH} />;
    case "advanced": return <AdvancedSettingsTab {...panelProps} authH={authH} />;
    case "cloud": return <CloudSyncSettingsTab authH={authH} deviceH={deviceH} />;
    case "kds": return <KdsSettingsTab settingsH={settingsH} cats={cats} deviceH={deviceH} />;
    case "trash": return <RecycleBinSettingsTab historyH={historyH} applyStockView={applyStockView} />;
    case "license": return <LicenseSettingsTab />;
    case "update": return <UpdateSettingsTab {...updateProps} settingsH={settingsH} />;
    case "bug": return <BugReportSettingsTab />;
    default: return null;
  }
}

export default function SettingsModal({ settingsH, authH, menu = [], cats = [], historyH = null, applyStockView = null, advancedData = null, updateProps = null }) {
  const [tab, setTab] = useState("warung");
  // Hanya berpengaruh di ponsel: daftar kategori dulu, lalu isinya satu layar.
  const [showList, setShowList] = useState(true);
  const selectTab = (key) => { setTab(key); setShowList(false); };
  const isAndroid = typeof window !== "undefined" && !!window.kasirAndroid;
  // Hook harus dipanggil di level komponen (bukan di dalam switch), dan hidup
  // selama modal terbuka. Auto-send 5 menit sendiri berjalan di main process.
  const deviceH = useDeviceSync({ toast_: settingsH?.toast_, isAdmin: true });
  const close = () => settingsH.setSettingsModal(false);
  const isAvailable = ([key]) => (key !== "display" || !!window.kasirAPI?.setUiScale) && (!isAndroid || !["backup", "cloud", "update", "bug"].includes(key));
  const categories = SETTINGS_CATEGORIES.map(([title, icon, tabs]) => ({ title, icon, tabs: tabs.filter(isAvailable) })).filter(({ tabs }) => tabs.length > 0);
  const current = categories.find(({ tabs }) => tabs.some(([key]) => key === tab));

  return <Modal label="Pengaturan" onClose={close} className="settings-modal-backdrop" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 700 }}>
    <div className="settings-modal-panel" data-view={showList ? "list" : "content"} style={{ background: W, borderRadius: RADIUS.lg, padding: "16px 20px", width: "min(920px, calc(100vw - 24px))", height: "min(640px, calc(100dvh - 24px))", minWidth: 0, minHeight: 0, boxSizing: "border-box", boxShadow: "0 20px 60px rgba(0,0,0,0.3)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ ...row, paddingBottom: 14, borderBottom: `1px solid ${BD}` }}>
        <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: TYPOGRAPHY.h3.fontSize, fontWeight: 700, color: G }}><Icon name="settings" size={20} />Pengaturan</span>
        <button type="button" className="btn btn-ghost" onClick={close}>Tutup</button>
      </div>
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <nav className="settings-modal-tabs" aria-label="Kategori pengaturan">
          {categories.map((category) => <button key={category.title} type="button" className="settings-category" aria-current={category === current ? "true" : undefined} onClick={() => selectTab(category.tabs[0][0])}><Icon name={category.icon} size={20} />{category.title}</button>)}
        </nav>
        <div className="settings-modal-content">
          <button type="button" className="btn btn-ghost settings-back" onClick={() => setShowList(true)}>‹ Daftar pengaturan</button>
          <h2 style={{ ...TYPOGRAPHY.h2, margin: "0 0 12px", color: TX }}>{current.title}</h2>
          {current.tabs.length > 1 && <div role="group" aria-label={`Bagian ${current.title}`} className="settings-subtabs">
            {current.tabs.map(([key, label]) => <button key={key} type="button" className="settings-subtab" aria-pressed={key === tab} onClick={() => setTab(key)}>{label}</button>)}
          </div>}
          <div key={tab} className="settings-panel-scroll">
            <SettingsPanel tab={tab} settingsH={settingsH} authH={authH} menu={menu} cats={cats} deviceH={deviceH} historyH={historyH} applyStockView={applyStockView} advancedData={advancedData} updateProps={updateProps} />
          </div>
        </div>
      </div>
    </div>
  </Modal>;
}
