import { useCallback, useEffect, useState } from "react";
import { G, W, BD, MT } from "../constants/design.js";
import { api } from "../utilities/utils.js";

const PAGE_SIZE = 50;
const ACTIONS = ["report_export", "sales_report_export"];
const FORMAT_LABELS = { csv: "CSV", pdf: "PDF", print: "Cetak" };
const cell = { padding: 8, verticalAlign: "top" };

// toRow — satu bentuk tampilan untuk catatan baru (report_export) dan catatan
// lama sales_report_export yang belum menyimpan nama laporan/format/shift.
function toRow({ id, ts, actor, detail = {} }) {
  return {
    id,
    waktu: new Date(ts).toLocaleString("id-ID"),
    actor,
    report: detail.report || "Per Item",
    format: FORMAT_LABELS[detail.format || "csv"] || detail.format,
    filename: detail.filename || "-",
    shift: detail.shiftLabel || (detail.selectedShiftId === "all" ? "Semua Shift" : "-"),
    range: detail.from || detail.to ? `${detail.from || "Awal"} s/d ${detail.to || "Akhir"}` : "",
  };
}

// ReportExportLog — daftar penarikan laporan, terbaru dulu, hanya-baca. Hak
// admin diperiksa lagi di main process (activity-log-list).
function ReportExportLog({ onBack }) {
  const [entries, setEntries] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null); // { message, last } — last = cursor yang gagal

  const load = useCallback(async (last = null) => {
    setLoading(true);
    setError(null);
    const res = await api.listActivityLog({ limit: PAGE_SIZE, actions: ACTIONS, before: last && { ts: last.ts, id: last.id } });
    if (res?.ok) {
      setEntries((prev) => (last ? [...prev, ...res.entries] : res.entries));
      setHasMore(res.hasMore === true);
    } else setError({ message: res?.error || "Gagal memuat log penarikan", last });
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const last = entries[entries.length - 1] || null;
  const button = { background: W, color: G, border: `1px solid ${BD}`, borderRadius: 8, padding: "8px 12px", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: loading ? "wait" : "pointer" };

  return <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
      <div>
        <div style={{ fontSize: 14, fontWeight: 700, color: G, marginBottom: 3 }}>Log Penarikan Laporan</div>
        <div style={{ fontSize: 11, color: MT }}>Setiap unduhan dan cetakan laporan yang berhasil, terbaru dulu.</div>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" disabled={loading} onClick={() => load()} style={button}>Muat Ulang</button>
        <button type="button" onClick={onBack} style={{ ...button, cursor: "pointer" }}>Kembali ke Laporan</button>
      </div>
    </div>
    {error && <div role="alert" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, fontSize: 12, color: "#b42318" }}>
      <span>{error.message}</span>
      <button type="button" onClick={() => load(error.last)} style={button}>Coba Lagi</button>
    </div>}
    <div style={{ overflowX: "auto", background: W, border: `1px solid ${BD}` }}>
      <table style={{ width: "100%", minWidth: 760, borderCollapse: "collapse", fontSize: 11 }}>
        <thead><tr>{["Waktu", "Pengguna", "Laporan", "Format", "Nama File", "Shift"].map((label) => <th key={label} style={{ padding: 8, textAlign: "left", borderBottom: `1px solid ${BD}` }}>{label}</th>)}</tr></thead>
        <tbody>{entries.map(toRow).map((row) => <tr key={row.id}>
          <td style={{ ...cell, whiteSpace: "nowrap" }}>{row.waktu}</td>
          <td style={cell}>{row.actor}</td>
          <td style={cell}>{row.report}{row.range && <div style={{ color: MT, fontSize: 10 }}>{row.range}</div>}</td>
          <td style={cell}>{row.format}</td>
          <td style={{ ...cell, wordBreak: "break-all" }}>{row.filename}</td>
          <td style={cell}>{row.shift}</td>
        </tr>)}</tbody>
      </table>
      {loading && <p style={{ padding: 10, color: MT, fontSize: 11 }}>Memuat…</p>}
      {!loading && !error && !entries.length && <p style={{ padding: 10, color: MT, fontSize: 11 }}>Belum ada penarikan laporan.</p>}
    </div>
    {hasMore && !loading && !error && <button type="button" onClick={() => load(last)} style={{ ...button, marginTop: 10 }}>Muat Lebih Banyak</button>}
  </div>;
}

export default ReportExportLog;
export { toRow };
