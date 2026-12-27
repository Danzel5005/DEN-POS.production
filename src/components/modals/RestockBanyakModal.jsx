import { useMemo, useState } from "react";
import { G, W, BD, LT, MT, TX, row, RADIUS, TYPOGRAPHY } from "../../constants/design.js";
import { money } from "../advanced/PanelStyles.js";
import Modal from "../Modal.jsx";

// RestockBanyakModal — tambah stok BANYAK bahan dalam satu simpan.
// qty = TAMBAHAN (delta), bukan stok akhir, dan diterapkan di main process
// per baris sehingga aman dipakai saat kasir sedang melayani transaksi.
// Baris tanpa qty diabaikan; baris yang gagal dilaporkan setelah simpan.
export default function RestockBanyakModal({ bahan = [], onClose, onDone, toast_ }) {
  const [search, setSearch] = useState("");
  const [qty, setQty] = useState({});
  const [harga, setHarga] = useState({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const q = search.trim().toLowerCase();
  const list = useMemo(
    () => (q ? bahan.filter((b) => String(b.nama || "").toLowerCase().includes(q)) : bahan),
    [bahan, q],
  );

  // Hanya baris dengan qty > 0 yang dikirim.
  const rows = useMemo(
    () =>
      Object.entries(qty)
        .map(([id, raw]) => ({
          id,
          qty: Number(raw) || 0,
          modalBaru: harga[id] === undefined || harga[id] === "" ? undefined : harga[id],
        }))
        .filter((r) => r.qty > 0),
    [qty, harga],
  );

  const submit = async () => {
    if (!rows.length) { toast_?.("Isi jumlah untuk minimal satu bahan", "err"); return; }
    setBusy(true);
    try {
      const res = await onDone?.(rows, note.trim() || undefined);
      if (res?.ok === false) toast_?.(res.error || "Gagal menyimpan restock", "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal label="Restock bahan" onClose={busy ? undefined : onClose}
      style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.35)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:1100, padding:8, boxSizing:"border-box" }}>
      <div style={{ background:W, borderRadius:RADIUS.lg || RADIUS.md, width:"min(560px, 96vw)", maxHeight:"90vh", display:"flex", flexDirection:"column", boxShadow:"0 10px 40px rgba(0,0,0,0.25)" }}
        onClick={(e) => e.stopPropagation()}>
        <div style={{ padding:"12px 16px", borderBottom:`1px solid ${BD}`, ...row }}>
          <div>
            <div style={{ fontSize:TYPOGRAPHY.body.fontSize, fontWeight:700, color:G }}>Restock Banyak</div>
            <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT }}>Isi jumlah TAMBAHAN untuk bahan yang baru dibeli.</div>
          </div>
          <button onClick={onClose} style={{ border:"none", background:"none", cursor:"pointer", color:MT, fontSize:16 }} aria-label="Tutup">&#10005;</button>
        </div>

        <div style={{ padding:"10px 16px 6px" }}>
          <input data-nodirty id="restock-search" name="restockSearch" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama bahan..." aria-label="Cari bahan"
            style={{ width:"100%", boxSizing:"border-box", border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"6px 8px", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, background:W }} />
        </div>

        <div style={{ flex:1, minHeight:0, overflowY:"auto", padding:"4px 16px 10px" }}>
          {list.length === 0 ? (
            <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT, padding:"10px 0" }}>Tidak ada bahan cocok.</div>
          ) : list.map((b) => {
            const add = Number(qty[b.id]) || 0;
            const now = Number(b.stok) || 0;
            return (
              <div key={b.id} style={{ ...row, gap:8, padding:"6px 0", borderBottom:`1px solid ${BD}`, alignItems:"center" }}>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:TYPOGRAPHY.small.fontSize, fontWeight:700, color:TX }}>
                    {b.nama} <span style={{ color:MT, fontWeight:400 }}>({b.satuan || "-"})</span>
                  </div>
                  <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color: add > 0 ? G : MT }}>
                    {now} {add > 0 && `→ ${now + add}`} · {money(b.hargaSatuan)}/satuan
                  </div>
                </div>
                <input id={`restock-qty-${b.id}`} name={`restockQty_${b.id}`} value={qty[b.id] ?? ""}
                  onChange={(e) => setQty((p) => ({ ...p, [b.id]: e.target.value.replace(/\D/g, "") }))}
                  placeholder="+0" inputMode="numeric" aria-label={`Jumlah tambahan ${b.nama}`}
                  style={{ width:72, border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"5px 7px", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, textAlign:"right" }} />
                <input id={`restock-harga-${b.id}`} name={`restockHarga_${b.id}`} value={harga[b.id] ?? ""}
                  onChange={(e) => setHarga((p) => ({ ...p, [b.id]: e.target.value.replace(/\D/g, "") }))}
                  placeholder="harga" inputMode="numeric" aria-label={`Harga satuan baru ${b.nama}`} title="Harga beli per satuan (opsional)"
                  style={{ width:80, border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"5px 7px", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, textAlign:"right" }} />
              </div>
            );
          })}
        </div>

        <div style={{ padding:"10px 16px", borderTop:`1px solid ${BD}`, background:LT, display:"flex", flexDirection:"column", gap:8 }}>
          <input id="restock-note" name="restockNote" value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Catatan (opsional), mis. beli pasar"
            style={{ width:"100%", boxSizing:"border-box", border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"6px 8px", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, background:W }} />
          <div style={{ ...row, gap:8, justifyContent:"space-between" }}>
            <span style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT }}>
              {rows.length} bahan siap ditambah · kosongkan harga bila tidak berubah
            </span>
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={onClose} disabled={busy}
                style={{ background:"#f2f2f2", color:"#555", border:"none", borderRadius:RADIUS.md, padding:"7px 14px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:600 }}>
                Batal
              </button>
              <button onClick={submit} disabled={busy || rows.length === 0}
                style={{ background: rows.length ? G : "#c8d6cf", color:W, border:"none", borderRadius:RADIUS.md, padding:"7px 14px", cursor: rows.length ? "pointer" : "default", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:700 }}>
                {busy ? "Menyimpan..." : `Tambah ${rows.length} bahan`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
