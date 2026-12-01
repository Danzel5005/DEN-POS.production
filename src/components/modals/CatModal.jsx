import { useState } from "react";
import { G, W, LT, BD, row, inp, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../constants/design.js";
import { FALLBACK_TAG_KEY, resolveCategoryTag, resolveTagReference } from "../../utilities/categoryTags.js";
import TagManager from "./TagManager.jsx";

export default function CatModal({ menuH, settingsH }) {
  const [tagModalCat, setTagModalCat] = useState(null);
  const [showTagManager, setShowTagManager] = useState(false);
  const [editingCatKey, setEditingCatKey] = useState(null);
  const [editingCatLabel, setEditingCatLabel] = useState("");

  const registry = settingsH?.settings?.categoryTags?.registry || [];
  const categoryTags = settingsH?.settings?.categoryTags;
  const labelOfTag = (value) => resolveTagReference(value, categoryTags)?.label
    || resolveCategoryTag({ tags: [value] }, categoryTags).label;

  const setCategoryTag = async (catKey, tagKey) => {
    await menuH.addTagToCategory(catKey, tagKey);
    setTagModalCat(null);
  };

  const beginEditCat = (cat) => {
    setEditingCatKey(cat.key);
    setEditingCatLabel(cat.label);
  };

  const saveEditCat = async () => {
    if (!editingCatKey) return;
    const ok = await menuH.editCat(editingCatKey, editingCatLabel);
    if (ok) {
      setEditingCatKey(null);
      setEditingCatLabel("");
    }
  };

  return (
    <div
      style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:300 }}
      onClick={e => { if (e.target === e.currentTarget) menuH.setCatModal(false); }}
    >
      <div style={{ background:W, borderRadius:RADIUS.lg, padding:"20px", width:380, maxWidth:"95vw", boxShadow:"0 20px 60px rgba(0,0,0,0.3)" }}>

        {/* Header */}
        <div style={{ ...row, marginBottom:14 }}>
          <span style={{ fontSize:TYPOGRAPHY.body.fontSize, fontWeight:700, color:G }}>Kelola Kategori</span>
          <button
            onClick={() => menuH.setCatModal(false)}
            style={{ background:"none", border:`1px solid ${BD}`, borderRadius:RADIUS.sm, width:24, height:24, cursor:"pointer", fontSize:TYPOGRAPHY.small.fontSize }}
          >&#10005;</button>
        </div>

        {/* List kategori */}
        <div style={{ maxHeight:"min(55vh, 420px)", overflowY:"auto", marginBottom:12, paddingRight:4 }}>
          {menuH.cats.map(c => (
            <div key={c.key} style={{ ...row, padding:"8px 10px", background:LT, borderRadius:RADIUS.md, marginBottom:5, gap:6 }}>
              {editingCatKey === c.key ? (
                <>
                  <input
                    id={`cat-edit-${c.key}`}
                    name="catEditLabel"
                    autoFocus
                    value={editingCatLabel}
                    onChange={e => setEditingCatLabel(e.target.value)}
                    onKeyDown={async e => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        await saveEditCat();
                      }
                      if (e.key === "Escape") {
                        setEditingCatKey(null);
                        setEditingCatLabel("");
                      }
                    }}
                    placeholder="Nama kategori"
                    style={{ ...inp, flex:1, minWidth:0 }}
                  />
                  <button
                    onClick={saveEditCat}
                    style={{ background:G, color:W, border:"none", borderRadius:RADIUS.sm, padding:"3px 8px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600 }}
                  >Simpan</button>
                  <button
                    onClick={() => {
                      setEditingCatKey(null);
                      setEditingCatLabel("");
                    }}
                    style={{ background:"#f5f5f5", color: "#666", border:"1px solid #ddd", borderRadius:RADIUS.sm, padding:"3px 8px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600 }}
                  >Batal</button>
                </>
              ) : (
                <>
                  <div style={{ flex:1 }}>
                    <span style={{ fontSize:TYPOGRAPHY.small.fontSize, fontWeight:600 }}>{c.label}</span>
                    {c.tags && c.tags.length > 0 && (
                      <div style={{ display:"flex", gap:4, marginTop:3, flexWrap:"wrap" }}>
                        {c.tags.map(tag => (
                          <div key={tag} style={{ display:"flex", alignItems:"center", gap:2, fontSize:TYPOGRAPHY.label.fontSize, background:COLOR_PALETTE.successLight, color:COLOR_PALETTE.success, padding:"2px 6px", borderRadius:RADIUS.sm }}>
                            <span>{labelOfTag(tag)}</span>
                            <button
                              onClick={() => menuH.removeTagFromCategory(c.key, tag)}
                              style={{ background:"none", border:"none", color:COLOR_PALETTE.success, cursor:"pointer", padding:0, fontSize:"12px", fontWeight:"bold", lineHeight:1 }}
                              title="Hapus tag"
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => beginEditCat(c)}
                    style={{ background:COLOR_PALETTE.infoLight, color:COLOR_PALETTE.info, border:"none", borderRadius:RADIUS.sm, padding:"3px 8px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600, whiteSpace:"nowrap" }}
                  >Edit</button>
                  <button
                    onClick={() => setTagModalCat(c.key)}
                    style={{ background:COLOR_PALETTE.infoLight, color:COLOR_PALETTE.info, border:"none", borderRadius:RADIUS.sm, padding:"3px 8px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600, whiteSpace:"nowrap" }}
                  >{c.tags && c.tags.length ? "Ganti tag" : "Pilih tag"}</button>
                  <button
                    onClick={() => menuH.deleteCat(c.key)}
                    style={{ background:COLOR_PALETTE.dangerLight, color:COLOR_PALETTE.danger, border:"none", borderRadius:RADIUS.sm, padding:"3px 8px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600 }}
                  >Hapus</button>
                </>
              )}
            </div>
          ))}
        </div>

        {/* Tag Modal */}
        {tagModalCat && (
          <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:400 }}
            onClick={e => { if (e.target === e.currentTarget) setTagModalCat(null); }}
          >
            <div style={{ background:W, borderRadius:RADIUS.lg, padding:"20px", width:320, maxWidth:"95vw", boxShadow:"0 20px 60px rgba(0,0,0,0.3)" }}>
              <div style={{ ...row, marginBottom:14 }}>
                <span style={{ fontSize:TYPOGRAPHY.body.fontSize, fontWeight:700, color:G }}>Tambah Tag</span>
                <button
                  onClick={() => setTagModalCat(null)}
                  style={{ background:"none", border:`1px solid ${BD}`, borderRadius:RADIUS.sm, width:24, height:24, cursor:"pointer", fontSize:TYPOGRAPHY.small.fontSize }}
                >&#10005;</button>
              </div>
              
              <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                {registry.filter((tag) => tag.key !== FALLBACK_TAG_KEY).map((tag) => {
                  const category = menuH.cats.find((c) => c.key === tagModalCat);
                  const assignedTags = Array.isArray(category?.tags)
                    ? category.tags
                    : category?.tags == null ? [] : [category.tags];
                  const active = assignedTags.some((value) => resolveTagReference(value, categoryTags)?.key === tag.key);
                  return (
                    <button
                      key={tag.key}
                      onClick={() => setCategoryTag(tagModalCat, tag.key)}
                      style={{ padding:"10px 12px", background:active ? COLOR_PALETTE.primaryLight : COLOR_PALETTE.successLight, color:active ? COLOR_PALETTE.primary : COLOR_PALETTE.success, border:active ? `1px solid ${COLOR_PALETTE.primary}` : "none", borderRadius:RADIUS.md, cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:600, textAlign:"left" }}
                    >
                      {tag.label}{active ? " ✓" : ""}
                    </button>
                  );
                })}
                <button
                  onClick={() => setCategoryTag(tagModalCat, FALLBACK_TAG_KEY)}
                  style={{ padding:"10px 12px", background:"#f5f5f5", color:"#666", border:"1px solid #ddd", borderRadius:RADIUS.md, cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:600, textAlign:"left" }}
                >
                  Tanpa tag (masuk Lainnya)
                </button>
                <button
                  onClick={() => { setTagModalCat(null); setShowTagManager(true); }}
                  style={{ padding:"8px 12px", background:"none", color:COLOR_PALETTE.info, border:`1px dashed ${BD}`, borderRadius:RADIUS.md, cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600, textAlign:"left" }}
                >
                  Kelola tag…
                </button>
              </div>

            </div>
          </div>
        )}

        {showTagManager && (
          <TagManager settingsH={settingsH} menuH={menuH} onClose={() => setShowTagManager(false)} />
        )}

        {/* Tambah kategori baru */}
        <div style={{ display:"flex", gap:7 }}>
          <input
            id="new-cat-label"
            name="newCategory"
            value={menuH.newCatLabel}
            onChange={e => menuH.setNewCatLabel(e.target.value)}
            onKeyDown={e => e.key === "Enter" && menuH.addCat()}
            placeholder="Nama kategori baru..."
            style={{ ...inp, flex:1 }}
          />
          <button
            onClick={menuH.addCat}
            style={{ padding:"8px 14px", background:G, color:W, border:"none", borderRadius:RADIUS.md, cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.small.fontSize, fontWeight:700 }}
          >+ Tambah</button>
        </div>
      </div>
    </div>
  );
}
