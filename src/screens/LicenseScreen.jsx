import { useState } from "react";
import { G, W, LT, BD, MT } from "../constants/design.js";
import { SnakeLoader } from "../components/SnakeLoader.jsx";

export default function LicenseScreen({
  licenseH,
  showSnakeLoader,
  snakeLoaderTrigger,
  setShowSnakeLoader,
  setSnakeLoaderTrigger,
  setLicenseTransitioning,
}) {
  const status = licenseH.licenseStatus || {};
  const [regenBusy, setRegenBusy] = useState(false);

  return (
    <div style={{minHeight:"100vh",background:`linear-gradient(135deg,${G} 0%,#0f3d24 100%)`,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Segoe UI',sans-serif"}}>
      <div style={{background:W,borderRadius:12,padding:"36px 32px",width:430,maxWidth:"95vw",boxShadow:"0 24px 80px rgba(0,0,0,0.4)"}}>
        <div style={{textAlign:"center",marginBottom:24}}>
          <div style={{fontSize:18,fontWeight:700,color:G}}>Aktivasi Software</div>
          <div style={{fontSize:12,color:MT,marginTop:3}}>Software Kasir</div>
        </div>

        <div style={{background:LT,border:`1px solid ${BD}`,borderRadius:8,padding:"13px 15px",marginBottom:12}}>
          <div style={{fontSize:12,color:MT,fontWeight:600,marginBottom:6}}>HARDWARE ID PERANGKAT INI</div>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <code style={{fontSize:15,fontWeight:700,color:G,letterSpacing:2,flex:1,fontFamily:"monospace"}}>{status.displayId||status.hardwareId||"Memuat..."}</code>
            <button onClick={licenseH.copyHwid} style={{padding:"5px 10px",background:licenseH.copied?"#e8f5ee":"#e8eef5",color:licenseH.copied?G:"#2a5a8a",border:"none",borderRadius:8,cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700}}>
              {licenseH.copied?"✓ Disalin":"Salin"}
            </button>
          </div>
          <div style={{fontSize:12,color:MT,marginTop:8,lineHeight:1.6}}>Kirim Hardware ID ini ke penjual untuk mendapat token lisensi.</div>
        </div>

        {status.reason&&(
          <div style={{background:"#fff5f5",border:"1px solid #e8b4b4",borderRadius:8,padding:"10px 12px",marginBottom:14,fontSize:12,color:"#a33"}}>
            {status.reason}
          </div>
        )}

        <div style={{marginBottom:12}}>
          <label style={{fontSize:12,color:MT,fontWeight:600,display:"block",marginBottom:5}}>TOKEN LISENSI</label>
          <textarea id="license-token" name="licenseToken" autoFocus value={licenseH.licKey} onChange={e=>{licenseH.setLicKey(e.target.value.trim());licenseH.setLicErr("");}}
            onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();licenseH.doActivate();}}}
            placeholder="Tempel token dari generator..."
            rows={3}
            style={{width:"100%",padding:"11px 13px",boxSizing:"border-box",border:`1.5px solid ${licenseH.licErr?"#c62828":BD}`,borderRadius:8,fontSize:12,fontFamily:"monospace",resize:"vertical",background:licenseH.licErr?"#fff5f5":W}}
          />
          {licenseH.licErr&&<div style={{color:"#c62828",fontSize:12,fontWeight:600,marginTop:5}}>❌ {licenseH.licErr}</div>}
        </div>
        <button
          onClick={async () => {
            setSnakeLoaderTrigger("license");
            setShowSnakeLoader(true);
            setLicenseTransitioning(true);
            await licenseH.doActivate();
            setShowSnakeLoader(false);
            setLicenseTransitioning(false);
          }}
          disabled={!licenseH.licKey.trim()||licenseH.licLoad||showSnakeLoader}
          style={{width:"100%",padding:13,background:licenseH.licKey.trim()&&!licenseH.licLoad&&!showSnakeLoader?G:"#6b6b66",color:W,border:"none",borderRadius:8,cursor:licenseH.licKey.trim()&&!licenseH.licLoad&&!showSnakeLoader?"pointer":"not-allowed",fontFamily:"inherit",fontSize:13,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",marginBottom:10}}
        >
          {showSnakeLoader && snakeLoaderTrigger === "license" ? <SnakeLoader visible={true} minDuration={1200} size={24} color="#fff" /> : (licenseH.licLoad?"Memvalidasi...":"Aktifkan Software")}
        </button>

        {status.canRegenerate&&<button
          onClick={async () => { setRegenBusy(true); await licenseH.requestRegenerate(); setRegenBusy(false); }}
          disabled={regenBusy||licenseH.licLoad}
          style={{width:"100%",padding:11,background:W,color:"#2a5a8a",border:`1px solid ${BD}`,borderRadius:8,cursor:regenBusy?"wait":"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700}}
        >
          {regenBusy?"Memproses...":"Regenerate HWID"}
        </button>}
        {status.canRegenerate&&<div style={{fontSize:12,color:MT,marginTop:8,lineHeight:1.6}}>Regenerate hanya mengajukan epoch baru. Penjual tetap harus menyetujui dan menerbitkan token untuk epoch tersebut.</div>}

        <div style={{textAlign:"center",marginTop:16,fontSize:12,color:MT,lineHeight:1.7}}>
          Lisensi terikat ke perangkat ini.<br/>Pindah PC? Hubungi penjual untuk reset aktivasi.
        </div>
      </div>
    </div>
  );
}
