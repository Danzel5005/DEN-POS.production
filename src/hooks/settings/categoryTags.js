import { useCallback } from "react";
import { api } from "../../utilities/utils.js";
import { ADDITIONALS } from "../../constants/additionals.js";
import {
  normalizeConfig,
  addTag,
  renameTag,
  deleteTag,
  resolveTagReference,
  FALLBACK_TAG_KEY,
} from "../../utilities/categoryTags.js";

// Factory for category tag registry + modifier config. NOT a hook — receives
// the shared `settings`/`setSettings` owned by useSettings, same pattern as
// the other settings/* handler factories.
//
// Persistence: settings.categoryTags (single source of truth). It rides along
// with settings-load / settings-save, so it is already covered by backup and
// restore without a new store.

// migrateDrinksModifiers — one-time, idempotent migration of the old
// hardcoded ADDITIONALS.drinks config. Only categories that already carry the
// legacy "drinks" tag get a popup; every other tag stays empty. All prices
// start at zero so nothing changes on the receipt.
function migrateDrinksModifiers(config, cats = []) {
  const migrated = normalizeConfig(config);
  const usesDrinks = (Array.isArray(cats) ? cats : []).some((category) => {
    const tags = Array.isArray(category?.tags) ? category.tags : [category?.tags];
    return tags.some((tag) => String(tag ?? "").trim().toLowerCase() === "drinks");
  });
  const targetKey = migrated.registry.find((tag) => tag.key === "minuman")?.key;
  if (!usesDrinks || !targetKey || migrated.modifiers[targetKey]) return migrated;

  const groups = (ADDITIONALS.drinks?.options || []).map((option) => ({
    key: option.key,
    label: option.label,
    required: option.key !== "temperature",
    multi: false,
    options: (option.choices || []).map((choice) => ({
      key: choice.key,
      label: choice.label,
      price: 0,
      subOptions: (choice.subOptions || []).map((sub) => ({ key: sub.key, label: sub.label, price: 0 })),
    })),
  }));

  return { ...migrated, modifiers: { ...migrated.modifiers, [targetKey]: groups } };
}

export function createCategoryTagHandlers({ settings, setSettings, toast_, onChange }) {
  const persist = useCallback(async (next, message) => {
    const s = { ...settings, categoryTags: next };
    await api.saveSettings(s);
    setSettings(s);
    onChange?.(s);
    if (message) toast_(message, "ok");
  }, [settings, toast_, onChange]);

  // saveCategoryTags — dipakai untuk menyimpan snapshot hasil migrasi sekali
  // saat boot (lihat useSettings.loadInitial).
  const saveCategoryTags = useCallback(async (next, message) => {
    await persist(normalizeConfig(next), message);
  }, [persist]);

  const createTag = useCallback(async (label) => {
    try {
      await persist(addTag(settings.categoryTags, label), `Tag "${String(label).trim()}" ditambahkan`);
      return true;
    } catch (error) {
      toast_(error.message || "Gagal menambah tag", "err");
      return false;
    }
  }, [settings.categoryTags, persist, toast_]);

  // Rename only touches the label; keys stay stable so history keeps working.
  const renameCategoryTag = useCallback(async (tagKey, label) => {
    try {
      await persist(renameTag(settings.categoryTags, tagKey, label), "Tag diperbarui");
      return true;
    } catch (error) {
      toast_(error.message || "Gagal mengubah tag", "err");
      return false;
    }
  }, [settings.categoryTags, persist, toast_]);

  // Category re-pointing happens in useMenu (it owns `cats`), so this only
  // drops the tag + its modifier config.
  const removeCategoryTag = useCallback(async (tagKey) => {
    try {
      await persist(deleteTag(settings.categoryTags, tagKey), "Tag dihapus");
      return true;
    } catch (error) {
      toast_(error.message || "Gagal menghapus tag", "err");
      return false;
    }
  }, [settings.categoryTags, persist, toast_]);

  const setTagModifiers = useCallback(async (tagKey, groups, message) => {
    const current = normalizeConfig(settings.categoryTags);
    const tag = resolveTagReference(tagKey, current);
    if (!tag || tag.key === FALLBACK_TAG_KEY) {
      toast_("Tag tidak ditemukan atau tidak mendukung modifier", "err");
      return false;
    }
    const modifiers = { ...current.modifiers };
    if (Array.isArray(groups) && groups.length) modifiers[tag.key] = groups;
    else delete modifiers[tag.key];
    await persist({ ...current, modifiers }, message);
    return true;
  }, [settings.categoryTags, persist, toast_]);

  return {
    saveCategoryTags,
    createTag,
    renameCategoryTag,
    removeCategoryTag,
    setTagModifiers,
    fallbackTagKey: FALLBACK_TAG_KEY,
  };
}

export { migrateDrinksModifiers };
