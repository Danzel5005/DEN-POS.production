import { useState } from "react";
import { G, W, LT, BD, row, inp, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../constants/design.js";
import { normalizeGroups, FALLBACK_TAG_KEY } from "../../utilities/categoryTags.js";

const btn = (bg, color) => ({ background:bg, color, border:"none", borderRadius:RADIUS.sm, padding:"4px 9px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600 });
const ghost = { background:"none", border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"4px 9px", cursor:"pointer", fontFamily:"inherit", fontSize:TYPOGRAPHY.label.fontSize, fontWeight:600, color:"#666" };

// parsePrice — "2000" → 2000, "-1000" → -1000, "" → 0. Hanya digit + tanda minus.
const parsePrice = (raw) => {
  const text = String(raw ?? "").trim();
  if (!text || text === "-") return 0;
  const negative = text.startsWith("-");
  const digits = text.replace(/[^0-9]/g, "");
  const value = parseInt(digits, 10) || 0;
  return negative ? -value : value;
};

// ModifierEditor — editor grup/pilihan/sub-opsi per tag. Semua perubahan
// disimpan lewat settingsH.setTagModifiers (settings.categoryTags), jadi
// tidak ada state duplikat di komponen lain.
export default function ModifierEditor({ settingsH }) {
  const registry = (settingsH?.settings?.categoryTags?.registry || []).filter((t) => t.key !== FALLBACK_TAG_KEY);
  const [selectedTag, setActiveTag] = useState(registry[0]?.key || "");
  const [saving, setSaving] = useState(false);
  // Keep spaces in the input draft; normalization runs only when editing ends.
  const [labelDrafts, setLabelDrafts] = useState({});
  // Tag aktif bisa ikut terhapus; jatuh ke tag pertama yang tersisa.
  const activeTag = registry.some((t) => t.key === selectedTag) ? selectedTag : (registry[0]?.key || "");

  const allModifiers = settingsH?.settings?.categoryTags?.modifiers || {};
  const groups = normalizeGroups(allModifiers[activeTag] || []);

  const labelDraftKey = (...parts) => `${activeTag}:${parts.join(":")}`;
  const draftLabel = (key, savedLabel) => Object.prototype.hasOwnProperty.call(labelDrafts, key) ? labelDrafts[key] : savedLabel;
  const updateLabelDraft = (key, value) => setLabelDrafts((current) => ({ ...current, [key]: value }));

  const commit = async (nextGroups, message) => {
    setSaving(true);
    const groupsWithDrafts = nextGroups.map((group) => {
      const groupLabelKey = labelDraftKey("group", group.key);
      return {
        ...group,
        label: draftLabel(groupLabelKey, group.label),
        options: group.options.map((option) => {
          const optionLabelKey = labelDraftKey("option", group.key, option.key);
          return {
            ...option,
            label: draftLabel(optionLabelKey, option.label),
            subOptions: option.subOptions.map((sub) => ({
              ...sub,
              label: draftLabel(labelDraftKey("sub", group.key, option.key, sub.key), sub.label),
            })),
          };
        }),
      };
    });
    try {
      const result = await settingsH.setTagModifiers(activeTag, normalizeGroups(groupsWithDrafts), message);
      if (result !== false) {
        const savedDrafts = labelDrafts;
        setLabelDrafts((current) => {
          const remaining = { ...current };
          Object.entries(savedDrafts).forEach(([key, value]) => {
            if (remaining[key] === value) delete remaining[key];
          });
          return remaining;
        });
      }
      return result;
    }
    finally { setSaving(false); }
  };

  const commitLabel = (key, value, update) => {
    if (!Object.prototype.hasOwnProperty.call(labelDrafts, key)) return;
    const next = update(groups, value);
    commit(next).catch((error) => {
      settingsH.toast_(`Gagal menyimpan label modifier: ${error.message || "kesalahan tidak diketahui"}`, "err");
    });
  };

  const updateGroup = (index, patch) => {
    const next = groups.map((g, i) => (i === index ? { ...g, ...patch } : g));
    commit(next);
  };

  const moveGroup = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= groups.length) return;
    const next = [...groups];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  };

  const addGroup = () => commit([...groups, { key:`grup_${Date.now()}`, label:"Grup Baru", required:true, multi:false, options:[{ key:`opsi_${Date.now()}`, label:"Pilihan Baru", price:0, subOptions:[] }] }]);

  const removeGroup = (index) => commit(groups.filter((_, i) => i !== index));

  const addOption = (groupIndex) => {
    const next = groups.map((g, i) => i === groupIndex
      ? { ...g, options:[...g.options, { key:`opsi_${Date.now()}`, label:"Pilihan Baru", price:0, subOptions:[] }] }
      : g);
    commit(next);
  };

  const removeOption = (groupIndex, optionIndex) => {
    const next = groups.map((g, i) => i === groupIndex
      ? { ...g, options:g.options.filter((_, oi) => oi !== optionIndex) }
      : g);
    commit(next);
  };

  const patchOption = (groupIndex, optionIndex, patch) => {
    const next = groups.map((g, i) => i === groupIndex
      ? { ...g, options:g.options.map((o, oi) => (oi === optionIndex ? { ...o, ...patch } : o)) }
      : g);
    commit(next);
  };

  const addSub = (groupIndex, optionIndex) => {
    const next = groups.map((g, i) => i === groupIndex
      ? { ...g, options:g.options.map((o, oi) => oi === optionIndex
        ? { ...o, subOptions:[...o.subOptions, { key:`sub_${Date.now()}`, label:"Sub-opsi Baru", price:0 }] }
        : o) }
      : g);
    commit(next);
  };

  const patchSub = (groupIndex, optionIndex, subIndex, patch) => {
    const next = groups.map((g, i) => i === groupIndex
      ? { ...g, options:g.options.map((o, oi) => oi === optionIndex
        ? { ...o, subOptions:o.subOptions.map((s, si) => (si === subIndex ? { ...s, ...patch } : s)) }
        : o) }
      : g);
    commit(next);
  };

  const removeSub = (groupIndex, optionIndex, subIndex) => {
    const next = groups.map((g, i) => i === groupIndex
      ? { ...g, options:g.options.map((o, oi) => oi === optionIndex
        ? { ...o, subOptions:o.subOptions.filter((_, si) => si !== subIndex) }
        : o) }
      : g);
    commit(next);
  };

  if (!registry.length) {
    return <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color:"#888" }}>Belum ada tag. Tambahkan tag dulu di Kelola Kategori.</div>;
  }

  return (
    <div data-testid="modifier-editor">
      <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:12 }}>
        {registry.map((tag) => (
          <button
            key={tag.key}
            onClick={() => setActiveTag(tag.key)}
            style={tag.key === activeTag ? btn(G, W) : ghost}
          >{tag.label}</button>
        ))}
      </div>

      {groups.map((group, gi) => (
        <div key={group.key} style={{ border:`1px solid ${BD}`, borderRadius:RADIUS.md, padding:"10px 12px", marginBottom:10, background:LT }}>
          <div style={{ ...row, gap:6, marginBottom:8 }}>
            <input
              value={draftLabel(labelDraftKey("group", group.key), group.label)}
              onChange={(e) => updateLabelDraft(labelDraftKey("group", group.key), e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              onBlur={(e) => commitLabel(labelDraftKey("group", group.key), e.currentTarget.value, (current, label) => current.map((g, i) => (i === gi ? { ...g, label } : g)))}
              style={{ ...inp, flex:1, minWidth:0 }}
            />
            <button onClick={() => moveGroup(gi, -1)} style={ghost} title="Naik">↑</button>
            <button onClick={() => moveGroup(gi, 1)} style={ghost} title="Turun">↓</button>
            <button onClick={() => removeGroup(gi)} style={btn(COLOR_PALETTE.dangerLight, COLOR_PALETTE.danger)}>Hapus</button>
          </div>
          <label style={{ display:"flex", alignItems:"center", gap:6, fontSize:TYPOGRAPHY.label.fontSize, color:"#666", marginBottom:8 }}>
            <input type="checkbox" checked={group.required !== false} onChange={(e) => updateGroup(gi, { required:e.target.checked })} />
            Wajib dipilih
          </label>

          {group.options.map((option, oi) => (
            <div key={option.key} style={{ background:W, border:`1px solid ${BD}`, borderRadius:RADIUS.sm, padding:"8px 10px", marginBottom:6 }}>
              <div style={{ ...row, gap:6 }}>
                <input
                  value={draftLabel(labelDraftKey("option", group.key, option.key), option.label)}
                  onChange={(e) => updateLabelDraft(labelDraftKey("option", group.key, option.key), e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                  onBlur={(e) => commitLabel(labelDraftKey("option", group.key, option.key), e.currentTarget.value, (current, label) => current.map((g, i) => i === gi ? { ...g, options:g.options.map((o, j) => j === oi ? { ...o, label } : o) } : g))}
                  style={{ ...inp, flex:1, minWidth:0 }}
                />
                <input
                  value={option.price ? String(option.price) : ""}
                  onChange={(e) => patchOption(gi, oi, { price:parsePrice(e.target.value) })}
                  placeholder="0"
                  style={{ ...inp, width:90, textAlign:"right" }}
                  title="+2000 / -1000 / kosong = 0"
                />
                <button onClick={() => removeOption(gi, oi)} style={btn(COLOR_PALETTE.dangerLight, COLOR_PALETTE.danger)}>✕</button>
              </div>

              {option.subOptions.map((sub, si) => (
                <div key={sub.key} style={{ ...row, gap:6, marginTop:6, paddingLeft:14 }}>
                  <input
                    value={draftLabel(labelDraftKey("sub", group.key, option.key, sub.key), sub.label)}
                    onChange={(e) => updateLabelDraft(labelDraftKey("sub", group.key, option.key, sub.key), e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    onBlur={(e) => commitLabel(labelDraftKey("sub", group.key, option.key, sub.key), e.currentTarget.value, (current, label) => current.map((g, i) => i === gi ? { ...g, options:g.options.map((o, j) => j === oi ? { ...o, subOptions:o.subOptions.map((s, k) => k === si ? { ...s, label } : s) } : o) } : g))}
                    style={{ ...inp, flex:1, minWidth:0 }}
                  />
                  <input
                    value={sub.price ? String(sub.price) : ""}
                    onChange={(e) => patchSub(gi, oi, si, { price:parsePrice(e.target.value) })}
                    placeholder="0"
                    style={{ ...inp, width:90, textAlign:"right" }}
                    title="+2000 / -1000 / kosong = 0"
                  />
                  <button onClick={() => removeSub(gi, oi, si)} style={btn(COLOR_PALETTE.dangerLight, COLOR_PALETTE.danger)}>✕</button>
                </div>
              ))}
              <button onClick={() => addSub(gi, oi)} style={{ ...ghost, marginTop:6, marginLeft:14 }}>+ Sub-opsi</button>
            </div>
          ))}

          <button onClick={() => addOption(gi)} style={ghost}>+ Pilihan</button>
        </div>
      ))}

      <button onClick={addGroup} disabled={saving} style={btn(G, W)}>+ Grup Modifier</button>
      <div style={{ fontSize:TYPOGRAPHY.label.fontSize, color:"#888", marginTop:8 }}>
        Adjustment per unit penjualan. Contoh 2000 = +Rp2.000, -1000 = -Rp1.000, kosong = Rp0. Harga akhir tidak pernah negatif.
      </div>
    </div>
  );
}
