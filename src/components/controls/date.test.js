import { describe, expect, it } from "vitest";
import { addMonths, formatDate, fromKey, monthGrid, toKey } from "./date.js";

describe("tanggal DatePicker", () => {
  it("bolak-balik YYYY-MM-DD memakai waktu lokal", () => {
    expect(toKey(fromKey("2026-03-05"))).toBe("2026-03-05");
    expect(fromKey("")).toBeNull();
    expect(formatDate("2026-12-27")).toBe("27 Des 2026");
  });

  it("geser bulan tidak meloncati Februari", () => {
    expect(toKey(addMonths(fromKey("2027-01-31"), 1))).toBe("2027-02-28");
  });

  it("kisi 6 minggu dimulai hari Senin", () => {
    const grid = monthGrid(fromKey("2026-12-15"));
    expect(grid).toHaveLength(42);
    expect(grid[0].getDay()).toBe(1);
    expect(toKey(grid[0])).toBe("2026-11-30");
  });
});
