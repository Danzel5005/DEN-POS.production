import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import { spawnSync } from "child_process";
import { EventEmitter } from "events";
import fs from "fs";
import os from "os";
import path from "path";

const require = createRequire(import.meta.url);
const { createCrashLog, redact, MAX_ENTRIES_PER_MINUTE } = require("./crash-log.cjs");
const { installCrashCapture } = require("./crash-capture.cjs");

let dir;
let file;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "crashlog-"));
  file = path.join(dir, "logs", "crash.log");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const read = (target = file) => fs.readFileSync(target, "utf8");

function fakeElectron() {
  const app = new EventEmitter();
  const handlers = new Map();
  const ipcMain = new EventEmitter();
  ipcMain.handle = (channel, listener) => handlers.set(channel, listener);
  const shell = { showItemInFolder: vi.fn() };
  const proc = new EventEmitter();
  const log = createCrashLog({ file, version: "9.9.9" });
  installCrashCapture({ app, ipcMain, shell, log, proc });
  return { app, ipcMain, handlers, shell, proc };
}

describe("crash-log", () => {
  it("menulis crash sungguhan ke file sebelum proses mati", () => {
    const script = `
      const { createCrashLog } = require(${JSON.stringify(require.resolve("./crash-log.cjs"))});
      const { installCrashCapture } = require(${JSON.stringify(require.resolve("./crash-capture.cjs"))});
      const { EventEmitter } = require("events");
      const ipcMain = new EventEmitter();
      ipcMain.handle = () => {};
      installCrashCapture({ app: new EventEmitter(), ipcMain, shell: {}, log: createCrashLog({ file: ${JSON.stringify(file)}, version: "9.9.9" }) });
      throw new Error("printer meledak");
    `;
    const result = spawnSync(process.execPath, ["-e", script], { encoding: "utf8" });
    expect(result.status).not.toBe(0); // perilaku crash tidak berubah
    expect(read()).toMatch(/^\d{4}-\d\d-\d\dT\S+Z v9\.9\.9 \[uncaughtException\] Error: printer meledak\n {4}/);
  });

  it("membuang log lama: hanya berkas sekarang dan satu .old, keduanya dibatasi", () => {
    let time = 0;
    const log = createCrashLog({ file, maxBytes: 1000, now: () => (time += 61000) });
    for (let i = 0; i < 200; i += 1) log.record("tes", `kejadian-${i}; ${"x ".repeat(60)}`);
    expect(fs.statSync(file).size).toBeLessThanOrEqual(1000);
    expect(fs.statSync(`${file}.old`).size).toBeLessThanOrEqual(1000);
    expect(fs.readdirSync(path.dirname(file)).sort()).toEqual(["crash.log", "crash.log.old"]);
    expect(read()).toContain("kejadian-199;");
    expect(read() + read(`${file}.old`)).not.toContain("kejadian-0;");
  });

  it("membatasi error beruntun lalu mencatat berapa yang dilewati", () => {
    let time = 100000;
    const log = createCrashLog({ file, now: () => time });
    for (let i = 0; i < MAX_ENTRIES_PER_MINUTE + 5; i += 1) log.record("loop", "berulang");
    expect(read().trim().split("\n")).toHaveLength(MAX_ENTRIES_PER_MINUTE);
    time += 61000;
    log.record("loop", "berikutnya");
    expect(read()).toContain("(5 error sebelumnya tidak dicatat) berikutnya");
  });

  it("menyensor rahasia dan data pelanggan", () => {
    const secrets = [
      "eyJ2IjoxLCJod2lkIjoiQUJDRCJ9.c2lnbmF0dXJlc2lnbmF0dXJlc2lnbmF0dXJl",
      "sb_secret_abc123",
      "A1B2-C3D4-E5F6-0718",
      "budi@example.com",
      "0812-3456-7890",
      "rahasia123",
      "Budi Santoso",
      "Siti Aminah",
    ];
    const input = [
      `token ${secrets[0]} key ${secrets[1]} hwid ${secrets[2]}`,
      `email ${secrets[3]} telp ${secrets[4]} password=${secrets[5]}`,
      `TypeError: Cannot create property 'x' on string '${secrets[6]}'`,
      `SyntaxError: Unexpected token '}', "{"nama":"${secrets[7]}"}" is not valid JSON`,
    ].join("\n");
    const out = redact(input);
    for (const secret of secrets) expect(out).not.toContain(secret);
  });

  it("menyembunyikan nama folder pengguna tetapi menyimpan lokasi baris", () => {
    const out = redact("at save (C:\\Users\\Budi Santoso\\app\\electron\\backup.cjs:42:7)\nENOENT D:\\Toko Budi\\data\\x", [["D:\\Toko Budi\\data", "<data>"]]);
    expect(out).toBe("at save (C:\\Users\\[user]\\app\\electron\\backup.cjs:42:7)\nENOENT <data>\\x");
  });

  it("tidak pernah menulis isi objek", () => {
    createCrashLog({ file }).record("unhandledRejection", { nama: "Budi", total: 50000 });
    expect(read()).toContain("[objek tanpa pesan error]");
    expect(read()).not.toContain("Budi");
  });

  it("tidak melempar saat file tidak bisa ditulis", () => {
    fs.writeFileSync(path.join(dir, "logs"), "bukan folder");
    expect(() => createCrashLog({ file }).record("tes", "x")).not.toThrow();
  });
});

describe("crash-capture", () => {
  it("mencatat error handler IPC dan tetap meneruskannya ke renderer", async () => {
    const { ipcMain, handlers } = fakeElectron();
    ipcMain.handle("trx-save", () => { throw new Error("disk penuh"); });
    await expect(handlers.get("trx-save")({}, {})).rejects.toThrow("disk penuh");
    expect(read()).toContain("[ipc trx-save] Error: disk penuh");
  });

  it("mencatat rejection, proses yang mati, dan error dari layar", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { app, ipcMain, proc } = fakeElectron();
    proc.emit("unhandledRejection", new Error("janji gagal"));
    app.emit("render-process-gone", {}, {}, { reason: "clean-exit", exitCode: 0 });
    app.emit("render-process-gone", {}, {}, { reason: "oom", exitCode: 5 });
    app.emit("child-process-gone", {}, { type: "GPU", reason: "crashed", exitCode: 1 });
    ipcMain.emit("crash-report", {}, { kind: "render", message: "TX is not defined", stack: "in KasirWorkspace" });
    ipcMain.emit("crash-report", {}, null);
    const text = read();
    expect(text).toContain("[unhandledRejection] Error: janji gagal");
    expect(text).toContain("[render-process-gone] alasan oom, kode 5");
    expect(text).not.toContain("clean-exit");
    expect(text).toContain("[child-process-gone] GPU: alasan crashed");
    expect(text).toContain("[layar render] TX is not defined\n    in KasirWorkspace");
    vi.restoreAllMocks();
  });

  it("membuka folder log, membuat filenya bila belum ada", () => {
    const { ipcMain, shell } = fakeElectron();
    ipcMain.emit("crash-log-show");
    expect(fs.existsSync(file)).toBe(true);
    expect(shell.showItemInFolder).toHaveBeenCalledWith(file);
  });
});
