let currentSoftwareUser = null;
const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const { createLicenseService, installLicenseIpcGuard, getHardwareId } = require("./license.cjs");
const { createBackupService } = require("./backup.cjs");
const { createBackupRestoreService } = require("./backup-restore.cjs");
const { createDatabaseService } = require("./db.cjs");
const { createPrintingService } = require("./printing.cjs");
const { createReportCloseDayService } = require("./report-close-day.cjs");
const { createPrintCounterService } = require("./report-print-counter.cjs");
const { registerAuthHandlers } = require("./auth-ipc.cjs");
const { createUpdaterService } = require("./updater.cjs");
const { createDeviceIdentity } = require("./device-identity.cjs");
const { createDeviceSyncService } = require("./device-sync-service.cjs");
const { createWindowsLocation } = require("./windows-location.cjs");
const { createCrashLog } = require("./crash-log.cjs");
const { installCrashCapture } = require("./crash-capture.cjs");
const os = require("os");

let NodePrinterDriver = null;
try { NodePrinterDriver = require("electron-printer"); }
catch (err) { console.warn("[Main] electron-printer unavailable; continuing without legacy native printer driver:", err.message); }
if (!NodePrinterDriver) {
  // electron-printer tidak ada di package.json; di Windows pakai driver PowerShell RAW tanpa modul native.
  NodePrinterDriver = require("./win-raw-printer.cjs").resolveDriver({ legacy: null });
  if (NodePrinterDriver) console.warn("[Main] electron-printer tidak tersedia; memakai fallback driver Windows RAW (PowerShell) untuk ESC/POS dan cash drawer.");
}

// ── Single-instance guard ───────────────────────────────────────────────────
// A stale Electron left behind by Ctrl-C still holds Chromium's singleton lock
// on userData. Without this, a second launch crashes at the C++ level with
// exit code 1 and prints NOTHING (no [Main] logs), which looks like a broken
// app. With the lock, the second instance exits cleanly and focuses the first.
let mainWindow = null;
let quitting = false;
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  console.log("[Main] Another instance is already running — focusing it and exiting.");
  if (!app.isPackaged) console.log("[Main] Tutup dulu aplikasi DEN POS yang terpasang (DEN POS.exe), lalu jalankan ulang. Keduanya memakai database yang sama.");
  // app.quit() is asynchronous; without exiting here the rest of this module
  // would still run (open the DB, create a second window) before the quit
  // lands. Exit immediately instead — a second instance must do nothing.
  app.quit();
  process.exit(0);
} else {
  app.on("second-instance", () => {
    // Fokus ke jendela KASIR, bukan jendela cetak tersembunyi. Kalau jendela
    // kasir tidak ada, buka lagi supaya klik ikon tidak pernah "diam saja".
    if (!mainWindow || mainWindow.isDestroyed()) {
      if (app.isReady() && !quitting) createWindow();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
}

const isDev = !app.isPackaged;

// Produksi: tolak argumen debugger/inspect sebelum Electron memprosesnya.
// Fuse EnableNodeCliInspectArguments juga mematikan ini di binary rilis, tetapi
// pengecekan dini memberi pesan yang jelas dan menutup jalur saat fuse lupa
// diterapkan.
if (!isDev && process.argv.some((arg) => /^(--inspect|--inspect-brk|--remote-debugging-port|--remote-debugging-pipe)/.test(arg))) {
  console.error("[Main] Argumen debug tidak diizinkan pada build produksi.");
  app.quit();
  process.exit(1);
}

// Dipasang sebelum layanan lain dibuat supaya crash saat startup ikut tercatat.
const crashLog = createCrashLog({
  file: path.join(app.getPath("userData"), "logs", "crash.log"),
  version: app.getVersion(),
  privateDirs: [[app.getPath("userData"), "<userData>"], [app.getAppPath(), "<app>"], [os.homedir(), "~"]],
});
installCrashCapture({ app, ipcMain, shell, log: crashLog });

const DATA_DIR = path.join(app.getPath("userData"), "data");
const FILES = {
  dataDir: DATA_DIR,
  trx: path.join(DATA_DIR, "transactions.json"),
  trxTrash: path.join(DATA_DIR, "transactions-trash.json"),
  bills: path.join(DATA_DIR, "open-bills.json"),
  menu: path.join(DATA_DIR, "menu.json"),
  logo: path.join(DATA_DIR, "logo.json"),
  cats: path.join(DATA_DIR, "categories.json"),
  settings: path.join(DATA_DIR, "settings.json"),
  shifts: path.join(DATA_DIR, "shifts.json"),
  qris: path.join(DATA_DIR, "qris.json"),
  users: path.join(DATA_DIR, "users.json"),
  customers: path.join(DATA_DIR, "customers.json"),
      resep: path.join(DATA_DIR, "resep.json"),
      bahanBaku: path.join(DATA_DIR, "bahan-baku.json"),
      supplier: path.join(DATA_DIR, "supplier.json"),
      loyaltyTiers: path.join(DATA_DIR, "loyalty-tiers.json"),
  wal: path.join(DATA_DIR, "trx.wal"),
  backups: path.join(DATA_DIR, "backups"),
  db: path.join(DATA_DIR, "kasir.db"),
  jsonBackups: path.join(DATA_DIR, "json-backups"),
};

// Backup harian butuh pegangan DB hidup (db.backup). Objek database dibuat
// SETELAH layanan backup karena database butuh helper fs dari backup, jadi
// getter ini menghindari import silang antar modul.
let databaseRef = null;
const backup = createBackupService({ dataDir: DATA_DIR, files: FILES, getDB: () => databaseRef?.getDB?.() ?? null });
const license = createLicenseService(app);
// Dipasang sebelum handler lain didaftarkan supaya seluruh IPC data ikut
// terkunci saat lisensi tidak valid (bukan hanya layar yang disembunyikan).
installLicenseIpcGuard(ipcMain, () => license.isLocked(), [
  "license-check", "license-state", "license-activate", "license-regenerate", "license-hwid",
]);
const database = createDatabaseService({ ipcMain, files: FILES, ensureDir: backup.ensureDir, rJSON: backup.rJSON, atomicWrite: backup.atomicWrite, walAppend: backup.walAppend, walClear: backup.walClear, isAdminSession: () => currentSoftwareUser?.role === "admin" || currentSoftwareUser?.username === "admin" });
databaseRef = database;
const backupRestore = createBackupRestoreService({ app, ipcMain, dialog, files: FILES, ensureDir: backup.ensureDir, rJSON: backup.rJSON, atomicWrite: backup.atomicWrite, closeDB: database.closeDB, initDB: database.initDB, migrateJSONToSQLite: database.migrateJSONToSQLite, getDB: database.getDB, loadTrx: database.loadTrx, loadShifts: database.loadShifts, loadMenu: database.loadMenuList, loadBahanBaku: database.loadBahanList, loadActivityLog: database.loadActivityLog, restoreActivityLog: database.restoreActivityLog });

// Identitas perangkat untuk cloud sync (PLAN-WEBSYNC). Secret disimpan di
// userData (.pos_device) — satu level di atas folder data/, jadi tidak ikut
// ter-backup/ter-restore bersama data bisnis.
const deviceIdentity = createDeviceIdentity({ app });
const deviceSync = createDeviceSyncService({
  app,
  identity: deviceIdentity,
  // Sumber data "belum terkirim" + penanda hasil sync (SQLite via db.cjs).
  pendingCountProvider: () => database.countUnsyncedTransactions(),
  pendingListProvider: () => database.listUnsyncedTransactions(),
  markSynced: (ids, at, revisions) => database.markTransactionsSynced(ids, at, revisions),
  stockSnapshotProvider: async () => {
    const ingredientsEnabled = database.ingredientsEnabled();
    const stokResep = await database.recipeMenuStock();
    const menuRows = database.loadMenuList().map((item) => ({
      id: String(item.id), type: "menu", name: String(item.nama || item.name || item.id), unit: "pcs",
      stock: stokResep[item.id] ? stokResep[item.id].stok : item.stok === null || item.stok === undefined ? null : Number(item.stok),
      minStock: Number(item.minStok || 0), updatedAt: item.updatedAt || null,
    }));
    const usedIn = ingredientsEnabled ? await database.ingredientMenus(menuRows.map((row) => row.id)) : {};
    const ingredientRows = ingredientsEnabled
      ? database.loadBahanList().map((item) => ({
        id: String(item.id), type: "ingredient", name: String(item.nama || item.id), unit: item.satuan || null,
        // Server menolak stok minus; di web tampil 0.
        stock: Math.max(0, Number(item.stok || 0)), minStock: Number(item.minStok || 0), updatedAt: item.updatedAt || null,
        usedIn: usedIn[item.id] || [],
      }))
      : [];
    return { rows: [...menuRows, ...ingredientRows], features: { ingredientsEnabled } };
  },
  applyMenuRestockProvider: (event) => database.applyRemoteMenuRestock(event),
  claimIngredientRestockProvider: (event) => database.claimIngredientRestock(event),
  completeIngredientRestockProvider: (eventId) => database.completeIngredientRestock(eventId),
  isPaused: () => database.sandboxActive(),
    authorizeAttendanceManagement: () => currentSoftwareUser?.role === "admin" || currentSoftwareUser?.username === "admin",
  // Peringatan/sukses sync diteruskan ke renderer (toast "gagal kirim" dsb.).
  notify: (payload) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send("device-sync-event", payload);
    }
  },
});

function registerFileHandlers() {
  ipcMain.handle("bills-load", () => backup.rJSON(FILES.bills) || []);
  ipcMain.handle("bills-save", (_e, list) => { backup.atomicWrite(FILES.bills, list); return { ok: true }; });
  ipcMain.handle("bills-restore", (_e, list) => { backup.atomicWrite(FILES.bills, list); return { ok: true }; });
  ipcMain.handle("bills-clear", () => { backup.atomicWrite(FILES.bills, []); return { ok: true }; });
  // menu-load / menu-save sekarang ditangani db.cjs (tabel `products`, Langkah 2).
  // menu.json tetap ditulis sebagai cermin oleh db.cjs untuk backup lama.
  ipcMain.handle("logo-load", () => (backup.rJSON(FILES.logo) || {}).data || null);
  ipcMain.handle("logo-save", (_e, data) => { backup.atomicWrite(FILES.logo, { data }); return { ok: true }; });
  ipcMain.handle("qris-load", () => backup.rJSON(FILES.qris) || {});
  ipcMain.handle("qris-save", (_e, map) => { backup.atomicWrite(FILES.qris, map); return { ok: true }; });
  ipcMain.handle("qris-delete", (_e, key) => { const current = backup.rJSON(FILES.qris) || {}; delete current[key]; backup.atomicWrite(FILES.qris, current); return { ok: true }; });
  ipcMain.handle("cats-load", () => backup.rJSON(FILES.cats) || []);
  ipcMain.handle("cats-save", (_e, list) => { backup.atomicWrite(FILES.cats, list); return { ok: true }; });
  ipcMain.handle("settings-load", () => backup.rJSON(FILES.settings) || {});
  ipcMain.handle("settings-save", (_e, data) => {
    const before = database.ingredientsEnabled();
    backup.atomicWrite(FILES.settings, data);
    // Web harus segera menyembunyikan/menampilkan Bahan Baku, tidak menunggu siklus stok.
    if (database.ingredientsEnabled() !== before) void deviceSync.syncStockNow().catch(() => {});
    return { ok: true };
  });
  ipcMain.handle("users-load", () => backup.rJSON(FILES.users) || []);
  ipcMain.handle("users-save", (_e, list) => { backup.atomicWrite(FILES.users, list); return { ok: true }; });
  ipcMain.handle("customers-load", () => backup.rJSON(FILES.customers) || []);
  ipcMain.handle("customers-save", (_e, list) => { backup.atomicWrite(FILES.customers, list); return { ok: true }; });

  // Advanced feature storage (resep/HPP, bahan baku, supplier, loyalty tiers)
  ipcMain.handle("resep-load", () => backup.rJSON(FILES.resep) || {});
  ipcMain.handle("resep-save", (_e, data) => { backup.atomicWrite(FILES.resep, data); return { ok: true }; });
  // bahan-baku-load / bahan-baku-save sekarang ditangani db.cjs (tabel
  // `ingredients`, Fase 7a). bahan-baku.json tetap ditulis saat fallback /
  // restore v1 supaya backup lama & rollback tetap jalan.
  ipcMain.handle("supplier-load", () => backup.rJSON(FILES.supplier) || []);
  ipcMain.handle("supplier-save", (_e, list) => { backup.atomicWrite(FILES.supplier, list); return { ok: true }; });
  ipcMain.handle("loyalty-tiers-load", () => backup.rJSON(FILES.loyaltyTiers) || []);
  ipcMain.handle("loyalty-tiers-save", (_e, list) => { backup.atomicWrite(FILES.loyaltyTiers, list); return { ok: true }; });
  ipcMain.handle("csv-save", async (_e, { filename, content }) => {
    const { filePath, canceled } = await dialog.showSaveDialog({ title: "Simpan File CSV", defaultPath: filename, filters: [{ name: "CSV Files", extensions: ["csv"] }] });
    if (canceled || !filePath) return { ok: false };
    fs.writeFileSync(filePath, "\uFEFF" + content, "utf-8");
    return { ok: true, filePath };
  });
}

function registerLicenseHandlers() {
  ipcMain.handle("license-check", () => license.checkLicense());
  ipcMain.handle("license-state", () => license.currentStatus());
  ipcMain.handle("license-activate", (_e, token) => license.activateLicense(token));
  ipcMain.handle("license-regenerate", () => license.requestRegeneration());
  ipcMain.handle("license-hwid", () => getHardwareId());
  ipcMain.handle("get-data-path", () => DATA_DIR);
}

let rawScanner = null;
let HID = null;
try { HID = require("node-hid"); }
catch (err) { console.warn("[Main] node-hid not available; using keyboard wedge only:", err.message); }

function startRawScannerFallback(win) {
  if (!HID || !win) return;
  try {
    const devices = HID.devices ? HID.devices() : [];
    const candidate = devices.find((device) => /scanner|barcode|reader|usb hid/i.test(`${device.product || ""} ${device.manufacturer || ""} ${device.serialNumber || ""}`.toLowerCase()));
    if (!candidate) { console.warn("[Main] No raw HID scanner detected; keyboard wedge remains primary path"); return; }
    rawScanner = new HID.HID(candidate.vendorId, candidate.productId);
    rawScanner.on("data", (chunk) => {
      const code = Buffer.from(chunk).toString("utf8").replace(/[\r\n]+/g, "").trim();
      if (code) win.webContents.send("barcode-scanned", code);
    });
    rawScanner.on("error", (err) => console.warn("[Main] Raw scanner error:", err?.message || err));
    console.log("[Main] Raw HID barcode scanner connected:", candidate.product || "Unknown device");
  } catch (err) { console.warn("[Main] Raw HID scanner fallback unavailable:", err.message); }
}

registerFileHandlers();
registerAuthHandlers({
  ipcMain,
  onAuthenticatedUser: (user) => { currentSoftwareUser = user; },
  onSessionClear: () => { currentSoftwareUser = null; },
  store: {
    read: () => backup.rJSON(FILES.users) || [],
    write: (list) => backup.atomicWrite(FILES.users, list),
  },
});
database.registerHandlers();
backupRestore.registerHandlers();
registerLicenseHandlers();
deviceSync.registerHandlers(ipcMain);
const getWindowsLocation = createWindowsLocation();
ipcMain.handle("device-location", () => getWindowsLocation());
createPrintingService({ app, ipcMain, BrowserWindow, dialog, dataDir: DATA_DIR, ensureDir: backup.ensureDir, rJSON: backup.rJSON, files: FILES, nodePrinterDriver: NodePrinterDriver });
createReportCloseDayService({ ipcMain, getDB: database.getDB, rJSON: backup.rJSON, files: FILES });
createPrintCounterService({ ipcMain, getDB: database.getDB, rJSON: backup.rJSON, atomicWrite: backup.atomicWrite, files: FILES });
const updater = createUpdaterService({
  app,
  ipcMain,
  isBeta: () => backup.rJSON(FILES.settings)?.betaUpdates === true,
  notify: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("update-status", state);
  },
});
updater.registerHandlers();

// Di tingkat modul: dipakai juga oleh window-all-closed dan before-quit. Saat
// masih di dalam whenReady, kedua event itu gagal sebelum app.quit() dan proses
// tertinggal di Task Manager.
let backupTimer = null;
// Restoran sering membiarkan PC menyala berhari-hari, jadi backup harian
// tidak cukup hanya saat startup: cek tiap jam apakah backup hari ini sudah
// ada (dailyBackup sendiri idempoten — tidak membuat file kedua).
function startDailyBackupTimer() {
  if (backupTimer) return;
  backupTimer = setInterval(() => {
    backup.dailyBackup().catch((err) => console.error("[Backup] Cek backup harian gagal:", err.message));
  }, 60 * 60 * 1000);
  backupTimer.unref();
}
function stopDailyBackupTimer() {
  if (backupTimer) { clearInterval(backupTimer); backupTimer = null; }
}

// shutdown — tutup semua jendela sisa lalu keluar; paksa bila modul native
// (scanner HID, printer) menahan proses lebih dari 3 detik.
function shutdown() {
  if (quitting || process.platform === "darwin") return;
  quitting = true;
  try { rawScanner?.close(); } catch { /* scanner sudah lepas */ }
  rawScanner = null;
  setTimeout(() => {
    try { database.closeDB(); } catch { /* sudah tertutup */ }
    app.exit(0);
  }, 3000);
  for (const w of BrowserWindow.getAllWindows()) w.destroy();
  app.quit();
}

function createWindow() {
  console.log("[Main] Creating BrowserWindow...");
  const mainWin = new BrowserWindow({ width: 1400, height: 860, minWidth: 1020, minHeight: 680, title: "Kasir — Warung", webPreferences: { preload: path.join(__dirname, "preload.js"), nodeIntegration: false, contextIsolation: true, devTools: isDev } });
  mainWindow = mainWin;
  mainWin.setMenuBarVisibility(false);
  // Jendela kasir ditutup = aplikasi selesai. Jendela cetak tersembunyi yang
  // macet (printer tidak menjawab) dulu menahan proses tetap hidup memegang
  // kunci single-instance, sehingga POS tidak bisa dibuka lagi.
  mainWin.on("closed", () => {
    if (mainWindow === mainWin) mainWindow = null;
    shutdown();
  });
  mainWin.on("session-end", () => updater.skipInstallOnQuit());
  mainWin.webContents.on("render-process-gone", (_event, details) => {
    console.error("[Main] Renderer berhenti:", details?.reason);
    if (!quitting && details?.reason !== "clean-exit" && !mainWin.isDestroyed()) mainWin.reload();
  });
  if (isDev) {
    // Dev: F12 atau klik kanan → Inspect (Ctrl+Shift+I sudah dari menu bawaan Electron).
    mainWin.webContents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown" || input.key !== "F12") return;
      event.preventDefault();
      mainWin.webContents.toggleDevTools();
    });
    mainWin.webContents.on("context-menu", (_event, { x, y }) => {
      Menu.buildFromTemplate([{ label: "Inspect", click: () => mainWin.webContents.inspectElement(x, y) }]).popup({ window: mainWin });
    });
    mainWin.loadURL(process.env.KASIR_DEV_SERVER_URL || "http://localhost:5173");
  }
  else {
    // Produksi: satu-satunya jendela tidak boleh membuka DevTools / di-inspect.
    mainWin.webContents.on("devtools-opened", () => mainWin.webContents.closeDevTools());
    mainWin.webContents.on("before-input-event", (event, input) => {
      const key = String(input.key || "").toLowerCase();
      if (key === "f12" || (input.control && input.shift && (key === "i" || key === "j" || key === "c"))) event.preventDefault();
    });
    mainWin.loadFile(path.join(__dirname, "../dist/index.html"));
  }
  mainWin.webContents.on("did-finish-load", () => startRawScannerFallback(mainWin));
  // Link luar dibuka di browser sistem,
  // bukan sebagai jendela Electron kedua tanpa kontrol.
  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWin.webContents.on("did-fail-load", (_event, errorCode, errorDescription) => {
    console.error("[Main] Failed to load:", errorCode, errorDescription);
    crashLog.record("did-fail-load", `${errorCode} ${errorDescription}`);
  });
  mainWin.webContents.on("preload-error", (_event, _preloadPath, err) => crashLog.record("preload-error", err));
}

app.whenReady().then(() => {
  console.log("[Main] App ready, initializing...");
  process.on("uncaughtException", (err) => console.error("[Main] Uncaught exception:", err));

  let businessReady = false;
  // Lisensi diperiksa sebelum data bisnis disentuh. Saat terkunci cukup buka
  // layar aktivasi; aktivasi yang berhasil memanggil init ini sekali.
  function initializeBusinessData() {
    if (businessReady) return;
    businessReady = true;
    database.initDB();
    database.migrateJSONToSQLite();
    database.migrateMenuToProducts();
    database.migrateBahanToIngredients();
    database.sandboxRecover();
    // loadShifts() null bila database gagal dibuka; jangan sampai startup gagal.
    const openShift = (database.loadShifts() || []).find((shift) => shift.status === "open");
    currentSoftwareUser = (backup.rJSON(FILES.users) || []).find((user) => user.username === openShift?.username) || null;
    backup.walRecover();
    database.koreksiBahanNol().catch((err) => console.error("[DB] Penguncian/koreksi bahan lama gagal:", err.message));
    backup.dailyBackup().catch((err) => console.error("[Backup] Backup harian gagal:", err.message));
    startDailyBackupTimer();
    // Mulai auto-sync 5 menit HANYA jika perangkat sudah dipasangkan & URL diatur.
    deviceSync.syncAutoSyncState();
  }

  // Jendela HARUS tetap terbuka walau init gagal. Dulu error di sini melewati
  // createWindow(), menyisakan proses tanpa jendela yang mengunci aplikasi.
  try {
    if (license.checkLicense().valid) initializeBusinessData();
  } catch (err) {
    console.error("[Main] Error during startup:", err);
    crashLog.record("startup", err);
  }
  createWindow();
  // Cek ulang berkala; callback mengirim status ke renderer agar layar terkunci
  // tanpa menunggu restart.
  const licenseTimer = setInterval(() => license.checkLicense(), 60 * 1000);
  licenseTimer.unref();
  license.onChange((status) => {
    if (status.valid) {
      try { initializeBusinessData(); } catch (err) {
        console.error("[Main] Init setelah aktivasi gagal:", err);
        crashLog.record("startup", err);
      }
    } else {
      try { deviceSync.stopAutoSync(); deviceSync.stopStockSync(); } catch { /* belum pernah start */ }
    }
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send("license-status", status);
    }
  });
  updater.start();
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on("window-all-closed", () => {
  deviceSync.stopAutoSync();
  stopDailyBackupTimer();
  database.closeDB();
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => { stopDailyBackupTimer(); updater.stop(); });
