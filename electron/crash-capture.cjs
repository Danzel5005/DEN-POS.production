/** Menyambungkan sumber crash Electron ke crash-log.cjs dan menyediakan IPC-nya. */
function installCrashCapture({ app, ipcMain, shell, log, proc = process }) {
  // "Monitor" hanya mencatat; perilaku Electron saat crash tidak berubah.
  proc.on("uncaughtExceptionMonitor", (err) => log.record("uncaughtException", err));
  proc.on("unhandledRejection", (reason) => {
    console.error("[Main] Unhandled rejection:", reason);
    log.record("unhandledRejection", reason);
  });

  app.on("render-process-gone", (_event, _contents, details) => {
    if (details?.reason !== "clean-exit") log.record("render-process-gone", `alasan ${details?.reason}, kode ${details?.exitCode}`);
  });
  app.on("child-process-gone", (_event, details) => {
    if (details?.reason !== "clean-exit") log.record("child-process-gone", `${details?.type}: alasan ${details?.reason}, kode ${details?.exitCode}`);
  });

  // Electron menangkap error di handler IPC sendiri, jadi tidak pernah sampai ke
  // proses. Harus dipasang sebelum handler lain didaftarkan.
  const handle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (channel, listener) => handle(channel, async (...args) => {
    try { return await listener(...args); }
    catch (err) {
      log.record(`ipc ${channel}`, err);
      throw err;
    }
  });

  // Error dari layar (renderer). Bukan lewat handle(): tetap jalan saat lisensi terkunci.
  ipcMain.on("crash-report", (_event, report) => {
    const { kind, message, stack } = report || {};
    if (typeof message !== "string") return;
    log.record(`layar ${String(kind).slice(0, 40)}`, typeof stack === "string" && stack.includes(message) ? stack : `${message}\n${typeof stack === "string" ? stack : ""}`);
  });
  ipcMain.on("crash-log-show", () => {
    try { shell.showItemInFolder(log.ensureFile()); }
    catch (err) { console.error("[Main] Gagal membuka folder log:", err.message); }
  });
}

module.exports = { installCrashCapture };
