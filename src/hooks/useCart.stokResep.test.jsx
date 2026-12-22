import { createElement, useRef, useState } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCart } from "./useCart.js";
import { api } from "../utilities/utils.js";

globalThis.window = {};

const menu = [
  { id: "nasgor", nama: "Nasi Goreng", harga: 20000, stok: 0 }, // stok manual 0 tidak berlaku
  { id: "dadar", nama: "Telur Dadar", harga: 8000, stok: null },
  { id: "air", nama: "Air", harga: 3000, stok: 1 }, // tanpa resep
];
const resep = { nasgor: [{ bahanId: "telor", qty: 1 }, { bahanId: "nasi", qty: 2 }], dadar: [{ bahanId: "telor", qty: 2 }] };
const bahan = (telor, nasi = 100) => [{ id: "telor", nama: "Telor", stok: telor }, { id: "nasi", nama: "Nasi", stok: nasi }];

// Jalankan langkah satu per satu; tiap langkah melihat state hasil langkah sebelumnya.
function run(steps, { bahanBaku = bahan(10), enabled = true, blokir = false, toast = () => {} } = {}) {
  let cart;
  function Harness() {
    const [, tick] = useState(0);
    const at = useRef(0);
    cart = useCart({ toast_: toast, getNow: () => ({ timestamp: "2026-12-23T00:00:00.000Z" }), menu, resep, bahanBaku });
    const step = [(c) => c.setResepConfig({ enabled, blokir }), ...steps][at.current];
    if (step) { at.current += 1; step(cart); tick((n) => n + 1); }
    return null;
  }
  renderToString(createElement(Harness));
  return cart;
}
const tap = (id, input = null) => (c) => c.addToCart(menu.find((m) => m.id === id), null, null, input);
const lines = (c) => c.items.map((i) => [i.nama, i.qty, i.catatan]);
const TANPA_TELOR = { catatan: "tanpa Telor", tanpaBahan: ["telor"] };

describe("useCart: stok otomatis menu ber-resep", () => {
  it("stok = bahan paling sedikit; keranjang langsung mengurangi menu lain", () => {
    expect(run([]).stokResep).toEqual({ nasgor: { stok: 10, kurang: [] }, dadar: { stok: 5, kurang: [] } });
    expect(run(Array(6).fill(tap("nasgor"))).stokResep).toMatchObject({ nasgor: { stok: 4 }, dadar: { stok: 2 } });
  });

  it("fitur mati: stok manual berlaku lagi", () => {
    const c = run([tap("nasgor"), tap("dadar")], { enabled: false });
    expect(c.stokResep).toEqual({});
    expect(lines(c)).toEqual([["Telur Dadar", 1, undefined]]);
  });

  it("Peringatan: bahan habis membuka form, lalu bisa ditambah tanpa bahan itu", () => {
    const opts = { bahanBaku: bahan(0) };
    const buka = run([tap("nasgor")], opts);
    expect(buka.items).toHaveLength(0);
    expect(buka.bahanUntukItem(buka.catatanModal.item)).toMatchObject([{ nama: "Telor", kurang: true }, { nama: "Nasi", kurang: false }]);

    const c = run([tap("nasgor"), (x) => x.simpanCatatan(TANPA_TELOR)], opts);
    expect(lines(c)).toEqual([["Nasi Goreng", 1, "tanpa Telor"]]);
    expect(c.catatanModal).toBeNull();
    expect(c.stockErrors).toEqual([]);
    expect(c.items[0].tanpaBahan).toEqual(["telor"]);
  });

  it("Peringatan: tidak dicentang tetap boleh dijual, tombol + tidak membuka form lagi", () => {
    const c = run([tap("nasgor"), (x) => x.simpanCatatan({ catatan: "", tanpaBahan: [] }), (x) => x.addToCart(x.items[0])], { bahanBaku: bahan(0) });
    expect(lines(c)).toEqual([["Nasi Goreng", 2, undefined]]);
    expect(c.catatanModal).toBeNull();
    expect(c.stockErrors).toEqual([]);
    const [line] = c.items;
    expect(c.bahanUntukItem(line, line.qty, line.qty).filter((b) => b.kurang).map((b) => b.nama)).toEqual(["Telor"]);
  });

  it("Blokir: tidak bisa dipesan dan menyebut nama bahannya", () => {
    const toast = vi.fn();
    const c = run([tap("nasgor")], { bahanBaku: bahan(0), blokir: true, toast });
    expect(c.items).toHaveLength(0);
    expect(c.catatanModal).toBeNull();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining("Telor"), "err");
  });

  it("Blokir: open bill lama tetap bisa dibayar walau stok bahannya sudah minus", () => {
    const bill = { id: 1, items: [{ ...menu[0], qty: 3 }] };
    const opts = { bahanBaku: bahan(-2), blokir: true };
    expect(run([(c) => c.loadBillToCart(bill)], opts).stockErrors).toEqual([]);
    // Mode baru diganti ke Blokir saat keranjang sudah kelebihan.
    const lebih = run([(c) => c.loadBillToCart({ ...bill, items: [{ ...menu[0], qty: 3 }] }), (c) => c.setActiveBill(null)], opts);
    expect(lebih.stockErrors).toMatchObject([{ nama: "Telor", needed: 3, available: 0 }]);
  });

  it("menu tanpa resep tetap dibatasi stok manualnya", () => {
    expect(lines(run([tap("air"), tap("air")]))).toEqual([["Air", 1, undefined]]);
  });

  it("porsi biasa dan bercatatan jadi dua baris; sebagian porsi bisa dipisah lalu digabung lagi", () => {
    const pisah = [tap("nasgor"), tap("nasgor"), tap("nasgor"), (c) => c.openCatatan(c.items[0].cartKey), (c) => c.simpanCatatan(TANPA_TELOR, 1)];
    const c = run([...pisah, tap("nasgor")]);
    expect(lines(c)).toEqual([["Nasi Goreng", 3, undefined], ["Nasi Goreng", 1, "tanpa Telor"]]);
    expect(c.stokResep.dadar.stok).toBe(3); // telor terpakai 3, bukan 4
    const gabung = run([...pisah, (x) => x.openCatatan(x.items[1].cartKey), (x) => x.simpanCatatan({ catatan: "", tanpaBahan: [] })]);
    expect(lines(gabung)).toEqual([["Nasi Goreng", 3, undefined]]);
  });

  it("catatan & bahan yang dilewati ikut tersimpan di Open Bill dan transaksi", async () => {
    const isi = [tap("nasgor", TANPA_TELOR)];
    const bill = vi.fn();
    vi.spyOn(api, "applyStock").mockResolvedValue({ ok: true });
    await run(isi).saveOpenBill({ bills: [], billId: 1, persistBills: bill, setBillId: () => {} });
    expect(bill.mock.calls[0][0][0].items[0]).toMatchObject(TANPA_TELOR);
    const muat = run([(c) => c.loadBillToCart(bill.mock.calls[0][0][0]), tap("nasgor", TANPA_TELOR)]);
    expect(lines(muat)).toEqual([["Nasi Goreng", 2, "tanpa Telor"]]);

    const bayar = vi.spyOn(api, "processPayment").mockResolvedValue({ ok: true });
    await run(isi).processPayment({ generateTrxId: () => "T1", appendHistory: () => {}, removeBillLocal: () => {} });
    expect(bayar.mock.calls[0][0].trx.items[0]).toMatchObject(TANPA_TELOR);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  });
});
