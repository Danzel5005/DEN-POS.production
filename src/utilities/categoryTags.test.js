import { describe, expect, it } from "vitest";
import {
  normalizeConfig,
  addTag,
  renameTag,
  deleteTag,
  canDeleteTag,
  resolveTagReference,
  normalizeCategoryTagAssignments,
  resolveCategoryTag,
  normalizeGroups,
  modifierGroupsForTag,
  visibleModifierGroups,
  canonicalSelection,
  toggleModifierOption,
  toggleModifierSubOption,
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

  it("preserves spaces in multiword tag and modifier labels", () => {
    const tag = addTag(base(), "Makanan Berat").registry.find((entry) => entry.key === "makanan_berat");
    const groups = normalizeGroups([{
      key: "pilihan",
      label: "Pilihan Utama",
      options: [{ key: "extra", label: "Extra Shot", subOptions: [{ key: "no_sugar", label: "Tanpa Gula" }] }],
    }]);

    expect(tag.label).toBe("Makanan Berat");
    expect(groups[0]).toMatchObject({
      label: "Pilihan Utama",
      options: [{ label: "Extra Shot", subOptions: [{ label: "Tanpa Gula" }] }],
    });
  });

  it("rename keeps the key and only changes the label", () => {
    const cfg = base();
    const renamed = renameTag(cfg, "minuman", "Minuman Dingin");
    const tag = renamed.registry.find((t) => t.key === "minuman");
    expect(tag.label).toBe("Minuman Dingin");
    expect(renamed.registry.find((t) => t.key === "makanan").label).toBe("Makanan");
  });

  it("accepts a tag label when renaming or deleting", () => {
    const cfg = addTag(base(), "Snack");
    const renamed = renameTag(cfg, "Snack", "Camilan");
    expect(renamed.registry.find((tag) => tag.key === "snack").label).toBe("Camilan");
    expect(deleteTag(renamed, "Camilan").registry.map((tag) => tag.key)).not.toContain("snack");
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

  it("resolves labels and stores recognized tags as keys", () => {
    const config = normalizeConfig({
      registry: [{ key: "cold_drinks_v2", label: "Minuman Dingin" }, { key: "lainnya", label: "Lainnya" }],
    });
    expect(resolveTagReference("  minuman dingin ", config)).toMatchObject({ key: "cold_drinks_v2", label: "Minuman Dingin" });
    expect(resolveCategoryTag({ tags: ["Minuman Dingin"] }, config).key).toBe("cold_drinks_v2");
    expect(normalizeCategoryTagAssignments([
      { key: "a", tags: ["Minuman Dingin"] },
      { key: "b", tags: ["deleted-tag"] },
      { key: "c", tags: ["drinks"] },
    ], config)).toEqual([
      { key: "a", tags: ["cold_drinks_v2"] },
      { key: "b", tags: ["lainnya"] },
      { key: "c", tags: ["lainnya"] },
    ]);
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

  it("accepts a tag label for modifier lookup and canonicalizes legacy config", () => {
    const labeledConfig = normalizeConfig({
      registry: [{ key: "beverage_v2", label: "Minuman" }, { key: "lainnya", label: "Lainnya" }],
      modifiers: { Minuman: [{ key: "size", label: "Ukuran", options: [{ key: "m", label: "Medium" }] }] },
    });
    expect(modifierGroupsForTag(labeledConfig, "Minuman")).toHaveLength(1);
    expect(modifierGroupsForTag(labeledConfig, "beverage_v2")).toHaveLength(1);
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

  it("normalizes multi selection and snapshots all selected options in config order", () => {
    const config = normalizeConfig({
      modifiers: {
        minuman: [{
          key: "topping",
          label: "Topping",
          multi: true,
          options: [
            { key: "cream", label: "Cream", price: 2000, subOptions: [{ key: "extra", label: "Extra", price: 500 }] },
            { key: "jelly", label: "Jelly", price: 1000, subOptions: [{ key: "extra", label: "Extra", price: 300 }] },
          ],
        }],
      },
    });
    expect(config.modifiers.minuman[0].multi).toBe(true);

    const snapshot = buildSnapshot({
      config,
      tag: { key: "minuman" },
      selection: {
        topping: ["jelly", "cream"],
        "topping.cream.sub": ["extra"],
        "topping.jelly.sub": ["extra"],
      },
    });
    expect(snapshot.totalAdjustment).toBe(3800);
    expect(snapshot.groups.map((group) => group.optionKey)).toEqual(["cream", "jelly"]);
    expect(snapshot.groups[0].subOptions.map((sub) => sub.key)).toEqual(["extra"]);
    expect(snapshot.groups[1].subOptions.map((sub) => sub.key)).toEqual(["extra"]);
  });

  it("normalizes recipe effects idempotently and freezes effects in snapshots", () => {
    const config = normalizeConfig({
      modifiers: {
        minuman: [{
          key: "suhu",
          label: "Suhu",
          options: [{
            key: "hot",
            label: "Hot",
            recipeEffects: [{ bahanId: "es", mode: "exclude" }, { bahanId: "bad", mode: "unknown", qty: 4 }],
            subOptions: [{ key: "extra", label: "Extra Shot", recipeEffects: [{ bahanId: "kopi", mode: "add", qty: 8 }] }],
          }],
        }],
      },
    });
    expect(normalizeConfig(config)).toEqual(config);
    const snapshot = buildSnapshot({
      config,
      tag: { key: "minuman" },
      selection: { suhu: "hot", "suhu.sub": ["extra"] },
    });
    expect(snapshot.groups[0]).toMatchObject({
      optionRecipeEffects: [{ bahanId: "es", mode: "exclude", qty: 0 }],
      subOptions: [{ key: "extra", recipeEffects: [{ bahanId: "kopi", mode: "add", qty: 8 }] }],
    });
    const changed = normalizeConfig({
      modifiers: {
        minuman: [{
          key: "suhu",
          label: "Suhu",
          options: [{
            key: "hot",
            label: "Hot",
            recipeEffects: [{ bahanId: "es", mode: "multiply", qty: 0.5 }],
            subOptions: [{ key: "extra", label: "Extra Shot", recipeEffects: [{ bahanId: "kopi", mode: "add", qty: 99 }] }],
          }],
        }],
      },
    });
    expect(visibleModifierGroups(changed, "minuman")[0].options[0].recipeEffects[0].qty).toBe(0.5);
    expect(snapshot.groups[0].optionRecipeEffects[0].mode).toBe("exclude");
    expect(snapshot.groups[0].subOptions[0].recipeEffects[0].qty).toBe(8);
  });

  it("accepts a tag label and saves its canonical key in the modifier snapshot", () => {
    const snapshot = buildSnapshot({
      config: cfg,
      tag: { label: "Minuman" },
      selection: { cupsize: "medium" },
    });
    expect(snapshot).toMatchObject({ tagKey: "minuman", tagLabel: "Minuman" });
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

  it("deselects an option and removes its sub-options", () => {
    expect(toggleModifierOption({ g: "hot", "g.sub": ["less_sugar"] }, "g", "hot")).toEqual({});
    expect(toggleModifierOption({ g: "hot", "g.sub": ["less_sugar"] }, "g", "cold"))
      .toEqual({ g: "cold" });
  });

  it("toggles multiple options independently and clears only a deselected option's sub-options", () => {
    const selection = { g: ["hot", "cold"], "g.hot.sub": ["less_sugar"], "g.cold.sub": ["extra_ice"] };
    expect(toggleModifierOption(selection, "g", "hot", true))
      .toEqual({ g: ["cold"], "g.cold.sub": ["extra_ice"] });
    expect(toggleModifierOption({ g: ["hot"] }, "g", "cold", true))
      .toEqual({ g: ["hot", "cold"] });
    expect(toggleModifierOption({ g: ["hot"] }, "g", "hot", true)).toEqual({});
  });

  it("keeps sub-option selections separate for each multi-selected option", () => {
    const first = toggleModifierSubOption({}, "g", "extra", "hot");
    const both = toggleModifierSubOption(first, "g", "extra", "cold");
    expect(both).toEqual({ "g.hot.sub": ["extra"], "g.cold.sub": ["extra"] });
  });

  it("toggles sub-options independently and removes an empty sub-selection", () => {
    expect(toggleModifierSubOption({ g: "hot", "g.sub": ["less_sugar"] }, "g", "less_sugar"))
      .toEqual({ g: "hot" });
    expect(toggleModifierSubOption({ g: "hot", "g.sub": ["less_sugar"] }, "g", "extra_ice"))
      .toEqual({ g: "hot", "g.sub": ["less_sugar", "extra_ice"] });
  });
});
