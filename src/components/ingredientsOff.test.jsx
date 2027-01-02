import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import ModifierEditor from "./modals/ModifierEditor.jsx";
import ImportExcelPanel from "./advanced/ImportExcelPanel.jsx";
import ViewFiturLanjutan from "../views/ViewFiturLanjutan.jsx";
import { visibleRequests } from "./RestockInbox.jsx";

globalThis.React = React;

// Bahan Baku harus hilang di mana pun selama Resep & Bahan Baku mati, dan
// kembali utuh saat dinyalakan.
const features = (on) => ({ advancedFeatures: { enabled: true, resepHpp: on, bahanBaku: on } });
const advancedData = { bahanBaku: [{ id: "b1", nama: "Beras", stok: 1 }], resep: {}, supplier: [], loyaltyTiers: [], supplierLabel: () => "" };
const INGREDIENT_TEXT = /bahan|resep|restock/i;

describe("Bahan Baku saat Resep & Bahan Baku mati", () => {
  it("Tag & Modifier menyembunyikan Efek resep tanpa mengubah yang tersimpan", () => {
    const modifiers = { nasi: [{ key: "g", label: "Pilihan", options: [{ key: "o", label: "Tanpa telur", price: 0, recipeEffects: [{ bahanId: "b1", mode: "exclude", qty: 0 }], subOptions: [] }] }] };
    const saved = JSON.stringify(modifiers);
    const setTagModifiers = vi.fn();
    const html = (on) => renderToStaticMarkup(<ModifierEditor advancedData={advancedData}
      settingsH={{ settings: { ...features(on), categoryTags: { registry: [{ key: "nasi", label: "Nasi" }], modifiers } }, setTagModifiers }} />);
    expect(html(false)).toContain("Tanpa telur");
    expect(html(false)).not.toContain("Efek resep");
    expect(html(true)).toContain("Efek resep");
    expect(setTagModifiers).not.toHaveBeenCalled();
    expect(JSON.stringify(modifiers)).toBe(saved);
  });

  it("Impor Excel hanya menyebut sheet Menu", () => {
    const html = (on) => renderToStaticMarkup(<ImportExcelPanel menu={[]} cats={{}} advancedData={advancedData} ingredientsEnabled={on} />);
    expect(html(false)).toContain("<b>Menu</b>.");
    expect(html(false)).not.toMatch(INGREDIENT_TEXT);
    expect(html(true)).toContain("BahanBaku");
  });

  it("halaman Fitur Lanjutan tidak menyebut bahan baku", () => {
    const html = (on) => renderToStaticMarkup(<ViewFiturLanjutan menu={[]} cats={{}} advancedData={advancedData} settings={features(on)} />);
    expect(html(false)).not.toMatch(INGREDIENT_TEXT);
    expect(html(true)).toContain("Bahan baku");
  });

  it("permintaan restock bahan disembunyikan, permintaan menu tetap ada", () => {
    const events = [{ id: 1, item_type: "ingredient" }, { id: 2, item_type: "menu" }];
    expect(visibleRequests(events, false).map((event) => event.id)).toEqual([2]);
    expect(visibleRequests(events, true)).toHaveLength(2);
  });
});
