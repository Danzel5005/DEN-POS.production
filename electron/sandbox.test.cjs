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

let dir, files, svc, registry, admin;
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf-8")); } catch { return null; } };
const call = (name, ...args) => registry[name](null, ...args);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "kasir-sandbox-"));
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


const shift = (id, jenis, status = "open") => ({ id, shiftNum: 1, status, jenis, startTime: "2026-12-22T01:00:00.000Z" });
const trx = (id, shiftId, extra = {}) => ({ id, shiftId, timestamp: "2026-12-22T02:00:00.000Z", items: [{ id: "m1", nama: "Kopi", harga: 10000, qty: 2 }], subtotal: 20000, total: 20000, metodeBayar: "cash", bayar: 20000, kembalian: 0, type: "SALES", ...extra });
const stok = (id) => call("menu-load").find((m) => m.id === id)?.stok;
const dump = () => ({
  trx: svc.getDB().prepare("SELECT * FROM transactions ORDER BY id").all(),
  shifts: svc.getDB().prepare("SELECT * FROM shifts ORDER BY id").all(),
  bahan: svc.getDB().prepare("SELECT id, stok, updated_at FROM ingredients ORDER BY id").all(),
  moves: svc.getDB().prepare("SELECT * FROM stock_movements ORDER BY id").all(),
  bills: readJson(files.bills),
});

describe("shift PERBAIKAN-UJI COBA: titik kembali transaksi & stok", () => {
  beforeEach(async () => {
    svc.initDB();
    fs.writeFileSync(files.resep, JSON.stringify({ m1: [{ bahanId: "b1", qty: 1 }] }));
    fs.writeFileSync(files.bills, JSON.stringify([{ id: "lama" }]));
    call("menu-upsert", { id: "m1", nama: "Kopi", harga: 10000, stok: 10 });
    call("menu-upsert", { id: "m2", nama: "Air", harga: 5000, stok: null });
    call("bahan-baku-save", { list: [{ id: "b1", nama: "Gula", stok: 50 }] });
    call("shifts-save", [shift("s1", "NORMAL")]);
    expect((await call("process-payment", { trx: trx("TRX-2212261", "s1") })).ok).toBe(true);
    call("shifts-save", [shift("s1", "NORMAL", "closed")]);
  });

  it("transaksi, stok, bahan, open bill, dan shift kembali persis; menu baru & harga tetap", async () => {
    const before = dump();
    expect(stok("m1")).toBe(8);
    expect(call("sandbox-begin").ok).toBe(true);
    expect(svc.sandboxActive()).toBe(true);
    call("shifts-save", [shift("s1", "NORMAL", "closed"), shift("uji", "PERBAIKAN_UJI_COBA")]);
    expect((await call("process-payment", { trx: trx("TRX-2212262", "uji") })).ok).toBe(true);
    call("trx-void", "TRX-2212261", { reason: "error", actor: "admin", approvedBy: "admin" });
    call("stock-opname", [{ id: "m1", counted: 77 }]);
    call("bahan-stock-set", { id: "b1", stok: 3 });
    call("menu-upsert", { id: "m1", nama: "Kopi", harga: 12000, stok: 77 });
    call("menu-upsert", { id: "m3", nama: "Baru", harga: 1000, stok: 9 });
    call("apply-stock", { m3: -4 }, { type: "sale" });
    fs.writeFileSync(files.bills, JSON.stringify([{ id: "uji" }]));

    expect(call("sandbox-end")).toEqual({ ok: true, restored: true });
    const after = dump();
    expect(after.moves.filter((m) => m.product_id !== "m3")).toEqual(before.moves);
    expect({ ...after, moves: null }).toEqual({ ...before, moves: null });
    expect(stok("m1")).toBe(8);
    expect(stok("m2") ?? null).toBeNull();
    expect(stok("m3")).toBe(9);
    expect(call("menu-load").find((m) => m.id === "m1").harga).toBe(12000);
    expect(readJson(files.menu).find((m) => m.id === "m1").stok).toBe(8);
    expect(svc.sandboxActive()).toBe(false);
    expect(call("sandbox-end")).toEqual({ ok: true, restored: false });
  });

  it("tetap ada setelah aplikasi dibuka ulang; titik kembali tanpa shift dikembalikan saat start", () => {
    call("sandbox-begin");
    svc.closeDB(); svc.initDB();
    call("shifts-save", [shift("uji", "PERBAIKAN_UJI_COBA")]);
    svc.sandboxRecover();
    expect(svc.sandboxActive()).toBe(true);
    call("shifts-save", [shift("uji", "PERBAIKAN_UJI_COBA", "closed")]);
    call("apply-stock", { m1: -5 }, { type: "sale" });
    svc.sandboxRecover();
    expect(svc.sandboxActive()).toBe(false);
    expect(stok("m1")).toBe(8);
  });

  it("gagal menulis open bill membatalkan pengembalian dan bisa diulang", () => {
    call("sandbox-begin");
    call("apply-stock", { m1: -5 }, { type: "sale" });
    const bills = files.bills;
    files.bills = path.join(dir, "tidak-ada", "x.json");
    expect(call("sandbox-end").ok).toBe(false);
    expect(stok("m1")).toBe(3);
    files.bills = bills;
    expect(call("sandbox-end").restored).toBe(true);
    expect(stok("m1")).toBe(8);
  });
});

describe("TANPA TRANSAKSI & trx-set-kode", () => {
  beforeEach(() => {
    svc.initDB();
    call("menu-upsert", { id: "m1", nama: "Kopi", harga: 10000, stok: 10 });
    call("shifts-save", [shift("s1", "NORMAL"), shift("s2", "TANPA_TRANSAKSI")]);
  });

  it("shift TANPA TRANSAKSI menolak pembayaran tanpa mengubah stok", async () => {
    const res = await call("process-payment", { trx: trx("TRX-2212261", "s2") });
    expect(res).toMatchObject({ ok: false, error: expect.stringContaining("TANPA TRANSAKSI") });
    expect(stok("m1")).toBe(10);
  });

  it("ubah kode: admin saja, hanya field dikenal, stok tetap, tercatat di log", async () => {
    await call("process-payment", { trx: trx("TRX-2212261", "s1") });
    const patch = { type: "NON_SALES", nonSales: { kode: "KMP", approvedBy: "A", note: "n" }, total: 0, id: "jahat", items: [] };
    admin = false;
    expect(call("trx-set-kode", "TRX-2212261", { patch }).ok).toBe(false);
    admin = true;
    const res = call("trx-set-kode", "TRX-2212261", { patch, actor: "admin" });
    expect(res.trx).toMatchObject({ id: "TRX-2212261", type: "NON_SALES", total: 0 });
    expect(res.trx.items).toHaveLength(1);
    expect(stok("m1")).toBe(8);
    expect(call("trx-set-kode", "TRX-2212261", { patch: { type: "SALES", nonSales: null, total: 20000 } }).trx).not.toHaveProperty("nonSales");
    const log = svc.getDB().prepare("SELECT action, detail FROM activity_log ORDER BY id").all();
    expect(log.map((l) => l.action)).toEqual(["trx_kode_edit", "trx_kode_edit"]);
    expect(JSON.parse(log[0].detail)).toMatchObject({ from: "NORMAL", to: "KMP", totalFrom: 20000, totalTo: 0 });
    call("trx-void", "TRX-2212261", { reason: "error", actor: "admin", approvedBy: "admin" });
    expect(call("trx-set-kode", "TRX-2212261", { patch }).ok).toBe(false);
  });
});
