import { useState } from "react";
import { W, BD, MT, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../constants/design.js";
import { fmt } from "../../utilities/receipt.js";
import { getPettyCashSummary } from "../../utilities/pettyCash.js";
import { isSandboxShift } from "../../utilities/shiftState.js";
import { printCloseDay } from "../../utilities/closeDayPrint.js";
import Modal from "../Modal.jsx";

export default function CloseShiftModal({ authH, confirmCloseShift, pendingAttendance = [], settingsH = null, toast_ = null }) {
  const [isClosing, setIsClosing] = useState(false);
  const pettyCashRemaining = getPettyCashSummary(authH.activeShift).remaining;
  const printerName = settingsH?.settings?.printerName || "";
  const paperWidthMm = settingsH?.settings?.receiptPaperWidthMm || 80;
  const printHTML = settingsH?.printHTML;
  const sandbox = isSandboxShift(authH.activeShift);

  // Tutup shift lalu cetak Laporan Tutup Hari (POS). Jika printer belum
  // dipilih, shift tetap ditutup dan user diberi tahu (tidak memblokir tutup).
  const handleCloseAndPrint = async () => {
    if (isClosing) return;
    setIsClosing(true);
    try {
      const shift = authH.activeShift;
      const print = () => printCloseDay({
        shiftId: shift.id,
        shiftLabel: `Shift ${shift.shiftNum || ""}`,
        printerName,
        paperWidthMm,
        printHTML,
        toast_,
      });
      if (sandbox) {
        // Data shift uji coba hilang setelah ditutup: cetak dulu, baru dikembalikan.
        if (!printerName) { toast_?.("Pilih printer di Pengaturan > Perangkat untuk mencetak laporan.", "err"); return; }
        await confirmCloseShift(false, print);
        return;
      }
      const ok = await confirmCloseShift(pendingAttendance.length > 0);
      if (ok === false) return;
      if (!shift?.id) return;
      if (!printerName) {
        toast_?.("Shift ditutup. Pilih printer di Pengaturan > Perangkat untuk mencetak laporan.", "err");
        return;
      }
      await print();
    } catch (err) {
      toast_?.(err?.message || "Gagal mencetak laporan tutup hari", "err");
    } finally {
      setIsClosing(false);
    }
  };
  return (
    <Modal label="Tutup shift" onClose={isClosing ? undefined : () => authH.setClosingShift(false)}
      style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.55)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:400 }}>
      <div style={{ background:W, borderRadius:RADIUS.lg, padding:"24px 22px", width:340, textAlign:"center", boxShadow:"0 20px 60px rgba(0,0,0,0.3)" }}>
        <div style={{ fontSize:32, marginBottom:8 }}>🔒</div>
        <div style={{ fontSize:TYPOGRAPHY.body.fontSize, fontWeight:700, marginBottom:6 }}>
          Tutup Shift {authH.activeShift?.shiftNum}?
        </div>
        <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT, marginBottom:6, lineHeight:1.6 }}>
          Shift ini dimulai pukul <b>{authH.activeShift?.startJam}</b> oleh <b>{authH.activeShift?.operator}</b>.
        </div>
        {!sandbox && <div style={{ background:COLOR_PALETTE.secondaryLight, border:`1px solid ${COLOR_PALETTE.border}`, borderRadius:RADIUS.md, padding:"9px 12px", marginBottom:16, fontSize:TYPOGRAPHY.label.fontSize, color:COLOR_PALETTE.warning, textAlign:"left" }}>
          ⚠️ Open bill TIDAK akan dihapus otomatis. Pastikan transaksi yang sudah dibayar sudah diproses (bayar) sebelum menutup shift. Open bill yang belum dibayar tetap tersedia di shift berikutnya.
        </div>}
        {sandbox && <div role="alert" style={{ background:"#fff7e6", border:"1px solid #f0c36d", borderRadius:RADIUS.md, padding:"9px 12px", marginBottom:12, fontSize:TYPOGRAPHY.label.fontSize, color:"#805b00", textAlign:"left" }}>
          <b>Shift uji coba.</b> Semua transaksi, perubahan stok, open bill, dan Petty Cash dari shift ini akan dibuang. Perubahan menu, harga, dan pengaturan tetap tersimpan.
        </div>}
        {!sandbox && pettyCashRemaining !== 0 && <div role="alert" style={{ background:"#fff7e6", border:"1px solid #f0c36d", borderRadius:RADIUS.md, padding:"9px 12px", marginBottom:12, fontSize:TYPOGRAPHY.label.fontSize, color:"#805b00", textAlign:"left" }}>
          Sisa Petty Cash {fmt(pettyCashRemaining)} akan dicatat sebagai sisa akhir shift dan dibawa ke shift berikutnya. Saldo pada shift ini akan di-reset saat shift baru dimulai.
        </div>}
        {pendingAttendance.length > 0 && <div role="alert" style={{ background:"#fff0e8", border:"1px solid #b45309", borderRadius:RADIUS.md, padding:"9px 12px", marginBottom:12, fontSize:TYPOGRAPHY.label.fontSize, color:"#8a3b00", textAlign:"left" }}>
          <b>{pendingAttendance.length} user web-app belum presensi keluar:</b> {pendingAttendance.map((item) => item.name).join(", ")}. Anda dapat menunggu atau menutup shift dengan menandai mereka keluar.
        </div>}
        <div style={{ display:"flex", gap:8 }}>
          <button
            onClick={() => authH.setClosingShift(false)}
            disabled={isClosing}
            style={{ flex:1, padding:10, border:`1px solid ${BD}`, borderRadius:RADIUS.md, background:W, cursor:isClosing?"not-allowed":"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:600 }}
          >Batal</button>
          <button
            onClick={() => confirmCloseShift(pendingAttendance.length > 0)}
            disabled={isClosing}
            style={{ flex:1, padding:10, background:COLOR_PALETTE.danger, color:W, border:"none", borderRadius:RADIUS.md, cursor:isClosing?"not-allowed":"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:700 }}
          >{pendingAttendance.length ? "Overwrite & Tutup" : sandbox ? "Tutup & Kembalikan" : pettyCashRemaining !== 0 ? "Tutup & Bawa Sisa" : "Tutup Shift"}</button>
        </div>
        <button
          onClick={handleCloseAndPrint}
          disabled={isClosing}
          style={{ width:"100%", marginTop:8, padding:10, background:isClosing?"#a9b7b0":COLOR_PALETTE.primary, color:W, border:"none", borderRadius:RADIUS.md, cursor:isClosing?"wait":"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:700 }}
        >{isClosing ? "Menutup & mencetak..." : "Tutup & Cetak Laporan"}</button>
      </div>
    </Modal>
  );
}
