import { createElement, useRef } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, beforeEach } from "vitest";
import { useCart } from "./useCart.js";
import { modalInfo } from "../utilities/resepHpp.js";

// Modal efektif (HPP resep) di-stamp ke transaksi BARU saja. Fitur mati,
// resep tidak valid, atau resolver belum siap → modal manual (perilaku lama).
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
globalThis.window = {};

const menu = [{ id: "kopi", nama: "Kopi", harga: 20000, modal: 7000, stok: null }];
const resep = { kopi: [{ bahanId: "b1", qty: 20 }] };
const bahanBaku = [{ id: "b1", nama: "Kopi", satuan: "gram", hargaSatuan: 500 }]; // HPP 10000
const featuresOn = { advancedFeatures: { enabled: true, resepHpp: true } };

function mount(resolveModal) {
  let captured = null;
  function Harness() {
    const cart = useCart({
      toast_: () => {},
      getNow: () => ({ timestamp: "2026-10-04T00:00:00.000Z" }),
      menu,
      resolveModal,
    });
    const added = useRef(false);
    if (!added.current) {
      added.current = true;
      cart.addToCart(menu[0]);
    }
    captured = cart;
    return createElement("output", null, String(cart.items.length));
  }
  renderToString(createElement(Harness));
  return captured;
}

async function payWith(resolveModal) {
  const cart = mount(resolveModal);
  return cart.processPayment({
    generateTrxId: () => "TRX-0410261",
    activeShift: { id: 1, shiftNum: 1, operator: "Kasir" },
    appendHistory: () => {},
    removeBillLocal: () => {},
  });
}

const resolverOf = (enabled) => (line) => {
  const info = modalInfo(line, { enabled, resep, bahanList: bahanBaku });
  return info.fromResep ? info.modal : null;
};

describe("useCart modal efektif resep", () => {
  beforeEach(() => store.clear());

  it("stamps recipe HPP onto new transactions when the feature is on", async () => {
    const trx = await payWith(resolverOf(true));
    expect(trx.items[0].modal).toBe(10000);
  });

  it("keeps the manual modal when the feature is off", async () => {
    const trx = await payWith(resolverOf(false));
    expect(trx.items[0].modal).toBe(7000);
  });

  it("does not crash when the resolver is not wired yet", async () => {
    const trx = await payWith(null);
    expect(trx.items[0].modal).toBe(7000);
  });
});
