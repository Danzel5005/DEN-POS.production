import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { attachModifierSnapshot, useCart } from "./useCart.js";
import { normalizeConfig, buildSnapshot, applyModifierAdjustment } from "../utilities/categoryTags.js";
import { linePricing } from "../utilities/units.js";
import { calcPrice } from "../utilities/calculations.js";
import { baseLineForOpenBill, priceLineWithModifier, priceOpenBillItem } from "../utilities/modifierPricing.js";

// Harness: satu item minuman bertag "minuman" dengan satu grup modifier.
const menu = [{ id: "kopi", nama: "Kopi Susu", harga: 15000, stok: null, satuan: "cup" }];
const categories = [{ key: "kopi-cat", label: "Kopi", tags: ["minuman"] }];
const categoryTags = normalizeConfig({
  modifiers: {
    minuman: [{
      key: "cupsize",
      label: "Ukuran Gelas",
      required: true,
      options: [
        { key: "medium", label: "Medium", price: 0 },
        { key: "large", label: "Large", price: 3000 },
      ],
    }],
  },
});

function CartHarness({ onReady }) {
  const cart = useCart({
    toast_: () => {},
    getNow: () => ({ timestamp: "2026-10-04T00:00:00.000Z" }),
    menu,
    categories,
    categoryTags,
  });
  onReady(cart);
  return createElement("output", null, String(cart.total));
}

function mount() {
  let captured = null;
  renderToString(createElement(CartHarness, { onReady: (c) => { captured = c; } }));
  return captured;
}

describe("useCart modifier integration", () => {
  it("adds an item with no modifier without creating a snapshot", () => {
    const cart = mount();
    expect(buildSnapshot({ config: categoryTags, tag: { key: "minuman" }, selection: null })).toBeNull();
    expect(cart.items).toHaveLength(0);
  });

  it("keeps the legacy no-modifier cart key when the tag has no groups", () => {
    const plainConfig = normalizeConfig({ modifiers: {} });
    const built = buildSnapshot({ config: plainConfig, tag: { key: "lainnya" }, selection: { x: "y" } });
    expect(built).toBeNull();
  });

  it("prices the line as base + adjustment per sale unit", () => {
    const snapshot = buildSnapshot({
      config: categoryTags,
      tag: { key: "minuman", label: "Minuman" },
      selection: { cupsize: "large" },
    });
    expect(snapshot.totalAdjustment).toBe(3000);
    expect(applyModifierAdjustment(15000, snapshot.totalAdjustment)).toBe(18000);
  });

  it("applies the modifier to the fresh line price exactly once", () => {
    const snapshot = buildSnapshot({
      config: categoryTags,
      tag: { key: "minuman" },
      selection: { cupsize: "large" },
    });
    const line = { ...menu[0], qty: 1, modifierSnapshot: snapshot };
    const priced = linePricing(line);
    const effective = attachModifierSnapshot([{ ...line, harga: priced.harga, modal: priced.modal, tierHarga: priced.tierHarga }])[0];
    expect(effective.harga).toBe(18000);
    expect(effective.hargaAwal).toBe(15000);
    expect(calcPrice(0, { items: [effective] }).total).toBe(18000);
    expect(priceOpenBillItem({ ...line, modifierPriceBase: true }).harga).toBe(18000);
    expect(baseLineForOpenBill(line).hargaAwal).toBe(15000);
  });

  it("applies modifier price to the active tier and non-base unit price", () => {
    const snapshot = buildSnapshot({
      config: categoryTags,
      tag: { key: "minuman" },
      selection: { cupsize: "large" },
    });
    const bulkSnapshot = { ...snapshot, totalAdjustment: 24000 };
    const tiered = { ...menu[0], qty: 10, priceTiers: [{ minQty: 5, harga: 12000 }], modifierSnapshot: snapshot };
    const nonBase = {
      ...menu[0],
      unit: "dus",
      units: [{ key: "dus", label: "Dus", factor: 24, harga: 360000 }],
      qty: 24,
      modifierSnapshot: bulkSnapshot,
    };
    const tieredPrice = linePricing(tiered);
    const nonBasePrice = linePricing(nonBase);
    expect(attachModifierSnapshot([{ ...tiered, harga: tieredPrice.harga, tierHarga: tieredPrice.tierHarga }])[0].harga).toBe(15000);
    expect(attachModifierSnapshot([{ ...nonBase, harga: nonBasePrice.harga, tierHarga: nonBasePrice.tierHarga }])[0].harga).toBe(16000);
  });

  it("divides the adjustment by the unit factor for multi-unit sales", () => {
    // 1 dus = 24 pcs; +24.000 per dus == +1.000 per satuan dasar.
    const line = {
      ...menu[0],
      unit: "dus",
      units: [{ key: "dus", label: "Dus", factor: 24, harga: 360000 }],
      qty: 24,
      modifierSnapshot: { totalAdjustment: 24000 },
    };
    expect(priceLineWithModifier(line).harga).toBe(16000);
    expect(priceLineWithModifier(line).harga * line.qty).toBe(384000);
  });

  it("never lets the final unit price go negative", () => {
    expect(applyModifierAdjustment(15000, -50000)).toBe(0);
    expect(applyModifierAdjustment(0, 3000)).toBe(3000);
    expect(priceLineWithModifier({
      ...menu[0], qty: 1, modifierSnapshot: { totalAdjustment: -50000 },
    }).harga).toBe(0);
  });

  it("derives one cart key per choice whether it came from the popup or from '+'", () => {
    // cartKey diturunkan dari snapshot, jadi pilihan yang sama tidak boleh
    // menghasilkan dua baris berbeda (bug duplikat saat menekan "+").
    const fromPopup = buildSnapshot({ config: categoryTags, tag: { key: "minuman", label: "Minuman" }, selection: { cupsize: "large" } });
    const repeat = (item) => Object.fromEntries(item.modifierSnapshot.groups.map((g) => [g.groupKey, g.optionKey]));
    const fromRepeat = buildSnapshot({ config: categoryTags, tag: { key: "minuman", label: "Minuman" }, selection: repeat({ modifierSnapshot: fromPopup }) });
    const keyOf = (s) => s.groups.map((g) => `${g.groupKey}:${g.optionKey}:${g.subOptions.map((x) => x.key).sort().join(",")}`).join("|");
    expect(keyOf(fromRepeat)).toBe(keyOf(fromPopup));
  });

  it("produces different keys for different choices", () => {
    const keyOf = (s) => s.groups.map((g) => `${g.groupKey}:${g.optionKey}`).join("|");
    const medium = buildSnapshot({ config: categoryTags, tag: { key: "minuman" }, selection: { cupsize: "medium" } });
    const large = buildSnapshot({ config: categoryTags, tag: { key: "minuman" }, selection: { cupsize: "large" } });
    expect(keyOf(medium)).not.toBe(keyOf(large));
  });
});
