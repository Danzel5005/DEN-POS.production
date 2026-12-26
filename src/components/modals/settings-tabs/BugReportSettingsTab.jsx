import { useState } from "react";
import { MT, G, TYPOGRAPHY, COLOR_PALETTE } from "../../../constants/design.js";
import { version as APP_VERSION } from "../../../../package.json";
import { bugReportUrl, MAX_REPORT_LENGTH, MAX_URL_LENGTH } from "../../../utilities/bugReport.js";
import { fieldStyle, SaveButton } from "./shared.jsx";

export function BugReportSettingsTab() {
  const [text, setText] = useState("");
  const system = navigator.userAgent.match(/\(([^)]+)\)/)?.[1] || "Sistem tidak dikenal";
  const url = bugReportUrl(text, { version: APP_VERSION, system });
  const tooLong = url.length > MAX_URL_LENGTH;
  const note = { fontSize: TYPOGRAPHY.label.fontSize, color: MT, marginBottom: 10 };

  return <div>
    <label htmlFor="bug-report-text" style={{ display: "block", fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 600, color: G, marginBottom: 8 }}>Apa yang terjadi?</label>
    <textarea id="bug-report-text" name="bugReportText" autoComplete="off" rows={7} maxLength={MAX_REPORT_LENGTH} value={text} onChange={(event) => setText(event.target.value)} placeholder="Contoh: total di Laporan tidak berubah setelah transaksi di-void." style={{ ...fieldStyle, width: "100%", resize: "vertical", marginBottom: 10, boxSizing: "border-box" }} />
    <div style={note}>GitHub terbuka di browser dengan laporan yang sudah terisi, lalu kirim dari sana. Perlu akun GitHub dan internet.</div>
    <div style={note}>Laporan bisa dibaca siapa saja, jadi jangan tulis data pelanggan atau password. Yang ikut terisi: DEN POS {APP_VERSION} dan {system}. Data transaksi tidak ikut.</div>
    {tooLong && <div role="alert" style={{ ...note, color: COLOR_PALETTE.danger }}>Laporan terlalu panjang untuk dibuka di browser. Persingkat dulu.</div>}
    <SaveButton onClick={() => window.open(url, "_blank", "noopener")} disabled={!text.trim() || tooLong}>Buka GitHub</SaveButton>
    {window.kasirAPI?.showCrashLog && <div style={{ marginTop: 18 }}>
      <div style={note}>Aplikasi mencatat crash dan error ke file crash.log di komputer ini. Tombol di bawah membuka foldernya. Data rahasia disensor, tetapi periksa dulu isinya sebelum dikirim ke orang lain.</div>
      <SaveButton onClick={() => window.kasirAPI.showCrashLog()}>Buka File Log</SaveButton>
    </div>}
  </div>;
}
