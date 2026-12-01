import { describe, expect, it } from "vitest";
import { mergeOpenBillItems } from "./openBills.js";
import { normalizeOpenBillItem, priceOpenBillItem } from "./modifierPricing.js";

describe("mergeOpenBillItems", () => {
  it("adds quantities for the same cart line and keeps different variants separate", () => {
    const merged = mergeOpenBillItems(
      [{ id: "coffee", cartKey: "coffee", nama: "Kopi", harga: 10, qty: 2 }],
      [
        { id: "coffee", cartKey: "coffee", nama: "Kopi", harga: 10, qty: 3 },
        { id: "coffee", cartKey: "coffee@large", unit: "large", nama: "Kopi", harga: 20, qty: 1 },
      ],
    );

    expect(merged).toHaveLength(2);
    expect(merged.find((item) => item.cartKey === "coffee").qty).toBe(5);
    expect(merged.find((item) => item.cartKey === "coffee@large").qty).toBe(1);
  });

  it("persists modifier base prices and reloads them without price drift", () => {
    const snapshot = { totalAdjustment: 3000, groups: [] };
    const original = {
      id: "coffee", cartKey: "coffee#hot", nama: "Kopi", harga: 15000, qty: 1,
      modifierSnapshot: snapshot,
    };
    const persisted = mergeOpenBillItems([], [original])[0];
    expect(persisted).toMatchObject({ harga: 15000, modifierPriceBase: true });
    expect(priceOpenBillItem(persisted).harga).toBe(18000);

    const loaded = normalizeOpenBillItem(persisted);
    const savedAgain = mergeOpenBillItems([loaded], [{ ...original, qty: 1 }])[0];
    expect(savedAgain).toMatchObject({ harga: 15000, qty: 2, modifierPriceBase: true });
    expect(priceOpenBillItem(savedAgain).harga * savedAgain.qty).toBe(36000);
  });

  it("normalizes pre-marker bills that stored the base line price", () => {
    const oldBillLine = {
      id: "coffee", harga: 15000, qty: 1,
      modifierSnapshot: { totalAdjustment: 3000, groups: [] },
    };
    expect(priceOpenBillItem(normalizeOpenBillItem(oldBillLine)).harga).toBe(18000);
  });
});
