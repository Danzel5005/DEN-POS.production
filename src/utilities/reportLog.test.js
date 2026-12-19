import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./utils.js";
import { logReportExport } from "./reportLog.js";
import { toRow } from "../components/ReportExportLog.jsx";

afterEach(() => vi.restoreAllMocks());

describe("logReportExport", () => {
  it("mengirim actor login, action, dan nama file sebenarnya dari dialog simpan", async () => {
    const spy = vi.spyOn(api, "appendActivityLog").mockResolvedValue({ ok: true });
    await logReportExport({ username: "budi" }, { report: "Stok", format: "csv", filename: "a.csv", filePath: "C:\\Data\\stok des.csv", shiftId: "s1" });
    expect(spy).toHaveBeenCalledWith({ actor: "budi", action: "report_export", detail: { report: "Stok", format: "csv", shiftId: "s1", filename: "stok des.csv" } });
  });

  it("tidak melempar saat pencatatan gagal", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(api, "appendActivityLog").mockRejectedValueOnce(new Error("db")).mockResolvedValueOnce({ ok: false, error: "x" });
    await logReportExport(null, { report: "Stok", format: "print" });
    await logReportExport(null, { report: "Stok", format: "print" });
    expect(err).toHaveBeenCalledTimes(2);
  });
});

it("catatan lama sales_report_export tetap terbaca di layar log", () => {
  expect(toRow({ id: 1, ts: "2026-11-01T10:00:00.000Z", actor: "admin", detail: { selectedShiftId: "all", filename: "Sales.csv" } }))
    .toMatchObject({ report: "Per Item", format: "CSV", shift: "Semua Shift", filename: "Sales.csv" });
});
