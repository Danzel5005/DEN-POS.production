import { useMemo, useState } from "react";
import { G, W, BD, LT, MT, TX, row, RADIUS, TYPOGRAPHY } from "../../constants/design.js";
import { fmt } from "../../utilities/receipt.js";
import Modal from "../Modal.jsx";

// StokMasukBanyakModal — catat stok masuk BANYAK menu dalam satu simpan.
// qty = TAMBAHAN (delta). Diterapkan main process per baris di dalam satu
// transaksi, jadi aman saat kasir sedang melayani: stok dibaca ulang, bukan
// ditimpa dengan nilai dari layar. Item berstok tak terbatas tidak ditampilkan.
export default function StokMasukBanyakModal({ menu = [], onClose, onDone, toast_ }) {
  const [search, setSearch] = useState("");
  const [qty, setQty] = useState({});
  const [modal, setModal] = useState({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const tracked = useMemo(
    () => (menu || []).filter((m) => m.stok !== null && m.stok !== undefined),
    [menu],
  );
  const q = search.trim().toLowerCase();
  const list = useMemo(
    () => (q ? tracked.filter((m) => `${m.nama || ""} ${m.menuId || ""}`.toLowerCase().includes(q)) : tracked),
    [tracked, q],
  );

  const rows = useMemo(
    () =>
      Object.entries(qty)
        .map(([id, raw]) => ({
          id,
          qty: parseInt(raw, 10) || 0,
          modalBaru: modal[id] === undefined || modal[id] === "" ? undefined : modal[id],
        }))
        .filter((r) => r.qty > 0),
    [qty, modal],
  );

  const submit = async () => {
    if (!rows.length) { toast_?.("Isi jumlah untuk minimal satu item", "err"); return; }
    setBusy(true);
    try {
      const res = await onDone?.(rows, note.trim() || undefined);
      if (res?.ok === false) toast_?.(res.error || "Gagal menyimpan stok masuk", "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal label="Stok masuk banyak" onClose={busy ? undefined : onClose}
      style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.35)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:1100, padding:8, boxSizing:"border-box" }}>
      <div style={{ background:W, borderRadius:RADIUS.lg || RADIUS.md, width:"min(560px, 96vw)", maxHeight:"90vh", display:"flex", flexDirection:"column", boxShadow:"0 10px 40px rgba(0,0,0,0.25)" }}
        onClick={(e) => e.stopPropagation()}>
        <div style={{ padding:"12px 16px", borderBottom:`1px solid ${BD}`, ...row }}>
          <div>
            <div style={{ fontSize:TYPOGRAPHY.body.fontSize, fontWeight:700, color:G }}>Stok Masuk Banyak</div>
            <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT }}>Isi jumlah TAMBAHAN untuk item yang baru datang.</div>
          </div>
          <button onClick={onClose} style={{ border:"none", background:"none", cursor:"pointer", color:MT, fontSize:16 }} aria-label="Tutup">&#10005;</button>
        </div>

        <div style={{ padding:"10px 16px 6px" }}>
          <input data-nodirty id="stokbanyak-search" name="stokBanyakSearch" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari menu..." aria-label="Cari menu"
            style={{ width:"100%", boxSizing:"border-box", border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"6px 8px", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, background:W }} />
        </div>

        <div style={{ flex:1, minHeight:0, overflowY:"auto", padding:"4px 16px 10px" }}>
          {list.length === 0 ? (
            <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT, padding:"10px 0" }}>Tidak ada item cocok.</div>
          ) : list.map((m) => {
            const add = parseInt(qty[m.id], 10) || 0;
            const now = Number(m.stok) || 0;
            return (
              <div key={m.id} style={{ ...row, gap:8, padding:"6px 0", borderBottom:`1px solid ${BD}`, alignItems:"center" }}>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:TYPOGRAPHY.small.fontSize, fontWeight:700, color:TX }}>{m.nama}</div>
                  <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color: add > 0 ? G : MT }}>
                    {now} {add > 0 && `→ ${now + add}`} · modal {m.modal ? fmt(m.modal) : "-"}
                  </div>
                </div>
                <input id={`stokbanyak-qty-${m.id}`} name={`stokBanyakQty_${m.id}`} value={qty[m.id] ?? ""}
                  onChange={(e) => setQty((p) => ({ ...p, [m.id]: e.target.value.replace(/\D/g, "") }))}
                  placeholder="+0" inputMode="numeric" aria-label={`Jumlah masuk ${m.nama}`}
                  style={{ width:72, border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"5px 7px", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, textAlign:"right" }} />
                <input id={`stokbanyak-modal-${m.id}`} name={`stokBanyakModal_${m.id}`} value={modal[m.id] ?? ""}
                  onChange={(e) => setModal((p) => ({ ...p, [m.id]: e.target.value.replace(/\D/g, "") }))}
                  placeholder="modal" inputMode="numeric" aria-label={`Modal baru ${m.nama}`} title="Harga beli terbaru (opsional)"
                  style={{ width:80, border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"5px 7px", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, textAlign:"right" }} />
              </div>
            );
          })}
        </div>

        <div style={{ padding:"10px 16px", borderTop:`1px solid ${BD}`, background:LT, display:"flex", flexDirection:"column", gap:8 }}>
          <input id="stokbanyak-note" name="stokBanyakNote" value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="Catatan (opsional), mis. kulakan supplier A"
            style={{ width:"100%", boxSizing:"border-box", border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"6px 8px", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, background:W }} />
          <div style={{ ...row, gap:8, justifyContent:"space-between" }}>
            <span style={{ fontSize:TYPOGRAPHY.label.fontSize, color:MT }}>
              {rows.length} item siap ditambah · kosongkan modal bila tidak berubah
            </span>
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={onClose} disabled={busy}
                style={{ background:"#f2f2f2", color:"#555", border:"none", borderRadius:RADIUS.md, padding:"7px 14px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:600 }}>
                Batal
              </button>
              <button onClick={submit} disabled={busy || rows.length === 0}
                style={{ background: rows.length ? G : "#c8d6cf", color:W, border:"none", borderRadius:RADIUS.md, padding:"7px 14px", cursor: rows.length ? "pointer" : "default", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:700 }}>
                {busy ? "Menyimpan..." : `Tambah ${rows.length} item`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
