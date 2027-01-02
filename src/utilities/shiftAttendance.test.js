import { describe, expect, it, vi } from "vitest";
import { attendanceCloseOutcome, syncShiftAttendance } from "./shiftAttendance.js";

const shift = { id: "shift_1", shiftNum: 1, operator: "Kasir", startTime: "2026-11-08T00:00:00Z" };
const getPosition = vi.fn(async () => ({ latitude: -6, longitude: 106, accuracy: 10 }));
const getDeviceStatus = vi.fn(async () => ({ monitoringEnabled: true, identity: { registered: true, storeId: "store_1" } }));

describe("syncShiftAttendance", () => {
  it("allows local shift start when geolocation fails", async () => {
    const error = new Error("Network location provider returned HTTP 403");
    const result = await syncShiftAttendance(shift, {
      getDeviceStatus,
      getPosition: vi.fn().mockRejectedValue(error),
      exchange: vi.fn(),
    });

    expect(result).toEqual({ shift, error });
  });

  it("allows local shift start when cloud attendance sync fails", async () => {
    const result = await syncShiftAttendance(shift, {
      getDeviceStatus,
      getPosition,
      exchange: vi.fn().mockResolvedValue({ ok: false, error: "server unavailable" }),
    });

    expect(result.shift).toBe(shift);
    expect(result.error.message).toBe("server unavailable");
  });

  it("adds attendance metadata when cloud sync succeeds", async () => {
    const result = await syncShiftAttendance(shift, {
      getDeviceStatus,
      getPosition,
      exchange: vi.fn().mockResolvedValue({ ok: true, data: { shiftId: "attendance_1", radiusM: 30 } }),
    });

    expect(result).toEqual({
      shift: { ...shift, attendanceShiftId: "attendance_1", attendanceRadiusM: 30 },
      error: null,
    });
  });

  const shopLocation = { storeId: "store_1", locationId: "loc_1", latitude: -1.4, longitude: 124.8 };
  const open = async (status) => {
    const exchange = vi.fn().mockResolvedValue({ ok: true, data: {} });
    const position = vi.fn(async () => ({ latitude: -6, longitude: 106, accuracy: 10 }));
    const result = await syncShiftAttendance(shift, { getDeviceStatus: async () => ({ monitoringEnabled: true, ...status }), getPosition: position, exchange });
    return { result, position, sent: exchange.mock.calls[0]?.[0].shift };
  };

  it("memakai titik toko tersimpan tanpa membaca lokasi perangkat", async () => {
    const { position, sent } = await open({ identity: { registered: true, storeId: "store_1" }, shopLocation });
    expect(position).not.toHaveBeenCalled();
    expect(sent).toMatchObject({ latitude: -1.4, longitude: 124.8 });
  });

  it("titik toko cabang lain diabaikan", async () => {
    const { sent } = await open({ identity: { registered: true, storeId: "store_2" }, shopLocation });
    expect(sent).toMatchObject({ latitude: -6, longitude: 106, accuracy: 10 });
  });

  it("dilewati tanpa error saat Monitoring mati", async () => {
    const { result, position, sent } = await open({ monitoringEnabled: false, identity: { registered: true, storeId: "store_1" }, shopLocation });
    expect(result).toEqual({ shift, error: null });
    expect(position).not.toHaveBeenCalled();
    expect(sent).toBeUndefined();
  });
});

describe("attendanceCloseOutcome", () => {
  it("server menerima: shift ditutup tanpa pesan", () => {
    expect(attendanceCloseOutcome({ ok: true, data: { ok: true } })).toEqual({ canClose: true });
  });

  it("Monitoring mati atau perangkat dicabut: shift tetap bisa ditutup dengan peringatan", () => {
    const res = attendanceCloseOutcome({ ok: false, disconnected: true, error: "Perangkat dicabut dari Web-App" });
    expect(res.canClose).toBe(true);
    expect(res.message).toContain("Perangkat dicabut dari Web-App");
  });

  it("karyawan belum presensi keluar tetap menahan", () => {
    expect(attendanceCloseOutcome({ ok: false, data: { code: "CHECKOUTS_PENDING", pending: [{ userId: "u1" }] } })).toEqual({ canClose: false, pending: [{ userId: "u1" }] });
  });

  it.each([[{ ok: false, error: "offline", offline: true }], [{ ok: true, data: { ok: false } }], [undefined]])("error lain tetap menahan: %o", (result) => {
    const res = attendanceCloseOutcome(result);
    expect(res.canClose).toBe(false);
    expect(res.message).toBeTruthy();
  });
});
