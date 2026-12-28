import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";

const require = createRequire(import.meta.url);
const { DatabaseSync, backup } = require("node:sqlite");

// Agregat stok & cursor log memakai SQL (JOIN, row value, DEFAULT kolom) yang
// tidak dimodelkan FakeDatabase, jadi tes ini memakai SQLite asli bawaan Node.
// better-sqlite3 di-rebuild untuk ABI Electron sehingga tidak bisa dipakai di sini.
class NodeSqlite {
  constructor(file) { this.inner = new DatabaseSync(file); this.depth = 0; }
  prepare(sql) { return this.inner.prepare(sql); }
  exec(sql) { return this.inner.exec(sql); }
  pragma(sql) { return this.inner.prepare(`PRAGMA ${sql}`).all(); }
  transaction(fn) {
    return (...args) => {
      const name = `sp${this.depth++}`;
      this.inner.exec(`SAVEPOINT ${name}`);
      try { const out = fn(...args); this.inner.exec(`RELEASE ${name}`); return out; }
      catch (err) { this.inner.exec(`ROLLBACK TO ${name}`); this.inner.exec(`RELEASE ${name}`); throw err; }
      finally { this.depth -= 1; }
    };
  }
  async backup(dest) { return backup(this.inner, dest); }
  close() { this.inner.close(); }
}
const dbPath = require.resolve("better-sqlite3");
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: NodeSqlite, children: [], paths: [] };
const { createDatabaseService } = require("./db.cjs");
const { createBackupRestoreService } = require("./backup-restore.cjs");

let dir, files, svc, registry, admin;
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf-8")); } catch { return null; } };
const call = (name, ...args) => registry[name](null, ...args);
const summary = (type, range) => call("stock-summary", type, range).items;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "kasir-stocklog-"));
  files = Object.fromEntries(["trx", "shifts", "menu", "resep", "bahanBaku", "settings", "bills", "cats", "users", "customers", "qris", "logo", "supplier", "loyaltyTiers", "wal"].map((k) => [k, path.join(dir, `${k}.json`)]));
  Object.assign(files, { dataDir: dir, db: path.join(dir, "kasir.db"), jsonBackups: path.join(dir, "json-backups"), backups: path.join(dir, "backups") });
  registry = {};
  admin = true;
  svc = createDatabaseService({
    ipcMain: { handle: (name, fn) => { registry[name] = fn; } }, files, ensureDir: () => {}, rJSON: readJson,
    atomicWrite: (file, data) => fs.writeFileSync(file, JSON.stringify(data)), walAppend: () => {}, walClear: () => {},
    isAdminSession: () => admin,
  });
  svc.registerHandlers();
});
afterEach(() => { svc.closeDB(); fs.rmSync(dir, { recursive: true, force: true }); });

describe("stock-summary: Stok Awal & Total Restok", () => {
  beforeEach(() => { svc.initDB(); });

  it("menu baru: initial 10, restok 5, jual 3 -> awal 10, restok 5, stok 12", () => {
    call("menu-upsert", { id: "m1", nama: "Kopi", stok: 10 });
    call("stock-in", { id: "m1", qty: 5 });
    call("apply-stock", { m1: -3 }, { type: "sale" });
    call("menu-upsert", { id: "m1", nama: "Kopi Baru", stok: 99 }); // edit: bukan item baru
    expect(summary("menu")).toEqual({ m1: { stokAwal: 10, totalRestok: 5 } });
    expect(call("menu-load")[0].stok).toBe(12);
    expect(call("stock-movements", { productId: "m1" }).filter((m) => m.type === "initial")).toHaveLength(1);
  });

  it("web-restock & edit menu (naik/turun) dihitung; opname tidak; import massal ikut dicatat", () => {
    call("menu-bulk-upsert", [{ id: "m1", nama: "Kopi", stok: 4 }, { id: "m2", nama: "Teh", stok: 0 }]);
    svc.applyRemoteMenuRestock({ id: "e1", item_id: "m1", qty: 6 });
    call("stock-opname", [{ id: "m1", counted: 50 }]);
    call("apply-stock", { m1: 7 }, { type: "adjust" });
    call("apply-stock", { m1: -3 }, { type: "adjust" });
    expect(summary("menu")).toEqual({ m1: { stokAwal: 4, totalRestok: 10 }, m2: { stokAwal: 0, totalRestok: 0 } });
  });

  it("item lama tanpa initial: diturunkan dari movement pertama, atau stok saat ini", () => {
    call("menu-replace", [{ id: "lama", nama: "A", stok: 8 }, { id: "diam", nama: "B", stok: 3 }]);
    call("apply-stock", { lama: -2 }, { type: "sale" });
    call("stock-in", { id: "lama", qty: 4 });
    expect(summary("menu")).toEqual({
      lama: { stokAwal: 8, totalRestok: 4, legacy: { sejak: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/), ref: null } },
      diam: { stokAwal: 3, totalRestok: 0, legacy: { sejak: null, ref: null } },
    });
  });

  it("stok null -> null dan tidak dicatat; id yang dibuat ulang memakai initial terbaru", () => {
    call("menu-upsert", { id: "x", nama: "Air", stok: null });
    expect(summary("menu").x).toEqual({ stokAwal: null, totalRestok: null });
    expect(call("stock-movements")).toEqual([]);
    call("menu-upsert", { id: "m1", nama: "Kopi", stok: 10 });
    call("stock-in", { id: "m1", qty: 5 });
    call("menu-delete", "m1");
    call("menu-upsert", { id: "m1", nama: "Kopi", stok: 2 });
    expect(summary("menu").m1).toEqual({ stokAwal: 2, totalRestok: 0 });
  });

  it("bahan baku: initial, batch, set, pemakaian resep, dan restock web", async () => {
    fs.writeFileSync(files.resep, JSON.stringify({ kopi: [{ bahanId: "b1", qty: 3 }] }));
    const gula = { id: "b1", nama: "Gula", stok: 10 };
    call("bahan-baku-save", { list: [gula] });
    call("bahan-baku-save", { list: [{ ...gula, nama: "Gula Pasir" }] }); // simpan ulang: tidak dobel
    await call("bahan-stock-batch", { deltas: { b1: 5 } });
    await call("bahan-apply-usage", { items: [{ id: "kopi", qty: 1 }], sign: -1 });
    expect(call("bahan-baku-load")[0].stok).toBe(12);
    expect(summary("bahan")).toEqual({ b1: { stokAwal: 10, totalRestok: 5 } });

    await call("bahan-apply-usage", { deltas: { b1: 0.5 } });
    call("bahan-stock-set", { id: "b1", stok: 20 });
    await call("bahan-stock-batch", { sets: [{ id: "b1", stok: 1 }], deltas: { b1: 2 } });
    expect(call("bahan-baku-load")[0].stok).toBe(3); // ditimpa 1 + restock 2
    expect(summary("bahan")).toEqual({ b1: { stokAwal: 10, totalRestok: -4 } }); // 10 - 4 - terpakai 3 = 3
    const rows = svc.getDB().prepare("SELECT type, delta, stok_after FROM stock_movements WHERE item_type = 'bahan' ORDER BY id").all();
    expect(rows.map((r) => r.type)).toEqual(["initial", "in", "sale", "web-restock", "edit", "edit", "in"]);
    expect(rows.reduce((sum, r) => sum + r.delta, 0)).toBe(3);
  });

  it("edit bahan = restok (naik maupun turun); Excel Timpa = stok akhir, juga saat diimpor ulang; stok awal 0 ikut tercatat", async () => {
    fs.writeFileSync(files.resep, JSON.stringify({ kopi: [{ bahanId: "b1", qty: 1 }] }));
    call("bahan-baku-save", { list: [{ id: "b1", nama: "Gula", stok: 10 }, { id: "b0", nama: "Garam", stok: 0 }] });
    await call("bahan-apply-usage", { items: [{ id: "kopi", qty: 4 }], sign: -1 });
    call("bahan-stock-set", { id: "b1", stok: 20 });
    expect(summary("bahan").b1).toEqual({ stokAwal: 10, totalRestok: 14 });
    call("bahan-stock-set", { id: "b1", stok: 11 });
    expect(summary("bahan").b1).toEqual({ stokAwal: 10, totalRestok: 5 });
    for (let i = 0; i < 2; i += 1) {
      await call("bahan-stock-batch", { sets: [{ id: "b1", stok: 20 }] });
      expect(call("bahan-baku-load")[0].stok).toBe(20);
      expect(summary("bahan").b1).toEqual({ stokAwal: 10, totalRestok: 14 + i });
      await call("bahan-apply-usage", { items: [{ id: "kopi", qty: 1 }], sign: -1 });
    }
    expect(summary("bahan").b0).toEqual({ stokAwal: 0, totalRestok: 0 });
  });

  it("rentang tanggal hanya membatasi restok (batas akhir eksklusif), bukan stok awal", () => {
    call("menu-upsert", { id: "m1", nama: "Kopi", stok: 10 });
    const add = svc.getDB().prepare("INSERT INTO stock_movements (product_id, type, delta, stok_after, created_at) VALUES ('m1', 'in', ?, 0, ?)");
    add.run(1, "2026-12-09 16:59:59"); add.run(2, "2026-12-09 17:00:00"); add.run(4, "2026-12-15 17:00:00");
    const range = { from: "2026-12-09T17:00:00.000Z", to: "2026-12-15T17:00:00.000Z" };
    expect(summary("menu", range)).toEqual({ m1: { stokAwal: 10, totalRestok: 2 } });
    expect(summary("menu").m1.totalRestok).toBe(7);
    expect(call("stock-summary", "menu", { from: "kapan" }).ok).toBe(false);
  });

  it("penjualan tetap memotong stok bahan walau log bahan gagal ditulis", async () => {
    fs.writeFileSync(files.resep, JSON.stringify({ kopi: [{ bahanId: "b1", qty: 3 }] }));
    call("bahan-baku-save", { list: [{ id: "b1", nama: "Gula", stok: 10 }] });
    svc.getDB().exec("DROP TABLE stock_movements");
    expect((await call("bahan-apply-usage", { items: [{ id: "kopi", qty: 1 }], sign: -1 })).ok).toBe(true);
    expect(call("bahan-baku-load")[0].stok).toBe(7);
  });

  it("stock-movements menu tidak tercampur bahan (id sama) dan bentuk barisnya tetap", () => {
    call("menu-replace", [{ id: "x", nama: "Kopi", stok: 5 }]);
    call("bahan-baku-save", { list: [{ id: "x", nama: "Gula", stok: 9 }] });
    call("stock-in", { id: "x", qty: 1 });
    for (const rows of [call("stock-movements"), call("stock-movements", { productId: "x" })]) {
      expect(rows).toHaveLength(1);
      expect(Object.keys(rows[0])).toEqual(["id", "product_id", "nama", "type", "delta", "stok_after", "ref", "actor", "note", "created_at"]);
      expect(rows[0]).toMatchObject({ nama: "Kopi", type: "in", delta: 1, stok_after: 6 });
    }
    expect(summary("menu").x).toMatchObject({ stokAwal: 5, totalRestok: 1 });
    expect(summary("bahan").x).toEqual({ stokAwal: 9, totalRestok: 0 });
  });

  it("menolak jenis item tidak valid dan memakai index product", () => {
    expect(call("stock-summary", "semua").ok).toBe(false);
    const plan = svc.getDB().prepare("EXPLAIN QUERY PLAN SELECT SUM(delta) FROM stock_movements WHERE product_id = ? AND item_type = ? AND id >= ?").all("a", "menu", 1);
    expect(plan.map((p) => p.detail).join()).toContain("idx_stock_movements_product");
  });
});

describe("DB & backup lama tanpa kolom item_type", () => {
  const OLD = `
    CREATE TABLE transactions (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, synced_at DATETIME);
    CREATE TABLE products (id TEXT PRIMARY KEY, menu_id TEXT UNIQUE COLLATE NOCASE, kategori TEXT, stok REAL, data TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE stock_movements (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id TEXT, nama TEXT, type TEXT NOT NULL, delta REAL NOT NULL, stok_after REAL, ref TEXT, actor TEXT, note TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO products (id, menu_id, stok, data) VALUES ('m1', 'm1', 7, '{"id":"m1","nama":"Kopi"}');
    INSERT INTO stock_movements (product_id, nama, type, delta, stok_after) VALUES ('m1', 'Kopi', 'in', 2, 9), ('m1', 'Kopi', 'sale', -2, 7);`;
  const makeOld = (file, extra = "") => { const raw = new DatabaseSync(file); raw.exec(OLD + extra); raw.close(); };
  const check = () => {
    expect(summary("menu")).toMatchObject({ m1: { stokAwal: 7, totalRestok: 2 } });
    expect(call("stock-movements", { productId: "m1" })).toHaveLength(2);
  };

  it("initDB menambah kolom tanpa kehilangan data dan aman diulang", () => {
    makeOld(files.db);
    expect(svc.initDB()).toBe(true);
    check();
    svc.closeDB();
    expect(svc.initDB()).toBe(true);
    check();
  });

  it("restore .denposbak lama (v2) lalu kolom ditambahkan ulang", async () => {
    svc.initDB();
    const meta = JSON.stringify({ format: "kasir-warung-backup", version: 2 });
    const backup = path.join(dir, "lama.denposbak");
    makeOld(backup, `CREATE TABLE kv_stores (key TEXT PRIMARY KEY, json TEXT NOT NULL); INSERT INTO kv_stores VALUES ('__meta', '${meta}');`);
    const restore = createBackupRestoreService({
      app: {}, ipcMain: { handle: () => {} }, dialog: {}, files, ensureDir: () => {}, rJSON: readJson, atomicWrite: () => {},
      closeDB: svc.closeDB, initDB: svc.initDB, getDB: () => null,
    });
    const res = await restore.restoreBackup(backup);
    expect(res).toMatchObject({ ok: true, version: 2, dbReopened: true });
    check();
  });
});

describe("activity log: report_export", () => {
  beforeEach(() => { svc.initDB(); });
  const append = (action, report, actor = "admin") => call("activity-log-append", { actor, action, detail: { report, format: "csv" } });

  it("menerima report_export, menolak action/actor tidak valid", () => {
    expect(append("report_export", "Stok").ok).toBe(true);
    expect(append("report_delete", "Stok").ok).toBe(false);
    expect(append("report_export", "Stok", "  ").ok).toBe(false);
    expect(append("report_export", "Stok", "x".repeat(101)).ok).toBe(false);
    expect(call("activity-log-list").entries).toHaveLength(1);
  });

  it("list ditolak untuk non-admin", () => {
    append("report_export", "Stok");
    admin = false;
    expect(call("activity-log-list", 10)).toMatchObject({ ok: false, entries: [] });
  });

  it("filter action + cursor: terbaru dulu, tanpa duplikat walau ts sama", () => {
    const ts = "2026-12-01T00:00:00.000Z";
    svc.restoreActivityLog([0, 1, 2, 3, 4].map((n) => ({ ts, actor: "a", action: n === 2 ? "sales_report_export" : "report_export", detail: { n } })));
    append("cash_drawer_manual_open", "bukan laporan");
    const q = { limit: 2, actions: ["report_export", "sales_report_export"] };
    const seen = [];
    let before = null, page;
    do {
      page = call("activity-log-list", { ...q, before });
      seen.push(...page.entries.map((e) => e.detail.n));
      before = page.entries.at(-1);
    } while (page.hasMore);
    expect(seen).toEqual([4, 3, 2, 1, 0]);
    expect(call("activity-log-list", { actions: ["drop"] }).ok).toBe(false);
  });

  it("report_export ikut round-trip restoreActivityLog", () => {
    append("report_export", "Stok");
    expect(svc.restoreActivityLog(svc.loadActivityLog())).toBe(1);
  });
});
