const { contextBridge, ipcRenderer, webFrame } = require("electron");

const kasirAPI = {
  // Ukuran tampilan. Hanya angka dalam rentang wajar yang diteruskan.
  setUiScale: (factor) => {
    const n = Number(factor);
    webFrame.setZoomFactor(n >= 0.7 && n <= 1.3 ? n : 1);
  },
  // Transactions
  // trx-load menarik seluruh tabel; hanya untuk mode kompatibilitas/alat bantu,
  // bukan jalur startup (startup memakai loadTrxFiltered).
  loadTrx:     ()      => ipcRenderer.invoke("trx-load"),
  saveTrx:     (t)     => ipcRenderer.invoke("trx-save", t),
  deleteTrx:   (id, opts) => ipcRenderer.invoke("trx-delete", id, opts),
  restoreTrx:  (list)  => ipcRenderer.invoke("trx-restore", list),
  clearTrx:    (opts)  => ipcRenderer.invoke("trx-clear", opts),
  restoreClearedTrx: (backupFile) => ipcRenderer.invoke("trx-restore-cleared", backupFile),
  restorePreview: (q) => ipcRenderer.invoke("trx-restore-preview", q),
  // Tempat sampah (Pengaturan → Tempat Sampah): transaksi dihapus disimpan 30 hari.
  loadTrash:   ()      => ipcRenderer.invoke("trash-load"),
  restoreTrash:(id)    => ipcRenderer.invoke("trash-restore", id),
  deleteTrash: (id)    => ipcRenderer.invoke("trash-delete", id),
  voidTrx:     (id, data) => ipcRenderer.invoke("trx-void", id, data),
  setTrxKode: (id, data) => ipcRenderer.invoke("trx-set-kode", id, data),
settleTrx: (id, actor) => ipcRenderer.invoke("trx-settle", id, actor),
  // New: Filtered & paginated transactions
  loadTrxFiltered: (filters) => ipcRenderer.invoke("trx-load-filtered", filters),
  getTrxDailyStats: (filters) => ipcRenderer.invoke("trx-get-daily-stats", filters),
  getTrxShiftIds: () => ipcRenderer.invoke("trx-get-shift-ids"),
  // Open Bills
  loadBills:    ()      => ipcRenderer.invoke("bills-load"),
  saveBills:    (list)  => ipcRenderer.invoke("bills-save", list),
  restoreBills: (list)  => ipcRenderer.invoke("bills-restore", list),
  clearBills:   ()      => ipcRenderer.invoke("bills-clear"),
  // Menu
  loadMenu:    ()      => ipcRenderer.invoke("menu-load"),
  upsertMenu:  (item)  => ipcRenderer.invoke("menu-upsert", item),
  deleteMenu:  (id)    => ipcRenderer.invoke("menu-delete", id),
  replaceMenu: (list)  => ipcRenderer.invoke("menu-replace", list),
  bulkUpsertMenu: (items) => ipcRenderer.invoke("menu-bulk-upsert", items),
  applyStock:  (deltas, meta) => ipcRenderer.invoke("apply-stock", deltas, meta),
  stockIn:     (payload) => ipcRenderer.invoke("stock-in", payload),
  stockInBatch: (payload) => ipcRenderer.invoke("stock-in-batch", payload),
  stockOpname: (rows, meta) => ipcRenderer.invoke("stock-opname", rows, meta),
  stockMovements: (q) => ipcRenderer.invoke("stock-movements", q),
  stockSummary: (itemType) => {
    if (itemType !== "menu" && itemType !== "bahan") return Promise.resolve({ ok: false, error: "Jenis item tidak valid" });
    return ipcRenderer.invoke("stock-summary", itemType);
  },
  stockSet:    (payload) => ipcRenderer.invoke("stock-set", payload),
  // Logo
  loadLogo:    ()      => ipcRenderer.invoke("logo-load"),
  saveLogo:    (data)  => ipcRenderer.invoke("logo-save", data),
  // QRIS
  loadQris:    ()      => ipcRenderer.invoke("qris-load"),
  saveQris:    (map)   => ipcRenderer.invoke("qris-save", map),
  deleteQris:  (key)   => ipcRenderer.invoke("qris-delete", key),
  // Users
  loadUsers:   ()      => ipcRenderer.invoke("users-load"),
  saveUsers:   (list)  => ipcRenderer.invoke("users-save", list),
  // Auth (password disimpan sebagai hash scrypt di main process)
  authLogin:          (payload) => ipcRenderer.invoke("auth-login", payload),
  authSessionClear:   () => ipcRenderer.invoke("auth-session-clear"),
  authSetPassword:    (payload) => ipcRenderer.invoke("auth-set-password", payload),
  authChangePassword: (payload) => ipcRenderer.invoke("auth-change-own-password", payload),
  authCreateUser:     (payload) => ipcRenderer.invoke("auth-create-user", payload),
  loadCustomers: () => ipcRenderer.invoke("customers-load"),
  saveCustomers: (list) => ipcRenderer.invoke("customers-save", list),
  customerTotals: () => ipcRenderer.invoke("customer-totals"),

    // Advanced feature storage (resep/HPP, bahan baku, supplier, loyalty tiers)
    loadResep: () => ipcRenderer.invoke("resep-load"),
    saveResep: (data) => ipcRenderer.invoke("resep-save", data),
    hitungUlangResep: () => ipcRenderer.invoke("resep-hitung-ulang"),
    loadBahanBaku: () => ipcRenderer.invoke("bahan-baku-load"),
    saveBahanBaku: (list) => ipcRenderer.invoke("bahan-baku-save", { list }),
    // Impor Excel: memang menimpa stok bahan existing (lihat EXCEL_TEMPLATE.md).
    saveBahanBakuOverwrite: (list) => ipcRenderer.invoke("bahan-baku-save", { list, overwriteStock: true }),
    // Satu pintu stok bahan baku di main process (Fase 7b).
    applyBahanUsage: (payload) => ipcRenderer.invoke("bahan-apply-usage", payload),
    applyBahanDelta: (deltas) => ipcRenderer.invoke("bahan-apply-usage", { deltas }),
    setBahanStock: (payload) => ipcRenderer.invoke("bahan-stock-set", payload),
    // Restock massal / set stok banyak baris — delta dihitung di main process
    // di dalam transaksi, bukan dari snapshot renderer.
    setBahanStockBatch: (payload) => ipcRenderer.invoke("bahan-stock-batch", payload),
    loadSupplier: () => ipcRenderer.invoke("supplier-load"),
    saveSupplier: (list) => ipcRenderer.invoke("supplier-save", list),
    loadLoyaltyTiers: () => ipcRenderer.invoke("loyalty-tiers-load"),
    saveLoyaltyTiers: (list) => ipcRenderer.invoke("loyalty-tiers-save", list),
  // Categories
  loadCats:    ()      => ipcRenderer.invoke("cats-load"),
  saveCats:    (list)  => ipcRenderer.invoke("cats-save", list),
  // Settings
  loadSettings: ()     => ipcRenderer.invoke("settings-load"),
  saveSettings: (d)    => ipcRenderer.invoke("settings-save", d),
  // CSV
  saveCSV:     (data)  => ipcRenderer.invoke("csv-save", data),
  // Backup & Restore
  backupStats:  ()      => ipcRenderer.invoke("backup-stats"),
  backupCreate: (target) => ipcRenderer.invoke("backup-create", target),
  backupPreview: (candidate) => ipcRenderer.invoke("backup-preview", candidate),
  backupSummary: (candidate) => ipcRenderer.invoke("backup-summary", candidate),
  backupRestore: (candidate) => ipcRenderer.invoke("backup-restore", candidate),
  backupListInternal: () => ipcRenderer.invoke("backup-list-internal"),
  backupOpenFolder: () => ipcRenderer.invoke("backup-open-folder"),
  backupRelaunch: () => ipcRenderer.invoke("backup-relaunch"),
  // Printer
  getPrinters:   ()    => ipcRenderer.invoke("get-printers"),
  openCashDrawer: (data) => ipcRenderer.invoke("open-cash-drawer", data),
  activityLogAppend: (data) => ipcRenderer.invoke("activity-log-append", data),
  activityLogList: (query) => ipcRenderer.invoke("activity-log-list", query),
  printReceiptEscPos: (data) => ipcRenderer.invoke("print-receipt-escpos", data),
  printReportEscPos: (data) => ipcRenderer.invoke("print-report-escpos", data),
  // shiftId: satu id, atau array id (urut terlama) untuk laporan Semua Shift.
  reportCloseDay: (shiftId) => {
    if (Array.isArray(shiftId)) {
      const valid = shiftId.length > 0 && shiftId.every((id) => typeof id === "string" && id.trim() && id.length <= 128);
      return valid ? ipcRenderer.invoke("report-close-day:get", shiftId) : Promise.resolve({ ok: false, error: "shiftId tidak valid" });
    }
    if (typeof shiftId !== "string" || !shiftId.trim() || shiftId.length > 128) {
      return Promise.resolve({ ok: false, error: "shiftId tidak valid" });
    }
    return ipcRenderer.invoke("report-close-day:get", shiftId.trim());
  },
  printCloseDayEscPos: (data) => {
    if (!data || typeof data !== "object" || !data.reportData || typeof data.reportData !== "object") {
      return Promise.resolve({ ok: false, error: "Data laporan tidak valid" });
    }
    return ipcRenderer.invoke("print-close-day-escpos", { reportData: data.reportData, printerName: String(data.printerName || ""), paperWidthMm: Number(data.paperWidthMm) || 80 });
  },
  renderCloseDayHtml: (data) => {
    if (!data || typeof data !== "object" || !data.reportData || typeof data.reportData !== "object") {
      return Promise.resolve({ ok: false, error: "Data laporan tidak valid" });
    }
    return ipcRenderer.invoke("report-close-day:render-html", { reportData: data.reportData, paperWidthMm: Number(data.paperWidthMm) || 80, format: data.format === "a4" ? "a4" : "receipt" });
  },
  nextCloseDayPrintNo: (shiftId) => {
    if (typeof shiftId !== "string" || !shiftId.trim() || shiftId.length > 128) {
      return Promise.resolve({ ok: false, error: "shiftId tidak valid" });
    }
    return ipcRenderer.invoke("report-close-day:next-print", shiftId.trim());
  },
  printReceipt:  (data)=> ipcRenderer.invoke("print-receipt", data),
    exportReportPdf: (data)=>ipcRenderer.invoke("export-report-pdf", data),
  // Shifts
  loadShifts:  ()      => ipcRenderer.invoke("shifts-load"),
  saveShifts:  (list)  => ipcRenderer.invoke("shifts-save", list),
  // Shift PERBAIKAN-UJI COBA: titik kembali transaksi & stok
  sandboxBegin: ()     => ipcRenderer.invoke("sandbox-begin"),
  sandboxEnd:   ()     => ipcRenderer.invoke("sandbox-end"),
  // License
  checkLicense:    ()      => ipcRenderer.invoke("license-check"),
  licenseState:    ()      => ipcRenderer.invoke("license-state"),
  activateLicense: (token) => ipcRenderer.invoke("license-activate", token),
  regenerateLicense: ()    => ipcRenderer.invoke("license-regenerate"),
  getHardwareId:   ()      => ipcRenderer.invoke("license-hwid"),
  onLicenseStatus: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("license-status", listener);
    return () => ipcRenderer.removeListener("license-status", listener);
  },
  // Device identity & cloud sync (PLAN-WEBSYNC)
  deviceIdentity:        ()     => ipcRenderer.invoke("device-identity"),
  deviceStatus:          ()     => ipcRenderer.invoke("device-status"),
  deviceSetBaseUrl:      (url)  => ipcRenderer.invoke("device-set-base-url", url),
  deviceSetMonitoring:   (enabled) => ipcRenderer.invoke("device-set-monitoring", enabled),
  deviceLocation:        ()     => ipcRenderer.invoke("device-location"),
  deviceSetShopLocation: (value) => ipcRenderer.invoke("device-set-shop-location", value),
  deviceRegister:        (opts) => ipcRenderer.invoke("device-register", opts),
  deviceCheckPairing:    ()     => ipcRenderer.invoke("device-check-pairing"),
  devicePushSync:        (batch)=> ipcRenderer.invoke("device-push-sync", batch),
  devicePushTransactions:()     => ipcRenderer.invoke("device-push-transactions"),
  deviceStockExchange: ()       => ipcRenderer.invoke("device-stock-exchange"),
  deviceAttendanceExchange: (payload) => ipcRenderer.invoke("device-attendance-exchange", payload),
  deviceRestockAck: (ack)       => ipcRenderer.invoke("device-restock-ack", ack),
  deviceClaimRestock: (eventId) => ipcRenderer.invoke("device-claim-restock", eventId),
  deviceApplyMenuRestock: (event) => ipcRenderer.invoke("device-apply-menu-restock", event),
  deviceClaimIngredientRestock: (event) => ipcRenderer.invoke("device-claim-ingredient-restock", event),
  deviceCompleteIngredientRestock: (eventId) => ipcRenderer.invoke("device-complete-ingredient-restock", eventId),
  devicePendingCount:    ()     => ipcRenderer.invoke("device-pending-count"),
  kdsSend: (tickets) => ipcRenderer.invoke("kds-send", tickets),
  kdsCancel: (sourceRef) => ipcRenderer.invoke("kds-cancel", sourceRef),
  kdsStatus: () => ipcRenderer.invoke("kds-status"),
  kdsRetry: () => ipcRenderer.invoke("kds-retry"),
  deviceCredential:      ()     => ipcRenderer.invoke("device-credential"),
  deviceRotateCredential:()     => ipcRenderer.invoke("device-rotate-credential"),
  deviceSetName:         (name) => ipcRenderer.invoke("device-set-name", name),
  onDeviceSyncEvent: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("device-sync-event", listener);
    return () => ipcRenderer.removeListener("device-sync-event", listener);
  },
  // Log crash (electron/crash-log.cjs)
  reportError: (report) => ipcRenderer.send("crash-report", report),
  showCrashLog: () => ipcRenderer.send("crash-log-show"),
  // Info
  getDataPath:  ()      => ipcRenderer.invoke("get-data-path"),
  processPayment: (data) => ipcRenderer.invoke("process-payment", data),
  onBarcodeScanned: (callback) => {
    const listener = (_event, code) => callback(code);
    ipcRenderer.on("barcode-scanned", listener);
    return () => ipcRenderer.removeListener("barcode-scanned", listener);
  },
  // Auto-update (electron/updater.cjs). Status: idle, disabled, checking,
  // available, not-available, downloading (+percent), downloaded, error.
  getUpdateState:   () => ipcRenderer.invoke("update-state"),
  checkForUpdates:  () => ipcRenderer.invoke("update-check"),
  installUpdateNow: () => ipcRenderer.invoke("update-install"),
  onUpdateStatus: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("update-status", listener);
    return () => ipcRenderer.removeListener("update-status", listener);
  }
};

contextBridge.exposeInMainWorld("kasirAPI", kasirAPI);
contextBridge.exposeInMainWorld("api", kasirAPI);
