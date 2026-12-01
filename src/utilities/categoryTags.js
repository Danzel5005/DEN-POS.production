// categoryTags.js — pure logic for category tags + modifier configuration.
//
// MURNI: tidak mengimpor React, hook, atau api. Bisa dites langsung.
//
// Bentuk data (disimpan di settings.categoryTags):
//   {
//     registry:  [{ key, label, locked? }]        // urutan = urutan laporan
//     modifiers: { [tagKey]: [{ key, label, required, multi, options: [
//                    { key, label, price, subOptions: [{ key, label, price }] }
//                 ] }] }
//   }
//
// Aturan:
//   - Satu kategori maksimal satu tag (field `tags` di kategori, tetap array
//     string agar kompatibel dengan data lama).
//   - Tag "lainnya" adalah fallback permanen, tidak bisa dihapus.
//   - Rename hanya mengubah label; key stabil supaya transaksi lama tetap valid.

const FALLBACK_TAG_KEY = "lainnya";
const FALLBACK_TAG_LABEL = "Lainnya";

const normalizeLabel = (value = "") => String(value).trim();
const slug = (value = "") => normalizeLabel(value).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

const DEFAULT_REGISTRY = () => [
  { key: "makanan", label: "Makanan" },
  { key: "minuman", label: "Minuman" },
  { key: FALLBACK_TAG_KEY, label: FALLBACK_TAG_LABEL, locked: true },
];

const emptyConfig = () => ({ registry: DEFAULT_REGISTRY(), modifiers: {} });

function findTagReference(value, registry) {
  const raw = normalizeLabel(value);
  if (!raw) return null;
  const key = slug(raw);
  return registry.find((tag) => tag.key === key)
    || registry.find((tag) => tag.label.toLowerCase() === raw.toLowerCase())
    || null;
}

// normalizeConfig — dipakai loadInitial. Toleran terhadap data lama/rusak dan
// idempotent: menjalankannya dua kali menghasilkan nilai yang sama.
function normalizeConfig(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  // Registry yang belum pernah ada (undefined / bukan array) di-seed default.
  // Registry kosong yang SENGAJA dikosongkan user (array kosong) hanya
  // mendapat fallback Lainnya — seed tidak dipaksa balik.
  const rawRegistry = Array.isArray(source.registry) ? source.registry : null;
  const registry = [];
  const seen = new Set();

  (rawRegistry || DEFAULT_REGISTRY()).forEach((entry) => {
    if (!entry || typeof entry !== "object") return;
    const key = slug(entry.key) || slug(entry.label);
    if (!key || key === FALLBACK_TAG_KEY || seen.has(key)) return;
    seen.add(key);
    registry.push({ key, label: normalizeLabel(entry.label) || key });
  });

  const fallbackEntry = (rawRegistry || []).find((entry) => entry && slug(entry.key) === FALLBACK_TAG_KEY);
  registry.push({
    key: FALLBACK_TAG_KEY,
    label: normalizeLabel(fallbackEntry?.label) || FALLBACK_TAG_LABEL,
    locked: true,
  });

  const modifiers = {};
  const sourceModifiers = source.modifiers && typeof source.modifiers === "object" ? source.modifiers : {};
  Object.keys(sourceModifiers).forEach((tagKey) => {
    const groups = normalizeGroups(sourceModifiers[tagKey]);
    const canonicalKey = findTagReference(tagKey, registry)?.key || slug(tagKey);
    if (groups.length) modifiers[canonicalKey] = groups;
  });

  return { registry, modifiers };
}

function resolveTagReference(value, config) {
  const current = config ? normalizeConfig(config) : emptyConfig();
  return findTagReference(value, current.registry);
}

function normalizeCategoryTagAssignments(categories, config) {
  const current = config ? normalizeConfig(config) : emptyConfig();
  const legacyDrinkTag = findTagReference("minuman", current.registry);
  if (!Array.isArray(categories)) return [];
  return categories.map((category) => {
    if (!category || typeof category !== "object") return category;
    const values = Array.isArray(category.tags)
      ? category.tags
      : (category.tags == null || category.tags === "" ? [] : [category.tags]);
    if (!values.length) return category;
    const tags = [...new Set(values.map((value) => {
      const found = findTagReference(value, current.registry);
      if (found) return found.key;
      // Old fixed "drinks" tags map to the replacement Minuman tag.
      if (slug(value) === "drinks" && legacyDrinkTag) return legacyDrinkTag.key;
      return FALLBACK_TAG_KEY;
    }))];
    if (Array.isArray(category.tags) && tags.length === category.tags.length
      && tags.every((tag, index) => String(category.tags[index]) === tag)) return category;
    return { ...category, tags };
  });
}

function normalizeGroups(groups) {
  if (!Array.isArray(groups)) return [];
  const usedGroupKeys = new Set();
  return groups
    .filter((group) => group && typeof group === "object")
    .map((group, groupIndex) => {
      let key = slug(group.key) || slug(group.label) || `g${groupIndex + 1}`;
      while (usedGroupKeys.has(key)) key = `${key}_${groupIndex + 1}`;
      usedGroupKeys.add(key);
      const options = normalizeOptions(group.options);
      if (!options.length) return null;
      return {
        key,
        label: normalizeLabel(group.label) || key,
        required: group.required !== false,
        multi: group.multi === true,
        options,
      };
    })
    .filter(Boolean);
}

function normalizeOptions(options) {
  if (!Array.isArray(options)) return [];
  const used = new Set();
  return options
    .filter((option) => option && typeof option === "object")
    .map((option, index) => {
      let key = slug(option.key) || slug(option.label) || `o${index + 1}`;
      while (used.has(key)) key = `${key}_${index + 1}`;
      used.add(key);
      const subOptions = normalizeSubOptions(option.subOptions);
      const recipeEffects = normalizeRecipeEffects(option.recipeEffects);
      return {
        key,
        label: normalizeLabel(option.label) || key,
        price: Number.isFinite(Number(option.price)) ? Number(option.price) : 0,
        ...(recipeEffects.length ? { recipeEffects } : {}),
        subOptions,
      };
    })
    .filter((option) => !!option.label);
}

function normalizeSubOptions(subOptions) {
  if (!Array.isArray(subOptions)) return [];
  const used = new Set();
  return subOptions
    .filter((sub) => sub && typeof sub === "object")
    .map((sub, index) => {
      let key = slug(sub.key) || slug(sub.label) || `s${index + 1}`;
      while (used.has(key)) key = `${key}_${index + 1}`;
      used.add(key);
      const recipeEffects = normalizeRecipeEffects(sub.recipeEffects);
      return {
        key,
        label: normalizeLabel(sub.label) || key,
        price: Number.isFinite(Number(sub.price)) ? Number(sub.price) : 0,
        ...(recipeEffects.length ? { recipeEffects } : {}),
      };
    })
    .filter((sub) => !!sub.label);
}

function normalizeRecipeEffects(effects) {
  if (!Array.isArray(effects)) return [];
  return effects.flatMap((effect) => {
    if (!effect || typeof effect !== "object") return [];
    const bahanId = String(effect.bahanId || "").trim();
    const mode = effect.mode;
    if (!bahanId || !["exclude", "add", "multiply"].includes(mode)) return [];
    if (mode === "exclude") return [{ bahanId, mode, qty: 0 }];
    const qty = Number(effect.qty);
    if (!Number.isFinite(qty) || qty < 0) return [];
    return [{ bahanId, mode, qty }];
  });
}

// ── Registry CRUD ────────────────────────────────────────────────────────

function addTag(config, label) {
  const cleaned = normalizeLabel(label);
  if (!cleaned) throw new Error("Nama tag wajib diisi");
  const current = normalizeConfig(config);
  if (current.registry.some((tag) => tag.label.toLowerCase() === cleaned.toLowerCase())) {
    throw new Error("Tag sudah ada");
  }
  let key = slug(cleaned) || `tag_${Date.now()}`;
  const keys = new Set(current.registry.map((tag) => tag.key));
  let suffix = 2;
  const base = key;
  while (keys.has(key)) key = `${base}_${suffix++}`;
  // Insert before the locked fallback so "Lainnya" always stays last.
  const registry = [...current.registry];
  const fallbackIndex = registry.findIndex((tag) => tag.locked);
  registry.splice(fallbackIndex < 0 ? registry.length : fallbackIndex, 0, { key, label: cleaned });
  return { ...current, registry };
}

// Rename only the label — the key is stable so historical references survive.
function renameTag(config, tagKey, nextLabel) {
  const cleaned = normalizeLabel(nextLabel);
  if (!cleaned) throw new Error("Nama tag wajib diisi");
  const current = normalizeConfig(config);
  const target = findTagReference(tagKey, current.registry);
  if (!target) throw new Error("Tag tidak ditemukan");
  if (current.registry.some((tag) => tag.key !== target.key && tag.label.toLowerCase() === cleaned.toLowerCase())) {
    throw new Error("Tag sudah ada");
  }
  return {
    ...current,
    registry: current.registry.map((tag) => (tag.key === target.key ? { ...tag, label: cleaned } : tag)),
  };
}

function canDeleteTag(config, tagKey) {
  const current = normalizeConfig(config);
  const tag = findTagReference(tagKey, current.registry);
  if (!tag) return false;
  return !tag.locked && tag.key !== FALLBACK_TAG_KEY;
}

// Deleting a tag drops its modifier config and reports which categories must
// be re-pointed to the fallback. Never touches categories or transactions here.
function deleteTag(config, tagKey) {
  if (!canDeleteTag(config, tagKey)) throw new Error("Tag ini tidak bisa dihapus");
  const current = normalizeConfig(config);
  const target = findTagReference(tagKey, current.registry);
  const modifiers = { ...current.modifiers };
  delete modifiers[target.key];
  return {
    ...current,
    registry: current.registry.filter((tag) => tag.key !== target.key),
    modifiers,
  };
}

// Tag yang dipakai kategori. Kategori tanpa tag valid / tag yatim → Lainnya.
function resolveCategoryTag(category, config) {
  const current = config ? normalizeConfig(config) : emptyConfig();
  const raw = Array.isArray(category?.tags) ? category.tags[0] : category?.tags;
  const found = findTagReference(raw, current.registry);
  if (found) return found;
  return current.registry.find((tag) => tag.key === FALLBACK_TAG_KEY) || { key: FALLBACK_TAG_KEY, label: FALLBACK_TAG_LABEL };
}

// ── Modifier config ──────────────────────────────────────────────────────

function modifierGroupsForTag(config, tagKey) {
  const current = normalizeConfig(config);
  const key = findTagReference(tagKey, current.registry)?.key;
  return key ? current.modifiers[key] || [] : [];
}

// Grup tanpa pilihan tidak pernah ditampilkan (aturan default di spec).
function visibleModifierGroups(config, tagKey) {
  return modifierGroupsForTag(config, tagKey).filter((group) => group.options.length > 0);
}

// ── Selection → snapshot ─────────────────────────────────────────────────

// canonicalSelection — kunci stabil untuk cartKey. Object key diurutkan supaya
// pilihan yang sama selalu menghasilkan string yang sama (JSON.stringify
// bergantung urutan insert — itu bug duplikat baris kalau dibiarkan).
function canonicalSelection(selection) {
  if (!selection || typeof selection !== "object") return "";
  const keys = Object.keys(selection).sort();
  if (!keys.length) return "";
  return keys.map((key) => {
    const value = selection[key];
    if (Array.isArray(value)) return `${key}:${[...value].map(String).sort().join(",")}`;
    return `${key}:${String(value ?? "")}`;
  }).join("|");
}

function toggleModifierOption(selection, groupKey, optionKey, multi = false) {
  const next = { ...(selection && typeof selection === "object" ? selection : {}) };
  if (multi) {
    const current = Array.isArray(next[groupKey]) ? next[groupKey] : next[groupKey] ? [next[groupKey]] : [];
    const selected = current.includes(optionKey);
    const updated = selected ? current.filter((key) => key !== optionKey) : [...current, optionKey];
    if (updated.length) next[groupKey] = updated;
    else delete next[groupKey];
    if (selected) delete next[`${groupKey}.${optionKey}.sub`];
    return next;
  }
  if (next[groupKey] === optionKey) {
    delete next[groupKey];
    delete next[`${groupKey}.sub`];
  } else {
    next[groupKey] = optionKey;
    delete next[`${groupKey}.sub`];
  }
  return next;
}

function toggleModifierSubOption(selection, groupKey, subKey, optionKey) {
  const next = { ...(selection && typeof selection === "object" ? selection : {}) };
  const key = optionKey ? `${groupKey}.${optionKey}.sub` : `${groupKey}.sub`;
  const current = Array.isArray(next[key]) ? next[key] : [];
  const updated = current.includes(subKey)
    ? current.filter((entry) => entry !== subKey)
    : [...current, subKey];
  if (updated.length) next[key] = updated;
  else delete next[key];
  return next;
}

// buildSnapshot — beku-kan label & harga saat transaksi dibayar. Semua angka
// diambil per SATU UNIT PENJUALAN (bukan per satuan dasar), sesuai spec.
function buildSnapshot({ config, tag, selection }) {
  const resolvedTag = resolveTagReference(tag?.key ?? tag?.label, config)
    || resolveCategoryTag(undefined, config);
  const groups = visibleModifierGroups(config, resolvedTag.key);
  const chosen = selection && typeof selection === "object" ? selection : {};
  const snapshotGroups = [];
  let totalAdjustment = 0;

  groups.forEach((group) => {
    const picked = chosen[group.key];
    if (!picked) return;
    const optionKeys = group.multi
      ? (Array.isArray(picked) ? picked : [picked])
      : [Array.isArray(picked) ? picked[0] : picked];
    const selectedOptions = group.options.filter((option) => optionKeys.includes(option.key));
    selectedOptions.forEach((option) => {
      const optionSubKey = `${group.key}.${option.key}.sub`;
      const rawSubKeys = group.multi
        ? (chosen[optionSubKey] ?? (selectedOptions.length === 1 ? chosen[`${group.key}.sub`] : []))
        : chosen[`${group.key}.sub`];
      const subKeys = Array.isArray(rawSubKeys) ? rawSubKeys : [rawSubKeys].filter(Boolean);
      const subOptions = option.subOptions
        .filter((sub) => subKeys.includes(sub.key))
        .map((sub) => ({
          key: sub.key,
          label: sub.label,
          price: sub.price,
          ...(sub.recipeEffects?.length ? { recipeEffects: sub.recipeEffects.map((effect) => ({ ...effect })) } : {}),
        }));

      totalAdjustment += Number(option.price || 0)
        + subOptions.reduce((sum, sub) => sum + Number(sub.price || 0), 0);

      snapshotGroups.push({
        groupKey: group.key,
        groupLabel: group.label,
        optionKey: option.key,
        optionLabel: option.label,
        optionPrice: Number(option.price || 0),
        ...(option.recipeEffects?.length ? { optionRecipeEffects: option.recipeEffects.map((effect) => ({ ...effect })) } : {}),
        subOptions,
      });
    });
  });

  if (!snapshotGroups.length) return null;

  return {
    tagKey: resolvedTag.key,
    tagLabel: resolvedTag.label || FALLBACK_TAG_LABEL,
    groups: snapshotGroups,
    totalAdjustment,
  };
}

// Price math: adjustment berlaku per UNIT PENJUALAN, harga dasar mengikuti
// mekanisme pricing yang sudah ada. Lantai nol supaya harga tidak negatif.
function applyModifierAdjustment(baseUnitPrice, totalAdjustment) {
  return Math.max(0, Number(baseUnitPrice || 0) + Number(totalAdjustment || 0));
}

export {
  FALLBACK_TAG_KEY,
  FALLBACK_TAG_LABEL,
  DEFAULT_REGISTRY,
  normalizeConfig,
  normalizeGroups,
  addTag,
  renameTag,
  deleteTag,
  canDeleteTag,
  resolveTagReference,
  normalizeCategoryTagAssignments,
  resolveCategoryTag,
  modifierGroupsForTag,
  visibleModifierGroups,
  canonicalSelection,
  toggleModifierOption,
  toggleModifierSubOption,
  buildSnapshot,
  applyModifierAdjustment,
  slug,
};
