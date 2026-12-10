import { describe, expect, it } from "vitest";
import { csvPettyCashReport } from "./csvbuild.js";
import { getPettyCashCarryIn, getPettyCashSummary } from "./pettyCash.js";

describe("petty cash", () => {
  it("carries the previous shift remainder into the next shift without sales", () => {
    const previousShift = {
      shiftNum: 1,
      status: "closed",
      openingCash: 50000,
      expenses: [{ jumlah: 15000 }],
    };
    const carryIn = getPettyCashCarryIn([previousShift]);
    const nextShift = {
      pettyCashCarryIn: carryIn,
      openingCash: 10000,
      expenses: [{ jumlah: 5000 }],
    };

    expect(carryIn).toBe(35000);
    expect(getPettyCashSummary(nextShift)).toMatchObject({
      openingCash: 45000,
      totalExpenses: 5000,
      remaining: 40000,
    });
  });

  it("exports timestamped and legacy expenses with safe CSV cells", () => {
    const csv = csvPettyCashReport([{
      shiftNum: 2,
      dateKey: "2026-12-01",
      startJam: "08:00",
      openingCash: 20000,
      expenses: [
        { deskripsi: 'Beli, "kopi"', jumlah: 5000, createdAt: "2026-12-01T09:30:00" },
        { deskripsi: "Beli gula", jumlah: 2000 },
      ],
    }]);

    expect(csv).toContain("Tanggal,Shift,Waktu,Jenis,Keterangan,Jumlah (Rp),Sisa Petty Cash (Rp)");
    expect(csv).toContain('"Beli, ""kopi"""');
    expect(csv).toContain('"Pengeluaran","Beli gula",2000,13000');
    expect(csv).toContain('"2026-12-01","Shift 2","-"');
  });
<<<<<<< HEAD
=======

  it("spells out carry-in plus the cash added at shift start", () => {
    const csv = csvPettyCashReport([{
      shiftNum: 3,
      dateKey: "2026-12-02",
      startJam: "08:00",
      pettyCashCarryIn: 1926000,
      openingCash: 500000,
      expenses: [],
    }]);

    expect(csv).toContain('"Modal awal termasuk sisa shift sebelumnya 1926000 + 500000"');
    expect(csv).toContain(",2426000,2426000");
  });

  it("keeps the plain opening label when there is no carry-in", () => {
    const csv = csvPettyCashReport([{
      shiftNum: 1,
      dateKey: "2026-12-02",
      startJam: "08:00",
      openingCash: 300000,
      expenses: [],
    }]);

    expect(csv).toContain('"Modal awal shift"');
  });
>>>>>>> Multi-Branch-Store
});
