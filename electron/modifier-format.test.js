import { describe, expect, it } from "vitest";
import { receiptBasePrice } from "./modifier-format.js";

describe("receiptBasePrice", () => {
  it("prefers the saved base price", () => {
    expect(receiptBasePrice({ harga: 18000, hargaAwal: 15000, modifierSnapshot: { totalAdjustment: 3000 } })).toBe(15000);
  });

  it("reconstructs the base price for legacy modifier lines without a unit", () => {
    expect(receiptBasePrice({ harga: 18000, modifierSnapshot: { totalAdjustment: 3000 } })).toBe(15000);
  });

  it("keeps the existing price without modifiers and for legacy unit lines", () => {
    expect(receiptBasePrice({ harga: 15000 })).toBe(15000);
    expect(receiptBasePrice({ harga: 18000, unit: "dus", modifierSnapshot: { totalAdjustment: 3000 } })).toBe(18000);
  });

  it("reverses negative adjustments without returning a negative base", () => {
    expect(receiptBasePrice({ harga: 4000, modifierSnapshot: { totalAdjustment: -1000 } })).toBe(5000);
    expect(receiptBasePrice({ harga: 1000, modifierSnapshot: { totalAdjustment: 3000 } })).toBe(0);
  });
});
