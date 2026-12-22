import { useState } from "react";
import { G, W, BD, TX, MT, LT, inp, row, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../constants/design.js";

const teksOtomatis = (bahan, ids) => {
  const nama = bahan.filter((b) => ids.includes(b.id)).map((b) => b.nama);
  return nama.length ? `tanpa ${nama.join(", ")}` : "";
};

// Form catatan satu item. `bahan` = [{ id, nama, kurang }] dari resepnya, yang
// kurang di atas (kosong bila menu tanpa resep). Bahan yang dicentang tidak
// dihitung sama sekali: stok, HPP. `porsiMaks` > 1 = baris keranjang berisi
// beberapa porsi, jadi kasir bisa memberi catatan pada sebagian saja.
export default function CatatanModal({ item, bahan = [], isNew = false, porsiMaks = 1, onSave, onClose }) {
  const [tanpaBahan, setTanpaBahan] = useState(item.tanpaBahan || []);
  const [catatan, setCatatan] = useState(item.catatan || "");
  const [porsi, setPorsi] = useState(porsiMaks);
  const habis = bahan.filter((b) => b.kurang);

  // Bagian "tanpa ..." di awal catatan mengikuti centang; tulisan kasir setelahnya utuh.
  const toggle = (id) => {
    const next = tanpaBahan.includes(id) ? tanpaBahan.filter((x) => x !== id) : [...tanpaBahan, id];
    const lama = teksOtomatis(bahan, tanpaBahan);
    const sisa = lama && catatan.startsWith(lama) ? catatan.slice(lama.length).replace(/^,\s*/, "") : catatan;
    setCatatan([teksOtomatis(bahan, next), sisa].filter(Boolean).join(", "));
    setTanpaBahan(next);
  };

  return (
    <div role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
      style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:350, padding:8, boxSizing:"border-box" }}>
      <form role="dialog" aria-modal="true" aria-labelledby="catatan-title"
        onSubmit={(e) => { e.preventDefault(); onSave({ catatan, tanpaBahan }, porsi); }}
        style={{ background:W, borderRadius:RADIUS.lg, width:380, maxWidth:"95vw", maxHeight:"90vh", display:"flex", flexDirection:"column", padding:18, boxSizing:"border-box", boxShadow:"0 20px 60px rgba(0,0,0,0.3)" }}>
        <div style={{ ...row, marginBottom:8 }}>
          <span id="catatan-title" style={{ fontSize:TYPOGRAPHY.body.fontSize, fontWeight:700, color:G }}>{item.nama}</span>
          <button type="button" aria-label="Tutup" onClick={onClose} style={{ background:"none", border:`1px solid ${BD}`, borderRadius:RADIUS.sm, width:24, height:24, cursor:"pointer" }}>&#10005;</button>
        </div>
        {habis.length > 0 && (
          <div role="alert" style={{ background:COLOR_PALETTE.dangerLight, color:COLOR_PALETTE.danger, borderRadius:RADIUS.sm, padding:"7px 9px", marginBottom:10, fontSize:TYPOGRAPHY.label.fontSize }}>
            <b>Bahan habis: {habis.map((b) => b.nama).join(", ")}</b>
            <div style={{ marginTop:2 }}>Centang kalau tidak dipakai. Kalau tidak dicentang, bahan tetap dihitung dan stoknya jadi minus.</div>
          </div>
        )}
        {bahan.length > 0 && (
          <fieldset style={{ border:"none", padding:0, margin:"0 0 10px", minHeight:60, overflowY:"auto" }}>
            <legend style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT, fontWeight:600, marginBottom:4 }}>Bahan yang tidak dipakai</legend>
            {bahan.map((b) => (
              <label key={b.id} style={{ display:"flex", alignItems:"center", gap:8, padding:"6px 8px", marginBottom:3, borderRadius:RADIUS.sm, background:b.kurang ? COLOR_PALETTE.dangerLight : LT, fontSize:TYPOGRAPHY.small.fontSize, color:TX, cursor:"pointer" }}>
                <input type="checkbox" checked={tanpaBahan.includes(b.id)} onChange={() => toggle(b.id)} />
                <span style={{ flex:1 }}>{b.nama}</span>
                {b.kurang && <span style={{ fontSize:TYPOGRAPHY.label.fontSize, fontWeight:700, color:COLOR_PALETTE.danger }}>habis</span>}
              </label>
            ))}
          </fieldset>
        )}
        <label style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT, fontWeight:600 }}>Catatan
          <input name="catatanItem" autoFocus={!bahan.length} maxLength={120} value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Contoh: tanpa telur" style={{ ...inp, marginTop:3 }} />
        </label>
        {porsiMaks > 1 && (
          <label style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT, fontWeight:600, marginTop:8 }}>Untuk berapa porsi (dari {porsiMaks})
            <input name="catatanPorsi" type="number" min="1" max={porsiMaks} step="1" value={porsi} onChange={(e) => setPorsi(Number(e.target.value))} style={{ ...inp, marginTop:3 }} />
          </label>
        )}
        <button type="submit" style={{ marginTop:12, padding:10, background:G, color:W, border:"none", borderRadius:RADIUS.md, cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:700 }}>
          {isNew ? "Tambah ke Keranjang" : "Simpan Catatan"}
        </button>
      </form>
    </div>
  );
}
