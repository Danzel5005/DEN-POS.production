import { useEffect, useState } from "react";
import { G, W, BD, MT, row, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../../constants/design.js";
import { fieldStyle, SaveButton } from "./shared.jsx";
import { api } from "../../../utilities/utils.js";
import { isThermalPrinterName } from "../../../utilities/printer.js";
import Select from "../../controls/Select.jsx";

export function PrinterSettingsTab({ settingsH }) {
  const isAndroid = typeof window !== "undefined" && !!window.kasirAndroid;
  const isDesktop = typeof window !== "undefined" && !!window.kasirAPI;
  const cashDrawer = settingsH.settings.cashDrawer || { enabled: false, pin: 0, command: "escp", portConfirmed: false };
  const [paperWidth, setPaperWidth] = useState(settingsH.settings.receiptPaperWidthMm || 80);
  const [testingDrawer, setTestingDrawer] = useState(false);

  useEffect(() => setPaperWidth(settingsH.settings.receiptPaperWidthMm || 80), [settingsH.settings.receiptPaperWidthMm]);
  useEffect(() => {
    if (!isAndroid && settingsH.printerList.length === 0) {
      settingsH.loadPrinters()
        .catch((error) => settingsH.toast_?.(error?.message || "Gagal memuat daftar printer", "err"));
    }
  }, [isAndroid, settingsH.printerList.length, settingsH.loadPrinters, settingsH.toast_]);

  const selectWidth = (width) => {
    setPaperWidth(width);
    settingsH.setReceiptPaperWidth(width);
  };

  const testCashDrawer = async () => {
    setTestingDrawer(true);
    try {
      const result = await api.openCashDrawer({
        printerName: settingsH.settings.printerName || "",
        pin: cashDrawer.pin,
        command: cashDrawer.command,
      });
      settingsH.toast_?.(result?.ok
        ? "Perintah buka laci terkirim. Jika laci tidak terbuka: cek kabel RJ11/RJ12, tipe pin (2/5), mode perintah, dan tegangan laci."
        : result?.error || "Gagal mengirim perintah buka laci", result?.ok ? "ok" : "err");
    } catch (error) {
      settingsH.toast_?.(error?.message || "Gagal mengirim perintah buka laci", "err");
    } finally {
      setTestingDrawer(false);
    }
  };

  if (isAndroid) return <div>
    <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: MT, fontWeight: 600, marginBottom: 10 }}>Pilih printer thermal Bluetooth atau cetak melalui dialog sistem/PDF.</div>
    <button onClick={() => {
      const result = JSON.parse(window.kasirAndroid.pickPrinter("bluetooth"));
      settingsH.toast_?.(result.message || result.error || "Pilih printer Bluetooth", result.ok ? "ok" : "err");
    }} style={{ width: "100%", padding: "10px", border: `1px solid ${BD}`, borderRadius: RADIUS.md, background: W, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 600, marginBottom: 8 }}>Pilih Printer Bluetooth</button>
    <button onClick={() => {
      const result = JSON.parse(window.kasirAndroid.pickPrinter("pdf"));
      settingsH.toast_?.(result.message || result.error || "Mode PDF", result.ok ? "ok" : "err");
    }} style={{ width: "100%", padding: "10px", border: `1px solid ${BD}`, borderRadius: RADIUS.md, background: W, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 600, marginBottom: 12 }}>Mode PDF (Dialog Cetak)</button>
    <div style={{ paddingTop: 12, borderTop: `1px solid ${BD}` }}>
      <div style={{ fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 600, color: G, marginBottom: 8 }}>Lebar Kertas Struk (mm):</div>
      <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
        <input id="receipt-paper-width" name="receiptPaperWidth" type="number" min="30" max="210" value={paperWidth} onChange={(event) => setPaperWidth(event.target.value)} onKeyDown={(event) => event.key === "Enter" && settingsH.setReceiptPaperWidth(paperWidth)} placeholder="80" style={{ ...fieldStyle, width: 90 }} />
        <SaveButton onClick={() => settingsH.setReceiptPaperWidth(paperWidth)} />
        {[58, 80].map((width) => <button key={width} onClick={() => selectWidth(width)} style={{ padding: "6px 10px", background: Number(settingsH.settings.receiptPaperWidthMm) === width ? COLOR_PALETTE.primaryLight : W, border: `1px solid ${Number(settingsH.settings.receiptPaperWidthMm) === width ? G : BD}`, borderRadius: RADIUS.sm, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 600 }}>{width}mm</button>)}
      </div>
    </div>
  </div>;

  return <div>
    <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: MT, fontWeight: 600, marginBottom: 10 }}>Pilih printer thermal untuk mencetak resi. Pastikan driver printer sudah terinstall.</div>
    <button onClick={() => settingsH.selectPrinter("")} style={{ width: "100%", padding: "8px 10px", border: `2px solid ${!settingsH.settings.printerName ? G : BD}`, borderRadius: RADIUS.md, background: !settingsH.settings.printerName ? COLOR_PALETTE.primaryLight : W, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 600, textAlign: "left", marginBottom: 6 }}>Default Printer Sistem</button>
    {settingsH.printerList.length === 0 ? <div style={{ fontSize: TYPOGRAPHY.small.fontSize, color: MT, textAlign: "center", padding: "10px 0" }}>Tidak ada printer terdeteksi. Pastikan driver terinstall.</div> : settingsH.printerList.map((printer) => <button key={printer.name} onClick={() => settingsH.selectPrinter(printer.name)} style={{ width: "100%", padding: "8px 10px", border: `2px solid ${settingsH.settings.printerName === printer.name ? G : BD}`, borderRadius: RADIUS.md, background: settingsH.settings.printerName === printer.name ? COLOR_PALETTE.primaryLight : W, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 600, textAlign: "left", marginBottom: 6, ...row }}><span>{printer.name}</span>{settingsH.settings.printerName === printer.name && <span style={{ fontSize: TYPOGRAPHY.label.fontSize, color: G, marginLeft: "auto" }}>✓</span>}</button>)}
    <div style={{ paddingTop: 12, borderTop: `1px solid ${BD}`, marginTop: 10 }}>
      <div style={{ fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 600, color: G, marginBottom: 8 }}>Lebar Kertas Struk (mm):</div>
      <div style={{ display: "flex", gap: 7, alignItems: "center" }}>
        <input id="receipt-paper-width" name="receiptPaperWidth" type="number" min="30" max="210" value={paperWidth} onChange={(event) => setPaperWidth(event.target.value)} onKeyDown={(event) => event.key === "Enter" && settingsH.setReceiptPaperWidth(paperWidth)} placeholder="80" style={{ ...fieldStyle, width: 90 }} />
        <SaveButton onClick={() => settingsH.setReceiptPaperWidth(paperWidth)} />
        {[58, 80].map((width) => <button key={width} onClick={() => selectWidth(width)} style={{ padding: "6px 10px", background: Number(settingsH.settings.receiptPaperWidthMm) === width ? COLOR_PALETTE.primaryLight : W, border: `1px solid ${Number(settingsH.settings.receiptPaperWidthMm) === width ? G : BD}`, borderRadius: RADIUS.sm, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 600 }}>{width}mm</button>)}
      </div>
      <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: MT, marginTop: 8 }}>Default 80mm. Gunakan 58mm untuk printer thermal mini. Rentang 30-210mm.</div>
    </div>
    {isDesktop && <div style={{ paddingTop: 12, borderTop: `1px solid ${BD}`, marginTop: 12 }}>
      <div style={{ fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 600, color: G, marginBottom: 8 }}>Ketebalan Cetak:</div>
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        {[100, 125, 150, 175, 200].map((percent) => { const active = (settingsH.settings.printBoldness || 150) === percent; return <button key={percent} type="button" aria-pressed={active} onClick={() => settingsH.setPrintBoldness(percent)} style={{ padding: "6px 10px", background: active ? COLOR_PALETTE.primaryLight : W, border: `1px solid ${active ? G : BD}`, borderRadius: RADIUS.sm, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 600 }}>{percent}%</button>; })}
      </div>
      <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: MT, marginTop: 8 }}>Default 150%. Naikkan bila cetakan tipis atau buram, turunkan bila huruf menyatu. Printer yang memakai huruf bawaan (ESC/POS) hanya mengenal dua tingkat: 100% normal, di atasnya tebal.</div>
    </div>}
    {isDesktop && <div style={{ paddingTop: 12, borderTop: `1px solid ${BD}`, marginTop: 12 }}>
      <div style={{ fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 700, color: G, marginBottom: 8 }}>Cash Drawer</div>
      <div style={{ padding: 10, border: "1px solid #e8c66a", borderRadius: RADIUS.md, background: "#fff8e0", color: "#614b00", fontSize: TYPOGRAPHY.label.fontSize, lineHeight: 1.5, marginBottom: 10 }}>
        Aplikasi tidak dapat mendeteksi apakah printer memiliki port RJ11/RJ12 atau laci terpasang. Periksa bagian belakang printer: port modular mirip colokan telepon, biasanya berlabel DRAWER / DK / CD. Printer tanpa port ini tidak dapat membuka laci. Laci harus 12V/24V sesuai printer, dan kabel harus terhubung ke port printer, bukan ke PC.
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: TYPOGRAPHY.label.fontSize, marginBottom: 9 }}>
        <input type="checkbox" checked={cashDrawer.portConfirmed === true} onChange={(event) => settingsH.setCashDrawer({ portConfirmed: event.target.checked, ...(event.target.checked ? {} : { enabled: false }) })} />
        <span>Printer saya punya port RJ11/RJ12 dan laci sudah terpasang</span>
      </label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: TYPOGRAPHY.label.fontSize, marginBottom: 9, opacity: cashDrawer.portConfirmed ? 1 : 0.55 }}>
        <input type="checkbox" checked={cashDrawer.enabled === true} disabled={!cashDrawer.portConfirmed} onChange={(event) => settingsH.setCashDrawer({ enabled: event.target.checked })} />
        <span>Buka laci otomatis setelah pembayaran tunai berhasil</span>
      </label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 9 }}>
        <label style={{ fontSize: TYPOGRAPHY.label.fontSize }}>
          Pin
          <Select aria-label="Pin cash drawer" value={cashDrawer.pin} onChange={(event) => settingsH.setCashDrawer({ pin: Number(event.target.value) })} style={{ ...fieldStyle, width: 120, marginLeft: 6 }}>
            <option value={0}>Pin 2 (default)</option>
            <option value={1}>Pin 5</option>
          </Select>
        </label>
        <label style={{ fontSize: TYPOGRAPHY.label.fontSize }}>
          Mode perintah
          <Select aria-label="Mode perintah cash drawer" value={cashDrawer.command} onChange={(event) => settingsH.setCashDrawer({ command: event.target.value })} style={{ ...fieldStyle, width: 230, marginLeft: 6 }}>
            <option value="escp">ESC/POS standar</option>
            <option value="dle">ESC/POS real-time (alternatif)</option>
          </Select>
        </label>
      </div>
      {settingsH.settings.printerName && !isThermalPrinterName(settingsH.settings.printerName) && (
        <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: MT, marginBottom: 8 }}>Nama printer ini tidak dikenali sebagai printer thermal. Perintah RAW tetap akan dikirim; pastikan printer mendukung ESC/POS.</div>
      )}
      <button type="button" disabled={!cashDrawer.portConfirmed || testingDrawer} onClick={testCashDrawer} style={{ padding: "8px 12px", border: 0, borderRadius: RADIUS.md, background: !cashDrawer.portConfirmed || testingDrawer ? BD : G, color: W, cursor: !cashDrawer.portConfirmed || testingDrawer ? "not-allowed" : "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 700 }}>
        {testingDrawer ? "Mengirim perintah…" : "Tes Buka Laci"}
      </button>
    </div>}
  </div>;
}
