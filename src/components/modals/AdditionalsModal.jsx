import { useMemo, useState } from "react";
import { G, W, BD, row, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../../constants/design.js";
import { resolveCategoryTag, visibleModifierGroups, applyModifierAdjustment } from "../../utilities/categoryTags.js";

const fmtRp = (n) => `Rp ${Number(n || 0).toLocaleString("id-ID")}`;

// AdditionalsModal — popup modifier untuk item kasir.
//
// Sumber konfigurasi: settings.categoryTags.modifiers[tagKey], BUKAN konstanta
// hardcoded. Grup dibaca dari tag kategori item; tag tanpa grup → popup tidak
// ditampilkan.
//
// Selection object:
//   { [groupKey]: optionKey, [groupKey + ".sub"]: [subKey, ...] }
// Selection inilah yang dibekukan jadi snapshot oleh useCart.addToCart.
export default function AdditionalsModal({ item, isOpen, onClose, onConfirm, cats, categoryTags }) {
  const [selection, setSelection] = useState({});

  const tag = useMemo(() => {
    const itemCat = (cats || []).find(c => c.key === item?.kategori);
    return resolveCategoryTag(itemCat, categoryTags);
  }, [cats, item?.kategori, categoryTags]);

  const groups = useMemo(() => visibleModifierGroups(categoryTags, tag.key), [categoryTags, tag.key]);

  if (!isOpen || !item || !groups.length) return null;

  const pick = (groupKey, optionKey) => {
    // Memilih ulang MENGGANTI pilihan grup ini, bukan menumpuk.
    setSelection(prev => ({ ...prev, [groupKey]: optionKey, [`${groupKey}.sub`]: [] }));
  };

  const toggleSub = (groupKey, subKey) => {
    setSelection(prev => {
      const key = `${groupKey}.sub`;
      const current = Array.isArray(prev[key]) ? prev[key] : [];
      return { ...prev, [key]: current.includes(subKey) ? current.filter(s => s !== subKey) : [...current, subKey] };
    });
  };

  // Total adjustment pilihan saat ini — ditampilkan supaya kasir tahu harga
  // akhir sebelum menambahkan ke keranjang.
  const adjustment = groups.reduce((sum, group) => {
    const option = group.options.find(o => o.key === selection[group.key]);
    if (!option) return sum;
    const subs = Array.isArray(selection[`${group.key}.sub`]) ? selection[`${group.key}.sub`] : [];
    return sum + Number(option.price || 0)
      + option.subOptions.filter(s => subs.includes(s.key)).reduce((inner, s) => inner + Number(s.price || 0), 0);
  }, 0);
  const finalPrice = applyModifierAdjustment(Number(item?.harga) || 0, adjustment);
  const missingRequired = groups.some(group => group.required !== false && !selection[group.key]);

  const handleConfirm = () => {
    onConfirm(selection);
    setSelection({});
    onClose();
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 350,
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        background: W,
        borderRadius: RADIUS.lg,
        padding: "20px",
        width: 420,
        maxWidth: "95vw",
        boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
        display: "flex",
        flexDirection: "column",
        maxHeight: "90vh",
      }}>

        {/* Header */}
        <div style={{ ...row, marginBottom: 14 }}>
          <div>
            <span style={{ fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700, color: G }}>
              {item.nama}
            </span>
            <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: "#888", marginTop: 2 }}>
              Pilih opsi tambahan
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: `1px solid ${BD}`,
              borderRadius: RADIUS.sm,
              width: 24,
              height: 24,
              cursor: "pointer",
              fontSize: TYPOGRAPHY.small.fontSize,
              flexShrink: 0,
            }}
          >
            &#10005;
          </button>
        </div>

        {/* Additionals Options */}
        <div style={{ flex: 1, overflowY: "auto", marginBottom: 14 }}>
          {groups.map(group => (
            <div key={group.key} style={{ marginBottom: 16, paddingBottom: 12, borderBottom: `1px solid ${COLOR_PALETTE.primaryLight}` }}>
              <div style={{ fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 700, color: G, marginBottom: 8 }}>
                {group.label}{group.required !== false ? "" : " (opsional)"}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {group.options.map(option => {
                  const active = selection[group.key] === option.key;
                  const subs = Array.isArray(selection[`${group.key}.sub`]) ? selection[`${group.key}.sub`] : [];
                  return (
                  <div key={option.key}>
                    <button
                      onClick={() => pick(group.key, option.key)}
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        textAlign: "left",
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        border: `1px solid ${active ? COLOR_PALETTE.success : BD}`,
                        background: active ? COLOR_PALETTE.successLight : W,
                        borderRadius: RADIUS.md,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        fontSize: TYPOGRAPHY.small.fontSize,
                        fontWeight: active ? 600 : 400,
                        color: active ? COLOR_PALETTE.success : "inherit",
                        transition: "all 0.15s",
                      }}
                    >
                      <span>{option.label}</span>
                      {Number(option.price) !== 0 && (
                        <span style={{ fontWeight: 700 }}>
                          {Number(option.price) > 0 ? "+" : "-"}{fmtRp(Math.abs(option.price))}
                        </span>
                      )}
                    </button>

                    {/* Sub-options tampil hanya untuk pilihan yang sedang aktif */}
                    {active && option.subOptions.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6, marginLeft: 12 }}>
                        {option.subOptions.map(sub => {
                          const subActive = subs.includes(sub.key);
                          return (
                          <button
                            key={sub.key}
                            onClick={() => toggleSub(group.key, sub.key)}
                            style={{
                              padding: "6px 10px",
                              textAlign: "left",
                              display: "flex",
                              justifyContent: "space-between",
                              gap: 8,
                              border: `1px solid ${subActive ? COLOR_PALETTE.info : BD}`,
                              background: subActive ? COLOR_PALETTE.infoLight : "#f9faf9",
                              borderRadius: RADIUS.sm,
                              cursor: "pointer",
                              fontFamily: "inherit",
                              fontSize: TYPOGRAPHY.label.fontSize,
                              fontWeight: subActive ? 600 : 400,
                              color: subActive ? COLOR_PALETTE.info : "inherit",
                              transition: "all 0.15s",
                            }}
                          >
                            <span>{sub.label}</span>
                            {Number(sub.price) !== 0 && (
                              <span style={{ fontWeight: 700 }}>
                                {Number(sub.price) > 0 ? "+" : "-"}{fmtRp(Math.abs(sub.price))}
                              </span>
                            )}
                          </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div style={{ ...row, marginBottom: 10, fontSize: TYPOGRAPHY.label.fontSize, color: "#666" }}>
          <span>Harga akhir / unit</span>
          <span style={{ fontWeight: 700, color: G }}>{fmtRp(finalPrice)}</span>
        </div>

        {/* Actions */}
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={onClose}
            style={{
              flex: 1,
              padding: "10px 12px",
              background: "#f0f0f0",
              color: "#666",
              border: "none",
              borderRadius: RADIUS.md,
              cursor: "pointer",
              fontFamily: "inherit",
              fontSize: TYPOGRAPHY.small.fontSize,
              fontWeight: 600,
            }}
          >
            Batal
          </button>
          <button
            onClick={handleConfirm}
            disabled={missingRequired}
            style={{
              flex: 1,
              padding: "10px 12px",
              background: G,
              color: W,
              border: "none",
              borderRadius: RADIUS.md,
              cursor: "pointer",
              fontFamily: "inherit",
              fontSize: TYPOGRAPHY.small.fontSize,
              fontWeight: 700,
            }}
          >
            Lanjutkan
          </button>
        </div>
      </div>
    </div>
  );
}
