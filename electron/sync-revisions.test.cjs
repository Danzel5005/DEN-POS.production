import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import { storeSyncRows } from "../supabase/functions/_shared/sync-rows.ts";

process.env.TZ = "Asia/Jakarta";
const require = createRequire(import.meta.url);
const nodeSqlite = require("node:sqlite");

// Alur utuh: database POS (SQLite asli lewat node:sqlite) → device-sync-service
// → device-sync-client → logika sync-upload → tabel cloud tiruan.

class SqliteAdapter {
  constructor(filename) { this.inner = new nodeSqlite.DatabaseSync(filename); }
  prepare(sql) { return this.inner.prepare(sql); }
  exec(sql) { return this.inner.exec(sql); }
  pragma(sql) { return this.inner.prepare(`PRAGMA ${sql}`).all(); }
  transaction(fn) {
    return (...args) => {
      this.inner.exec("BEGIN");
      try { const out = fn(...args); this.inner.exec("COMMIT"); return out; }
      catch (err) { this.inner.exec("ROLLBACK"); throw err; }
    };
  }
  close() { this.inner.close(); }
}
const dbPath = require.resolve("better-sqlite3");
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: SqliteAdapter, children: [], paths: [] };

const { createDatabaseService } = require("./db.cjs");
const { createDeviceSyncService } = require("./device-sync-service.cjs");
const { createDeviceSyncClient } = require("./device-sync-client.cjs");

// Tabel synced_transactions: unik (store_id, trx_id), seperti di Postgres.
function fakeCloud() {
  const table = new Map();
  const db = {
    from: () => ({
      upsert(rows, { ignoreDuplicates } = {}) {
        const written = [];
        for (const row of rows) {
          const key = `${row.store_id}|${row.trx_id}`;
          if (table.has(key) && ignoreDuplicates) continue;
          table.set(key, { ...table.get(key), ...JSON.parse(JSON.stringify(row)) });
          written.push({ trx_id: row.trx_id });
        }
        const result = { data: written, error: null };
        return { select: async () => result, then: (ok, fail) => Promise.resolve(result).then(ok, fail) };
      },
      select: () => ({
        eq: (_column, storeId) => ({
          in: async (_c, ids) => ({ data: [...table.values()].filter((r) => r.store_id === storeId && ids.includes(r.trx_id)), error: null }),
        }),
      }),
    }),
  };
  const rows = () => [...table.values()];
  const ids = () => rows().map((r) => r.trx_id);
  // Aturan omzet web-app (DEN-POS-Monitoring, syncService.getLaporan).
  const revenue = () => rows().map((r) => r.payload)
    .filter((t) => t.status !== "voided" && t.voided !== true)
    .reduce((sum, t) => sum + (Number(t.total) || 0), 0);
  return { db, rows, ids, revenue, get: (id) => table.get(`toko|${id}`)?.payload };
}

let dir, database, sync, cloud, call, deviceId, server;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sync-rev-test-"));
  const files = Object.fromEntries(["trx", "shifts", "menu", "resep", "bahanBaku", "settings", "bills"]
    .map((name) => [name, path.join(dir, `${name}.json`)]));
  Object.assign(files, { dataDir: dir, db: path.join(dir, "kasir.db"), jsonBackups: path.join(dir, "json-backups") });
  const registry = {};
  database = createDatabaseService({
    ipcMain: { handle: (name, fn) => { registry[name] = fn; } },
    files,
    ensureDir: () => {},
    rJSON: (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } },
    atomicWrite: (file, value) => fs.writeFileSync(file, JSON.stringify(value)),
    isAdminSession: () => true,
  });
  database.initDB();
  database.registerHandlers();
  call = (name, ...args) => registry[name](null, ...args);

  cloud = fakeCloud();
  deviceId = "device-1";
  server = { revisions: true, beforeReply: null };
  const identity = {
    getDeviceId: () => deviceId, getSecretHash: () => "hash", getSecret: () => "s",
    getDeviceName: () => "Kasir", getPublicIdentity: () => ({}), isRegistered: () => true,
  };
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    const rows = body.rows.map((r) => ({ store_id: "toko", device_id: deviceId, trx_id: String(r.id), batch_id: body.batchId, payload: r.payload, occurred_at: r.occurredAt }));
    let reply;
    if (server.revisions) {
      const stored = await storeSyncRows(cloud.db, rows);
      reply = { ...stored, total: rows.length };
    } else {
      // Server lama (belum di-deploy): duplikat diabaikan, tanpa flag `revisions`.
      const { data } = await cloud.db.from().upsert(rows, { ignoreDuplicates: true });
      reply = { ok: true, accepted: data.length, duplicates: rows.length - data.length, total: rows.length };
    }
    server.beforeReply?.();
    return { ok: true, status: 200, text: async () => JSON.stringify(reply) };
  };
  sync = createDeviceSyncService({
    identity,
    configPath: path.join(dir, "device-sync.json"),
    client: createDeviceSyncClient({ identity, baseUrl: "https://x.test", fetchImpl }),
    pendingCountProvider: () => database.countUnsyncedTransactions(),
    pendingListProvider: () => database.listUnsyncedTransactions(),
    markSynced: (ids, at, revisions) => database.markTransactionsSynced(ids, at, revisions),
    autoSyncIntervalMs: 0,
    stockSyncIntervalMs: 0,
  });
  sync.setBaseUrl("https://x.test");
});

afterEach(() => {
  database.closeDB();
  fs.rmSync(dir, { recursive: true, force: true });
});

const sale = (id, total, extra = {}) => ({
  id, total, type: "SALES", items: [], timestamp: `2026-12-20T0${id.slice(-1)}:00:00.000Z`, createdAt: `2026-12-20T0${id.slice(-1)}:00:00.000Z`, ...extra,
});
const toNonSales = (id) => call("trx-set-kode", id, { patch: { type: "NON_SALES", nonSales: { kode: "KMP" }, total: 0 }, actor: "admin" });

describe("perubahan setelah transaksi tersinkron", () => {
  it("void sampai ke cloud dan tidak lagi dihitung omzet", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    call("trx-save", sale("TRX-2012262", 20000));
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(70000);

    call("trx-void", "TRX-2012261", { reason: "salah input", actor: "admin" });
    expect(database.countUnsyncedTransactions()).toBe(1);
    await sync.pushTransactions();

    expect(cloud.get("TRX-2012261").status).toBe("voided");
    expect(cloud.revenue()).toBe(20000);
    expect(database.countUnsyncedTransactions()).toBe(0);
  });

  it("ubah Kode & Kategori sampai ke cloud, termasuk ubah berulang", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    await sync.pushTransactions();

    toNonSales("TRX-2012261");
    await sync.pushTransactions();
    expect(cloud.get("TRX-2012261")).toMatchObject({ type: "NON_SALES", nonSales: { kode: "KMP" } });
    expect(cloud.revenue()).toBe(0);

    call("trx-set-kode", "TRX-2012261", { patch: { type: "SALES", nonSales: null, total: 50000 }, actor: "admin" });
    await sync.pushTransactions();
    expect(cloud.get("TRX-2012261").nonSales).toBeUndefined();
    expect(cloud.revenue()).toBe(50000);
  });

  it("pelunasan (settle) sampai ke cloud", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    await sync.pushTransactions();
    call("trx-settle", "TRX-2012261", "admin");
    await sync.pushTransactions();
    expect(cloud.get("TRX-2012261").settled).toBe(true);
  });

  it("server lama: perubahan tetap antre, lalu terkirim setelah server di-deploy", async () => {
    server.revisions = false;
    call("trx-save", sale("TRX-2012261", 50000));
    await sync.pushTransactions();
    call("trx-void", "TRX-2012261", { actor: "admin" });
    const held = await sync.pushTransactions();
    expect(held).toMatchObject({ ok: true, sent: 0, held: 1 });
    expect(database.countUnsyncedTransactions()).toBe(1);

    server.revisions = true;
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(0);
    expect(database.countUnsyncedTransactions()).toBe(0);
  });

  it("perubahan yang menunggu server tidak menghalangi transaksi baru", () => {
    call("trx-save", sale("TRX-2012261", 50000));
    call("trx-void", "TRX-2012261", { actor: "admin" });
    call("trx-save", sale("TRX-2012262", 20000));
    expect(database.listUnsyncedTransactions(1).map((r) => r.id)).toEqual(["TRX-2012262"]);
  });

  it("void saat upload sedang berjalan tidak ikut ditandai terkirim", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    server.beforeReply = () => { server.beforeReply = null; call("trx-void", "TRX-2012261", { actor: "admin" }); };
    await sync.pushTransactions();
    expect(database.countUnsyncedTransactions()).toBe(1);
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(0);
  });

  it("data lama (mis. restore backup / aplikasi versi lama) tidak membatalkan void di cloud", async () => {
    const original = sale("TRX-2012261", 50000);
    call("trx-save", original);
    await sync.pushTransactions();
    call("trx-void", "TRX-2012261", { actor: "admin" });
    await sync.pushTransactions();

    call("trx-restore", [original]);
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(0);
  });

  it("nomor transaksi yang sama untuk penjualan lain tidak menimpa data cloud", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    await sync.pushTransactions();
    // Perangkat lain / nomor dipakai ulang: waktu transaksinya berbeda.
    call("trx-restore", [sale("TRX-2012261", 1000, { timestamp: "2026-12-20T09:00:00.000Z", createdAt: "2026-12-20T09:00:00.000Z" })]);
    call("trx-void", "TRX-2012261", { actor: "admin" });
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(50000);
  });

  // Database POS kosong lagi = perangkat kedua di cabang yang sama.
  const otherDevice = () => { database.getDB().exec("DELETE FROM transactions"); deviceId = "device-2"; };
  const later = { timestamp: "2026-12-20T09:00:00.000Z", createdAt: "2026-12-20T09:00:00.000Z" };

  it("dua perangkat dengan nomor sama: kedua penjualan terhitung, kiriman ulang tidak dobel", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    await sync.pushTransactions();
    otherDevice();
    call("trx-save", sale("TRX-2012261", 1000, later));
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(51000);

    database.getDB().exec("UPDATE transactions SET synced_at = NULL");
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(51000);
    expect(cloud.rows()).toHaveLength(2);
    expect(cloud.rows().map((r) => r.payload.id)).toEqual(cloud.ids());

    // Void dari perangkat kedua hanya mengenai penjualannya sendiri.
    call("trx-void", "TRX-2012261", { actor: "admin" });
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(50000);
  });

  it("dua penjualan bernomor sama dalam satu batch tetap tersimpan dua-duanya", async () => {
    const row = (total, timestamp) => ({ store_id: "toko", trx_id: "TRX-2012261", payload: { id: "TRX-2012261", total, timestamp }, occurred_at: timestamp });
    await storeSyncRows(cloud.db, [row(5, "2026-12-20T01:00:00.000Z"), row(7, "2026-12-20T02:00:00.000Z")]);
    expect(cloud.revenue()).toBe(12);
  });

  it("hapus transaksi tersinkron mengeluarkannya dari omzet, restore memasukkannya lagi", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    call("trx-save", sale("TRX-2012262", 20000));
    await sync.pushTransactions();

    call("trx-delete", "TRX-2012261");
    expect(database.countUnsyncedTransactions()).toBe(1);
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(20000);
    expect(database.countUnsyncedTransactions()).toBe(0);

    call("trash-restore", "TRX-2012261");
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(70000);
    expect(cloud.get("TRX-2012261").status).toBeUndefined();
  });

  it("undo hapus (trx-save) sebelum terkirim tidak meninggalkan hapus di antrean", async () => {
    const original = sale("TRX-2012261", 50000);
    call("trx-save", original);
    await sync.pushTransactions();
    call("trx-delete", "TRX-2012261");
    call("trx-save", original);
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(50000);
    expect(database.countUnsyncedTransactions()).toBe(0);
  });

  it("nomor dipakai ulang setelah hapus: yang lama hilang dari omzet, yang baru terhitung", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    await sync.pushTransactions();
    call("trx-delete", "TRX-2012261");
    call("trx-save", sale("TRX-2012261", 1000, later));
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(1000);
    expect(database.countUnsyncedTransactions()).toBe(0);
  });

  it("hapus transaksi yang belum pernah terkirim tidak muncul di cloud", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    call("trx-delete", "TRX-2012261");
    await sync.pushTransactions();
    expect(cloud.rows()).toHaveLength(0);
    expect(database.countUnsyncedTransactions()).toBe(0);
  });

  it("server lama: hapus tetap antre sampai server di-deploy", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    await sync.pushTransactions();
    server.revisions = false;
    call("trx-delete", "TRX-2012261");
    await sync.pushTransactions();
    expect(database.countUnsyncedTransactions()).toBe(1);
    server.revisions = true;
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(0);
  });

  it("hapus selama shift uji coba dibatalkan bersama transaksinya", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    await sync.pushTransactions();
    call("sandbox-begin");
    call("trx-delete", "TRX-2012261");
    call("sandbox-end");
    expect(database.countUnsyncedTransactions()).toBe(0);
  });

  it("perangkat yang dipasangkan ulang (deviceId baru) tetap bisa mem-void", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    await sync.pushTransactions();
    deviceId = "device-2";
    call("trx-void", "TRX-2012261", { actor: "admin" });
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(0);
  });

  it("migrasi: void & ubah kategori yang sudah terlanjur tidak terkirim dikirim ulang", async () => {
    call("trx-save", sale("TRX-2012261", 50000));
    call("trx-save", sale("TRX-2012262", 20000));
    call("trx-save", sale("TRX-2012263", 7000));
    await sync.pushTransactions();
    toNonSales("TRX-2012262");
    call("trx-void", "TRX-2012261", { actor: "admin" });

    // Tiru database buatan versi lama: tanpa syncRev, semua sudah "terkirim".
    const db = database.getDB();
    db.exec("UPDATE transactions SET data = json_remove(data, '$.syncRev'), synced_at = '2026-12-21T00:00:00.000Z'");
    db.exec("PRAGMA user_version = 3");
    database.closeDB();
    database.initDB();

    expect(database.listUnsyncedTransactions().map((r) => r.id).sort()).toEqual(["TRX-2012261", "TRX-2012262"]);
    await sync.pushTransactions();
    expect(cloud.revenue()).toBe(7000);
  });
});
