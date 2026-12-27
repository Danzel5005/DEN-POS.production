import { useCallback, useEffect, useState } from "react";
import { api } from "../../utilities/utils.js";
import ConfirmationModal from "./ConfirmationModal.jsx";
import Select from "../controls/Select.jsx";

const ROLES = ["kasir", "bar", "purchasing", "manager", "admin"];
const roleLabel = (role) => role[0].toUpperCase() + role.slice(1);
const ADD_ERRORS = {
  INVALID_EMAIL: "Masukkan email yang valid.",
  USER_NOT_FOUND: "Email ini belum punya akun Web-App. Minta pemiliknya mendaftar di Web-App dulu.",
  ALREADY_MEMBER: "Akun ini sudah terhubung. Ubah role-nya di daftar bawah.",
  DEVICE_NOT_PAIRED: "Perangkat ini belum terhubung ke cabang.",
  INVALID_ACTION: "Server belum mendukung fitur ini. Hubungi pengelola server.",
  MEMBER_ADD_FAILED: "Server gagal menambahkan akun. Coba lagi atau hubungi pengelola server.",
};

export default function WebAttendanceUsersTab({ isAdmin }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [revoking, setRevoking] = useState(null);
  const [newMember, setNewMember] = useState({ email: "", role: "kasir" });
  const [added, setAdded] = useState("");
  const [radius, setRadius] = useState(20);
  const [radiusDraft, setRadiusDraft] = useState("20");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    const [result, settings] = await Promise.all([
      api.deviceAttendanceExchange({ action: "members-list" }),
      api.deviceAttendanceExchange({ action: "attendance-settings" }),
    ]);
    if (result?.ok && result.data?.ok) setUsers(result.data.users || []);
    else setError(result?.error || "Gagal memuat pengguna web-app.");
    if (settings?.ok && settings.data?.ok) {
      const value = Number(settings.data.radiusM) || 20;
      setRadius(value); setRadiusDraft(String(value));
    }
    setLoading(false);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const add = async (event) => {
    event.preventDefault();
    const email = newMember.email.trim();
    setBusy("add"); setError(""); setAdded("");
    const result = await api.deviceAttendanceExchange({ action: "member-add", email, role: newMember.role });
    if (result?.ok) {
      setNewMember({ email: "", role: "kasir" });
      await refresh();
      setAdded(`${email} ditambahkan sebagai ${roleLabel(newMember.role)}.`);
    } else setError(ADD_ERRORS[result?.error] || result?.error || "Gagal menambahkan akun.");
    setBusy("");
  };
  const update = async (userId, role) => {
    setBusy(userId); setError("");
    const result = await api.deviceAttendanceExchange({ action: "member-role", userId, role });
    if (result?.ok) await refresh(); else setError(result?.error || "Gagal menyimpan role.");
    setBusy("");
  };
  const revoke = async (user) => {
    setRevoking(null);
    setBusy(user.user_id); setError("");
    const result = await api.deviceAttendanceExchange({ action: "member-revoke", userId: user.user_id });
    if (result?.ok) await refresh(); else setError(result?.error || "Gagal mencabut akses.");
    setBusy("");
  };
  const saveRadius = async (event) => {
    event.preventDefault();
    const value = Number(radiusDraft);
    if (!Number.isInteger(value) || value < 1 || value > 1000) { setError("Jarak presensi harus 1–1000 meter."); return; }
    setBusy("radius"); setError("");
    const result = await api.deviceAttendanceExchange({ action: "attendance-radius-set", radiusM: value });
    if (result?.ok && result.data?.ok) { setRadius(value); setError(""); }
    else setError(result?.error || "Gagal menyimpan jarak presensi.");
    setBusy("");
  };

  if (!isAdmin) return null;
  return <section>
    <div style={{ borderBottom: "1px solid #ddd", marginBottom: 14, paddingBottom: 14 }}>
      <h3 style={{ fontWeight: 700, fontSize: 15 }}>Jarak Presensi</h3>
      <p style={{ color: "#777", fontSize: 12, margin: "4px 0 10px" }}>Hanya admin software DEN POS yang dapat mengubah batas jarak. Berlaku langsung untuk shift aktif.</p>
      <form onSubmit={saveRadius} style={{ display: "flex", alignItems: "end", gap: 8 }}>
        <label style={{ color: "#555", fontSize: 12 }}>Jarak maksimum (meter)<input type="number" min="1" max="1000" value={radiusDraft} onChange={(event) => setRadiusDraft(event.target.value)} style={{ display: "block", width: 140, height: 36, marginTop: 4, border: "1px solid #ccc", borderRadius: 8, padding: "0 8px" }} /></label>
        <button type="submit" disabled={busy === "radius" || loading} style={{ height: 36, background: "#1a5c38", color: "white", border: 0, borderRadius: 8, padding: "0 12px", fontWeight: 700 }}>{busy === "radius" ? "Menyimpan…" : "Simpan"}</button>
        <span style={{ color: "#777", fontSize: 12 }}>Saat ini: {radius} m</span>
      </form>
    </div>
    <div className="mb-3 flex items-center justify-between"><div><h3 style={{ fontWeight: 700, fontSize: 15 }}>Pengguna Web-App</h3><p style={{ color: "#777", fontSize: 12 }}>Atur role dan akses dari DEN POS.</p></div><button onClick={refresh} disabled={loading} style={{ border: "1px solid #ddd", padding: "7px 10px", borderRadius: 8 }}>Muat ulang</button></div>
    <form onSubmit={add} style={{ display: "flex", flexWrap: "wrap", alignItems: "end", gap: 8, marginBottom: 12 }}>
      <label style={{ color: "#555", fontSize: 12, flex: "1 1 200px" }}>Email akun Web-App<input type="email" required maxLength={254} autoComplete="off" value={newMember.email} onChange={(event) => setNewMember({ ...newMember, email: event.target.value })} style={{ display: "block", width: "100%", boxSizing: "border-box", height: 36, marginTop: 4, border: "1px solid #ccc", borderRadius: 8, padding: "0 8px" }} /></label>
      <label style={{ color: "#555", fontSize: 12 }}>Role<Select value={newMember.role} onChange={(event) => setNewMember({ ...newMember, role: event.target.value })} style={{ display: "block", height: 36, marginTop: 4, border: "1px solid #ccc", borderRadius: 8, padding: "0 6px" }}>{ROLES.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</Select></label>
      <button type="submit" disabled={busy === "add" || loading} style={{ height: 36, background: "#1a5c38", color: "white", border: 0, borderRadius: 8, padding: "0 12px", fontWeight: 700 }}>{busy === "add" ? "Menambahkan…" : "Tambah"}</button>
    </form>
    {added && <p role="status" style={{ color: "#1a5c38", background: "#eef7f1", padding: 9, fontSize: 12 }}>{added}</p>}
    {error && <p role="alert" style={{ color: "#b91c1c", background: "#fff1f1", padding: 9, fontSize: 12 }}>{error}</p>}
    {loading ? <p style={{ padding: 12 }}>Memuat pengguna…</p> : !users.length ? <p style={{ padding: 12, color: "#777" }}>Belum ada pengguna yang terhubung ke toko ini.</p> : <div style={{ display: "grid", gap: 8 }}>{users.map((user) => <div key={user.user_id} style={{ display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid #eee", padding: "9px 0" }}>
      <div style={{ flex: 1, minWidth: 0 }}><b style={{ display: "block", fontSize: 12 }}>{user.name} (@{user.username})</b><small style={{ color: "#777" }}>{user.membership_status === "active" ? "Aktif" : "Akses dicabut"}</small></div>
      <Select aria-label={`Role ${user.username}`} value={user.web_role} disabled={busy === user.user_id || user.membership_status !== "active"} onChange={(event) => update(user.user_id, event.target.value)} style={{ height: 36, border: "1px solid #ccc", borderRadius: 8, padding: "0 6px" }}>{ROLES.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}</Select>
      {user.membership_status === "active" && <button onClick={() => setRevoking(user)} disabled={busy === user.user_id} style={{ color: "#b91c1c", border: "1px solid #f1b5b5", borderRadius: 8, padding: "7px 9px", fontSize: 12 }}>Cabut</button>}
    </div>)}</div>}
    <ConfirmationModal isOpen={!!revoking} message={`Cabut akses web-app untuk ${revoking?.username}?`}
      onConfirm={() => revoke(revoking)} onCancel={() => setRevoking(null)} />
  </section>;
}