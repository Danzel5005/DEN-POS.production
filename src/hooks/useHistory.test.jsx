import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ loadTrxFiltered: vi.fn(), toast_: vi.fn(), saveCSV: vi.fn(), appendActivityLog: vi.fn() }));

vi.mock("../utilities/utils.js", () => ({
  api: { loadTrxFiltered: mocks.loadTrxFiltered, saveCSV: mocks.saveCSV, appendActivityLog: mocks.appendActivityLog },
  nonVoided: (list) => (Array.isArray(list) ? list.filter((t) => !(t?.status === "voided" || t?.voided === true)) : []),
}));

const { useHistory } = await import("./useHistory.js");

// Render sekali supaya hook mengembalikan callback aslinya, lalu panggil
// loadAllForExport / loadAllForReport di luar render.
function mountHistory() {
  let hook = null;
  function Probe() {
    hook = useHistory({ toast_: mocks.toast_, getNow: () => ({ hari: "Jumat", tgl: "11", blnNum: "12", bln: "Des", thn: "2026", jam: "09", mnt: "00", dtk: "00" }) });
    return createElement("output", null, "ok");
  }
  renderToString(createElement(Probe));
  return hook;
}

const trx = (i) => ({ id: `TRX-${i}`, total: 1000 });

// Server palsu: pageSize besar tetapi tiap halaman maksimal 10.000 baris,
// persis seperti LIMIT/OFFSET di main process.
function pagedServer({ total, perPage = 10000, shortPage = false }) {
  return ({ page, pageSize }) => {
    const size = Math.min(perPage, pageSize);
    const start = page * size;
    if (shortPage && page === 1) return { transactions: [], total, page, pageSize };
    const count = Math.max(0, Math.min(size, total - start));
    return {
      transactions: Array.from({ length: count }, (_, k) => trx(start + k)),
      total,
      page,
      pageSize,
    };
  };
}

describe("useHistory: doCSV mencatat penarikan laporan", () => {
  beforeEach(() => { mocks.saveCSV.mockReset(); mocks.appendActivityLog.mockReset().mockResolvedValue({ ok: true }); });

  it("mencatat sekali setelah tersimpan; tidak mencatat saat dialog dibatalkan atau gagal", async () => {
    const { doCSV } = mountHistory();
    mocks.saveCSV.mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error("disk penuh")).mockResolvedValue({ ok: true, filePath: "C:\\x\\Laporan.csv" });
    expect(await doCSV("Laporan", "a", { report: "Stok" })).toBe(false);
    expect(await doCSV("Laporan", "a", { report: "Stok" })).toBe(false);
    expect(mocks.appendActivityLog).not.toHaveBeenCalled();
    expect(await doCSV("Laporan", "a", { report: "Stok" })).toBe(true);
    expect(mocks.appendActivityLog).toHaveBeenCalledTimes(1);
    expect(mocks.appendActivityLog.mock.calls[0][0]).toMatchObject({ action: "report_export", detail: { report: "Stok", format: "csv", filename: "Laporan.csv" } });
  });

  it("unduhan tetap sukses walau pencatatan log gagal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.saveCSV.mockResolvedValue({ ok: true });
    mocks.appendActivityLog.mockRejectedValue(new Error("db"));
    expect(await mountHistory().doCSV("Laporan", "a", { report: "Stok" })).toBe(true);
  });
});

describe("useHistory: muat semua halaman untuk export/laporan", () => {
  beforeEach(() => {
    mocks.loadTrxFiltered.mockReset();
    mocks.toast_.mockReset();
  });

  it("mengumpulkan 25.000 transaksi lewat 3 panggilan paging", async () => {
    mocks.loadTrxFiltered.mockImplementation(pagedServer({ total: 25000 }));
    const all = await mountHistory().loadAllForExport();
    expect(all).toHaveLength(25000);
    expect(mocks.loadTrxFiltered).toHaveBeenCalledTimes(3);
    expect(mocks.toast_).not.toHaveBeenCalled();
  });

  it("membatalkan export dengan peringatan bila jumlah terkumpul != total server", async () => {
    mocks.loadTrxFiltered.mockImplementation(pagedServer({ total: 25000, shortPage: true }));
    const all = await mountHistory().loadAllForExport();
    expect(all).toEqual([]);
    expect(mocks.toast_).toHaveBeenCalledTimes(1);
    expect(mocks.toast_.mock.calls[0][1]).toBe("err");
  });

  it("loadAllForReport melempar error saat data tidak lengkap dan throwOnError", async () => {
    mocks.loadTrxFiltered.mockImplementation(pagedServer({ total: 25000, shortPage: true }));
    const historyH = mountHistory();
    await expect(historyH.loadAllForReport(undefined, { throwOnError: true }))
      .rejects.toThrow(/tidak lengkap/);
    await expect(historyH.loadAllForReport()).resolves.toEqual([]);
  });

  it("loadAllForReport tetap mengembalikan seluruh baris saat total konsisten", async () => {
    mocks.loadTrxFiltered.mockImplementation(pagedServer({ total: 25000 }));
    await expect(mountHistory().loadAllForReport(undefined, { throwOnError: true })).resolves.toHaveLength(25000);
  });

  it("loadInitial tanpa data memuat halaman 0 dari backend, bukan seluruh riwayat", async () => {
    mocks.loadTrxFiltered.mockImplementation(pagedServer({ total: 250 }));
    const historyH = mountHistory();
    expect(mocks.loadTrxFiltered).not.toHaveBeenCalled();

    historyH.loadInitial();
    await vi.waitFor(() => expect(mocks.loadTrxFiltered).toHaveBeenCalledTimes(1));
    expect(mocks.loadTrxFiltered).toHaveBeenCalledWith(
      expect.objectContaining({ page: 0, pageSize: 100 })
    );
  });
});
