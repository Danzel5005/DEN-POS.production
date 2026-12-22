import { describe, expect, it } from "vitest";
import { buildKodePatch } from "./trxKode.js";

const settings = { discounts: [], pajak: { enabled: true, value: 10 }, service: { enabled: true, value: 6 } };
const items = [{ id: "a", nama: "Kopi", harga: 10000, qty: 2 }];
const sale = { id: "T1", type: "SALES", items, subtotal: 20000, discount: 2000, service: 900, pajak: 1890, total: 20790, taxSnapshot: { pb1Rate: 10, serviceRate: 5 }, discounts: [{ jenis: "MEMBER", nilai: 2000 }], payments: [{ metode: "cash", label: "Cash", batch: null, nilai: 20790 }], metodeBayar: "cash", metodeBayarLabel: "Cash", bayar: 50000, kembalian: 29210 };
const apply = (trx, patch) => Object.fromEntries(Object.entries({ ...trx, ...patch }).filter(([, value]) => value !== null));
const code = { kode: "KMP", approvedBy: "Ani", note: "Salah pesan" };

describe("buildKodePatch", () => {
  it("Normal -> kode: total 0 dan tanpa pembayaran", () => {
    const next = apply(sale, buildKodePatch(sale, code, settings).patch);
    expect(next).toMatchObject({ type: "NON_SALES", total: 0, pajak: 0, service: 0, discount: 0, bayar: 0, kembalian: 0, payments: [], subtotal: 20000, nonSales: code });
  });

  it("bolak-balik dengan metode sama mengembalikan transaksi persis", () => {
    const coded = apply(sale, buildKodePatch(sale, code, settings).patch);
    expect(apply(coded, buildKodePatch(coded, { metode: "cash" }, settings).patch)).toEqual(sale);
  });

  it("kembali dengan metode lain: diskon dan tarif lama dipakai, pembayaran = total", () => {
    const coded = apply(sale, buildKodePatch(sale, code, settings).patch);
    const next = apply(coded, buildKodePatch(coded, { metode: "qris", metodeLabel: "QRIS BCA" }, settings).patch);
    expect(next).toMatchObject({ total: 20790, discount: 2000, bayar: 20790, kembalian: 0, metodeBayarLabel: "QRIS BCA", payments: [{ metode: "qris", label: "QRIS BCA", nilai: 20790 }] });
  });

  it("transaksi yang dari awal berkode dihitung dengan tarif pengaturan", () => {
    const born = { id: "T2", type: "NON_SALES", items, subtotal: 20000, total: 0, nonSales: code, manualDiscountValue: "" };
    const next = apply(born, buildKodePatch(born, { metode: "cash", metodeLabel: "Cash" }, settings).patch);
    expect(next).toMatchObject({ type: "SALES", service: 1200, pajak: 2120, total: 23320, taxSnapshot: { pb1Rate: 10, serviceRate: 6 } });
    expect(next).not.toHaveProperty("nonSales");
    expect(next).not.toHaveProperty("isFree");
  });

  it("ganti kode ke kode tidak menyentuh angka; isian wajib ditolak bila kosong", () => {
    const coded = apply(sale, buildKodePatch(sale, code, settings).patch);
    expect(Object.keys(buildKodePatch(coded, { ...code, kode: "OWN" }).patch)).toEqual(["type", "nonSales"]);
    expect(buildKodePatch(sale, { kode: "KMP", note: "x" }).error).toMatch(/penyetuju/);
    expect(buildKodePatch(sale, { kode: "KMP", approvedBy: "x" }).error).toMatch(/keterangan/);
    expect(buildKodePatch(coded, {}).error).toMatch(/metode/);
    expect(buildKodePatch(sale, { metode: "cash" }).error).toMatch(/Normal/);
  });
});
