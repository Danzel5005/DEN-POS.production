// Modul database DEN POS — satu pintu untuk SQLite, dipecah per domain.
// Peta modul & aturan kontrak ada di electron/db/README.md.
const { runMigrations } = require("./migrations.cjs");
const { toSqlUtc, localDayRangeUtc } = require("./time.cjs");

function createDatabaseService({ ipcMain, files, ensureDir, rJSON, atomicWrite, walAppend, walClear, isAdminSession = () => false }) {
  // Konteks tunggal yang dibagikan ke semua modul domain. `ctx.db` diisi
  // initDB() dan dikosongkan closeDB(), persis seperti variabel `db` dulu.
  const ctx = { db: null, files, ensureDir, rJSON, atomicWrite, walAppend, walClear, isAdminSession, toSqlUtc, localDayRangeUtc, runMigrations };

  // ensureColumn — tambah kolom hanya jika belum ada (idempoten, aman dijalankan
  // tiap start). Dipakai untuk migrasi ringan tanpa tool migration eksternal.
  function ensureColumn(table, column, type) {
    if (!ctx.db) return false;
    try {
      const cols = ctx.db.prepare(`PRAGMA table_info(${table})`).all();
      if (cols.some((c) => c.name === column)) return false;
      ctx.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      console.log(`[DB] Migrated: added ${table}.${column}`);
      return true;
    } catch (err) {
      console.error(`[DB] ensureColumn ${table}.${column} failed:`, err.message);
      return false;
    }
  }

  const { create: createReplaceAll } = require("./replace-all.cjs");
  const { create: createProducts } = require("./products.cjs");
  const { create: createIngredients } = require("./ingredients.cjs");
  const { create: createShifts } = require("./shifts.cjs");
  const { create: createTransactions } = require("./transactions.cjs");
  const { create: createTrash } = require("./trash.cjs");
  const { create: createActivityLog } = require("./activity-log.cjs");
  const { create: createSandbox } = require("./sandbox.cjs");

  // Urutan pembuatan tidak penting (ctx bersifat mutable), tapi register()
  // baru dipanggil setelah semua modul mengisi ctx.
  const replaceAllModule = createReplaceAll(ctx);
  const products = createProducts(ctx);
  const ingredients = createIngredients(ctx);
  const shifts = createShifts(ctx);
  const transactions = createTransactions(ctx);
  const trash = createTrash(ctx);
  const activityLog = createActivityLog(ctx);
  const sandbox = createSandbox(ctx);

  Object.assign(ctx, replaceAllModule, products, ingredients, shifts, transactions, trash, activityLog, sandbox);

  const modules = [activityLog, sandbox, products, ingredients, shifts, trash, transactions];

  function registerHandlers() {
    for (const mod of modules) mod.register(ipcMain);
  }

  function initDB() {
    try {
      console.log("[Main] Loading better-sqlite3...");
      const Database = require("better-sqlite3");
      console.log("[Main] better-sqlite3 loaded");
      ensureDir();
      console.log("[Main] DATA_DIR:", files.dataDir);
      console.log("[Main] FILES.db:", files.db);
      console.log("[Main] Opening database...");
      ctx.db = new Database(files.db);
      console.log("[Main] Database opened");
      ctx.db.pragma("journal_mode = WAL");
      console.log("[Main] WAL mode set");
      ctx.db.exec(`
        CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, synced_at DATETIME);
        CREATE TABLE IF NOT EXISTS shifts (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS products (
          id TEXT PRIMARY KEY,
          menu_id TEXT UNIQUE COLLATE NOCASE,
          kategori TEXT,
          stok REAL,
          data TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS stock_movements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          product_id TEXT,
          nama TEXT,
          type TEXT NOT NULL,
          delta REAL NOT NULL,
          stok_after REAL,
          ref TEXT,
          actor TEXT,
          note TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          item_type TEXT DEFAULT 'menu'
        );
        CREATE TABLE IF NOT EXISTS trx_deleted (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          deleted_at TEXT NOT NULL,
          stock_restored INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS trx_sync_deleted (
          id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          data TEXT NOT NULL,
          synced_at DATETIME,
          PRIMARY KEY (id, created_at)
        );
        CREATE TABLE IF NOT EXISTS remote_restock_events (
          event_id TEXT PRIMARY KEY,
          item_type TEXT NOT NULL,
          item_id TEXT NOT NULL,
          item_name TEXT NOT NULL,
          qty REAL NOT NULL,
          status TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS activity_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ts TEXT NOT NULL,
          actor TEXT NOT NULL,
          action TEXT NOT NULL,
          detail TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_trx_created ON transactions(created_at);
        CREATE INDEX IF NOT EXISTS idx_shifts_created ON shifts(created_at);
        CREATE INDEX IF NOT EXISTS idx_trx_created_date ON transactions(date(created_at));
        CREATE INDEX IF NOT EXISTS idx_products_menu_id ON products(menu_id);
        CREATE INDEX IF NOT EXISTS idx_products_kategori ON products(kategori);
        CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_trx_deleted_at ON trx_deleted(deleted_at);
        CREATE INDEX IF NOT EXISTS idx_activity_log_ts ON activity_log(ts DESC, id DESC);
      `);
      console.log("[Main] Tables created");
      // Migrasi ringan untuk DB lama (file sudah ada sebelum kolom ditambahkan).
      // CREATE TABLE IF NOT EXISTS tidak mengubah tabel yang sudah ada.
      ensureColumn("transactions", "synced_at", "DATETIME");
      // Mutasi bahan baku berbagi tabel dengan menu; baris lama otomatis 'menu'.
      ensureColumn("stock_movements", "item_type", "TEXT DEFAULT 'menu'");
      // Migrasi berversi (PRAGMA user_version). Gagal migrasi TIDAK boleh
      // membuat aplikasi tidak bisa dibuka: runMigrations mencatat errornya dan
      // membiarkan user_version tidak naik (dicoba lagi pada start berikutnya).
      // try/catch di sini hanya jaring pengaman terakhir agar initDB tetap true.
      try { runMigrations(ctx.db); }
      catch (err) { console.error("[DB] Migrasi gagal:", err.message); }
      ctx.purgeTrash();
      // Buat indeks setelah migrasi kolom agar DB lama (yang belum memiliki
      // synced_at) tetap bisa dibuka. Sebelumnya CREATE INDEX di blok awal
      // membuat initDB gagal sebelum ensureColumn sempat berjalan.
      ctx.db.exec("CREATE INDEX IF NOT EXISTS idx_trx_synced ON transactions(synced_at)");
      console.log("[DB] SQLite initialized successfully");
      return true;
    } catch (err) {
      console.error("[DB] Failed to initialize SQLite:", err.message, err.stack);
      return false;
    }
  }

  function closeDB() {
    if (ctx.db) { ctx.db.close(); ctx.db = null; }
  }

  // getDB — pegangan (handle) SQLite untuk layanan backup. Dipakai lewat
  // `ctx.db.backup(path)` (online backup, aman saat WAL) dan untuk menyalin DB
  // utuh sebagai file, bukan lewat JSON. Null = jalur fallback JSON.
  function getDB() {
    return ctx.db;
  }
  return {
    initDB, migrateJSONToSQLite: transactions.migrateJSONToSQLite,
    migrateMenuToProducts: products.migrateMenuToProducts,
    migrateBahanToIngredients: ingredients.migrateBahanToIngredients,
    koreksiBahanNol: ingredients.koreksiBahanNol,
    hitungUlangPemakaian: ingredients.hitungUlangPemakaian,
    closeDB, getDB, registerHandlers,
    applyStockDelta: products.applyStockDelta,
    applyIngredientDelta: ingredients.applyIngredientDelta,
    loadBahanList: ingredients.loadBahanList,
    ingredientsEnabled: ingredients.ingredientsEnabled,
    recipeMenuStock: ingredients.recipeMenuStock,
    ingredientMenus: ingredients.ingredientMenus,
    replaceBahanList: ingredients.replaceBahanList,
    saveBahanList: ingredients.saveBahanList,
    applyRemoteMenuRestock: products.applyRemoteMenuRestock,
    claimIngredientRestock: ingredients.claimIngredientRestock,
    completeIngredientRestock: ingredients.completeIngredientRestock,
    loadMenuList: products.loadMenuList,
    replaceMenuList: products.replaceMenuList,
    restoreStockFromTrx: products.restoreStockFromTrx,
    loadTrx: transactions.loadTrx,
    loadShifts: shifts.loadShifts,
    loadActivityLog: activityLog.loadActivityLog,
    restoreActivityLog: activityLog.restoreActivityLog,
    countUnsyncedTransactions: transactions.countUnsyncedTransactions,
    listUnsyncedTransactions: transactions.listUnsyncedTransactions,
    markTransactionsSynced: transactions.markTransactionsSynced,
    sandboxActive: sandbox.sandboxActive,
    sandboxRecover: sandbox.sandboxRecover,
  };
}

module.exports = { createDatabaseService };
