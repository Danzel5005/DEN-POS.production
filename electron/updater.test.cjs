import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { createUpdaterService, FIRST_CHECK_MS, CHECK_INTERVAL_MS } = require("./updater.cjs");
const pkg = require("../package.json");

function setup({ isPackaged = true, isBeta } = {}) {
  const updater = new EventEmitter();
  updater.checkForUpdates = vi.fn(async () => ({}));
  updater.quitAndInstall = vi.fn();
  const handlers = {};
  const states = [];
  const loadAutoUpdater = vi.fn(() => updater);
  const service = createUpdaterService({
    app: { isPackaged, getVersion: () => "1.5.5" },
    ipcMain: { handle: (channel, fn) => { handlers[channel] = fn; } },
    notify: (state) => states.push(state),
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    loadAutoUpdater,
    isBeta,
  });
  service.registerHandlers();
  return { updater, handlers, states, service, loadAutoUpdater };
}

describe("updater", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("tidak berjalan di mode dev", async () => {
    const { service, handlers, loadAutoUpdater, updater } = setup({ isPackaged: false });
    service.start();
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS);
    expect(loadAutoUpdater).not.toHaveBeenCalled();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    expect((await handlers["update-check"]()).status).toBe("disabled");
  });

  it("menunda cek pertama lalu mengecek berkala", async () => {
    const { service, updater } = setup();
    service.start();
    expect(updater.autoDownload).toBe(true);
    expect(updater.autoInstallOnAppQuit).toBe(true);
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_MS);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it("meneruskan progress sampai downloaded tanpa pernah me-restart sendiri", async () => {
    const { service, updater, states } = setup();
    service.start();
    updater.emit("update-available", { version: "1.5.6" });
    updater.emit("download-progress", { percent: 41.2 });
    updater.emit("download-progress", { percent: 41.9 });
    updater.emit("update-downloaded", { version: "1.5.6" });
    expect(states.map((s) => [s.status, s.percent])).toEqual([["available", 0], ["downloading", 41], ["downloaded", 100]]);
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS * 3);
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
  });

  it("memasang hanya setelah update siap dan diminta pengguna", async () => {
    const { service, updater, handlers } = setup();
    service.start();
    expect(handlers["update-install"]().ok).toBe(false);
    updater.emit("update-downloaded", { version: "1.5.6" });
    expect(handlers["update-install"]().ok).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(updater.quitAndInstall).toHaveBeenCalledExactlyOnceWith(true, true);
  });

  it("offline tidak melempar error dan bisa dicoba lagi", async () => {
    const { service, updater } = setup();
    service.start();
    updater.checkForUpdates.mockRejectedValueOnce(new Error("net::ERR_INTERNET_DISCONNECTED"));
    const state = await service.checkForUpdates();
    expect(state.status).toBe("error");
    expect(state.error).toMatch(/koneksi internet/);
    expect((await service.checkForUpdates()).status).toBe("not-available");
  });

  it("unduhan yang putus tidak menjadi unhandled rejection", async () => {
    const { service, updater } = setup();
    service.start();
    updater.checkForUpdates.mockImplementationOnce(async () => {
      updater.emit("update-available", { version: "1.5.6" });
      return { downloadPromise: Promise.reject(new Error("ECONNRESET")) };
    });
    await service.checkForUpdates();
    updater.emit("error", new Error("ECONNRESET"));
    expect(service.getState().status).toBe("error");
  });

  it("error susulan tidak membatalkan update yang sudah siap", () => {
    const { service, updater } = setup();
    service.start();
    updater.emit("update-downloaded", { version: "1.5.6" });
    updater.emit("error", new Error("gagal"));
    expect(service.getState().status).toBe("downloaded");
  });

  it("hanya mencari versi beta selama pengaturannya menyala", async () => {
    let beta = false;
    const { service, updater } = setup({ isBeta: () => beta });
    service.start();
    await service.checkForUpdates();
    expect(updater.allowPrerelease).toBe(false);
    beta = true;
    await service.checkForUpdates();
    expect(updater.allowPrerelease).toBe(true);
  });

  it("keluar dari beta membatalkan beta yang sudah diunduh, bukan versi stabil", async () => {
    const { service, updater } = setup();
    service.start();
    updater.emit("update-downloaded", { version: "1.7.0-beta.1" });
    expect((await service.checkForUpdates()).status).toBe("not-available");
    expect(updater.autoInstallOnAppQuit).toBe(false);
    updater.emit("update-downloaded", { version: "1.7.0" });
    expect((await service.checkForUpdates()).status).toBe("downloaded");
    expect(updater.autoInstallOnAppQuit).toBe(true);
  });

  it("menunda pemasangan saat Windows dimatikan", () => {
    const { service, updater } = setup();
    service.start();
    service.skipInstallOnQuit();
    expect(updater.autoInstallOnAppQuit).toBe(false);
  });
});

// Mengubah salah satu nilai ini memutus update atau data kasir yang terpasang.
describe("identitas aplikasi untuk auto-update", () => {
  it("tidak berubah", () => {
    expect(pkg.name).toBe("kasir-warung"); // %APPDATA%\kasir-warung
    expect(pkg.build.appId).toBe("com.warung.kasir");
    expect(pkg.build.productName).toBe("DEN POS");
    expect(pkg.build.publish).toMatchObject({ provider: "github", owner: "Danzel5005", repo: "DEN-POS.production" });
    expect(pkg.build.nsis.deleteAppDataOnUninstall).toBe(false);
  });
});

describe("Kebijakan Privasi di installer", () => {
  const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");

  it("nomor versinya sama di teks dan installer", () => {
    const version = read("installer.nsh").match(/PRIVACY_VERSION "(\d+)"/)[1];
    expect(read("kebijakan-privasi.txt")).toContain(`Versi ${version},`);
  });

  it("teksnya ASCII, karena NSIS salah membaca karakter lain", () => {
    expect(read("kebijakan-privasi.txt")).toMatch(/^[\x00-\x7f]+$/);
  });
});
