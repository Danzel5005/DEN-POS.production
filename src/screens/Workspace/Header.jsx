import { useEffect, useState } from "react";
import { G, OR, W, LT, BD, MT } from "../../constants/design.js";
import { canAccessView, isAdmin } from "../../utilities/permissions.js";
import { api } from "../../utilities/utils.js";
import { shiftJenisLabel, isSandboxShift, isNoTrxShift } from "../../utilities/shiftState.js";
import { ClockBadge } from "../../components/ClockBadge.jsx";
import Icon from "../../components/Icon.jsx";
import MoreMenu from "../../components/MoreMenu.jsx";
import Select from "../../components/controls/Select.jsx";

function KdsPendingBadge() {
  const [status, setStatus] = useState({ pendingCount: 0, error: null });
  useEffect(() => {
    let alive = true;
    const refresh = () => api.kdsStatus().then((value) => { if (alive) setStatus(value || { pendingCount: 0 }); }).catch(() => {});
    refresh();
    const timer = setInterval(refresh, 10000);
    const unsubscribe = api.onDeviceSyncEvent((event) => { if (event?.kind === "kds-sync") refresh(); });
    const retryWhenOnline = () => { void api.kdsRetry().then(refresh); };
    window.addEventListener("online", retryWhenOnline);
    return () => { alive = false; clearInterval(timer); unsubscribe?.(); window.removeEventListener("online", retryWhenOnline); };
  }, []);
  if (!status.pendingCount && !status.error) return null;
  return <span role="status" title={status.error || "Tiket menunggu koneksi"} style={{ padding: "4px 8px", background: status.error ? "#fef0f0" : "#fff7ed", color: status.error ? "#b91c1c" : "#92400e", border: `1px solid ${status.error ? "#fecaca" : "#fed7aa"}`, borderRadius: 8, fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
    {status.pendingCount} tiket KDS menunggu
  </span>;
}

export default function Header({ settingsH, authH, billsH, historyH, view, navigate, changeShiftJenis }) {
  // Tombol "Fitur Lanjutan" hanya muncul saat saklar induk dinyalakan, supaya
  // halaman pengelolaan fitur lanjutan ikut hilang/muncul bersama tombolnya.
  const advOn = !!settingsH.settings?.advancedFeatures?.enabled;
  const navItems = [
    { key:"menu", label:"Kasir", hotkey:"K" },
    { key:"bills", label:`Open Bill (${billsH.bills.filter(b=>b.status==="open").length})`, hotkey:"O" },
    { key:"history", label:`Riwayat (${historyH.totalCount ?? historyH.history.length})`, hotkey:"R" },
    { key:"laporan", label:"Laporan", hotkey:"L" },
    { key:"kelola", label:"Menu", hotkey:"M" },
    ...(advOn ? [{ key:"fitur-lanjutan", label:"Fitur Lanjutan", hotkey:"F" }] : []),
  ];
  const shift = authH.activeShift;
  // Uji coba hanya bisa dipilih saat login (titik kembali dibuat di sana).
  const canChangeJenis = isAdmin(authH.currentUser) && shift && !isSandboxShift(shift);
  const jenisColor = isSandboxShift(shift) ? "#b45309" : isNoTrxShift(shift) ? "#1d4ed8" : G;
  return (
    <header className="workspace-header" style={{background:W,borderBottom:`1px solid ${BD}`,padding:"0 16px",height:56,display:"flex",alignItems:"center",gap:10,flexShrink:0,boxShadow:"0 1px 4px rgba(0,0,0,0.05)"}}>
      {/* Logo (unggah dan hapus ada di Pengaturan > Warung) */}
      {settingsH.logo&&<img className="workspace-logo" src={settingsH.logo} alt="" style={{width:38,height:38,borderRadius:8,objectFit:"cover",flexShrink:0}}/>}
      <div className="workspace-brand" style={{flexShrink:0}}>
        <div style={{fontSize:14,fontWeight:700,color:G}}>{settingsH.settings.warungName || "Warung"}</div>
      </div>

      {/* Nav */}
      <div className="workspace-nav" style={{display:"flex",gap:2,marginLeft:8}}>
        {navItems.filter(b => canAccessView(authH.currentUser, b.key)).map(b=>(
          <button key={b.key} onClick={()=>navigate(b.key)} title={`Hotkey: ${b.hotkey}`} aria-current={view===b.key?"page":undefined} style={{minHeight:36,padding:"4px 11px",borderRadius:8,border:"none",cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:600,background:view===b.key?G:"transparent",color:view===b.key?W:MT,transition:"all 0.15s"}}>
            {b.label}
          </button>
        ))}
      </div>

      <div className="workspace-actions" style={{marginLeft:"auto",display:"flex",gap:6,alignItems:"center"}}>
        {settingsH.settings.kdsSettings?.enabled && <KdsPendingBadge />}
        {/* Shift badge */}
        {authH.activeShift&&(
          <div className="workspace-shift" style={{display:"flex",alignItems:"center",gap:5,fontSize:12,color:G,padding:"4px 9px",background:"#e8f5ee",borderRadius:8,border:"1px solid #a8d5b8",fontWeight:600}}>
            Shift {authH.activeShift.shiftNum}<span className="shift-detail"> · {authH.activeShift.startJam} · {authH.activeShift.operator}</span> ·
            {canChangeJenis
              ? <Select id="shift-jenis" name="shiftJenis" aria-label="Jenis shift" value={shift.jenis || "NORMAL"} onChange={(e)=>changeShiftJenis(e.target.value)} style={{border:"none",background:"transparent",minHeight:28,color:jenisColor,fontFamily:"inherit",fontSize:12,fontWeight:700,padding:0,cursor:"pointer"}}>
                  {["NORMAL","TANPA_TRANSAKSI"].map((value)=><option key={value} value={value}>{shiftJenisLabel(value)}</option>)}
                </Select>
              : <b style={{color:jenisColor}}>{shiftJenisLabel(shift.jenis)}</b>}
          </div>
        )}
        <ClockBadge/>
        <MoreMenu label="Menu lain">
        {isAdmin(authH.currentUser) && <button onClick={() => settingsH.setSettingsModal(true)} title="Pengaturan" style={{display:"flex",alignItems:"center",gap:6,minHeight:36,padding:"4px 10px",background:LT,color:G,border:`1px solid ${BD}`,borderRadius:8,cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:600}}>
          <Icon name="settings"/>Pengaturan
        </button>}
        {/* Tutup Shift */}
        <button onClick={()=>authH.setClosingShift(true)} style={{marginLeft:12,minHeight:36,padding:"4px 10px",background:"#fef0f0",color:"#c62828",border:"1px solid #f5a8a8",borderRadius:8,cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700}}>
          Tutup Shift
        </button>
        </MoreMenu>
      </div>
    </header>
  );
}
