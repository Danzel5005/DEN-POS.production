import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, beforeEach } from "vitest";
import { useMenu } from "./useMenu.js";
import { normalizeConfig, addTag } from "../utilities/categoryTags.js";

// Regression: useMenu dibuat SEBELUM useSettings, jadi settingsH yang dikirim
// sebagai prop selalu tertinggal satu render. Kalau deleteTagAndReassign
// membaca prop itu, tag yang baru ditambahkan tidak ada di registry dan
// penghapusan gagal dengan "Tag ini tidak bisa dihapus". Ref harus dibaca
// saat dipanggil, bukan saat hook dibuat.

const store = new Map();
const localStorageMock = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
globalThis.localStorage = localStorageMock;
globalThis.window = {};

const baseCats = () => [
  { key: "kopi", label: "Kopi", tags: ["snack"] },
  { key: "nasi", label: "Nasi", tags: ["makanan"] },
];

function mount(settingsRef) {
  let captured = null;
  const catsList = baseCats();
  function Harness() {
    const menuH = useMenu({ toast_: () => {}, addUndo: () => {}, settingsRef });
    // setState saat render: React langsung mengulang render, jadi `captured`
    // berisi state final.
    if (!menuH.cats.length) menuH.loadInitial([], catsList);
    captured = menuH;
    return createElement("output", null, "ok");
  }
  renderToString(createElement(Harness));
  return captured;
}

const freshSettings = () => {
  const ref = { current: null };
  ref.current = {
    settings: { categoryTags: addTag(normalizeConfig(null), "Snack") },
    removeCategoryTag: async (tagKey) => {
      const cfg = normalizeConfig(ref.current.settings.categoryTags);
      ref.current.settings.categoryTags = {
        ...cfg,
        registry: cfg.registry.filter((t) => t.key !== tagKey),
      };
      return true;
    },
    saveCategoryTags: async (cfg) => {
      ref.current.settings.categoryTags = cfg;
    },
  };
  return ref;
};

describe("useMenu.deleteTagAndReassign", () => {
  beforeEach(() => store.clear());

  it("deletes a tag added after the hook was created", async () => {
    const settingsRef = freshSettings();
    const menuH = mount(settingsRef);
    expect(menuH.cats.find((c) => c.key === "kopi").tags).toEqual(["snack"]);

    const ok = await menuH.deleteTagAndReassign("snack");

    expect(ok).toBe(true);
    expect(settingsRef.current.settings.categoryTags.registry.map((t) => t.key)).not.toContain("snack");
  });

  it("moves categories using the tag onto the fallback", async () => {
    const settingsRef = freshSettings();
    const menuH = mount(settingsRef);
    await menuH.deleteTagAndReassign("snack");
    // renderToString tidak me-render ulang setelah setState async, jadi hasil
    // akhirnya diperiksa dari data yang benar-benar disimpan.
    const saved = JSON.parse(localStorage.getItem("ykk_cats"));
    expect(saved.find((c) => c.key === "kopi").tags).toEqual(["lainnya"]);
    expect(saved.find((c) => c.key === "nasi").tags).toEqual(["makanan"]);
  });

  it("returns false when no settings are wired at all", async () => {
    const menuH = mount({ current: null });
    expect(await menuH.deleteTagAndReassign("snack")).toBe(false);
  });
});
