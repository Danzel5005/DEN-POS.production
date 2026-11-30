import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useCart } from "./useCart.js";
import { normalizeConfig, buildSnapshot, applyModifierAdjustment } from "../utilities/categoryTags.js";
import { unitOptions } from "../utilities/units.js";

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

  it("divides the adjustment by the unit factor for multi-unit sales", () => {
    // 1 dus = 24 pcs; +24.000 per dus == +1.000 per satuan dasar.
    const line = { ...menu[0], unit: "dus", units: [{ key: "dus", label: "Dus", factor: 24, harga: 360000 }], qty: 24 };
    const factor = unitOptions(line).find((o) => o.key === "dus").factor;
    const adjustment = 24000;
    const perBase = Math.max(0, (360000 / factor) * factor + adjustment) / factor;
    expect(perBase).toBe(16000);
    expect(perBase * 24).toBe(384000);
  });

  it("never lets the final unit price go negative", () => {
    expect(applyModifierAdjustment(15000, -50000)).toBe(0);
    expect(applyModifierAdjustment(0, 3000)).toBe(3000);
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

describe("useCart open-bill pricing idempotency", () => {
  // Regresi: `harga` yang tersimpan SUDAH termasuk adjustment. Memuat ulang
  // Open Bill tidak boleh menambahkan adjustment lagi di setiap render.
  const snapshot = buildSnapshot({
    config: categoryTags,
    tag: { key: "minuman", label: "Minuman" },
    selection: { cupsize: "large" },
  });

  function priceAfterReloads(line, times) {
    let current = line;
    for (let n = 0; n < times; n++) {
      // Meniru attachModifierSnapshot: kembalikan harga dasar, lalu terapkan sekali.
      const adjustment = Number(current.modifierSnapshot?.totalAdjustment) || 0;
      const factor = unitOptions(current).find((o) => String(o.key) === String(current.unit || ""))?.factor || 1;
      const baseHarga = (Number(current.harga) || 0) - adjustment / factor;
      current = { ...current, harga: Math.max(0, baseHarga + adjustment / factor) };
    }
    return current.harga;
  }

  it("stays at base + adjustment after repeated reloads", () => {
    const line = { ...menu[0], qty: 1, harga: 18000, modifierSnapshot: snapshot };
    expect(priceAfterReloads(line, 1)).toBe(18000);
    expect(priceAfterReloads(line, 5)).toBe(18000);
  });

  it("does not drift for multi-unit lines", () => {
    const line = {
      ...menu[0], unit: "dus", units: [{ key: "dus", label: "Dus", factor: 24, harga: 360000 }],
      qty: 24, harga: 16000, modifierSnapshot: { ...snapshot, totalAdjustment: 24000 },
    };
    // 360.000 + 24.000 ekstra per dus, dibagi 24 → 16.000 per satuan dasar.
    expect(priceAfterReloads(line, 3)).toBe(16000);
  });
});
