import { describe, expect, it } from "vitest";
import {
  normalizeConfig,
  addTag,
  renameTag,
  deleteTag,
  canDeleteTag,
  resolveCategoryTag,
  visibleModifierGroups,
  canonicalSelection,
  buildSnapshot,
  applyModifierAdjustment,
  FALLBACK_TAG_KEY,
} from "./categoryTags.js";

const base = () => normalizeConfig(null);

describe("categoryTags: registry CRUD", () => {
  it("seeds Makanan, Minuman, Lainnya with Lainnya last and locked", () => {
    const cfg = base();
    expect(cfg.registry.map((t) => t.key)).toEqual(["makanan", "minuman", FALLBACK_TAG_KEY]);
    expect(cfg.registry.at(-1).locked).toBe(true);
  });

  it("rejects duplicate names case-insensitively", () => {
    const cfg = base();
    expect(() => addTag(cfg, "  mAKANAN ")).toThrow(/sudah ada/i);
  });

  it("rejects an empty name", () => {
    expect(() => addTag(base(), "   ")).toThrow(/wajib/i);
  });

  it("adds a tag before the locked fallback", () => {
    const cfg = addTag(base(), "Snack");
    expect(cfg.registry.map((t) => t.key)).toEqual(["makanan", "minuman", "snack", FALLBACK_TAG_KEY]);
  });

  it("rename keeps the key and only changes the label", () => {
    const cfg = base();
    const renamed = renameTag(cfg, "minuman", "Minuman Dingin");
    const tag = renamed.registry.find((t) => t.key === "minuman");
    expect(tag.label).toBe("Minuman Dingin");
    expect(renamed.registry.find((t) => t.key === "makanan").label).toBe("Makanan");
  });

  it("rename rejects a duplicate label but allows changing its own case", () => {
    const cfg = base();
    expect(() => renameTag(cfg, "minuman", "Makanan")).toThrow(/sudah ada/i);
    expect(renameTag(cfg, "minuman", "MINUMAN").registry.find((t) => t.key === "minuman").label).toBe("MINUMAN");
  });

  it("never deletes the locked fallback", () => {
    expect(canDeleteTag(base(), FALLBACK_TAG_KEY)).toBe(false);
    expect(() => deleteTag(base(), FALLBACK_TAG_KEY)).toThrow(/tidak bisa dihapus/i);
  });

  it("deleting a tag drops its modifier config", () => {
    const cfg = { ...base(), modifiers: { minuman: [{ key: "g1", label: "G", options: [{ key: "o1", label: "O" }] }] } };
    const next = deleteTag(cfg, "minuman");
    expect(next.registry.map((t) => t.key)).toEqual(["makanan", FALLBACK_TAG_KEY]);
    expect(next.modifiers.minuman).toBeUndefined();
  });

  it("normalizes idempotently", () => {
    const once = base();
    expect(normalizeConfig(once)).toEqual(once);
  });

  it("repairs duplicates and dangling keys from corrupt data", () => {
    const cfg = normalizeConfig({
      registry: [{ key: "a", label: "A" }, { key: "a", label: "Duplikat" }, { key: "", label: "" }],
    });
    expect(cfg.registry.map((t) => t.key)).toEqual(["a", FALLBACK_TAG_KEY]);
  });
});

describe("categoryTags: category resolution", () => {
  it("resolves the tag stored on the category", () => {
    const tag = resolveCategoryTag({ key: "kopi", tags: ["minuman"] }, base());
    expect(tag).toMatchObject({ key: "minuman", label: "Minuman" });
  });

  it("falls back to Lainnya for untagged categories", () => {
    expect(resolveCategoryTag({ key: "lain", tags: [] }, base()).key).toBe(FALLBACK_TAG_KEY);
    expect(resolveCategoryTag(undefined, base()).key).toBe(FALLBACK_TAG_KEY);
  });

  it("falls back to Lainnya when the tag was deleted", () => {
    expect(resolveCategoryTag({ key: "kopi", tags: ["tag_hilang"] }, base()).key).toBe(FALLBACK_TAG_KEY);
  });
});

describe("categoryTags: modifiers", () => {
  const cfg = normalizeConfig({
    modifiers: {
      minuman: [{
        key: "cupsize",
        label: "Ukuran Gelas",
        options: [
          { key: "medium", label: "Medium", price: 2000, subOptions: [{ key: "less_ice", label: "Less Ice", price: 1000 }] },
          { key: "large", label: "Large", price: 5000 },
        ],
      }],
    },
  });

  it("hides groups with no options", () => {
    const blank = normalizeConfig({ modifiers: { minuman: [{ key: "kosong", label: "Kosong", options: [] }] } });
    expect(visibleModifierGroups(blank, "minuman")).toHaveLength(0);
  });

  it("returns no groups for a tag without config", () => {
    expect(visibleModifierGroups(cfg, "makanan")).toHaveLength(0);
  });

  it("builds a snapshot with labels, prices and per-unit total", () => {
    const snapshot = buildSnapshot({
      config: cfg,
      tag: { key: "minuman", label: "Minuman" },
      selection: { cupsize: "medium", "cupsize.sub": ["less_ice"] },
    });
    expect(snapshot.tagKey).toBe("minuman");
    expect(snapshot.tagLabel).toBe("Minuman");
    expect(snapshot.totalAdjustment).toBe(3000);
    expect(snapshot.groups[0]).toMatchObject({ optionLabel: "Medium", optionPrice: 2000 });
    expect(snapshot.groups[0].subOptions).toEqual([{ key: "less_ice", label: "Less Ice", price: 1000 }]);
  });

  it("returns null when nothing was selected", () => {
    expect(buildSnapshot({ config: cfg, tag: { key: "minuman", label: "Minuman" }, selection: {} })).toBeNull();
  });

  it("keeps the snapshot immutable when the master config is edited later", () => {
    const snapshot = buildSnapshot({
      config: cfg,
      tag: { key: "minuman", label: "Minuman" },
      selection: { cupsize: "medium" },
    });
    const edited = normalizeConfig({ modifiers: { minuman: [{ key: "cupsize", label: "Ukuran", options: [{ key: "medium", label: "M", price: 99999 }] }] } });
    expect(visibleModifierGroups(edited, "minuman")[0].options[0].price).toBe(99999);
    expect(snapshot.groups[0].optionPrice).toBe(2000);
    expect(snapshot.groups[0].optionLabel).toBe("Medium");
  });

  it("applies adjustments per unit and never goes below zero", () => {
    expect(applyModifierAdjustment(15000, 3000)).toBe(18000);
    expect(applyModifierAdjustment(15000, -1000)).toBe(14000);
    expect(applyModifierAdjustment(15000, 0)).toBe(15000);
    expect(applyModifierAdjustment(500, -2000)).toBe(0);
  });
});

describe("categoryTags: canonical selection key", () => {
  it("is independent of object key insertion order", () => {
    expect(canonicalSelection({ b: "2", a: "1" })).toBe(canonicalSelection({ a: "1", b: "2" }));
  });

  it("is independent of sub-option order", () => {
    expect(canonicalSelection({ g: "o", "g.sub": ["y", "x"] }))
      .toBe(canonicalSelection({ g: "o", "g.sub": ["x", "y"] }));
  });

  it("distinguishes different selections", () => {
    expect(canonicalSelection({ g: "a" })).not.toBe(canonicalSelection({ g: "b" }));
  });

  it("is empty for no selection", () => {
    expect(canonicalSelection(null)).toBe("");
    expect(canonicalSelection({})).toBe("");
  });
});
