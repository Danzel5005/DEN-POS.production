import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AdditionalsModal from "./AdditionalsModal.jsx";
import { normalizeConfig } from "../../utilities/categoryTags.js";

describe("AdditionalsModal", () => {
  it("announces required groups and provides radio/checkbox controls", () => {
    const categoryTags = normalizeConfig({
      modifiers: {
        minuman: [{
          key: "suhu",
          label: "Suhu",
          required: true,
          options: [{
            key: "hot",
            label: "Hot",
            subOptions: [{ key: "less-sugar", label: "Less Sugar" }],
          }],
        }],
      },
    });
    const markup = renderToStaticMarkup(createElement(AdditionalsModal, {
      item: { id: "americano", nama: "Americano", kategori: "coffee", harga: 15000 },
      isOpen: true,
      onClose: () => {},
      onConfirm: () => {},
      cats: [{ key: "coffee", tags: ["minuman"] }],
      categoryTags,
    }));

    expect(markup).toContain("Wajib dipilih — pilih satu opsi");
    expect(markup).toContain('role="radio"');
    expect(markup).toContain("Tambah ke Keranjang");
    expect(markup).toContain("Harga akhir / unit");
  });

  it("renders multi-select modifier options as checkboxes", () => {
    const categoryTags = normalizeConfig({
      modifiers: {
        minuman: [{
          key: "topping",
          label: "Topping",
          multi: true,
          options: [{ key: "cream", label: "Cream" }, { key: "jelly", label: "Jelly" }],
        }],
      },
    });
    const markup = renderToStaticMarkup(createElement( AdditionalsModal, {
      item: { id: "americano", nama: "Americano", kategori: "coffee", harga: 15000 },
      isOpen: true,
      onClose: () => {},
      onConfirm: () => {},
      cats: [{ key: "coffee", tags: ["minuman"] }],
      categoryTags,
    }));

    expect(markup).toContain("pilih minimal satu opsi");
    expect(markup.match(/role="checkbox"/g)).toHaveLength(2);
    expect(markup).not.toContain('role="radio"');
  });
});
