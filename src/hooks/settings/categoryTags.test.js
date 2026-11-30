import { describe, expect, it } from "vitest";
import { migrateDrinksModifiers } from "./categoryTags.js";
import { normalizeConfig } from "../../utilities/categoryTags.js";

const drinksCat = { key: "kopi", label: "Kopi", tags: ["drinks"] };
const plainCat = { key: "nasi", label: "Nasi", tags: [] };

describe("migrateDrinksModifiers", () => {
  it("migrates the hardcoded drinks config for categories tagged drinks", () => {
    const cfg = migrateDrinksModifiers(undefined, [drinksCat]);
    const groups = cfg.modifiers.minuman;
    expect(groups.map((g) => g.key)).toEqual(["cupsize", "sugar", "temperature"]);
    // Ukuran Gelas + Gula punya pilihan; Panas/Dingin punya sub-opsi ice.
    const cupsize = groups.find((g) => g.key === "cupsize");
    expect(cupsize.options.map((o) => o.label)).toEqual(["Small", "Medium", "Large"]);
    const temperature = groups.find((g) => g.key === "temperature");
    const ice = temperature.options.find((o) => o.key === "ice");
    expect(ice.subOptions.map((s) => s.label)).toEqual(["Less Ice", "Normal Ice", "More Ice"]);
  });

  it("migrates every price as zero so receipts do not change", () => {
    const cfg = migrateDrinksModifiers(undefined, [drinksCat]);
    const prices = cfg.modifiers.minuman.flatMap((g) => [
      ...g.options.map((o) => o.price),
      ...g.options.flatMap((o) => o.subOptions.map((s) => s.price)),
    ]);
    expect(prices.every((p) => p === 0)).toBe(true);
  });

  it("gives no popup to categories without the drinks tag", () => {
    const cfg = migrateDrinksModifiers(undefined, [plainCat]);
    expect(cfg.modifiers.minuman).toBeUndefined();
  });

  it("is idempotent when run repeatedly", () => {
    const once = migrateDrinksModifiers(undefined, [drinksCat]);
    const twice = migrateDrinksModifiers(once, [drinksCat]);
    expect(twice).toEqual(once);
    expect(twice.modifiers.minuman).toHaveLength(once.modifiers.minuman.length);
  });

  it("never overwrites config the user already customised", () => {
    const custom = normalizeConfig({
      modifiers: { minuman: [{ key: "rasa", label: "Rasa", options: [{ key: "manis", label: "Manis", price: 500 }] }] },
    });
    const cfg = migrateDrinksModifiers(custom, [drinksCat]);
    expect(cfg.modifiers.minuman).toEqual(custom.modifiers.minuman);
  });

  it("leaves an existing registry untouched", () => {
    const custom = normalizeConfig({ registry: [{ key: "makanan", label: "Food" }, { key: "lainnya", label: "Other" }] });
    const cfg = migrateDrinksModifiers(custom, [drinksCat]);
    expect(cfg.registry.map((t) => t.key)).toEqual(["makanan", "lainnya"]);
    // Tanpa tag "minuman", tidak ada konfigurasi modifier yang ditanam.
    expect(cfg.modifiers.minuman).toBeUndefined();
  });

  it("ignores malformed category lists", () => {
    expect(() => migrateDrinksModifiers(undefined, null)).not.toThrow();
    expect(() => migrateDrinksModifiers(undefined, [null, {}, { tags: "drinks" }])).not.toThrow();
  });
});
