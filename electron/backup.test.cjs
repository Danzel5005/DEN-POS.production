import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";

const require = createRequire(import.meta.url);
const { createBackupService } = require("./backup.cjs");

// ---------------------------------------------------------------------------
// Gap #2 — tes unit main process tanpa dependency baru.
// backup.cjs memakai fs/path murni, jadi cukup diarahkan ke folder sementara.
// ---------------------------------------------------------------------------

let dir;
let files;
let svc;
let fakeDb;

// better-sqlite3 tidak bisa di-require dari Node biasa (di-rebuild untuk ABI
// Electron), jadi dailyBackup dites lewat getter palsu yang meniru `db.backup`.
const makeFakeDb = (body = "SQLITE-COPIA") => ({
  async backup(dest) { fs.writeFileSync(dest, body, "utf-8"); },
});

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "kasir-backup-test-"));
  files = {
    dataDir: dir,
    trx: path.join(dir, "transactions.json"),
    wal: path.join(dir, "trx.wal"),
    backups: path.join(dir, "backups"),
    db: path.join(dir, "kasir.db"),
  };
  fakeDb = makeFakeDb();
  svc = createBackupService({ dataDir: dir, files, getDB: () => fakeDb });
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("backup.cjs: ensureDir & rJSON", () => {
  it("membuat dataDir bila belum ada", () => {
    const nested = path.join(dir, "a", "b");
    const s = createBackupService({ dataDir: nested, files: { wal: path.join(nested, "w"), trx: path.join(nested, "t"), backups: nested } });
    s.ensureDir();
    expect(fs.existsSync(nested)).toBe(true);
  });

  it("mengembalikan null untuk file yang tidak ada", () => {
    expect(svc.rJSON(files.trx)).toBeNull();
  });

  it("mengembalikan null (bukan throw) untuk JSON rusak", () => {
    fs.writeFileSync(files.trx, "{ ini bukan json", "utf-8");
    expect(() => svc.rJSON(files.trx)).not.toThrow();
    expect(svc.rJSON(files.trx)).toBeNull();
  });

  it("membaca JSON yang valid", () => {
    svc.atomicWrite(files.trx, [{ id: "a" }]);
    expect(svc.rJSON(files.trx)).toEqual([{ id: "a" }]);
  });
});

describe("backup.cjs: atomicWrite", () => {
  it("menulis data dan TIDAK meninggalkan file .tmp", () => {
    svc.atomicWrite(files.trx, [{ id: "t1" }]);
    expect(JSON.parse(fs.readFileSync(files.trx, "utf-8"))).toEqual([{ id: "t1" }]);
    expect(fs.existsSync(files.trx + ".tmp")).toBe(false);
  });

  it("menimpa data lama secara utuh (tidak setengah tertulis)", () => {
    svc.atomicWrite(files.trx, [1, 2, 3]);
    svc.atomicWrite(files.trx, [4]);
    expect(svc.rJSON(files.trx)).toEqual([4]);
  });
});

describe("backup.cjs: write-ahead log", () => {
  it("walAppend menambah baris dan walRecover memindahkannya ke transactions", () => {
    svc.atomicWrite(files.trx, [{ id: "lama" }]);
    svc.walAppend({ id: "baru" });

    expect(fs.existsSync(files.wal)).toBe(true);
    svc.walRecover();

    const trx = svc.rJSON(files.trx);
    expect(trx.map((t) => t.id).sort()).toEqual(["baru", "lama"]);
    // WAL dikosongkan setelah recovery supaya tidak diproses dua kali.
    expect(fs.existsSync(files.wal)).toBe(false);
  });

  it("walRecover tidak menggandakan transaksi yang sudah ada (de-dupe by id)", () => {
    svc.atomicWrite(files.trx, [{ id: "sama" }]);
    svc.walAppend({ id: "sama" });
    svc.walRecover();
    expect(svc.rJSON(files.trx)).toHaveLength(1);
  });

  it("walRecover melewati baris WAL rusak tanpa melempar", () => {
    svc.atomicWrite(files.trx, []);
    fs.appendFileSync(files.wal, "bukan json\n", "utf-8");
    svc.walAppend({ id: "baik" });
    expect(() => svc.walRecover()).not.toThrow();
    expect(svc.rJSON(files.trx).map((t) => t.id)).toEqual(["baik"]);
  });

  it("walRecover pada WAL kosong hanya membersihkan file", () => {
    fs.writeFileSync(files.wal, "   \n", "utf-8");
    svc.walRecover();
    expect(fs.existsSync(files.wal)).toBe(false);
  });

  it("walClear aman dipanggil saat WAL tidak ada", () => {
    expect(() => svc.walClear()).not.toThrow();
  });
});

describe("backup.cjs: dailyBackup", () => {
  it("tidak membuat apa pun bila DB belum terbuka / file kasir.db belum ada", async () => {
    await svc.dailyBackup();
    expect(fs.existsSync(files.backups)).toBe(false);

    // Handle DB ada tapi file belum ada -> tetap tidak membuat backup kosong.
    fs.writeFileSync(files.db, "", "utf-8");
    fakeDb = makeFakeDb();
    await svc.dailyBackup();
    expect(fs.existsSync(files.backups)).toBe(true);
    fs.rmSync(files.backups, { recursive: true, force: true });
    const noDb = createBackupService({ dataDir: dir, files, getDB: () => null });
    await noDb.dailyBackup();
    expect(fs.existsSync(files.backups)).toBe(false);
  });

  it("menyalin DB utuh sekali saja per hari (nama kasir_YYYY-MM-DD.db)", async () => {
    fs.writeFileSync(files.db, "db", "utf-8");
    const path1 = await svc.dailyBackup();
    const entries = fs.readdirSync(files.backups);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatch(/^kasir_\d{4}-\d{2}-\d{2}\.db$/);
    expect(path.basename(path1)).toBe(entries[0]);
    expect(fs.readFileSync(path1, "utf-8")).toBe("SQLITE-COPIA");
    // Tidak ada sisa file .tmp setelah rename.
    expect(entries.some((f) => f.endsWith(".tmp"))).toBe(false);

    // Panggilan kedua di hari yang sama tidak menimpa / menambah file.
    fakeDb = makeFakeDb("LAIN");
    await svc.dailyBackup();
    expect(fs.readdirSync(files.backups)).toHaveLength(1);
    expect(fs.readFileSync(path1, "utf-8")).toBe("SQLITE-COPIA");
  });

  it("memakai tanggal LOKAL, bukan UTC", async () => {
    fs.writeFileSync(files.db, "db", "utf-8");
    const local = svc.localDayKey(new Date(2026, 0, 2, 23, 30));
    expect(local).toBe("2026-01-02");
    // 23:30 UTC tanggal 2 bisa sudah tanggal 3 di WIB; tanggal lokal dipakai.
    expect(svc.localDayKey(new Date("2026-01-02T17:30:00Z"))).not.toBe("2026-01-02");
  });

  it("memangkas backup lama sehingga tersisa maksimal 30 file kasir_*.db", async () => {
    fs.writeFileSync(files.db, "db", "utf-8");
    fs.mkdirSync(files.backups, { recursive: true });
    for (let i = 0; i < 35; i += 1) {
      const name = `kasir_2000-01-${String((i % 28) + 1).padStart(2, "0")}_${i}.db`;
      fs.writeFileSync(path.join(files.backups, name), "lama", "utf-8");
    }
    await svc.dailyBackup();
    const remaining = fs.readdirSync(files.backups).filter((f) => f.startsWith("kasir_") && f.endsWith(".db"));
    expect(remaining).toHaveLength(30);
    // File terbaru (buatan hari ini) tidak ikut terhapus.
    expect(remaining.some((f) => /^kasir_\d{4}-\d{2}-\d{2}\.db$/.test(f))).toBe(true);
  });

  it("tidak menyentuh backup trx_*.json lama maupun file lain di folder", async () => {
    fs.writeFileSync(files.db, "db", "utf-8");
    fs.mkdirSync(files.backups, { recursive: true });
    fs.writeFileSync(path.join(files.backups, "catatan-penting.txt"), "jangan hapus", "utf-8");
    for (let i = 0; i < 32; i += 1) {
      fs.writeFileSync(path.join(files.backups, `trx_2000-01-01_${i}.json`), "[]", "utf-8");
    }
    await svc.dailyBackup();
    expect(fs.existsSync(path.join(files.backups, "catatan-penting.txt"))).toBe(true);
    expect(fs.readdirSync(files.backups).filter((f) => f.startsWith("trx_"))).toHaveLength(32);
  });

  it("gagal menyalin -> tidak meninggalkan file .tmp setengah jadi", async () => {
    fs.writeFileSync(files.db, "db", "utf-8");
    const broken = { async backup(dest) { fs.writeFileSync(dest, "x"); throw new Error("disk penuh"); } };
    const s = createBackupService({ dataDir: dir, files, getDB: () => broken });
    expect(await s.dailyBackup()).toBeNull();
    const entries = fs.readdirSync(files.backups);
    expect(entries.filter((f) => f.includes(".tmp"))).toHaveLength(0);
  });
});
