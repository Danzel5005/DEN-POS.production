import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ViewOpenBill from "./ViewOpenBill.jsx";

describe("ViewOpenBill", () => {
  it("menampilkan tagihan yang sedang berjalan tanpa error", () => {
    const bill = { id: 7, status: "open", createdAt: new Date().toISOString(), tableNumber: "3", items: [{ id: 1, nama: "Kopi", harga: 10000, qty: 2 }] };
    const markup = renderToStaticMarkup(createElement(ViewOpenBill, { bills: [bill], settingsH: { settings: {} }, pricingConfig: {} }));
    expect(markup).toContain("Kopi");
    expect(markup).toContain("Rp 20.000");
  });
});
