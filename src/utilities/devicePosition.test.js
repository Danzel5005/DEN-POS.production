import { afterEach, describe, expect, it, vi } from "vitest";
import { getDevicePosition } from "./devicePosition.js";

afterEach(() => vi.unstubAllGlobals());

describe("getDevicePosition", () => {
  it("desktop memakai lokasi Windows, bukan navigator.geolocation", async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal("window", { kasirAPI: { deviceLocation: async () => ({ ok: true, latitude: 1, longitude: 2, accuracy: 30 }) } });
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
    expect(await getDevicePosition()).toEqual({ latitude: 1, longitude: 2, accuracy: 30 });
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("pesan dari Windows diteruskan", async () => {
    vi.stubGlobal("window", { kasirAPI: { deviceLocation: async () => ({ ok: false, code: "denied", error: "Izin lokasi Windows ditolak." }) } });
    await expect(getDevicePosition()).rejects.toThrow("Izin lokasi Windows ditolak.");
  });

  it("Android dan browser memakai navigator.geolocation", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (ok) => ok({ coords: { latitude: 3, longitude: 4, accuracy: 5, heading: null } }) } });
    expect(await getDevicePosition()).toEqual({ latitude: 3, longitude: 4, accuracy: 5 });
  });

  it("izin GPS ditolak dan GPS tidak ada menjadi pesan yang jelas", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (_ok, fail) => fail({ code: 1 }) } });
    await expect(getDevicePosition()).rejects.toThrow("Izin lokasi ditolak.");
    vi.stubGlobal("navigator", {});
    await expect(getDevicePosition()).rejects.toThrow("GPS tidak tersedia.");
  });
});
