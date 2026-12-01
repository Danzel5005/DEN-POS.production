import { linePricing } from "./units.js";

export function priceLineWithModifier(line = {}) {
  const pricing = linePricing(line);
  const adjustment = Number(line?.modifierSnapshot?.totalAdjustment) || 0;
  const factor = Number(pricing.unit.factor) || 1;
  const harga = line?.modifierSnapshot
    ? Math.max(0, pricing.harga * factor + adjustment) / factor
    : pricing.harga;
  const { modifierPriceBase, ...pricedLine } = line;
  return {
    ...pricedLine,
    ...(adjustment !== 0 ? { hargaAwal: pricing.harga } : {}),
    harga,
    modal: pricing.modal,
    tierHarga: pricing.tierHarga,
  };
}

export function baseLineForOpenBill(line = {}) {
  const pricing = linePricing(line);
  return {
    ...line,
    harga: pricing.harga,
    ...(line.modifierSnapshot && Number(line.modifierSnapshot.totalAdjustment) !== 0 ? { hargaAwal: pricing.harga } : {}),
    modal: pricing.modal,
    tierHarga: pricing.tierHarga,
    ...(line.modifierSnapshot ? { modifierPriceBase: true } : {}),
  };
}

export function normalizeOpenBillItem(line = {}) {
  if (!line.modifierSnapshot || line.modifierPriceBase === true) return line;
  return { ...baseLineForOpenBill(line), modifierPriceBase: true };
}

export function priceOpenBillItem(line = {}) {
  return priceLineWithModifier(line);
}
