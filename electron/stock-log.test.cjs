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
const summary = (type) => call("stock-summary", type).items;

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
    expect(summary("bahan")).toEqual({ b1: { stokAwal: 10, totalRestok: 5, tersedia: 12 } });

    await call("bahan-apply-usage", { deltas: { b1: 0.5 } });
    call("bahan-stock-set", { id: "b1", stok: 20 });
    await call("bahan-stock-batch", { sets: [{ id: "b1", stok: 1 }], deltas: { b1: 2 } });
    expect(call("bahan-baku-load")[0].stok).toBe(3); // ditimpa 1 + restock 2
    expect(summary("bahan")).toEqual({ b1: { stokAwal: 1, totalRestok: 2, tersedia: 3 } });
    const rows = svc.getDB().prepare("SELECT type, delta, stok_after FROM stock_movements WHERE item_type = 'bahan' ORDER BY id").all();
    expect(rows.map((r) => r.type)).toEqual(["initial", "in", "sale", "web-restock", "edit", "excel", "in"]);
    expect(rows.reduce((sum, r) => sum + r.delta, 0)).toBe(3);
  });

  it("edit bahan = restok (naik maupun turun); Excel Timpa = stok akhir & stok awal baru, juga bila angkanya sama; stok awal 0 ikut tercatat", async () => {
    fs.writeFileSync(files.resep, JSON.stringify({ kopi: [{ bahanId: "b1", qty: 1 }] }));
    call("bahan-baku-save", { list: [{ id: "b1", nama: "Gula", stok: 10 }, { id: "b0", nama: "Garam", stok: 0 }] });
    await call("bahan-apply-usage", { items: [{ id: "kopi", qty: 4 }], sign: -1 });
    call("bahan-stock-set", { id: "b1", stok: 20 });
    expect(summary("bahan").b1).toMatchObject({ stokAwal: 10, totalRestok: 14, tersedia: 20 });
    call("bahan-stock-set", { id: "b1", stok: 11 });
    expect(summary("bahan").b1).toMatchObject({ stokAwal: 10, totalRestok: 5, tersedia: 11 });
    for (const stok of [20, 19]) { // 19 = sama dengan stok saat itu
      await call("bahan-stock-batch", { sets: [{ id: "b1", stok }] });
      expect(summary("bahan").b1).toMatchObject({ stokAwal: stok, totalRestok: 0, tersedia: stok });
      await call("bahan-apply-usage", { items: [{ id: "kopi", qty: 1 }], sign: -1 });
    }
    expect(summary("bahan").b0).toMatchObject({ stokAwal: 0, totalRestok: 0, tersedia: 0 });
  });

  describe("pemakaian bahan per transaksi & koreksi bahan lama", () => {
    const fitur = (on) => fs.writeFileSync(files.settings, JSON.stringify({ advancedFeatures: { enabled: on, resepHpp: on, bahanBaku: on } }));
    const setResep = (qty) => fs.writeFileSync(files.resep, JSON.stringify({ kopi: [{ bahanId: "b1", qty }] }));
    const jual = (id, qty) => call("process-payment", { trx: { id, timestamp: new Date().toISOString(), items: [{ id: "kopi", nama: "Kopi", qty }] } });
    const stok = (id) => call("bahan-baku-load").find((b) => b.id === id).stok;
    const lama = (id, qty, extra = {}) => call("trx-save", { id, timestamp: "2026-10-01T01:00:00.000Z", items: [{ id: "kopi", nama: "Kopi", qty }], ...extra });

    it("disimpan saat bayar; mengubah resep tidak mengubah pengembalian void", async () => {
      fitur(true); setResep(3);
      call("bahan-baku-save", { list: [{ id: "b1", nama: "Gula", stok: 10 }] });
      const { trx } = await jual("T1", 2);
      expect(trx.items[0].bahanTerpakai).toEqual({ b1: 6 });
      expect(stok("b1")).toBe(4);
      setResep(100);
      await call("bahan-apply-usage", { items: trx.items, sign: 1 });
      expect(stok("b1")).toBe(10);
      fitur(false);
      expect((await jual("T2", 1)).trx.items[0].bahanTerpakai).toEqual({});
      expect(stok("b1")).toBe(10);
    });

    it("bahan lama berstok 0 menjadi minus sebesar pemakaiannya, sekali saja", async () => {
      fitur(true); setResep(2);
      fs.writeFileSync(files.resep, JSON.stringify({ kopi: ["b1", "b2", "b3"].map((bahanId) => ({ bahanId, qty: 2 })) }));
      // b1 tidak pernah diisi, b2 punya stok lama, b3 sengaja dibuat dengan stok 0 (tercatat).
      svc.replaceBahanList([{ id: "b1", nama: "Sayuran", stok: 0 }, { id: "b2", nama: "Telur", stok: 7 }]);
      call("bahan-baku-save", { list: [...call("bahan-baku-load"), { id: "b3", nama: "Baru", stok: 0 }] });
      lama("L1", 80);
      lama("L2", 5, { status: "voided" });
      await jual("T1", 1); // sesudah v1.6.0: sudah memotong 2 dari 0
      fs.writeFileSync(files.bills, JSON.stringify([{ id: 1, items: [{ id: "kopi", qty: 1 }] }]));
      await call("bahan-apply-usage", { items: [{ id: "kopi", qty: 1 }], sign: -1 }); // open bill
      expect(stok("b1")).toBe(-4);

      fitur(false);
      await svc.koreksiBahanNol();
      expect(stok("b1")).toBe(-4); // fitur mati: ditunda
      fitur(true);
      await svc.koreksiBahanNol();
      expect([stok("b1"), stok("b2"), stok("b3")]).toEqual([-164, 3, -4]);
      expect(summary("bahan").b1).toEqual({ stokAwal: 0, totalRestok: 0, tersedia: -164 });

      lama("L3", 50);
      await svc.koreksiBahanNol();
      expect(stok("b1")).toBe(-164);

      // Excel "Timpa" dengan stok 0 menghapus minus, bukan pengeluarannya.
      await call("bahan-stock-batch", { sets: [{ id: "b1", stok: 0 }] });
      expect(summary("bahan").b1).toEqual({ stokAwal: 0, totalRestok: 0, tersedia: 0 });
    });

    it("transaksi lama dikunci: resep berubah tidak mengubah pemakaiannya; resep rusak tidak mengunci", async () => {
      svc.replaceBahanList([{ id: "b1", nama: "Gula", stok: 9 }]);
      lama("L1", 4);
      lama("L2", 1);
      call("trx-delete", "L2");
      const pakai = () => call("trx-load").find((t) => t.id === "L1");
      fs.writeFileSync(files.resep, "{rusak");
      await svc.koreksiBahanNol();
      expect(pakai().items[0].bahanTerpakai).toBeUndefined();
      setResep(2);
      await svc.koreksiBahanNol();
      setResep(99);
      await svc.koreksiBahanNol();
      expect(pakai()).toMatchObject({ bahanPerkiraan: true, items: [{ bahanTerpakai: { b1: 8 } }] });
      expect(call("trash-restore", "L2").trx.items[0].bahanTerpakai).toEqual({ b1: 2 });
    });

    describe("resep berubah ikut mengubah transaksi lama", () => {
      const resep = (map) => call("resep-save", map);
      const hitung = () => call("resep-hitung-ulang");
      const pakai = (id) => call("trx-load").find((t) => t.id === id).items[0].bahanTerpakai;
      const saklar = (on) => fs.writeFileSync(files.settings, JSON.stringify({ ...readJson(files.settings), resepIkutTransaksi: on }));
      const baris = (bahanId, qty) => ({ bahanId, qty });
      beforeEach(async () => {
        fitur(true);
        await resep({ kopi: [baris("krp", 10), baris("gula", 1)] });
        call("bahan-baku-save", { list: [{ id: "krp", nama: "Kerupuk", stok: 100 }, { id: "gula", nama: "Gula", stok: 50 }] });
      });

      it("kerupuk 10 menjadi 0: transaksi lama dihitung 0, stok kembali, dan laporan tetap seimbang", async () => {
        await jual("T1", 2);
        await jual("T2", 1);
        await jual("T3", 1);
        const batal = call("trx-void", "T3", { reason: "salah" });
        await call("bahan-apply-usage", { items: batal.items, sign: 1 });
        expect([stok("krp"), stok("gula")]).toEqual([70, 47]);

        await resep({ kopi: [baris("gula", 2)] });
        expect((await hitung()).changed).toBe(3);
        expect([pakai("T1"), pakai("T2")]).toEqual([{ gula: 4 }, { gula: 2 }]);
        expect([stok("krp"), stok("gula")]).toEqual([100, 44]);
        expect(summary("bahan")).toEqual({
          krp: { stokAwal: 100, totalRestok: 0, tersedia: 100 }, gula: { stokAwal: 50, totalRestok: 0, tersedia: 44 },
        });
        expect((await hitung()).changed).toBe(0);
        expect(stok("gula")).toBe(44);

        // Penjualan baru memakai resep baru, dan void mengembalikan angka baru.
        await jual("T4", 1);
        expect(stok("gula")).toBe(42);
        await call("bahan-apply-usage", { items: call("trx-void", "T1", { reason: "salah" }).items, sign: 1 });
        expect([stok("krp"), stok("gula")]).toEqual([100, 46]);
      });

      it("resep dikosongkan lalu diisi lagi tetap dihitung; penjualan tanpa bahan tetap nol", async () => {
        await jual("T1", 1);
        await call("process-payment", { trx: { id: "N1", timestamp: new Date().toISOString(), items: [{ id: "teh", nama: "Teh", qty: 5 }] } });
        await resep({});
        await hitung();
        expect([pakai("T1"), stok("krp"), stok("gula")]).toEqual([{}, 100, 50]);
        await resep({ kopi: [baris("krp", 3)], teh: [baris("gula", 1)] });
        await hitung();
        expect([pakai("T1"), pakai("N1"), stok("krp"), stok("gula")]).toEqual([{ krp: 3 }, {}, 97, 50]);
      });

      it("saklar dimatikan: kembali ke angka saat dibayar; dinyalakan: ikut resep lagi", async () => {
        await jual("T1", 1);
        await resep({ kopi: [baris("krp", 4)] });
        await hitung();
        expect([stok("krp"), stok("gula")]).toEqual([96, 50]);
        saklar(false);
        await hitung();
        expect([pakai("T1"), stok("krp"), stok("gula")]).toEqual([{ krp: 10, gula: 1 }, 90, 49]);
        await resep({ kopi: [baris("krp", 7)] });
        expect((await hitung()).changed).toBe(0);
        expect(stok("krp")).toBe(90);
        saklar(true);
        await hitung();
        expect([pakai("T1"), stok("krp"), stok("gula")]).toEqual([{ krp: 7 }, 93, 50]);
      });

      it("open bill digeser saat resep disimpan, dan stok benar setelah dibayar atau dibatalkan", async () => {
        const items = [{ id: "kopi", nama: "Kopi", qty: 2 }];
        fs.writeFileSync(files.bills, JSON.stringify([{ id: 1, items }, { id: 2, items }]));
        for (let i = 0; i < 2; i += 1) await call("bahan-apply-usage", { items, sign: -1 });
        expect(stok("krp")).toBe(60);
        await resep({ kopi: [baris("krp", 1)] });
        await hitung();
        expect(stok("krp")).toBe(96);
        await call("process-payment", { trx: { id: "T1", timestamp: new Date().toISOString(), items }, activeBillId: 1 });
        await call("bahan-apply-usage", { items, sign: 1 });
        await hitung();
        expect(stok("krp")).toBe(98);
      });

      it("fitur mati atau resep.json rusak tidak mengubah apa pun", async () => {
        await jual("T1", 1);
        fs.writeFileSync(files.resep, "{rusak");
        expect((await hitung()).changed).toBe(0);
        fitur(false);
        setResep(5);
        expect((await hitung()).changed).toBe(0);
        expect([pakai("T1"), stok("krp")]).toEqual([{ krp: 10, gula: 1 }, 90]);
      });
    });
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
    expect(summary("bahan").x).toMatchObject({ stokAwal: 9, totalRestok: 0, tersedia: 9 });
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
