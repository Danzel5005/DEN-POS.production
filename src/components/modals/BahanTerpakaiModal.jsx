import { G, W, BD, TX, MT, row, RADIUS } from "../../constants/design.js";
import { bahanDeltasFromItems } from "../../utilities/resepHpp.js";
import Modal from "../Modal.jsx";

// BahanTerpakaiModal — tombol LBB di Riwayat: bahan baku yang dipakai satu transaksi.
export default function BahanTerpakaiModal({ trx, resep, bahanBaku = [], onClose }) {
  const byId = new Map(bahanBaku.map((b) => [String(b.id), b]));
  const rows = Object.entries(bahanDeltasFromItems(trx.items, resep, 1))
    .map(([id, qty]) => ({ id, qty, nama: byId.get(id)?.nama || "Bahan terhapus", satuan: byId.get(id)?.satuan || "" }))
    .sort((a, b) => a.nama.localeCompare(b.nama));
  // Transaksi sebelum v1.6.7 belum menyimpan pemakaian bahannya.
  const perkiraan = trx.bahanPerkiraan || (trx.items || []).some((item) => !item.bahanTerpakai);
  return (
    <Modal label="Bahan baku terpakai" onClose={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 310 }}>
      <div style={{ background: W, borderRadius: RADIUS.lg, padding: 20, width: 400, maxWidth: "95vw", maxHeight: "85vh", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: G }}>Bahan Baku Terpakai</div>
        <div style={{ fontSize: 12, color: MT, marginBottom: 12 }}>#{trx.id}</div>
        {perkiraan && rows.length > 0 && <div style={{ fontSize: 12, color: "#805b00", background: "#fff7e6", borderRadius: RADIUS.md, padding: "8px 10px", marginBottom: 10 }}>
          Perkiraan dari resep, karena transaksi ini dibuat sebelum pemakaian bahan disimpan.
        </div>}
        <div style={{ overflowY: "auto", fontSize: 13, color: TX }}>
          {rows.map((b) => (
            <div key={b.id} style={{ ...row, gap: 12, padding: "7px 0", borderBottom: `1px solid ${BD}` }}>
              <span>{b.nama}</span>
              <b style={{ whiteSpace: "nowrap" }}>{b.qty.toLocaleString("id-ID", { maximumFractionDigits: 3 })} {b.satuan}</b>
            </div>
          ))}
          {!rows.length && <div style={{ color: MT }}>Transaksi ini tidak memakai bahan baku.</div>}
        </div>
        <button onClick={onClose} style={{ marginTop: 14, padding: 9, border: `1px solid ${BD}`, background: W, borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit", color: TX }}>Tutup</button>
      </div>
    </Modal>
  );
}
