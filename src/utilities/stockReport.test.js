import { describe, expect, it } from "vitest";
import { bahanOutflow, filterTrxByDate, menuOutflow, withLegacyOutflow } from "./stockReport.js";

const local = (...args) => new Date(...args).toISOString();

describe("filterTrxByDate", () => {
  const trxs = [
    { id: "a", timestamp: local(2026, 11, 9, 23, 59) },
    { id: "b", timestamp: local(2026, 11, 10, 0, 0) },
    { id: "c", timestamp: local(2026, 11, 15, 23, 59) },
    { id: "d", thn: "2026", blnNum: "12", tgl: "16" },
  ];
  const ids = (range) => filterTrxByDate(trxs, range).map((t) => t.id).join("");
  it("memakai tanggal lokal, inklusif di kedua ujung, dan boleh satu sisi", () => {
    expect(ids({ from: "2026-12-10", to: "2026-12-15" })).toBe("bc");
    expect(ids({ from: "2026-12-15" })).toBe("cd");
    expect(ids({ to: "2026-12-09" })).toBe("a");
    expect(ids({})).toBe("abcd");
  });
});

describe("withLegacyOutflow", () => {
  it("Stok Awal bahan lama memakai pemakaian saat dibayar, bukan hasil hitung ulang resep", () => {
    const legacy = { sejak: "2026-10-02T00:00:00Z", ref: null };
    const trx = { id: "L", timestamp: "2026-10-01T00:00:00Z", items: [{ id: "m1", qty: 1, bahanTerpakai: {}, bahanAwal: { b1: 10 } }] };
    expect(withLegacyOutflow({ b1: { stokAwal: 5, legacy } }, [trx], bahanOutflow({})).b1.stokAwal).toBe(15);
  });

  const trxs = [
    { id: "t1", timestamp: "2026-12-01T01:00:00.000Z", items: [{ id: "m1", nama: "Kopi", qty: 3 }] },
    { id: "t2", timestamp: "2026-12-02T00:59:59.900Z", items: [{ id: "m1", nama: "Kopi", qty: 2 }] },
    { id: "t3", timestamp: "2026-12-03T01:00:00.000Z", items: [{ id: "m1", nama: "Kopi", qty: 1 }] },
  ];
  const legacy = { sejak: "2026-12-02T01:00:00Z", ref: "t2" };
  it("menambah penjualan sebelum log dimulai, tanpa menghitung ganda catatan pertama", () => {
    const out = withLegacyOutflow({ m1: { stokAwal: 10, totalRestok: 0, legacy } }, trxs, menuOutflow([{ id: "m1", nama: "Kopi" }]));
    expect(out.m1.stokAwal).toBe(13); // 13 - 6 keluar = 7 = 10 - 2 - 1
  });
  it("tanpa log sama sekali memakai semua penjualan; item baru tidak disentuh", () => {
    const summary = { b1: { stokAwal: 5, totalRestok: 0, legacy: { sejak: null, ref: null } }, b2: { stokAwal: 5, totalRestok: 0 } };
    const out = withLegacyOutflow(summary, trxs, bahanOutflow({ m1: [{ bahanId: "b1", qty: 0.1 }, { bahanId: "b2", qty: 1 }] }));
    expect(out.b1.stokAwal).toBe(5.6);
    expect(out.b2.stokAwal).toBe(5);
    expect(withLegacyOutflow(null, trxs, () => [])).toBe(null);
  });
});
