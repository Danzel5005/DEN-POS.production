/**
 * Auto-update dari GitHub Releases (electron-updater).
 *
 * Cek dan unduh berjalan diam-diam di background. Pemasangan hanya terjadi saat
 * aplikasi ditutup, atau saat pengguna menekan "Restart & Pasang Pembaruan".
 * Kegagalan apa pun (offline, rilis belum lengkap) cukup dicatat di log.
 */
const fs = require("fs");
const path = require("path");

const FIRST_CHECK_MS = 10 * 1000;
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const MAX_LOG_BYTES = 512 * 1024;

const OFFLINE_CODES = /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK|ERR_CONNECTION|ERR_ADDRESS_UNREACHABLE|ERR_TIMED_OUT/i;

function friendlyError(err) {
  const text = `${err?.code || ""} ${err?.message || err || ""}`;
  if (OFFLINE_CODES.test(text)) return "Tidak ada koneksi internet. Aplikasi akan mencoba lagi nanti.";
  return "Pembaruan belum bisa diperiksa atau diunduh. Aplikasi akan mencoba lagi nanti.";
}

// Log berkas: build produksi tidak punya konsol. Satu berkas lama disimpan.
function createFileLogger(file) {
  const write = (level, message) => {
    const text = message?.stack || message?.message || String(message);
    console.log(`[Update] ${text}`);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_LOG_BYTES) fs.renameSync(file, `${file}.old`);
      fs.appendFileSync(file, `${new Date().toISOString()} [${level}] ${text}\n`);
    } catch { /* log tidak boleh mengganggu kasir */ }
  };
  return {
    info: (m) => write("info", m),
    warn: (m) => write("warn", m),
    error: (m) => write("error", m),
    debug: () => {},
  };
}

function createUpdaterService({
  app,
  ipcMain,
  notify,
  isBeta = () => false,
  logger = createFileLogger(path.join(app.getPath("userData"), "logs", "updater.log")),
  loadAutoUpdater = () => require("electron-updater").autoUpdater,
}) {
  let state = {
    status: app.isPackaged ? "idle" : "disabled",
    currentVersion: app.getVersion(),
    version: null,
    percent: 0,
    error: null,
    checkedAt: null,
  };
  let updater = null;
  let firstTimer = null;
  let intervalTimer = null;

  function setState(patch) {
    state = { ...state, ...patch };
    try { notify(state); } catch (err) { logger.warn(err); }
  }

  function fail(err) {
    logger.warn(err);
    // Update yang sudah siap pasang tetap siap walau ada error susulan.
    if (state.status !== "downloaded") setState({ status: "error", error: friendlyError(err), percent: 0 });
  }

  async function checkForUpdates() {
    // Keluar dari jalur beta: beta yang sudah diunduh tidak boleh ikut terpasang.
    if (updater && !isBeta() && state.status === "downloaded" && state.version?.includes("-")) {
      updater.autoInstallOnAppQuit = false;
      setState({ status: "idle", version: null, percent: 0 });
    }
    // Sudah diunduh / sedang berjalan: jangan mulai unduhan kedua.
    if (!updater || ["checking", "available", "downloading", "downloaded"].includes(state.status)) return state;
    setState({ status: "checking", error: null });
    try {
      updater.allowPrerelease = isBeta();
      const result = await updater.checkForUpdates();
      // Unduhan otomatis punya promise sendiri; tanpa catch, putus koneksi di
      // tengah unduhan menjadi unhandled rejection. Event "error" yang melapor.
      result?.downloadPromise?.catch(() => {});
      if (state.status === "checking") setState({ status: "not-available", checkedAt: new Date().toISOString() });
    } catch (err) {
      fail(err);
    }
    return state;
  }

  function installUpdateNow() {
    if (!updater || state.status !== "downloaded") return { ok: false, error: "Pembaruan belum siap dipasang." };
    logger.info(`Pengguna memasang versi ${state.version}`);
    // Jawab IPC dulu, lalu pasang tanpa wizard dan buka lagi aplikasinya.
    setImmediate(() => {
      try { updater.quitAndInstall(true, true); } catch (err) { logger.error(err); }
    });
    return { ok: true };
  }

  function start() {
    if (!app.isPackaged || updater) return;
    try {
      updater = loadAutoUpdater();
    } catch (err) {
      fail(err);
      return;
    }
    updater.logger = logger;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.allowDowngrade = false;
    updater.disableWebInstaller = true;

    updater.on("update-available", (info) => setState({ status: "available", version: info?.version || null, percent: 0, checkedAt: new Date().toISOString() }));
    updater.on("update-not-available", () => setState({ status: "not-available", version: null, checkedAt: new Date().toISOString() }));
    updater.on("download-progress", (p) => {
      const percent = Math.min(100, Math.max(0, Math.floor(Number(p?.percent) || 0)));
      if (state.status !== "downloading" || percent !== state.percent) setState({ status: "downloading", percent });
    });
    updater.on("update-downloaded", (info) => {
      updater.autoInstallOnAppQuit = true;
      setState({ status: "downloaded", version: info?.version || state.version, percent: 100, error: null });
    });
    updater.on("error", fail);

    firstTimer = setTimeout(checkForUpdates, FIRST_CHECK_MS);
    intervalTimer = setInterval(checkForUpdates, CHECK_INTERVAL_MS);
    firstTimer.unref?.();
    intervalTimer.unref?.();
  }

  function stop() {
    clearTimeout(firstTimer);
    clearInterval(intervalTimer);
  }

  // Windows sedang dimatikan: installer yang terputus di tengah jalan bisa
  // merusak instalasi. Update tetap tersimpan dan dipasang pada penutupan biasa.
  function skipInstallOnQuit() {
    if (!updater) return;
    updater.autoInstallOnAppQuit = false;
    logger.info("Windows menutup sesi; pemasangan update ditunda.");
  }

  function registerHandlers() {
    ipcMain.handle("update-state", () => state);
    ipcMain.handle("update-check", () => checkForUpdates());
    ipcMain.handle("update-install", () => installUpdateNow());
  }

  return { start, stop, registerHandlers, checkForUpdates, installUpdateNow, skipInstallOnQuit, getState: () => state };
}

module.exports = { createUpdaterService, createFileLogger, friendlyError, FIRST_CHECK_MS, CHECK_INTERVAL_MS };
