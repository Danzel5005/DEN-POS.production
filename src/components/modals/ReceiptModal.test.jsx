import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ReceiptModal from "./ReceiptModal.jsx";

describe("ReceiptModal item details", () => {
  it("shows each item's tag and selected modifier", () => {
    const markup = renderToStaticMarkup(createElement(ReceiptModal, {
      receipt: {
        id: "TRX-1",
        hari: "Senin",
        tgl: "01",
        bln: "Juni",
        thn: "2026",
        metodeBayar: "cash",
        bayar: 10000,
        total: 10000,
        items: [
          {
            qty: 1,
            nama: "Kopi Susu",
            harga: 10000,
            kategori: "kopi",
            modifierSnapshot: {
              tagLabel: "Minuman",
              groups: [{ optionLabel: "Medium", subOptions: [] }],
              totalAdjustment: 0,
            },
          },
          { qty: 1, nama: "Nasi", harga: 10000, kategori: "nasi" },
        ],
      },
      cats: [
        { key: "kopi", tags: ["minuman"] },
        { key: "nasi", tags: ["makanan"] },
      ],
      categoryTags: {
        registry: [
          { key: "minuman", label: "Minuman" },
          { key: "makanan", label: "Makanan" },
        ],
      },
      printReceipt: vi.fn(),
      setReceipt: vi.fn(),
    }));

    expect(markup).toContain("Tag: Minuman");
    expect(markup).toContain("Modifier: Medium");
    expect(markup).toContain("Tag: Makanan");
  });

  it("shows Lainnya for a tag removed after the transaction", () => {
    const markup = renderToStaticMarkup(createElement(ReceiptModal, {
      receipt: {
        id: "TRX-2",
        hari: "Senin",
        tgl: "01",
        bln: "Juni",
        thn: "2026",
        metodeBayar: "cash",
        bayar: 10000,
        total: 10000,
        items: [{
          qty: 1,
          nama: "Kopi Susu",
          harga: 10000,
          kategori: "kopi",
          modifierSnapshot: {
            tagKey: "minuman",
            tagLabel: "Minuman",
            groups: [{ optionLabel: "Medium", subOptions: [] }],
            totalAdjustment: 0,
          },
        }],
      },
      categoryTags: { registry: [{ key: "lainnya", label: "Lainnya" }] },
      printReceipt: vi.fn(),
      setReceipt: vi.fn(),
    }));

    expect(markup).toContain("Tag: Lainnya");
    expect(markup).not.toContain("Tag: minuman");
  });
});
<<<<<<< HEAD
=======

describe("ReceiptModal gratis badge", () => {
  const base = {
    id: "TRX-F1", hari: "Senin", tgl: "01", bln: "Juni", thn: "2026",
    metodeBayar: "cash", items: [{ qty: 1, nama: "Kopi", harga: 10000 }],
  };

  it("menampilkan GRATIS untuk transaksi diskon 100%", () => {
    const markup = renderToStaticMarkup(createElement(ReceiptModal, {
      receipt: { ...base, subtotal: 10000, discount: 10000, total: 0, bayar: 0 },
      printReceipt: vi.fn(),
      setReceipt: vi.fn(),
    }));
    expect(markup).toContain("GRATIS");
  });

  it("tidak menampilkan GRATIS untuk transaksi biasa", () => {
    const markup = renderToStaticMarkup(createElement(ReceiptModal, {
      receipt: { ...base, subtotal: 10000, discount: 0, total: 10000, bayar: 10000 },
      printReceipt: vi.fn(),
      setReceipt: vi.fn(),
    }));
    expect(markup).not.toContain("GRATIS");
  });
});
>>>>>>> Multi-Branch-Store
