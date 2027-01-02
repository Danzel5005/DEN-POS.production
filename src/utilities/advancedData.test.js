import { describe, it, expect } from "vitest";

import { hppFromResep, hppForMenus, hppForItem, marginFromResep, bahanDeltasFromItems, bahanBakuUsage, bahanStockRows, modalInfo, effectiveModal } from "./resepHpp.js";
import { menuPerBahan, stokMenuResep } from "../../electron/bahan-logic.js";
import { normalizeConfig, buildSnapshot } from "./categoryTags.js";
import { applyBahanDelta } from "./bahanBaku.js";
import { calcPrice } from "./calculations.js";
import {
  DEFAULT_BAHAN_BAKU,
  normalizeBahan,
  lowStockBahan,
  totalNilaiBahan,
  applyBahanDelta,
} from "./bahanBaku.js";
import {
  DEFAULT_SUPPLIER,
  normalizeSupplier,
  findSupplier,
  supplierLabel,
} from "./supplier.js";
import {
  DEFAULT_LOYALTY_TIERS,
  normalizeLoyaltyTiers,
  tierForTotal,
  tierDiscount,
  loyalDiscountRules,
} from "./loyalty.js";
import {
  LOYALTY_TIER_BASIS,
  DEFAULT_LOYALTY_TIER_BASIS,
  normalizeLoyaltyTierBasis,
  normalizeAdvancedFeatures,
  setAdvancedFeature,
} from "../constants/advancedFeatures.js";

const bahan = [
  { id: "b1", nama: "Kopi", satuan: "gram", stok: 1000, minStok: 100, hargaSatuan: 0.5 },
  { id: "b2", nama: "Gula", satuan: "gram", stok: 500, minStok: 100, hargaSatuan: 0.2 },
  { id: "b3", nama: "Susu", satuan: "ml", stok: 200, minStok: 50, hargaSatuan: 1 },
];

describe("resepHpp.js", () => {
  it("computes HPP from recipe lines and unit prices", () => {
    const resep = [
      { bahanId: "b1", qty: 20 },
      { bahanId: "b2", qty: 10 },
    ];
    const { hpp, missing } = hppFromResep(resep, bahan);
    // 20*0.5 + 10*0.2 = 12 -> rounded
    expect(hpp).toBe(12);
    expect(missing).toEqual([]);
  });

  it("rounds HPP to nearest integer", () => {
    const resep = [{ bahanId: "b1", qty: 21 }]; // 10.5 -> 11
    expect(hppFromResep(resep, bahan).hpp).toBe(11);
  });

  it("reports missing bahan ids and skips them", () => {
    const resep = [
      { bahanId: "b1", qty: 10 },
      { bahanId: "ghost", qty: 5 },
    ];
    const { hpp, missing } = hppFromResep(resep, bahan);
    expect(hpp).toBe(5);
    expect(missing).toEqual(["ghost"]);
  });

  it("ignores invalid lines (empty id or non-positive qty)", () => {
    const resep = [
      { bahanId: "", qty: 5 },
      { bahanId: "b1", qty: 0 },
      { bahanId: "b1", qty: -3 },
      { bahanId: "b1", qty: 10 },
    ];
    expect(hppFromResep(resep, bahan).hpp).toBe(5);
  });

  it("returns zero for empty/null input", () => {
    expect(hppFromResep([], bahan).hpp).toBe(0);
    expect(hppFromResep(null, null).hpp).toBe(0);
  });

  it("hppForMenus maps each menu id", () => {
    const resepMap = {
      m1: [{ bahanId: "b1", qty: 10 }], // 5
      m2: [{ bahanId: "b2", qty: 50 }], // 10
    };
    const out = hppForMenus(resepMap, bahan);
    expect(out.m1.hpp).toBe(5);
    expect(out.m2.hpp).toBe(10);
  });

  it("marginFromResep computes profit and margin pct", () => {
    const resep = [{ bahanId: "b1", qty: 20 }]; // hpp 10
    const r = marginFromResep(25, resep, bahan);
    expect(r.hpp).toBe(10);
    expect(r.profit).toBe(15);
    expect(r.marginPct).toBe(0.6); // fraction 15/25
  });

  it("marginFromResep guards zero selling price", () => {
    const r = marginFromResep(0, [{ bahanId: "b1", qty: 20 }], bahan);
    expect(r.marginPct).toBe(0);
  });

  describe("effectiveModal", () => {
    const menuItem = { id: "m1", nama: "Kopi", modal: 4000 };
    const resepValid = { m1: [{ bahanId: "b1", qty: 20 }, { bahanId: "b2", qty: 10 }] }; // 10 + 2 = 12

    it("keeps manual modal when the feature is off", () => {
      expect(effectiveModal(menuItem, { enabled: false, resep: resepValid, bahanList: bahan })).toBe(4000);
      expect(modalInfo(menuItem, { enabled: false, resep: resepValid, bahanList: bahan }).fromResep).toBe(false);
    });

    it("derives modal from a valid recipe when the feature is on", () => {
      const info = modalInfo(menuItem, { enabled: true, resep: resepValid, bahanList: bahan });
      expect(info).toMatchObject({ modal: 12, fromResep: true, missing: [] });
    });

    it("falls back to manual modal when a bahan is missing", () => {
      const resep = { m1: [{ bahanId: "b1", qty: 20 }, { bahanId: "ghost", qty: 5 }] };
      const info = modalInfo(menuItem, { enabled: true, resep, bahanList: bahan });
      expect(info.modal).toBe(4000);
      expect(info.fromResep).toBe(false);
      expect(info.missing).toEqual(["ghost"]);
    });

    it("falls back to manual modal without a usable recipe", () => {
      expect(effectiveModal(menuItem, { enabled: true, resep: {}, bahanList: bahan })).toBe(4000);
      expect(effectiveModal(menuItem, { enabled: true, resep: { m1: [{ bahanId: "b1", qty: 0 }] }, bahanList: bahan })).toBe(4000);
      expect(effectiveModal({ id: "lain", nama: "Teh" }, { enabled: true, resep: resepValid, bahanList: bahan })).toBe(0);
    });

    it("counts recipe effects from the line snapshot", () => {
      const resep = { m1: [{ bahanId: "b1", qty: 20 }] }; // 10
      const line = { ...menuItem, modifierSnapshot: { groups: [{ optionRecipeEffects: [{ bahanId: "b1", mode: "add", qty: 20 }], subOptions: [] }] } };
      // 20 + 20 = 40 gram x 0.5 = 20
      expect(effectiveModal(line, { enabled: true, resep, bahanList: bahan })).toBe(20);
    });
  });

  describe("bahanDeltasFromItems", () => {
    const resepMap = {
      m1: [{ bahanId: "b1", qty: 20 }, { bahanId: "b2", qty: 10 }],
      m2: [{ bahanId: "b2", qty: 5 }],
    };

    it("converts sold menu qty into negative bahan deltas (default sign)", () => {
      const d = bahanDeltasFromItems([{ id: "m1", qty: 2 }], resepMap);
      expect(d).toEqual({ b1: -40, b2: -20 });
    });

    it("aggregates across multiple items and shared bahan", () => {
      const d = bahanDeltasFromItems(
        [{ id: "m1", qty: 1 }, { id: "m2", qty: 4 }],
        resepMap
      );
      // b1: -20 ; b2: -10 + (4*5=-20) = -30
      expect(d).toEqual({ b1: -20, b2: -30 });
    });

    it("restores stock with sign +1", () => {
      const d = bahanDeltasFromItems([{ id: "m1", qty: 2 }], resepMap, 1);
      expect(d).toEqual({ b1: 40, b2: 20 });
    });

    it("applies frozen modifier recipe effects for hot, multiply, and extra ingredients", () => {
      const recipe = { americano: [{ bahanId: "es", qty: 30 }, { bahanId: "kopi", qty: 18 }] };
      const hot = {
        id: "americano", qty: 2,
        modifierSnapshot: { groups: [{ optionRecipeEffects: [{ bahanId: "es", mode: "exclude", qty: 0 }], subOptions: [] }] },
      };
      const iced = { id: "americano", qty: 1, modifierSnapshot: { groups: [] } };
      const half = {
        id: "americano", qty: 2,
        modifierSnapshot: { groups: [{ optionRecipeEffects: [{ bahanId: "kopi", mode: "multiply", qty: 0.5 }], subOptions: [] }] },
      };
      const extraShot = {
        id: "americano", qty: 1,
        modifierSnapshot: { groups: [{ optionRecipeEffects: [], subOptions: [{ recipeEffects: [{ bahanId: "shot", mode: "add", qty: 8 }] }] }] },
      };
      expect(bahanDeltasFromItems([hot], recipe)).toEqual({ kopi: -36 });
      expect(bahanDeltasFromItems([iced], recipe)).toEqual({ es: -30, kopi: -18 });
      expect(bahanDeltasFromItems([half], recipe)).toEqual({ es: -60, kopi: -18 });
      expect(bahanDeltasFromItems([extraShot], recipe)).toEqual({ es: -30, kopi: -18, shot: -8 });
    });

    it("combines prices and recipe effects from multiple options in one modifier group", () => {
      const config = normalizeConfig({
        modifiers: {
          minuman: [{
            key: "topping",
            label: "Topping",
            multi: true,
            options: [
              {
                key: "cream",
                label: "Cream",
                price: 2000,
                recipeEffects: [{ bahanId: "susu", mode: "add", qty: 5 }],
                subOptions: [{ key: "extra", label: "Extra", price: 500, recipeEffects: [{ bahanId: "susu", mode: "add", qty: 2 }] }],
              },
              {
                key: "jelly",
                label: "Jelly",
                price: 1000,
                recipeEffects: [{ bahanId: "jelly", mode: "add", qty: 10 }],
                subOptions: [{ key: "extra", label: "Extra", price: 300, recipeEffects: [{ bahanId: "jelly", mode: "add", qty: 3 }] }],
              },
            ],
          }],
        },
      });
      const modifierSnapshot = buildSnapshot({
        config,
        tag: { key: "minuman" },
        selection: {
          topping: ["jelly", "cream"],
          "topping.cream.sub": ["extra"],
          "topping.jelly.sub": ["extra"],
        },
      });
      const item = { id: "americano", qty: 1, modifierSnapshot };

      expect(modifierSnapshot.totalAdjustment).toBe(3800);
      expect(bahanDeltasFromItems([item], { americano: [{ bahanId: "susu", qty: 20 }] }))
        .toEqual({ susu: -27, jelly: -13 });
    });

    it("restores exactly the same recipe usage on void and open-bill replacement", () => {
      const oldLine = {
        id: "m1", qty: 2,
        modifierSnapshot: { groups: [{ optionRecipeEffects: [{ bahanId: "b1", mode: "exclude" }], subOptions: [] }] },
      };
      const newLine = {
        id: "m1", qty: 2,
        modifierSnapshot: { groups: [{ optionRecipeEffects: [
          { bahanId: "b1", mode: "exclude" },
          { bahanId: "b2", mode: "multiply", qty: 0.5 },
        ], subOptions: [] }] },
      };
      const oldUsage = bahanDeltasFromItems([oldLine], resepMap);
      expect(bahanDeltasFromItems([oldLine], resepMap, 1)).toEqual({ b2: 20 });
      expect({
        ...bahanDeltasFromItems([oldLine], resepMap, 1),
        ...bahanDeltasFromItems([newLine], resepMap),
      }).toEqual({ b2: -10 });
      expect(oldUsage).toEqual({ b2: -20 });
    });

    it("uses the same modifier-adjusted ingredients for HPP", () => {
      const recipe = { americano: [{ bahanId: "es", qty: 30 }, { bahanId: "kopi", qty: 18 }] };
      const bahan = [
        { id: "es", hargaSatuan: 3 },
        { id: "kopi", hargaSatuan: 20 },
        { id: "shot", hargaSatuan: 50 },
      ];
      const hot = { id: "americano", modifierSnapshot: { groups: [
        { optionRecipeEffects: [{ bahanId: "es", mode: "exclude" }], subOptions: [] },
      ] } };
      const extraShot = { id: "americano", modifierSnapshot: { groups: [
        { optionRecipeEffects: [], subOptions: [{ recipeEffects: [{ bahanId: "shot", mode: "add", qty: 8 }] }] },
      ] } };
      expect(hppForItem(hot, recipe, bahan).hpp).toBe(360);
      expect(hppForItem(extraShot, recipe, bahan).hpp).toBe(850);
      expect(hppForItem(extraShot, recipe, bahan.filter((entry) => entry.id !== "shot")).missing).toEqual(["shot"]);
    });

    it("keeps legacy snapshots unchanged and tolerates deleted bahan ids", () => {
      expect(bahanDeltasFromItems([{ id: "m1", qty: 1, modifierSnapshot: { groups: [] } }], resepMap))
        .toEqual({ b1: -20, b2: -10 });
      expect(applyBahanDelta([{ id: "b1", stok: 5 }], { deleted: -10 })).toMatchObject({ changed: false });
    });

    it("resolves recipe effect conflicts in the documented order", () => {
      const item = {
        id: "m1", qty: 1,
        modifierSnapshot: { groups: [
          { optionRecipeEffects: [{ bahanId: "b1", mode: "multiply", qty: 0.5 }], subOptions: [] },
          { optionRecipeEffects: [{ bahanId: "b1", mode: "exclude" }, { bahanId: "b1", mode: "add", qty: 3 }], subOptions: [] },
        ] },
      };
      expect(bahanDeltasFromItems([item], resepMap)).toEqual({ b1: -3, b2: -10 });
    });

    it("prefers baseQty over qty", () => {
      const d = bahanDeltasFromItems([{ id: "m1", qty: 999, baseQty: 1 }], resepMap);
      expect(d).toEqual({ b1: -20, b2: -10 });
    });

    it("skips items without a recipe, zero qty, and unknown menus", () => {
      const d = bahanDeltasFromItems(
        [{ id: "nope", qty: 5 }, { id: "m1", qty: 0 }, { qty: 3 }],
        resepMap
      );
      expect(d).toEqual({});
    });

    it("guards null/invalid inputs", () => {
      expect(bahanDeltasFromItems(null, resepMap)).toEqual({});
      expect(bahanDeltasFromItems([{ id: "m1", qty: 1 }], null)).toEqual({});
    });
  });

  describe("bahanBakuUsage", () => {
    const resepMap = {
      m1: [{ bahanId: "b1", qty: 20 }, { bahanId: "b2", qty: 10 }],
      m2: [{ bahanId: "b2", qty: 5 }],
      m3: [{ bahanId: "b2", qty: 2 }, { bahanId: "b2", qty: 3 }],
    };
    const menu = [{ id: "m1", nama: "Kopi Susu" }, { id: "m2", nama: "Americano" }, { id: "m3", nama: "Latte" }];

    it("lists menus that use the bahan with per-portion qty", () => {
      const u = bahanBakuUsage("b2", resepMap, menu);
      expect(u).toEqual([
        { menuId: "m2", nama: "Americano", qty: 5 },
        { menuId: "m1", nama: "Kopi Susu", qty: 10 },
        { menuId: "m3", nama: "Latte", qty: 5 },
      ]);
    });

    it("returns empty when bahan is unused", () => {
      expect(bahanBakuUsage("nope", resepMap, menu)).toEqual([]);
    });

    it("falls back to placeholder name for unknown menu", () => {
      const u = bahanBakuUsage("b1", { mx: [{ bahanId: "b1", qty: 3 }] }, menu);
      expect(u).toEqual([{ menuId: "mx", nama: "Menu mx", qty: 3 }]);
    });

    it("guards empty bahanId / invalid inputs", () => {
      expect(bahanBakuUsage("", resepMap, menu)).toEqual([]);
      expect(bahanBakuUsage("b1", null, null)).toEqual([]);
    });
  });

  describe("bahanStockRows", () => {
    it("memakai pemakaian tersimpan, bukan resep yang sudah berubah", () => {
      const trxs = [{ items: [{ id: "m1", nama: "Kopi", qty: 1, bahanTerpakai: { b1: 7 } }, { id: "m1", nama: "Kopi", qty: 1, bahanTerpakai: {} }] }];
      const rows = bahanStockRows({ resep: { m1: [{ bahanId: "b1", qty: 3 }] }, bahanBaku: [{ id: "b1", nama: "Gula" }], menu: [{ id: "m1", nama: "Kopi" }], trxs });
      expect(rows[0].qty).toBe(7);
    });
    const bahanBaku = [
      { id: "b1", nama: "Biji Kopi", satuan: "g", stok: 500, minStok: 100, hargaSatuan: 2 },
      { id: "b2", nama: "Susu", satuan: "ml", stok: 0, minStok: 0, hargaSatuan: 5 },
      { id: "b3", nama: "Gula", satuan: "g", stok: 900, minStok: 0, hargaSatuan: 1 },
    ];
    const menu = [{ id: "m1", nama: "Kopi Susu" }];

    it("uses menu LABELS and skips recipes of deleted menus", () => {
      const resep = {
        m1: [{ bahanId: "b1", qty: 10 }],
        // Menu ini sudah dihapus: dulu id-nya bocor sebagai "Menu c_1794066113243_27".
        c_1794066113243_27: [{ bahanId: "b1", qty: 4 }, { bahanId: "b3", qty: 2 }],
      };
      const rows = bahanStockRows({ resep, bahanBaku, menu, trxs: [] });
      expect(rows.map((r) => r.nama)).toEqual(["Biji Kopi"]); // b3 hanya dipakai menu terhapus
      expect(rows[0].dipakai).toEqual(["Kopi Susu"]);
      expect(JSON.stringify(rows)).not.toContain("c_1794066113243_27");
    });

    it("counts consumed qty from transactions and splits free qty", () => {
      const resep = { m1: [{ bahanId: "b1", qty: 10 }, { bahanId: "b2", qty: 5 }] };
      const trxs = [
        {
          id: "T1", subtotal: 20000, total: 20000, discount: 0,
          items: [{ id: "m1", nama: "Kopi Susu", qty: 2, harga: 10000 }],
        },
        {
          // Diskon 100% → qty gratis, tidak dihitung sebagai qty terjual.
          id: "T2", subtotal: 20000, total: 0, discount: 20000,
          items: [{ id: "m1", nama: "Kopi Susu", qty: 1, harga: 20000 }],
        },
      ];
      const rows = bahanStockRows({ resep, bahanBaku, menu, trxs });
      const kopi = rows.find((r) => r.nama === "Biji Kopi");
      expect(kopi.qty).toBe(30); // 2 porsi + 1 porsi gratis, 10 g per porsi
      expect(kopi.qtyGratis).toBe(10);
      expect(kopi.dipakai).toEqual(["Kopi Susu"]);
    });

    it("guards empty inputs", () => {
      expect(bahanStockRows()).toEqual([]);
      expect(bahanStockRows({ resep: null, bahanBaku: null, menu: null, trxs: null })).toEqual([]);
    });
  });
});

describe("bahan-logic.js: resep, bahan dilewati, stok otomatis", () => {
  const resep = { m1: [{ bahanId: "telor", qty: 1 }, { bahanId: "beras", qty: 0.1 }], kosong: [] };
  const bahan = [{ id: "telor", nama: "Telor", stok: 5, hargaSatuan: 2000 }, { id: "beras", nama: "Beras", stok: 0.3, hargaSatuan: 10000 }];

  it("stokMenuResep: porsi dari bahan paling sedikit, tahan noise pecahan", () => {
    expect(stokMenuResep(resep, bahan)).toEqual({ m1: { stok: 3, kurang: [] } });
    expect(stokMenuResep(resep, [{ ...bahan[0], stok: -2 }])).toEqual({ m1: { stok: 0, kurang: ["Telor", "bahan terhapus"] } });
  });

  it("menuPerBahan: qty 0 dan menu terhapus dilewati, bahan ganda dihitung sekali", () => {
    const peta = {
      m2: [{ bahanId: "telor", qty: 1 }, { bahanId: "telor", qty: 2 }, { bahanId: "beras", qty: 0 }],
      m1: [{ bahanId: "telor", qty: 1 }, { bahanId: "beras", qty: 1 }],
      hapus: [{ bahanId: "beras", qty: 1 }],
    };
    expect(menuPerBahan(peta, ["m1", "m2"])).toEqual({ telor: ["m1", "m2"], beras: ["m1"] });
    expect(menuPerBahan(null, ["m1"])).toEqual({});
  });

  it("bahan yang dilewati tidak dihitung di stok maupun HPP", () => {
    const item = { id: "m1", qty: 2, tanpaBahan: ["telor"] };
    expect(bahanDeltasFromItems([item], resep, -1)).toEqual({ beras: -0.2 });
    expect(hppForItem(item, resep, bahan).hpp).toBe(1000);
    expect(hppForItem({ id: "m1" }, resep, bahan).hpp).toBe(3000);
  });

  it("Resep & Bahan Baku satu fitur: nyala dan mati bersama", () => {
    expect(normalizeAdvancedFeatures({ enabled: true, resepHpp: true })).toMatchObject({ resepHpp: true, bahanBaku: true });
    expect(normalizeAdvancedFeatures({ enabled: true, bahanBaku: true })).toMatchObject({ resepHpp: true, bahanBaku: true });
    expect(setAdvancedFeature({ resepHpp: true, bahanBaku: true }, "resepHpp", false)).toEqual({ resepHpp: false, bahanBaku: false });
    expect(setAdvancedFeature({ resepHpp: false, bahanBaku: false }, "loyalty", true)).toEqual({ resepHpp: false, bahanBaku: false, loyalty: true });
  });
});

describe("bahanBaku.js", () => {
  it("normalizes entries with defaults", () => {
    const b = normalizeBahan({ id: "x", nama: "  Tepung  ", stok: "3" });
    expect(b.nama).toBe("Tepung");
    expect(b.stok).toBe(3);
    expect(b.minStok).toBe(0);
    expect(b.hargaSatuan).toBe(0);
    expect(b.supplierId).toBe("");
  });

  it("DEFAULT_BAHAN_BAKU is empty array", () => {
    expect(DEFAULT_BAHAN_BAKU).toEqual([]);
  });

  it("lowStockBahan flags items at/below minStok with a name", () => {
    const list = [
      { id: "1", nama: "A", stok: 5, minStok: 10 }, // low
      { id: "2", nama: "B", stok: 10, minStok: 10 }, // equal -> low
      { id: "3", nama: "C", stok: 20, minStok: 10 }, // ok
      { id: "4", nama: "", stok: 0, minStok: 5 }, // no name -> skip
      { id: "5", nama: "D", stok: 0, minStok: 0 }, // minStok 0 -> skip
    ];
    const low = lowStockBahan(list).map((b) => b.id);
    expect(low).toEqual(["1", "2"]);
  });

  it("totalNilaiBahan sums stok * hargaSatuan", () => {
    const v = totalNilaiBahan([
      { stok: 10, hargaSatuan: 2 },
      { stok: 5, hargaSatuan: 3 },
    ]);
    expect(v).toBe(35);
  });

  describe("applyBahanDelta", () => {
    const list = [
      { id: "b1", nama: "Kopi", stok: 100 },
      { id: "b2", nama: "Gula", stok: 5 },
    ];

    it("applies negative and positive deltas", () => {
      const { list: out, changed } = applyBahanDelta(list, { b1: -30, b2: 10 });
      expect(changed).toBe(true);
      expect(out.find((b) => b.id === "b1").stok).toBe(70);
      expect(out.find((b) => b.id === "b2").stok).toBe(15);
    });

    it("stok boleh minus, lalu tertutup restock", () => {
      const { list: out } = applyBahanDelta(list, { b2: -50 });
      expect(out.find((b) => b.id === "b2").stok).toBe(-45);
      expect(applyBahanDelta(out, { b2: 50 }).list.find((b) => b.id === "b2").stok).toBe(5);
    });

    it("reports changed=false when nothing actually changes", () => {
      const { changed } = applyBahanDelta(list, { b1: 0 });
      expect(changed).toBe(false);
      const { changed: c2 } = applyBahanDelta(list, { ghost: -5 });
      expect(c2).toBe(false);
    });

    it("does not mutate the original list", () => {
      applyBahanDelta(list, { b1: -10 });
      expect(list.find((b) => b.id === "b1").stok).toBe(100);
    });
  });
});

describe("supplier.js", () => {
  it("normalizes supplier fields", () => {
    const s = normalizeSupplier({ id: "s1", nama: "  PT Kopi ", telepon: 812 });
    expect(s.nama).toBe("PT Kopi");
    expect(s.telepon).toBe("812");
    expect(s.kontak).toBe("");
  });

  it("findSupplier locates by id, returns null when missing", () => {
    const list = [{ id: "s1", nama: "A" }];
    expect(findSupplier(list, "s1").nama).toBe("A");
    expect(findSupplier(list, "zzz")).toBeNull();
    expect(findSupplier(list, "")).toBeNull();
  });

  it("supplierLabel returns name or dash", () => {
    const list = [{ id: "s1", nama: "A" }];
    expect(supplierLabel(list, "s1")).toBe("A");
    expect(supplierLabel(list, "zzz")).toBe("-");
  });

  it("DEFAULT_SUPPLIER is empty array", () => {
    expect(DEFAULT_SUPPLIER).toEqual([]);
  });
});

describe("loyalty.js", () => {
  it("provides four default tiers sorted ascending", () => {
    expect(DEFAULT_LOYALTY_TIERS.map((t) => t.key)).toEqual([
      "bronze",
      "silver",
      "gold",
      "platinum",
    ]);
  });

  it("normalizeLoyaltyTiers falls back to defaults for empty/invalid", () => {
    expect(normalizeLoyaltyTiers([])).toEqual(DEFAULT_LOYALTY_TIERS);
    expect(normalizeLoyaltyTiers(null)).toEqual(DEFAULT_LOYALTY_TIERS);
  });

  it("normalizeLoyaltyTiers coerces and sorts custom tiers", () => {
    const out = normalizeLoyaltyTiers([
      { label: "Gold", min: "2000", discountPct: "5" },
      { label: "Silver", min: "500", discountPct: "2" },
    ]);
    expect(out.map((t) => t.min)).toEqual([500, 2000]);
    expect(out[0].key).toBe("silver");
    expect(out[1].discountPct).toBe(5);
  });

  it("tierForTotal picks highest tier whose min <= total", () => {
    expect(tierForTotal(0).key).toBe("bronze");
    expect(tierForTotal(499999).key).toBe("bronze");
    expect(tierForTotal(500000).key).toBe("silver");
    expect(tierForTotal(3000000).key).toBe("gold");
    expect(tierForTotal(9999999).key).toBe("platinum");
  });

  it("tierDiscount returns tier, pct, and rounded amount", () => {
    const d = tierDiscount(1000000); // silver 2%
    expect(d.tier.key).toBe("silver");
    expect(d.pct).toBe(2);
    expect(d.amount).toBe(20000);
  });

  it("tierDiscount handles zero total", () => {
    const d = tierDiscount(0);
    expect(d.amount).toBe(0);
  });

  it("loyalDiscountRules empty when tier discount 0 (Bronze)", () => {
    expect(loyalDiscountRules(0)).toEqual([]);
    expect(loyalDiscountRules(100000)).toEqual([]); // masih Bronze, 0%
  });

  it("loyalDiscountRules makes a global percentage rule from the tier", () => {
    const rules = loyalDiscountRules(1000000); // Silver 2%
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({
      id: "loyalty_silver",
      enabled: true,
      type: "percentage",
      value: 2,
      scope: "global",
      minQty: 1,
      perChunk: false,
    });
  });

  it("loyalDiscountRules composes with calcPrice", () => {
    const subtotal = 1000000; // Silver 2%
    const rules = loyalDiscountRules(subtotal);
    const res = calcPrice(subtotal, { discounts: rules, items: [{ id: "x", kategori: "kopi", harga: subtotal, qty: 1 }] });
    expect(res.discount).toBe(20000);
    expect(res.total).toBe(980000);
  });
});

describe("loyalty tier basis", () => {
  const tierTotal = (basis, subtotal, customerTotals, customerId) =>
    basis === LOYALTY_TIER_BASIS.LIFETIME
      ? (customerTotals[customerId] || 0)
      : subtotal;

  it("normalizeLoyaltyTierBasis returns lifetime only for exact 'lifetime'", () => {
    expect(normalizeLoyaltyTierBasis("lifetime")).toBe(LOYALTY_TIER_BASIS.LIFETIME);
    expect(normalizeLoyaltyTierBasis("transaction")).toBe(LOYALTY_TIER_BASIS.TRANSACTION);
    expect(normalizeLoyaltyTierBasis(undefined)).toBe(DEFAULT_LOYALTY_TIER_BASIS);
    expect(normalizeLoyaltyTierBasis("garbage")).toBe(LOYALTY_TIER_BASIS.TRANSACTION);
    expect(DEFAULT_LOYALTY_TIER_BASIS).toBe(LOYALTY_TIER_BASIS.TRANSACTION);
  });

  it("transaction basis ignores lifetime totals (small cart stays Bronze)", () => {
    const totals = { c1: 3000000 }; // lifetime gold
    const base = tierTotal(LOYALTY_TIER_BASIS.TRANSACTION, 100000, totals, "c1");
    expect(base).toBe(100000);
    expect(loyalDiscountRules(base)).toEqual([]); // Bronze, no discount
  });

  it("lifetime basis lifts a small cart to the customer's cumulative tier", () => {
    const totals = { c1: 3000000 }; // gold 5%
    const base = tierTotal(LOYALTY_TIER_BASIS.LIFETIME, 100000, totals, "c1");
    expect(base).toBe(3000000);
    const rules = loyalDiscountRules(base);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ id: "loyalty_gold", value: 5, scope: "global" });
  });

  it("lifetime basis defaults to 0 (no discount) for unknown customer", () => {
    const base = tierTotal(LOYALTY_TIER_BASIS.LIFETIME, 100000, {}, "ghost");
    expect(base).toBe(0);
    expect(loyalDiscountRules(base)).toEqual([]);
  });
});
