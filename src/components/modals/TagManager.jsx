import { useState } from "react";
import { G, W, LT, BD, row, inp, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../constants/design.js";
import { FALLBACK_TAG_KEY, resolveTagReference } from "../../utilities/categoryTags.js";

// TagManager — CRUD tag registry. Rename hanya mengubah label (key stabil),
// tag "Lainnya" terkunci, dan menghapus tag memindahkan kategorinya ke
// Lainnya (via menuH.deleteTagAndReassign) tanpa menyentuh transaksi.
export default function TagManager({ settingsH, menuH, onClose }) {
  const [label, setLabel] = useState("");
  const [editingKey, setEditingKey] = useState(null);
  const [editingLabel, setEditingLabel] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);

  const registry = settingsH?.settings?.categoryTags?.registry || [];
  const categoryTags = settingsH?.settings?.categoryTags;

  const usageOf = (tagValue) => {
    const tag = resolveTagReference(tagValue, categoryTags);
    if (!tag) return 0;
    return (menuH?.cats || []).filter((category) => {
      const assignedTags = Array.isArray(category?.tags)
        ? category.tags
        : category?.tags == null ? [] : [category.tags];
      return assignedTags.some((value) => resolveTagReference(value, categoryTags)?.key === tag.key);
    }).length;
  };

  const submitNew = async () => {
    if (!label.trim()) return;
    const ok = await settingsH.createTag(label);
    if (ok) setLabel("");
  };

  const submitRename = async (tagKey) => {
    const ok = await settingsH.renameCategoryTag(tagKey, editingLabel);
    if (ok) { setEditingKey(null); setEditingLabel(""); }
  };

  return (
    <div
      style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:500 }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div data-testid="tag-manager" style={{ background:W, borderRadius:RADIUS.lg, padding:"20px", width:420, maxWidth:"95vw", maxHeight:"85vh", overflowY:"auto", boxShadow:"0 20px 60px rgba(0,0,0,0.3)" }}>
        <div style={{ ...row, marginBottom:14 }}>
          <span style={{ fontSize:TYPOGRAPHY.body.fontSize, fontWeight:700, color:G }}>Kelola Tag</span>
          <button onClick={onClose} style={{ background:"none", border:`1px solid ${BD}`, borderRadius:RADIUS.sm, width:24, height:24, cursor:"pointer", fontSize:TYPOGRAPHY.small.fontSize }}>&#10005;</button>
        </div>

        {registry.map((tag) => {
          const used = usageOf(tag.key);
          const locked = tag.locked === true || tag.key === FALLBACK_TAG_KEY;
          return (
            <div key={tag.key} style={{ ...row, padding:"8px 10px", background:LT, borderRadius:RADIUS.md, marginBottom:5, gap:6 }}>
              {editingKey === tag.key ? (
                <>
                  <input
                    autoFocus
                    value={editingLabel}
                    onChange={(e) => setEditingLabel(e.target.value)}
                    onKeyDown={async (e) => {
                      if (e.key === "Enter") { e.preventDefault(); await submitRename(tag.key); }
                      if (e.key === "Escape") { setEditingKey(null); setEditingLabel(""); }
                    }}
                    style={{ ...inp, flex:1, minWidth:0 }}
                  />
                  <button onClick={() => submitRename(tag.key)} style={{ background:G, color:W, border:"none", borderRadius:RADIUS.sm, padding:"3px 8px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600 }}>Simpan</button>
                </>
              ) : (
                <>
                  <div style={{ flex:1, minWidth:0 }}>
                    <span style={{ fontSize:TYPOGRAPHY.small.fontSize, fontWeight:600 }}>{tag.label}</span>
                    <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color:"#5f5f5a", marginTop:2 }}>
                      {used} kategori{locked ? " · permanen" : ""}
                    </div>
                  </div>
                  <button
                    onClick={() => { setEditingKey(tag.key); setEditingLabel(tag.label); }}
                    style={{ background:COLOR_PALETTE.infoLight, color:COLOR_PALETTE.info, border:"none", borderRadius:RADIUS.sm, padding:"3px 8px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600 }}
                  >Edit</button>
                  {!locked && (
                    <button
                      onClick={() => setPendingDelete(tag)}
                      style={{ background:COLOR_PALETTE.dangerLight, color:COLOR_PALETTE.danger, border:"none", borderRadius:RADIUS.sm, padding:"3px 8px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600 }}
                    >Hapus</button>
                  )}
                </>
              )}
            </div>
          );
        })}

        {pendingDelete && (
          <div style={{ border:`1px solid ${COLOR_PALETTE.danger}`, borderRadius:RADIUS.md, padding:"10px 12px", margin:"10px 0", background:COLOR_PALETTE.dangerLight }}>
            <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color:COLOR_PALETTE.danger, fontWeight:700, marginBottom:6 }}>
              Hapus tag "{pendingDelete.label}"? {usageOf(pendingDelete.key)} kategori akan dipindahkan ke Lainnya.
            </div>
            <div style={{ display:"flex", gap:8 }}>
              <button
                onClick={async () => {
                  const tag = pendingDelete;
                  setPendingDelete(null);
                  await menuH.deleteTagAndReassign(tag.key);
                }}
                style={{ flex:1, padding:"7px 0", background:COLOR_PALETTE.danger, color:W, border:"none", borderRadius:RADIUS.sm, cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:700 }}
              >Ya, hapus</button>
              <button
                onClick={() => setPendingDelete(null)}
                style={{ flex:1, padding:"7px 0", background:"#f0f0f0", color:"#666", border:"none", borderRadius:RADIUS.sm, cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600 }}
              >Batal</button>
            </div>
          </div>
        )}

        <div style={{ display:"flex", gap:7, marginTop:12 }}>
          <input
            id="new-tag-label"
            name="newTagLabel"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submitNew(); }}
            placeholder="Nama tag baru..."
            style={{ ...inp, flex:1 }}
          />
          <button onClick={submitNew} style={{ padding:"8px 14px", background:G, color:W, border:"none", borderRadius:RADIUS.md, cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:700 }}>+ Tambah</button>
        </div>
      </div>
    </div>
  );
}
