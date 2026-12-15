import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";

const require = createRequire(import.meta.url);
const { createBackupRestoreService } = require("./backup-restore.cjs");
const nodeSqlite = require("node:sqlite");

// ---------------------------------------------------------------------------
// better-sqlite3 di-rebuild untuk ABI Electron, jadi tidak bisa di-require dari
// Node biasa (Vitest). Backup v2 benar-benar menyalin file SQLite, jadi test
// butuh mesin SQLite asli: kita suntik adapter tipis di atas `node:sqlite`
// (bawaan Node, tanpa dependency baru) yang meniru API yang dipakai modul.
// ---------------------------------------------------------------------------
class NodeSqliteStatement {
  constructor(stmt) { this.stmt = stmt; }
  run(...params) { return this.stmt.run(...params); }
  get(...params) { return this.stmt.get(...params); }
  all(...params) { return this.stmt.all(...params); }
}

class NodeSqliteDatabase {
  constructor(filename, options = {}) {
    this.inner = new nodeSqlite.DatabaseSync(filename, {
      readOnly: options.readonly === true,
      ...(options.fileMustExist ? {} : {}),
    });
  }
  prepare(sql) { return new NodeSqliteStatement(this.inner.prepare(sql)); }
  exec(sql) { return this.inner.exec(sql); }
  pragma(sql) {
    // better-sqlite3: PRAGMA yang mengembalikan nilai -> array of rows.
    if (/=/i.test(sql)) { const [key, value] = sql.split("="); this.inner.exec(`PRAGMA ${key.trim()} = ${value.trim()}`); return null; }
    return this.inner.prepare(`PRAGMA ${sql}`).all();
  }
  transaction(fn) {
    return (...args) => {
      this.inner.exec("BEGIN");
      try { const out = fn(...args); this.inner.exec("COMMIT"); return out; }
      catch (err) { try { this.inner.exec("ROLLBACK"); } catch { /* ignore */ } throw err; }
    };
  }
  async backup(dest) { return nodeSqlite.backup(this.inner, dest); }
  close() { return this.inner.close(); }
}

const dbPath = require.resolve("better-sqlite3");
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true, exports: NodeSqliteDatabase,
  children: [], paths: [],
};

// ---------------------------------------------------------------------------
// Gap #2 (prioritas 3) — backup-restore.cjs adalah modul paling kompleks dan
// paling berharga untuk dites: satu bug di sini bisa menghapus data warung.
// Semua dependency Electron disuntik sebagai stub lewat factory pattern.
// ---------------------------------------------------------------------------

let dir;
let files;
let harness;

function makeFiles(dir) {
  return {
    dataDir: dir,
    menu: path.join(dir, "menu.json"),
    cats: path.join(dir, "categories.json"),
    settings: path.join(dir, "settings.json"),
    users: path.join(dir, "users.json"),
    customers: path.join(dir, "customers.json"),
    qris: path.join(dir, "qris.json"),
    bills: path.join(dir, "open-bills.json"),
    shifts: path.join(dir, "shifts.json"),
    trx: path.join(dir, "transactions.json"),
    logo: path.join(dir, "logo.json"),
    resep: path.join(dir, "resep.json"),
    bahanBaku: path.join(dir, "bahan-baku.json"),
    supplier: path.join(dir, "supplier.json"),
    loyaltyTiers: path.join(dir, "loyalty-tiers.json"),
    db: path.join(dir, "kasir.db"),
    jsonBackups: path.join(dir, "json-backups"),
    wal: path.join(dir, "trx.wal"),
    backups: path.join(dir, "backups"),
  };
}

// Skema sama dengan initDB() di db.cjs — cukup untuk membuktikan bahwa tabel
// non-JSON (stock_movements, trx_deleted) dan kolom synced_at ikut terpulihkan.
const DB_SCHEMA = `
  CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, synced_at DATETIME);
  CREATE TABLE IF NOT EXISTS shifts (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, menu_id TEXT UNIQUE COLLATE NOCASE, kategori TEXT, stok REAL, data TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS stock_movements (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id TEXT, nama TEXT, type TEXT NOT NULL, delta REAL NOT NULL, stok_after REAL, ref TEXT, actor TEXT, note TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS trx_deleted (id TEXT PRIMARY KEY, data TEXT NOT NULL, deleted_at TEXT NOT NULL, stock_restored INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS activity_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL);
`;

// seedDb — isi kasir.db dengan data seperti warung sungguhan (tanggal asli,
// sebagian sudah sync, ada mutasi stok & tempat sampah).
function seedDb() {
  const db = new NodeSqliteDatabase(files.db);
  try {
    db.exec(DB_SCHEMA);
    db.prepare("INSERT INTO transactions (id, data, created_at, synced_at) VALUES (?, ?, ?, ?)").run("t1", JSON.stringify({ id: "t1", total: 10000 }), "2026-11-01 09:15:00", "2026-11-02 10:00:00.000Z");
    db.prepare("INSERT INTO transactions (id, data, created_at, synced_at) VALUES (?, ?, ?, ?)").run("t2", JSON.stringify({ id: "t2", total: 5000 }), "2026-11-03 11:30:00", null);
    db.prepare("INSERT INTO shifts (id, data, created_at) VALUES (?, ?, ?)").run("s1", JSON.stringify({ id: "s1", status: "closed" }), "2026-11-01 08:00:00");
    db.prepare("INSERT INTO products (id, menu_id, kategori, stok, data, created_at) VALUES (?, ?, ?, ?, ?, ?)").run("p1", "m1", "Minuman", 7, JSON.stringify({ id: "m1", nama: "Kopi" }), "2026-10-01 07:00:00");
    db.prepare("INSERT INTO stock_movements (product_id, nama, type, delta, stok_after, actor) VALUES (?, ?, ?, ?, ?, ?)").run("m1", "Kopi", "sale", -1, 7, "kasir");
    db.prepare("INSERT INTO trx_deleted (id, data, deleted_at, stock_restored) VALUES (?, ?, ?, ?)").run("d1", JSON.stringify({ id: "d1" }), "2026-11-04T02:00:00.000Z", 1);
    db.prepare("INSERT INTO activity_log (ts, actor, action, detail) VALUES (?, ?, ?, ?)").run("2026-11-01T10:00:00.000Z", "admin", "sales_report_export", JSON.stringify({ filename: "Sales.csv" }));
  } finally { db.close(); }
}

function makeHarness({ saveDialog, openDialog, loadMenu } = {}) {
  const registry = {};
  const events = [];
  const activityLog = [];
  let closed = 0;
  let inited = 0;
  let migrated = 0;
  let liveHandle = null;

  const svc = createBackupRestoreService({
    app: { relaunch: () => events.push("relaunch"), exit: (c) => events.push(`exit:${c}`) },
    ipcMain: { handle: (name, fn) => { registry[name] = fn; } },
    dialog: {
      showSaveDialog: saveDialog || (async () => ({ canceled: true })),
      showOpenDialog: openDialog || (async () => ({ canceled: true })),
    },
    files,
    ensureDir: () => { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); },
    rJSON: (file) => {
      if (!fs.existsSync(file)) return null;
      try { return JSON.parse(fs.readFileSync(file, "utf-8")); } catch { return null; }
    },
    atomicWrite: (file, data) => {
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
      fs.renameSync(tmp, file);
    },
    // Meniru database service: handle dibuka saat initDB, ditutup oleh closeDB.
    getDB: () => {
      if (!fs.existsSync(files.db)) return null;
      if (!liveHandle) liveHandle = new NodeSqliteDatabase(files.db);
      return liveHandle;
    },
    closeDB: () => { closed += 1; if (liveHandle) { try { liveHandle.close(); } catch { /* ignore */ } liveHandle = null; } },
    initDB: () => {
      inited += 1;
      if (liveHandle) { try { liveHandle.close(); } catch { /* ignore */ } liveHandle = null; }
      if (fs.existsSync(files.db)) liveHandle = new NodeSqliteDatabase(files.db);
    },
    migrateJSONToSQLite: () => { migrated += 1; },
    loadActivityLog: () => activityLog,
    loadMenu,
    restoreActivityLog: (entries) => { activityLog.splice(0, activityLog.length, ...entries); return entries.length; },
  });

  return {
    svc,
    registry,
    events,
    activityLog,
    // Tutup handle DB yang ditanam harness (service tidak mengekspos closeDB).
    closeLive: () => { if (liveHandle) { try { liveHandle.close(); } catch { /* ignore */ } liveHandle = null; } },
    getClosed: () => closed,
    getInited: () => inited,
    getMigrated: () => migrated,
  };
}

function seedFiles() {
  fs.writeFileSync(files.menu, JSON.stringify([{ id: "m1", nama: "Kopi" }, { id: "m2", nama: "Teh" }]), "utf-8");
  fs.writeFileSync(files.trx, JSON.stringify([{ id: "t1", total: 10000 }]), "utf-8");
  fs.writeFileSync(files.settings, JSON.stringify({ warungName: "Warung Bu Tini" }), "utf-8");
  fs.writeFileSync(files.users, JSON.stringify([{ username: "admin", password: "scrypt:x:y" }]), "utf-8");
}

// readStore — ambil satu baris kv_stores dari file .denposbak (undefined bila
// tidak ada / bukan file SQLite).
function readStore(filePath, key) {
  if (!isSqliteFile(filePath)) return undefined;
  const db = new NodeSqliteDatabase(filePath, { readonly: true });
  try {
    const row = db.prepare("SELECT json FROM kv_stores WHERE key = ?").get(key);
    return row ? JSON.parse(row.json) : undefined;
  } finally { db.close(); }
}

const readMeta = (filePath) => readStore(filePath, "__meta");

function readDb(filePath, sql, ...params) {
  const db = new NodeSqliteDatabase(filePath, { readonly: true });
  try { return db.prepare(sql).get(...params); } finally { db.close(); }
}

function isSqliteFile(filePath) {
  try {
    const head = Buffer.alloc(16);
    const fd = fs.openSync(filePath, "r");
    try { fs.readSync(fd, head, 0, 16, 0); } finally { fs.closeSync(fd); }
    return head.toString("latin1") === "SQLite format 3\u0000";
  } catch { return false; }
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "kasir-restore-test-"));
  files = makeFiles(dir);
  harness = makeHarness();
});

afterEach(() => {
  // Windows mengunci file SQLite yang masih terbuka. Tutup handle apa pun
  // sebelum folder sementara dihapus, kalau tidak rmSync -> EPERM.
  try { harness?.closeLive(); } catch { /* ignore */ }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("backup-restore.cjs: STORES", () => {
  it("mencakup semua store yang dipersistensikan termasuk data fitur lanjutan (14 pasangan key/file)", () => {
    expect(harness.svc.STORES).toHaveLength(14);
    expect(harness.svc.STORES.map(([key]) => key)).toEqual([
      "menu", "categories", "settings", "users", "customers",
      "qris", "bills", "shifts", "transactions", "logo",
      "resep", "bahanBaku", "supplier", "loyaltyTiers",
    ]);
  });

  it("v1: log SQLite tetap bisa dipulihkan dari file JSON lama", async () => {
    const savedLog = { id: 1, ts: "2026-12-01T10:00:00.000Z", actor: "admin", action: "sales_report_export", detail: { filename: "Sales.csv" } };
    const v1 = path.join(dir, "v1-log.json");
    fs.writeFileSync(v1, JSON.stringify({
      format: "kasir-warung-backup", version: 1, exportedAt: "2026-12-01T10:00:00.000Z",
      data: { menu: [], activityLog: [savedLog] },
    }), "utf-8");

    const preview = await harness.svc.previewBackup(v1);
    expect(preview.ok).toBe(true);
    expect(preview.version).toBe(1);
    expect(preview.counts.activityLog).toBe(1);

    const restored = await harness.svc.restoreBackup(v1);
    expect(restored.ok).toBe(true);
    expect(harness.activityLog).toHaveLength(1);
    expect(harness.activityLog[0].action).toBe("sales_report_export");
  });
});

describe("backup-restore.cjs: stats", () => {
  it("melaporkan jumlah tiap store dan dataDir", () => {
    seedFiles();
    const res = harness.svc.stats();
    expect(res.ok).toBe(true);
    expect(res.dataDir).toBe(dir);
    expect(res.counts.menu).toBe(2);
    expect(res.counts.transactions).toBe(1);
    expect(res.counts.settings).toBe(1);
    expect(res.dbExists).toBe(false);
  });

  it("store yang belum ada dianggap kosong (array -> 0, objek -> 0), bukan error", () => {
    const res = harness.svc.stats();
    expect(res.ok).toBe(true);
    expect(res.counts.menu).toBe(0);
    expect(res.counts.settings).toBe(0);
    expect(res.counts.logo).toBe(0);
  });
});

describe("backup-restore.cjs: createBackup (v2)", () => {
  it("menu dari SQLite menang atas menu.json dan tidak menimpa item dengan file basi", async () => {
    seedFiles(); // menu.json berisi 2 item lama
    const fromDb = [{ id: "kopi", nama: "Kopi Susu", stok: 5 }];
    harness = makeHarness({ loadMenu: () => fromDb });
    const target = path.join(dir, "db-wins.denposbak");
    const res = await harness.svc.createBackup(target, { keepInternal: false });
    expect(res.counts.menu).toBe(1);
    expect(readStore(target, "menu")).toEqual(fromDb);
  });

  it("fallback ke menu.json hanya bila reader DB mengembalikan null", async () => {
    seedFiles();
    harness = makeHarness({ loadMenu: () => null });
    const target = path.join(dir, "fallback.denposbak");
    const res = await harness.svc.createBackup(target, { keepInternal: false });
    expect(res.counts.menu).toBe(2);
  });

  it("reader DB yang melempar error tidak menggagalkan seluruh backup", async () => {
    seedFiles();
    harness = makeHarness({ loadMenu: () => { throw new Error("db tertutup"); } });
    const target = path.join(dir, "reader-error.denposbak");
    const res = await harness.svc.createBackup(target, { keepInternal: false });
    expect(res.ok).toBe(true);
    expect(res.counts.menu).toBe(2);
  });

  it("main.cjs benar-benar menyuntik loadMenu dari tabel products", () => {
    const source = fs.readFileSync(path.join(import.meta.dirname, "main.cjs"), "utf-8");
    expect(source).toMatch(/createBackupRestoreService\(\{[^}]*loadMenu:\s*database\.loadMenuList/);
  });

  it("menu dibaca dari tabel products (SQLite), bukan dari menu.json yang basi", async () => {
    // menu.json sengaja kosong: sumber kebenaran menu sekarang tabel products.
    fs.writeFileSync(files.menu, "[]", "utf-8");
    const fromDb = [{ id: "p1", nama: "Kopi Susu" }, { id: "p2", nama: "Roti" }, { id: "p3", nama: "Teh" }];
    harness = makeHarness({ loadMenu: () => fromDb });
    const target = path.join(dir, "menu-db-emptyjson.denposbak");
    const res = await harness.svc.createBackup(target, { keepInternal: false });
    expect(res.ok).toBe(true);
    expect(res.counts.menu).toBe(3);
    expect(readStore(target, "menu")).toEqual(fromDb);
  });

  it("menulis SATU file SQLite (.denposbak), bukan string JSON raksasa", async () => {
    seedFiles();
    const target = path.join(dir, "out.denposbak");
    const res = await harness.svc.createBackup(target, { keepInternal: false });

    expect(res.ok).toBe(true);
    expect(res.filePath).toBe(target);
    expect(res.counts.menu).toBe(2);
    expect(res.total).toBeGreaterThanOrEqual(4);
    expect(fs.existsSync(target)).toBe(true);
    expect(isSqliteFile(target)).toBe(true);

    // Isi file: metadata + store JSON kecil, dan TIDAK ada string data raksasa.
    const meta = readMeta(target);
    expect(meta.format).toBe("kasir-warung-backup");
    expect(meta.version).toBe(2);
    expect(meta.exportedAt).toBeTruthy();
    expect(meta.counts.menu).toBe(2);
    expect(readStore(target, "menu")).toHaveLength(2);
    expect(readStore(target, "settings")).toEqual({ warungName: "Warung Bu Tini" });
    // Tanpa sisa file .tmp / sidecar.
    expect(fs.readdirSync(dir).filter((f) => f.includes(".tmp"))).toHaveLength(0);
  });

  it("transaksi & shift TIDAK diduplikasi ke kv_stores (penyebab 'Invalid string length')", async () => {
    seedDb();
    const target = path.join(dir, "db-only.denposbak");
    const res = await harness.svc.createBackup(target, { keepInternal: false });
    expect(res.ok).toBe(true);
    expect(res.counts.transactions).toBe(2);
    expect(res.counts.shifts).toBe(1);
    // Datanya ada di salinan kasir.db, bukan di baris kv_stores.
    expect(readStore(target, "transactions")).toBeUndefined();
    expect(readStore(target, "shifts")).toBeUndefined();
    const db = new NodeSqliteDatabase(target, { readonly: true });
    try { expect(db.prepare("SELECT COUNT(*) AS n FROM transactions").get().n).toBe(2); }
    finally { db.close(); }
  });

  it("membuat salinan internal di folder backups secara default", async () => {
    seedFiles();
    const res = await harness.svc.createBackup(path.join(dir, "out.denposbak"));
    expect(res.internalCopy).toBeTruthy();
    expect(fs.existsSync(res.internalCopy)).toBe(true);
    expect(path.basename(res.internalCopy)).toMatch(/^full_.*\.denposbak$/);
  });

  it("store kosong tetap ditulis dengan bentuk yang benar (array vs objek)", async () => {
    const target = path.join(dir, "empty.denposbak");
    const res = await harness.svc.createBackup(target, { keepInternal: false });
    expect(res.ok).toBe(true);
    expect(readStore(target, "menu")).toEqual([]);
    expect(readStore(target, "settings")).toEqual({});
    expect(readStore(target, "logo")).toEqual({});
  });

  it("dialog dibatalkan -> ok:false canceled:true tanpa menulis file", async () => {
    seedFiles();
    const target = path.join(dir, "should-not-exist.denposbak");
    const res = await harness.svc.createBackup(undefined, { keepInternal: false });
    expect(res).toEqual({ ok: false, canceled: true });
    expect(fs.existsSync(target)).toBe(false);
  });

  it("memakai path dari dialog bila target tidak diberikan", async () => {
    seedFiles();
    const chosen = path.join(dir, "from-dialog.denposbak");
    const h = makeHarness({ saveDialog: async () => ({ canceled: false, filePath: chosen }) });
    const res = await h.svc.createBackup(undefined, { keepInternal: false });
    expect(res.ok).toBe(true);
    expect(res.filePath).toBe(chosen);
    expect(fs.existsSync(chosen)).toBe(true);
  });
});

describe("backup-restore.cjs: listInternalBackups", () => {
  it("mengembalikan daftar kosong bila folder belum ada", () => {
    expect(harness.svc.listInternalBackups()).toEqual({ ok: true, backups: [] });
  });

  it("hanya menampilkan full_*.*, terbaru lebih dulu", async () => {
    seedFiles();
    await harness.svc.createBackup(path.join(dir, "a.denposbak"));
    await harness.svc.createBackup(path.join(dir, "b.denposbak"));
    // File lain di folder yang sama tidak boleh ikut terdaftar.
    fs.writeFileSync(path.join(files.backups, "trx_2026-01-01.json"), "[]", "utf-8");
    fs.writeFileSync(path.join(files.backups, "kasir_2026-01-01.db"), "x", "utf-8");

    const res = harness.svc.listInternalBackups();
    expect(res.ok).toBe(true);
    expect(res.backups).toHaveLength(2);
    expect(res.backups.every((b) => b.file.startsWith("full_"))).toBe(true);
    expect(res.backups[0].at >= res.backups[1].at).toBe(true);
  });
});

describe("backup-restore.cjs: previewBackup", () => {
  it("meringkas file backup v2 tanpa menyentuh data hidup", async () => {
    seedFiles();
    seedDb();
    const target = path.join(dir, "b.denposbak");
    await harness.svc.createBackup(target, { keepInternal: false });

    const res = await harness.svc.previewBackup(target);
    expect(res.ok).toBe(true);
    expect(res.counts.menu).toBe(2);
    expect(res.counts.transactions).toBe(2);
    expect(res.counts.activityLog).toBe(1);
    expect(res.empty).toBe(false);
    expect(res.version).toBe(2);
    expect(res.exportedAt).toBeTruthy();
    // Data hidup tidak berubah.
    expect(JSON.parse(fs.readFileSync(files.menu, "utf-8"))).toHaveLength(2);
  });

  it("menerima file JSON v1 mentah (tanpa envelope format)", async () => {
    const bare = path.join(dir, "bare.json");
    fs.writeFileSync(bare, JSON.stringify({ menu: [{ id: 1 }, { id: 2 }, { id: 3 }], users: [] }), "utf-8");
    const res = await harness.svc.previewBackup(bare);
    expect(res.ok).toBe(true);
    expect(res.counts.menu).toBe(3);
    expect(res.counts.users).toBe(0);
    expect(res.version).toBe(1);
  });

  it("menandai backup kosong sebagai empty", async () => {
    const empty = path.join(dir, "empty.json");
    fs.writeFileSync(empty, JSON.stringify({ menu: [], settings: {} }), "utf-8");
    const res = await harness.svc.previewBackup(empty);
    expect(res.ok).toBe(true);
    expect(res.empty).toBe(true);
  });

  it("file tidak ada / JSON rusak -> ok:false dengan pesan, tidak melempar", async () => {
    const missing = await harness.svc.previewBackup(path.join(dir, "tidak-ada.json"));
    expect(missing.ok).toBe(false);
    expect(missing.error).toMatch(/Gagal membaca file backup/);

    const broken = path.join(dir, "broken.json");
    fs.writeFileSync(broken, "{ bukan json", "utf-8");
    const res = await harness.svc.previewBackup(broken);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Gagal membaca file backup/);
  });

  it("file berisi array (bukan objek) ditolak", async () => {
    const arr = path.join(dir, "arr.json");
    fs.writeFileSync(arr, JSON.stringify([1, 2, 3]), "utf-8");
    const res = await harness.svc.previewBackup(arr);
    expect(res.ok).toBe(false);
    expect(res.error).toBe("File backup tidak berisi data");
  });

  it("file .denposbak rusak / bukan SQLite ditolak dengan pesan jelas", async () => {
    const fake = path.join(dir, "palsu.denposbak");
    fs.writeFileSync(fake, "bukan database sama sekali", "utf-8");
    const res = await harness.svc.previewBackup(fake);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Gagal membaca file backup/);
  });

  it("dialog dibatalkan -> ok:false canceled:true", async () => {
    const res = await harness.svc.previewBackup(undefined);
    expect(res).toEqual({ ok: false, canceled: true });
  });
});

describe("backup-restore.cjs: restoreBackup (v2)", () => {
  // Backup lengkap dengan DB sungguhan: v2 harus mengembalikan tabel-tabel
  // yang dulu hilang di jalur v1 (stock_movements, trx_deleted, synced_at).
  async function backupWithDb() {
    seedFiles();
    seedDb();
    const target = path.join(dir, "backup.denposbak");
    const res = await harness.svc.createBackup(target, { keepInternal: false });
    expect(res.ok).toBe(true);
    return target;
  }

  it("KUNCI: memulihkan SEMUA tabel dan tanggal asli (bukan sekarang)", async () => {
    // Tanggal fixture sengaja di masa lalu: created_at yang "diperbaiki" menjadi
    // waktu restore berarti migrasi JSON ikut jalan (bug yang harus dicegah).
    const target = await backupWithDb();

    // Setelah backup: data berubah (transaksi baru, mutasi, hapus, sync).
    const live = new NodeSqliteDatabase(files.db);
    live.prepare("INSERT INTO transactions (id, data) VALUES (?, ?)").run("baru", JSON.stringify({ id: "baru", total: 1 }));
    live.prepare("UPDATE transactions SET synced_at = ? WHERE id = ?").run("2026-12-01T00:00:00.000Z", "t2");
    live.prepare("DELETE FROM stock_movements").run();
    live.prepare("DELETE FROM trx_deleted").run();
    live.close();

    const res = await harness.svc.restoreBackup(target);
    expect(res.ok).toBe(true);
    expect(res.version).toBe(2);

    // 1. Jumlah baris seluruh tabel sama seperti saat backup.
    expect(readDb(files.db, "SELECT COUNT(*) AS n FROM transactions").n).toBe(2);
    expect(readDb(files.db, "SELECT COUNT(*) AS n FROM shifts").n).toBe(1);
    expect(readDb(files.db, "SELECT COUNT(*) AS n FROM products").n).toBe(1);
    expect(readDb(files.db, "SELECT COUNT(*) AS n FROM stock_movements").n).toBe(1);
    expect(readDb(files.db, "SELECT COUNT(*) AS n FROM trx_deleted").n).toBe(1);
    expect(readDb(files.db, "SELECT COUNT(*) AS n FROM activity_log").n).toBe(1);

    // 2. Transaksi tambahan setelah backup hilang.
    expect(readDb(files.db, "SELECT id FROM transactions WHERE id = ?", "baru")).toBeUndefined();

    // 3. Tanggal & penanda sync kembali seperti semula.
    const t1 = readDb(files.db, "SELECT created_at, synced_at FROM transactions WHERE id = ?", "t1");
    expect(t1.created_at).toBe("2026-11-01 09:15:00");
    expect(t1.synced_at).toBe("2026-11-02 10:00:00.000Z");
    const t2 = readDb(files.db, "SELECT synced_at FROM transactions WHERE id = ?", "t2");
    expect(t2.synced_at).toBeNull();
    expect(readDb(files.db, "SELECT deleted_at, stock_restored FROM trx_deleted WHERE id = ?", "d1").stock_restored).toBe(1);

    // 4. Store JSON terpulihkan ke file aslinya.
    expect(JSON.parse(fs.readFileSync(files.menu, "utf-8"))).toEqual([{ id: "m1", nama: "Kopi" }, { id: "m2", nama: "Teh" }]);
    expect(JSON.parse(fs.readFileSync(files.settings, "utf-8")).warungName).toBe("Warung Bu Tini");

    // 5. Tabel transport kv_stores dibuang dari kasir.db hasil restore.
    expect(readDb(files.db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", "kv_stores")).toBeUndefined();
    // 6. Tidak ada sisa file .tmp / -wal yang menahan lock.
    expect(fs.readdirSync(dir).filter((f) => f.includes(".tmp"))).toHaveLength(0);
  });

  it("tidak memanggil migrateJSONToSQLite (itu yang menghilangkan tabel)", async () => {
    const target = await backupWithDb();
    const res = await harness.svc.restoreBackup(target);
    expect(res.ok).toBe(true);
    expect(harness.getMigrated()).toBe(0);
    expect(harness.getClosed()).toBe(1);
    expect(harness.getInited()).toBe(1);
    expect(res.dbReopened).toBe(true);
  });

  it("KUNCI: safety backup berupa salinan DB asli sebelum menimpa", async () => {
    const target = await backupWithDb();
    const live = new NodeSqliteDatabase(files.db);
    live.prepare("INSERT INTO transactions (id, data) VALUES (?, ?)").run("pre", JSON.stringify({ id: "pre" }));
    live.close();

    const res = await harness.svc.restoreBackup(target);
    expect(res.ok).toBe(true);
    expect(path.basename(res.safetyPath)).toMatch(/^pre-restore_.*\.db$/);
    // Safety backup DB disimpan terpisah dari snapshot manual (folder jsonBackups).
    expect(path.dirname(res.safetyPath)).toBe(files.jsonBackups);
    expect(isSqliteFile(res.safetyPath)).toBe(true);
    // Salinan pengaman merekam kondisi SEBELUM restore (3 transaksi).
    expect(readDb(res.safetyPath, "SELECT COUNT(*) AS n FROM transactions").n).toBe(3);
    // Data hidup setelah restore = isi backup (2 transaksi).
    expect(readDb(files.db, "SELECT COUNT(*) AS n FROM transactions").n).toBe(2);
  });

  it("KUNCI: file rusak / bukan SQLite ditolak, kasir.db tidak berubah", async () => {
    seedFiles();
    seedDb();
    const dbBefore = fs.readFileSync(files.db);
    const menuBefore = fs.readFileSync(files.menu, "utf-8");

    // a. Sampah biasa, b. header SQLite palsu.
    const junk = path.join(dir, "sampah.denposbak");
    fs.writeFileSync(junk, "ini bukan database", "utf-8");
    const fakeHeader = path.join(dir, "header-palsu.denposbak");
    fs.writeFileSync(fakeHeader, "SQLite format 3\u0000" + "x".repeat(4096), "utf-8");

    for (const file of [junk, fakeHeader]) {
      const res = await harness.svc.restoreBackup(file);
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
      expect(fs.readFileSync(files.menu, "utf-8")).toBe(menuBefore);
      expect(fs.readFileSync(files.db)).toEqual(dbBefore);
    }
    expect(fs.existsSync(path.join(files.jsonBackups, "x"))).toBe(false);
    expect(harness.getClosed()).toBe(0);
  });

  it("file SQLite tanpa kv_stores / __meta ditolak", async () => {
    seedFiles();
    const alien = path.join(dir, "alien.denposbak");
    const db = new NodeSqliteDatabase(alien);
    db.exec("CREATE TABLE transactions (id TEXT PRIMARY KEY, data TEXT NOT NULL)");
    db.close();

    const res = await harness.svc.restoreBackup(alien);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/struktur DEN POS/);
    expect(JSON.parse(fs.readFileSync(files.menu, "utf-8"))).toHaveLength(2);
  });

  it("instalasi tanpa kasir.db tetap bisa backup & restore store JSON", async () => {
    seedFiles();
    const target = path.join(dir, "tanpa-db.denposbak");
    const made = await harness.svc.createBackup(target, { keepInternal: false });
    expect(made.ok).toBe(true);
    expect(made.counts.transactions).toBe(0);
    const meta = readStore(target, "__meta");
    expect(meta.hasDatabase).toBe(false);

    fs.writeFileSync(files.menu, "[]", "utf-8");
    const res = await harness.svc.restoreBackup(target);
    expect(res.ok).toBe(true);
    expect(JSON.parse(fs.readFileSync(files.menu, "utf-8"))).toHaveLength(2);
    expect(res.safetyPath).toBeNull();
  });

  it("menghapus WAL lama dan mengembalikan restartRecommended", async () => {
    const target = await backupWithDb();
    fs.writeFileSync(files.wal, "{}\n", "utf-8");
    const res = await harness.svc.restoreBackup(target);
    expect(res.ok).toBe(true);
    expect(fs.existsSync(files.wal)).toBe(false);
    expect(res.restartRecommended).toBe(true);
    expect(res.filePath).toBe(target);
  });

  it("menolak restore dari file yang sama dengan kasir.db", async () => {
    await backupWithDb();
    const before = fs.readFileSync(files.db);
    const res = await harness.svc.restoreBackup(files.db);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/kasir\.db/);
    expect(fs.readFileSync(files.db)).toEqual(before);
  });

  it("dialog dibatalkan -> ok:false canceled:true", async () => {
    seedFiles();
    expect(await harness.svc.restoreBackup(undefined)).toEqual({ ok: false, canceled: true });
  });
});

describe("backup-restore.cjs: restoreBackup v1 (kompatibilitas)", () => {
  it("KUNCI: memulihkan store JSON v1 dan tetap memanggil migrate JSON", async () => {
    seedFiles();
    const target = path.join(dir, "lama.json");
    await harness.svc.createBackup(target, { keepInternal: false });
    // createBackup selalu v2; buat file v1 sungguhan secara manual.
    const v1 = path.join(dir, "v1.json");
    fs.writeFileSync(v1, JSON.stringify({
      format: "kasir-warung-backup", version: 1, exportedAt: "2026-01-01T00:00:00.000Z",
      data: { menu: [{ id: "m1", nama: "Kopi" }, { id: "m2", nama: "Teh" }], settings: { warungName: "Warung Bu Tini" } },
    }), "utf-8");

    fs.writeFileSync(files.menu, "[]", "utf-8");
    const res = await harness.svc.restoreBackup(v1);
    expect(res.ok).toBe(true);
    expect(res.version).toBe(1);
    expect(JSON.parse(fs.readFileSync(files.menu, "utf-8")).map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(JSON.parse(fs.readFileSync(files.settings, "utf-8")).warungName).toBe("Warung Bu Tini");
    // Jalur v1 memang masih memakai migrasi JSON (batas ukuran string V8).
    expect(harness.getMigrated()).toBe(1);
    expect(harness.getClosed()).toBe(1);
  });

  it("key store yang TIDAK ada di file backup dibiarkan apa adanya", async () => {
    seedFiles();
    fs.writeFileSync(files.logo, JSON.stringify({ data: "logo-lama" }), "utf-8");
    // Backup sengaja hanya berisi `menu` -> `logo` bukan bagian dari restore.
    const partial = path.join(dir, "partial.json");
    fs.writeFileSync(partial, JSON.stringify({ menu: [{ id: "X" }] }), "utf-8");

    const res = await harness.svc.restoreBackup(partial);
    expect(res.ok).toBe(true);
    // `menu` ditimpa, tetapi `logo` harus tetap utuh.
    expect(JSON.parse(fs.readFileSync(files.menu, "utf-8"))).toEqual([{ id: "X" }]);
    expect(JSON.parse(fs.readFileSync(files.logo, "utf-8")).data).toBe("logo-lama");
  });

  it("file backup rusak -> ok:false dan data hidup TIDAK tersentuh", async () => {
    seedFiles();
    const before = fs.readFileSync(files.menu, "utf-8");
    const broken = path.join(dir, "broken.json");
    fs.writeFileSync(broken, "{ bukan json", "utf-8");

    const res = await harness.svc.restoreBackup(broken);
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
    expect(fs.readFileSync(files.menu, "utf-8")).toBe(before);
  });

  it("file berisi array ditolak tanpa menyentuh data", async () => {
    seedFiles();
    const arr = path.join(dir, "arr.json");
    fs.writeFileSync(arr, "[1,2,3]", "utf-8");
    const res = await harness.svc.restoreBackup(arr);
    expect(res.ok).toBe(false);
    expect(res.error).toBe("File backup tidak berisi data");
  });
});
describe("backup-restore.cjs: registerHandlers", () => {
  it("mendaftarkan semua kanal backup", () => {
    harness.svc.registerHandlers();
    expect(Object.keys(harness.registry).sort()).toEqual([
      "backup-create", "backup-list-internal", "backup-open-folder",
      "backup-preview", "backup-relaunch", "backup-restore", "backup-stats", "backup-summary",
    ]);
  });

  it("backup-relaunch memanggil relaunch lalu exit(0)", () => {
    harness.svc.registerHandlers();
    expect(harness.registry["backup-relaunch"]()).toEqual({ ok: true });
    expect(harness.events).toEqual(["relaunch", "exit:0"]);
  });

  it("backup-open-folder melaporkan error dengan rapi (tanpa Electron asli)", async () => {
    harness.svc.registerHandlers();
    const res = await harness.registry["backup-open-folder"]();
    // `require("electron")` di luar runtime Electron tidak punya .shell -> error
    // ditangkap, bukan dilempar ke renderer.
    expect(res.ok).toBe(false);
    expect(typeof res.error).toBe("string");
  });
});
