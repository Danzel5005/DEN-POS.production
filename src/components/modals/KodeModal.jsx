import { useState } from "react";
import { G, W, BD, TX, MT, inp, row, RADIUS } from "../../constants/design.js";
import { NON_SALES_CODES } from "../../constants/nonSales.js";
import { buildKodePatch } from "../../utilities/trxKode.js";
import { fmt } from "../../utilities/receipt.js";
import { api } from "../../utilities/utils.js";
import Modal from "../Modal.jsx";
import Select from "../controls/Select.jsx";

const lbl = { fontSize: 12, fontWeight: 700, color: G, marginBottom: 5, display: "block" };

// KodeModal — ubah Kode & Kategori transaksi di Riwayat (admin saja).
export default function KodeModal({ trx, settings, users = [], actor = "", onClose, onSaved, toast_ }) {
  const wasCoded = trx.type === "NON_SALES";
  const methods = settings.paymentMethods || [];
  const oldMetode = trx.salesSnapshot?.metodeBayar || trx.metodeBayar;
  const [form, setForm] = useState({
    kode: wasCoded ? trx.nonSales?.kode || "LNY" : "",
    approvedBy: trx.nonSales?.approvedBy || "",
    note: trx.nonSales?.note || "",
    metode: methods.some((m) => m.key === oldMetode) ? oldMetode : "",
  });
  const [saving, setSaving] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const { patch, error } = buildKodePatch(trx, { ...form, metodeLabel: methods.find((m) => m.key === form.metode)?.label }, settings);
  const after = { ...trx, ...patch };
  const approvers = users.map((u) => String(u?.nama || u?.username || "").trim()).filter(Boolean);
  // Penyetuju lama tetap bisa dipilih walau akunnya sudah dihapus.
  if (form.approvedBy && !approvers.includes(form.approvedBy)) approvers.push(form.approvedBy);

  const save = async () => {
    if (!patch || saving) return;
    setSaving(true);
    try {
      const res = await api.setTrxKode(trx.id, { patch, actor });
      if (!res?.ok) { toast_(res?.error || "Gagal mengubah Kode & Kategori", "err"); return; }
      toast_("Kode & Kategori diubah", "ok");
      onSaved();
    } catch (err) {
      toast_(err?.message || "Gagal mengubah Kode & Kategori", "err");
    } finally { setSaving(false); }
  };

  return (
    <Modal label="Ubah Kode dan Kategori" onClose={saving ? undefined : onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 310 }}>
      <div role="dialog" aria-label="Ubah Kode & Kategori" style={{ background: W, borderRadius: RADIUS.lg, padding: 20, width: 400, maxWidth: "95vw", boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 16, fontWeight: 700, color: G }}>Ubah Kode &amp; Kategori</div>
        <div style={{ fontSize: 12, color: MT, marginBottom: 14 }}>#{trx.id}</div>

        <label htmlFor="edit-kode" style={lbl}>Kode &amp; Kategori</label>
        <Select id="edit-kode" value={form.kode} onChange={(e) => set({ kode: e.target.value })} disabled={saving} style={{ ...inp, width: "100%", marginBottom: 10 }}>
          <option value="">Normal</option>
          {NON_SALES_CODES.map(({ kode, label }) => <option key={kode} value={kode}>{kode} — {label}</option>)}
        </Select>

        {form.kode ? <>
          <label htmlFor="edit-kode-approver" style={lbl}>Disetujui oleh *</label>
          <Select id="edit-kode-approver" value={form.approvedBy} onChange={(e) => set({ approvedBy: e.target.value })} disabled={saving} style={{ ...inp, width: "100%", marginBottom: 10 }}>
            <option value="">— Pilih penyetuju —</option>
            {approvers.map((nama) => <option key={nama} value={nama}>{nama}</option>)}
          </Select>
          <label htmlFor="edit-kode-note" style={lbl}>Keterangan *</label>
          <input id="edit-kode-note" value={form.note} onChange={(e) => set({ note: e.target.value })} disabled={saving} style={{ ...inp, width: "100%", marginBottom: 10 }} />
        </> : wasCoded && <>
          <label htmlFor="edit-kode-metode" style={lbl}>Metode pembayaran *</label>
          <Select id="edit-kode-metode" value={form.metode} onChange={(e) => set({ metode: e.target.value })} disabled={saving} style={{ ...inp, width: "100%", marginBottom: 10 }}>
            <option value="">— Pilih metode —</option>
            {methods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </Select>
        </>}

        {patch && <div style={{ border: `1px solid ${BD}`, borderRadius: RADIUS.md, padding: "9px 11px", fontSize: 12 }}>
          {[["Subtotal", trx.subtotal], ["Diskon", -(after.discount || 0)], ["Service", after.service], ["PB1", after.pajak]].filter(([, value]) => value).map(([name, value]) => (
            <div key={name} style={{ ...row, color: MT, marginBottom: 2 }}><span>{name}</span><span>{fmt(value)}</span></div>
          ))}
          <div style={{ ...row, fontWeight: 700 }}><span>Total</span><span>{fmt(trx.total)} → {fmt(after.total)}</span></div>
        </div>}
        {error && <div style={{ fontSize: 12, color: MT }}>{error}</div>}

        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button onClick={onClose} disabled={saving} style={{ flex: 1, padding: 9, border: `1px solid ${BD}`, background: W, borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit", color: TX }}>Batal</button>
          <button onClick={save} disabled={!patch || saving} style={{ flex: 1, padding: 9, background: patch && !saving ? G : "#6b6b66", color: W, border: "none", borderRadius: RADIUS.md, cursor: patch && !saving ? "pointer" : "not-allowed", fontWeight: 700, fontFamily: "inherit" }}>{saving ? "Menyimpan..." : "Simpan"}</button>
        </div>
      </div>
    </Modal>
  );
}
