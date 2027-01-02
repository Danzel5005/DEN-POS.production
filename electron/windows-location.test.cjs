import { describe, expect, it } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { createWindowsLocation } = require("./windows-location.cjs");

// PowerShell selalu dipalsukan: tes tidak membaca lokasi komputer ini.
function setup({ error = null, stdout = "", platform = "win32" } = {}) {
  const calls = [];
  const getLocation = createWindowsLocation({
    platform,
    execFile: (file, args, options, done) => { calls.push({ file, args, options }); setImmediate(() => done(error, stdout)); },
  });
  return { getLocation, calls };
}

describe("windows-location", () => {
  it("mengembalikan titik dan akurasi", async () => {
    const { getLocation, calls } = setup({ stdout: '{"latitude":-1.5,"longitude":124.8,"accuracy":178}\r\n' });
    expect(await getLocation()).toEqual({ ok: true, latitude: -1.5, longitude: 124.8, accuracy: 178 });
    expect(calls[0].file).toBe("powershell.exe");
    expect(calls[0].options).toMatchObject({ timeout: 20000, windowsHide: true });
  });

  it("izin ditolak menunjukkan jalur setelan Windows", async () => {
    const res = await setup({ stdout: '{"code":"denied"}' }).getLocation();
    expect(res).toMatchObject({ ok: false, code: "denied" });
    expect(res.error).toMatch(/Privasi & keamanan → Lokasi/);
  });

  it.each([
    ["Windows belum menemukan titik", { stdout: '{"code":"timeout"}' }],
    ["PowerShell dihentikan karena batas waktu", { error: Object.assign(new Error("x"), { killed: true }) }],
  ])("timeout: %s", async (_name, options) => {
    expect(await setup(options).getLocation()).toMatchObject({ ok: false, code: "timeout" });
  });

  it.each([
    ["output kosong", { stdout: "" }],
    ["bukan JSON", { stdout: "Access denied" }],
    ["angka tidak valid", { stdout: '{"latitude":"NaN","longitude":1,"accuracy":1}' }],
    ["di luar bumi", { stdout: '{"latitude":95,"longitude":1,"accuracy":1}' }],
    ["PowerShell diblokir", { error: new Error("spawn EPERM") }],
    ["bukan Windows", { platform: "linux" }],
  ])("tidak tersedia: %s", async (_name, options) => {
    expect(await setup(options).getLocation()).toMatchObject({ ok: false, code: "unavailable" });
  });

  it("klik berulang memakai satu proses", async () => {
    const { getLocation, calls } = setup({ stdout: '{"code":"timeout"}' });
    await Promise.all([getLocation(), getLocation()]);
    expect(calls).toHaveLength(1);
  });
});
