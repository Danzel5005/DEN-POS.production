import { useCallback } from "react";
import { api } from "../../utilities/utils.js";
import { getTaxSettings, parseTaxRate, buildTaxPatch } from "../../utilities/taxSettings.js";

// Factory for pricing (tax/service/discount patch) and low-stock handlers. NOT a hook.
export function createPricingHandlers({ settings, setSettings, toast_, onChange }) {
  // Low-stock alert threshold — the stock level at or below which an item is
  // flagged as "stok menipis". Clamped to 1–999 so the alert list stays useful.
  const setLowStockThreshold = useCallback(async (value) => {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n) || n < 1 || n > 999) {
      toast_("Batas stok menipis harus antara 1-999", "err");
      return;
    }
    const s = { ...settings, lowStockThreshold: n };
    await api.saveSettings(s);
    setSettings(s);
    toast_("Batas stok menipis disimpan", "ok");
  }, [settings, toast_]);

  const savePricing = useCallback(async (patch) => {
    const s = { ...settings, ...patch };
    await api.saveSettings(s);
    setSettings(s);
    onChange?.(s);
  }, [settings, onChange]);

  // saveTaxConfig — PB1 / service charge admin. Validasi rate 0–100 (boleh desimal).
  const saveTaxConfig = useCallback(async (kind, patch) => {
    if (kind !== "pb1" && kind !== "service") return false;
    const current = getTaxSettings(settings)[kind];
    const enabled = patch?.enabled === undefined ? current.enabled : patch.enabled === true;
    const rate = patch?.rate === undefined ? current.rate : parseTaxRate(patch.rate);
    if (rate === null) {
      toast_("Tarif harus angka 0–100", "err");
      return false;
    }
    const built = buildTaxPatch(kind, { enabled, rate, settings });
    const s = { ...settings, ...built };
    await api.saveSettings(s);
    setSettings(s);
    onChange?.(s);
    return true;
  }, [settings, toast_, onChange]);

  return { setLowStockThreshold, savePricing, saveTaxConfig };
}
