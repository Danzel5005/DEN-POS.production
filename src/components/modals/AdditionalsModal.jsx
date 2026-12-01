import { useEffect, useMemo, useRef, useState } from "react";
import { G, W, BD, RADIUS, TYPOGRAPHY, COLOR_PALETTE, SPACING } from "../../constants/design.js";
import {
  resolveCategoryTag,
  visibleModifierGroups,
  buildSnapshot,
  toggleModifierOption,
  toggleModifierSubOption,
} from "../../utilities/categoryTags.js";
import { linePricing } from "../../utilities/units.js";
import { priceLineWithModifier } from "../../utilities/modifierPricing.js";

const fmtRp = (n) => `Rp ${Number(n || 0).toLocaleString("id-ID")}`;

export default function AdditionalsModal({ item, isOpen, onClose, onConfirm, cats, categoryTags }) {
  const [selection, setSelection] = useState({});
  const openedItem = useRef("");
  const groupRefs = useRef({});
  const dialogRef = useRef(null);

  const tag = useMemo(() => {
    const itemCat = (cats || []).find((category) => category.key === item?.kategori);
    return resolveCategoryTag(itemCat, categoryTags);
  }, [cats, item?.kategori, categoryTags]);
  const groups = useMemo(() => visibleModifierGroups(categoryTags, tag.key), [categoryTags, tag.key]);

  useEffect(() => {
    const itemId = String(item?.id ?? "");
    if (!isOpen || !item || openedItem.current !== itemId) setSelection({});
    openedItem.current = isOpen && item ? itemId : "";
    if (isOpen) dialogRef.current?.focus();
  }, [isOpen, item?.id]);

  if (!isOpen || !item || !groups.length) return null;

  const hasSelection = (group) => Array.isArray(selection[group.key])
    ? selection[group.key].length > 0
    : !!selection[group.key];
  const selectedOptionsFor = (group) => {
    const selected = selection[group.key];
    const keys = Array.isArray(selected) ? selected : selected ? [selected] : [];
    return group.options.filter((option) => keys.includes(option.key));
  };
  const selectedSubsFor = (group, option) => {
    const key = group.multi ? `${group.key}.${option.key}.sub` : `${group.key}.sub`;
    return Array.isArray(selection[key]) ? selection[key] : [];
  };
  const missingGroup = groups.find((group) => group.required !== false && !hasSelection(group));
  const baseItem = { ...item, qty: Number(item.qty) || 1 };
  const basePrice = linePricing(baseItem).harga;
  const selectedSnapshot = buildSnapshot({ config: categoryTags, tag, selection });
  const finalPrice = priceLineWithModifier({
    ...baseItem,
    modifierSnapshot: selectedSnapshot || undefined,
  }).harga;
  const priceDelta = finalPrice - basePrice;
  const summary = groups.flatMap((group) => {
    return selectedOptionsFor(group).flatMap((option) => [
      option.label,
      ...option.subOptions.filter((sub) => selectedSubsFor(group, option).includes(sub.key)).map((sub) => sub.label),
    ]);
  });

  const focusRequiredGroup = (groupKey) => {
    const target = groupRefs.current[groupKey];
    if (!target) return;
    target.scrollIntoView?.({ block: "nearest" });
    target.focus();
  };

  const close = () => {
    setSelection({});
    onClose();
  };

  const handleConfirm = () => {
    if (missingGroup) {
      focusRequiredGroup(missingGroup.key);
      return;
    }
    onConfirm(selection);
    close();
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Enter" && event.target === dialogRef.current) {
      event.preventDefault();
      handleConfirm();
    } else if (event.key === "Tab") {
      const controls = [...(dialogRef.current?.querySelectorAll("button:not([disabled])") || [])];
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const moveFocus = (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const controls = [...event.currentTarget.querySelectorAll('[role="radio"]')];
    const currentIndex = controls.indexOf(event.target);
    if (currentIndex < 0 || !controls.length) return;
    event.preventDefault();
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const next = controls[(currentIndex + delta + controls.length) % controls.length];
    next.focus();
    if (next !== event.target) next.click();
  };

  return (
    <div
      role="presentation"
      onKeyDown={handleKeyDown}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 350,
        padding: SPACING.sm,
        boxSizing: "border-box",
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="additionals-title"
        tabIndex={-1}
        style={{
          background: W,
          borderRadius: RADIUS.lg,
          width: "min(480px, calc(100vw - 16px))",
          maxHeight: "calc(100dvh - 16px)",
          boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <header style={{ padding: SPACING.lg, borderBottom: `1px solid ${BD}`, flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: SPACING.sm }}>
            <div>
              <div id="additionals-title" style={{ fontSize: TYPOGRAPHY.h3.fontSize, fontWeight: 700, color: G }}>
                {item.nama}
              </div>
              <div style={{ fontSize: TYPOGRAPHY.body.fontSize, color: COLOR_PALETTE.textSecondary, marginTop: 2 }}>
                Pilih opsi tambahan
              </div>
            </div>
            <button type="button" onClick={close} aria-label="Tutup pilihan modifier" style={{
              border: `1px solid ${BD}`, borderRadius: RADIUS.sm, background: W, width: 44, height: 44,
              cursor: "pointer", fontSize: TYPOGRAPHY.body.fontSize, flexShrink: 0,
            }}>×</button>
          </div>
        </header>

        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: SPACING.lg }}>
          {groups.map((group) => {
            const selectedOptions = selectedOptionsFor(group);
            const invalid = group.required !== false && selectedOptions.length === 0;
            return (
              <section
                key={group.key}
                ref={(node) => { groupRefs.current[group.key] = node; }}
                tabIndex={-1}
                aria-invalid={invalid}
                aria-labelledby={`modifier-group-${group.key}`}
                style={{
                  marginBottom: SPACING.lg,
                  padding: SPACING.sm,
                  border: `1px solid ${invalid ? COLOR_PALETTE.danger : BD}`,
                  borderRadius: RADIUS.md,
                }}
              >
                <div id={`modifier-group-${group.key}`} style={{
                  fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700, color: G, marginBottom: SPACING.xs,
                }}>
                  {group.label}
                </div>
                <div style={{
                  fontSize: TYPOGRAPHY.small.fontSize,
                  color: invalid ? COLOR_PALETTE.danger : COLOR_PALETTE.textSecondary,
                  marginBottom: SPACING.sm,
                }}>
                  {group.required === false
                    ? (group.multi ? "Opsional — Multi opsi" : "Opsional")
                    : invalid
                      ? (group.multi
                        ? "Wajib dipilih — pilih minimal satu opsi "
                        : "Wajib dipilih — pilih satu opsi")
                      : (group.multi ? "Wajib dipilih — Multi opsi" : "Wajib dipilih")}
                </div>
                <div role={group.multi ? "group" : "radiogroup"} aria-labelledby={`modifier-group-${group.key}`} onKeyDown={moveFocus}
                  style={{ display: "grid", gap: SPACING.sm }}>
                  {group.options.map((option) => {
                    const active = selectedOptions.some((selected) => selected.key === option.key);
                    const selectedSubs = selectedSubsFor(group, option);
                    return (
                      <div key={option.key}>
                        <button
                          type="button"
                          role={group.multi ? "checkbox" : "radio"}
                          aria-checked={active}
                          onClick={() => setSelection((current) => toggleModifierOption(current, group.key, option.key, group.multi))}
                          style={{
                            width: "100%", minHeight: 48, padding: `${SPACING.sm}px ${SPACING.md}px`,
                            textAlign: "left", display: "flex", alignItems: "center", justifyContent: "space-between",
                            gap: SPACING.sm, border: `2px solid ${active ? G : BD}`,
                            background: active ? COLOR_PALETTE.primaryLight : W, borderRadius: RADIUS.md,
                            cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.body.fontSize,
                            fontWeight: active ? 700 : 500, color: active ? G : COLOR_PALETTE.textPrimary,
                          }}
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: SPACING.sm }}>
                            <span aria-hidden="true" style={{
                              width: 20, height: 20, borderRadius: group.multi ? 4 : "50%", border: `2px solid ${active ? G : BD}`,
                              display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                            }}>{active ? (group.multi ? "✓" : <span style={{ width: 10, height: 10, borderRadius: "50%", background: G }} />) : null}</span>
                            {option.label}
                          </span>
                          <span style={{ display: "flex", alignItems: "center", gap: SPACING.xs, flexShrink: 0 }}>
                            {Number(option.price) !== 0 && <span style={{ fontWeight: 700 }}>
                              {Number(option.price) > 0 ? "+" : "-"}{fmtRp(Math.abs(option.price))}
                            </span>}
                            {active && <span aria-label="Terpilih" style={{ color: G, fontSize: 20, fontWeight: 700 }}>✓</span>}
                          </span>
                        </button>

                        {active && option.subOptions.length > 0 && (
                          <div style={{ display: "grid", gap: SPACING.xs, marginTop: SPACING.xs, marginLeft: SPACING.lg }}>
                            {option.subOptions.map((sub) => {
                              const subActive = selectedSubs.includes(sub.key);
                              return (
                                <button
                                  key={sub.key}
                                  type="button"
                                  role="checkbox"
                                  aria-checked={subActive}
                                  onClick={() => setSelection((current) => toggleModifierSubOption(current, group.key, sub.key, group.multi ? option.key : undefined))}
                                  style={{
                                    width: "100%", minHeight: 44, padding: `${SPACING.xs}px ${SPACING.sm}px`,
                                    textAlign: "left", display: "flex", alignItems: "center", justifyContent: "space-between",
                                    gap: SPACING.sm, border: `1px solid ${subActive ? COLOR_PALETTE.info : BD}`,
                                    background: subActive ? COLOR_PALETTE.infoLight : "#f9faf9",
                                    borderRadius: RADIUS.sm, cursor: "pointer", fontFamily: "inherit",
                                    fontSize: TYPOGRAPHY.body.fontSize, fontWeight: subActive ? 600 : 400,
                                  }}
                                >
                                  <span style={{ display: "flex", alignItems: "center", gap: SPACING.sm }}>
                                    <span aria-hidden="true" style={{
                                      width: 20, height: 20, border: `2px solid ${subActive ? COLOR_PALETTE.info : BD}`,
                                      borderRadius: 4, display: "inline-flex", alignItems: "center", justifyContent: "center",
                                      color: W, background: subActive ? COLOR_PALETTE.info : W, flexShrink: 0,
                                    }}>{subActive ? "✓" : ""}</span>
                                    {sub.label}
                                  </span>
                                  {Number(sub.price) !== 0 && <span style={{ fontWeight: 700 }}>
                                    {Number(sub.price) > 0 ? "+" : "-"}{fmtRp(Math.abs(sub.price))}
                                  </span>}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <footer style={{
          position: "sticky", bottom: 0, background: W, borderTop: `1px solid ${BD}`,
          padding: SPACING.lg, flexShrink: 0, boxShadow: "0 -4px 12px rgba(0,0,0,0.06)",
        }}>
          <div aria-live="polite" style={{
            fontSize: TYPOGRAPHY.body.fontSize, color: COLOR_PALETTE.textSecondary,
            minHeight: 22, marginBottom: SPACING.xs,
          }}>
            {summary.length ? summary.join(" • ") : "Belum ada pilihan"}
          </div>
          <div style={{
            display: "flex", justifyContent: "space-between", alignItems: "baseline",
            gap: SPACING.sm, marginBottom: SPACING.md, fontSize: TYPOGRAPHY.body.fontSize,
          }}>
            <span>Harga akhir / unit</span>
            <span style={{ fontSize: TYPOGRAPHY.h3.fontSize, fontWeight: 700, color: G, textAlign: "right" }}>
              {fmtRp(finalPrice)}
              <span style={{ display: "block", fontSize: TYPOGRAPHY.small.fontSize, color: priceDelta < 0 ? COLOR_PALETTE.danger : G }}>
                Selisih {priceDelta > 0 ? "+" : priceDelta < 0 ? "−" : ""}{fmtRp(Math.abs(priceDelta))}
              </span>
            </span>
          </div>
          <div style={{ display: "flex", gap: SPACING.sm }}>
            <button type="button" onClick={close} style={{
              flex: 1, minHeight: 48, background: COLOR_PALETTE.surfaceAlt, color: COLOR_PALETTE.textSecondary,
              border: `1px solid ${BD}`, borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit",
              fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700,
            }}>Batal</button>
            <button
              type="button"
              aria-disabled={!!missingGroup}
              onClick={handleConfirm}
              style={{
                flex: 1, minHeight: 48, background: G, color: W, border: "none", borderRadius: RADIUS.md,
                cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700,
                opacity: missingGroup ? 0.55 : 1,
              }}
            >Tambah ke Keranjang</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
