// taxSettings.js — satu sumber baca/tulis tarif PB1 & service charge.
// settings.pb1 dan settings.service mengikuti kontrak { enabled, rate }.
// Field lama `pajak` / `service.value` tetap disinkronkan agar calcPrice,
// struk, dan laporan lama tidak berubah perilakunya.

function parseTaxRate(value) {
  if (value === "" || value === null || value === undefined) return 0;
  const n = Number(String(value).replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return n;
}

function normalizeTaxConfig(input, fallback) {
  const source = input && typeof input === "object" ? input : {};
  const rawRate = source.rate !== undefined ? source.rate : source.value;
  const rate = parseTaxRate(rawRate);
  return {
    enabled: source.enabled === true,
    rate: rate === null ? parseTaxRate(fallback) ?? 0 : rate,
  };
}

function getTaxSettings(settings = {}) {
  const s = settings && typeof settings === "object" ? settings : {};
  return {
    pb1: normalizeTaxConfig(s.pb1 || s.pajak, 0),
    service: normalizeTaxConfig(s.service, 0),
  };
}

// Patch siap pakai untuk savePricing. Menjaga field lama tetap sinkron.
function buildTaxPatch(kind, patch = {}) {
  const current = getTaxSettings(patch.settings || {})[kind === "pb1" ? "pb1" : "service"];
  const enabled = patch.enabled === undefined ? current.enabled : patch.enabled === true;
  const parsed = patch.rate === undefined ? current.rate : parseTaxRate(patch.rate);
  if (parsed === null) return null;
  if (kind === "pb1") {
    return { pb1: { enabled, rate: parsed }, pajak: { enabled, value: parsed } };
  }
  return { service: { enabled, rate: parsed, value: parsed } };
}

export { parseTaxRate, getTaxSettings, buildTaxPatch };
