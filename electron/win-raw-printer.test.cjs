import { describe, expect, it, afterEach } from "vitest";
import { createRequire } from "module";
import { EventEmitter } from "events";
import os from "os";
import fs from "fs";

const require = createRequire(import.meta.url);
const { createRawPrinterDriver, resolveDriver, describeFailure, PRINT_SCRIPT } = require("./win-raw-printer.cjs");
const { executeEscPosInChunks } = require("./printing.cjs");

// child_process selalu di-mock: tidak ada PowerShell sungguhan di tes.

function fakeChild({ onSpawn, stdout = "", stderr = "", exitCode = 0 }) {
  const stream = () => {
    const s = new EventEmitter();
    s.setEncoding = () => s;
    return s;
  };
  const child = new EventEmitter();
  child.stdout = stream();
  child.stderr = stream();
  child.killed = false;
  child.kill = () => { child.killed = true; child.emit("close", null); };
  child.written = "";
  child.stdin = new EventEmitter();
  child.stdin.end = (chunk) => {
    child.written += chunk;
    setImmediate(() => {
      onSpawn?.(child);
      if (stdout) child.stdout.emit("data", stdout);
      if (stderr) child.stderr.emit("data", stderr);
      child.emit("close", exitCode);
    });
  };
  return child;
}

function driverWith({ spawns = [], exec = null, platform = "win32", now, spawnThrows = false } = {}) {
  const spawnCalls = [];
  const execCalls = [];
  let index = 0;
  const driver = createRawPrinterDriver({
    platform,
    now,
    tmpdir: os.tmpdir(),
    execFileSync: (file, args, options) => {
      execCalls.push({ file, args, options });
      if (!exec) throw new Error("ENOENT powershell.exe");
      return exec(file, args, options);
    },
    spawn: (file, args, options) => {
      spawnCalls.push({ file, args, options });
      if (spawnThrows) throw new Error("spawn EPERM");
      return fakeChild(spawns[index++] || {});
    },
  });
  return { driver, spawnCalls, execCalls };
}

const run = (driver, payload = {}) => new Promise((resolve) => {
  driver.printDirect({
    data: Buffer.from([0x1b, 0x70, 0, 0x13, 0xfa]),
    printer: "XP-Q833L",
    docname: "Struk",
    success: (jobId) => resolve({ ok: true, jobId }),
    error: (err) => resolve({ ok: false, error: err }),
    ...payload,
  });
});

describe("win-raw-printer: printDirect", () => {
  const tempFiles = [];
  afterEach(() => { for (const f of tempFiles.splice(0)) { try { fs.unlinkSync(f); } catch { /* sudah dihapus driver */ } } });

  it("mengirim script lewat stdin dan data printer lewat environment, bukan interpolasi", async () => {
    const weirdName = 'Printer "A" & $(calc)';
    const { driver, spawnCalls } = driverWith({
      spawns: [{ stdout: "WINRAW_JOB=42\n" }],
      now: () => 1700000000000,
    });

    const result = await run(driver, { printer: weirdName });
    expect(result).toEqual({ ok: true, jobId: 42 });

    expect(spawnCalls).toHaveLength(1);
    const [{ file, args, options }] = spawnCalls;
    expect(file).toBe("powershell.exe");
    expect(args).toEqual(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"]);
    expect(options.env.WINRAW_PRINTER).toBe(weirdName);
    expect(options.env.WINRAW_DOC).toBe("Struk");
    expect(options.env.WINRAW_FILE).toMatch(/denpos-raw-.*\.bin$/);
    expect(options.env.WINRAW_FILE.startsWith(os.tmpdir())).toBe(true);
    expect(options.windowsHide).toBe(true);
  });

  // Regresi: here-string `@'...'@` gagal diam-diam (exit 0, tanpa output) saat
  // script dikirim lewat stdin, jadi C# wajib lewat base64 di environment.
  it("mengirim source C# base64 via env, tanpa here-string di script stdin", async () => {
    const { driver, spawnCalls } = driverWith({ spawns: [{ stdout: "WINRAW_JOB=1" }] });
    await run(driver);
    const { env } = spawnCalls[0].options;
    const cs = Buffer.from(env.WINRAW_CS, "base64").toString("utf8");
    expect(cs).toContain("OpenPrinter");
    expect(cs).toContain("StartDocPrinter");
    expect(cs).toContain('info.pDatatype = "RAW"');
    expect(cs).toContain("WritePrinter");
    expect(env.WINRAW_CS).not.toContain("@'");
    expect(PRINT_SCRIPT).not.toContain("@'");
    // Script stdin dieksekusi per baris: tidak boleh ada blok multi-baris.
    expect(PRINT_SCRIPT.trimEnd().split("\n")).toHaveLength(3);
    expect(PRINT_SCRIPT).toContain("$env:WINRAW_PRINTER");
  });

  it("menulis buffer ESC/POS ke file temp lalu menghapusnya", async () => {
    const captured = [];
    const { driver, spawnCalls } = driverWith({
      spawns: [{ onSpawn: (child) => { captured.push(fs.readFileSync(spawnCalls[0].options.env.WINRAW_FILE)); } }],
    });

    await run(driver);
    expect([...captured[0]]).toEqual([0x1b, 0x70, 0, 0x13, 0xfa]);
    expect(fs.existsSync(spawnCalls[0].options.env.WINRAW_FILE)).toBe(false);
  });

  it("error 1801 dipetakan ke pesan 'Printer tidak ditemukan 404'", async () => {
    const { driver } = driverWith({ spawns: [{ stderr: "WINRAW_ERRCODE=1801\nNama printer tidak valid\n", exitCode: 1 }] });
    const result = await run(driver);
    expect(result.ok).toBe(false);
    expect(result.error.message).toMatch(/Printer tidak ditemukan 404: "XP-Q833L" tidak terhubung/);
  });

  it("PowerShell diblokir -> pesan menyebut AppLocker/Constrained Language", async () => {
    const { driver } = driverWith({ spawns: [{ stderr: "Add-Type : Cannot add type. Operation is not supported in ConstrainedLanguage mode.\n", exitCode: 1 }] });
    const result = await run(driver);
    expect(result.ok).toBe(false);
    expect(result.error.message).toMatch(/PowerShell diblokir/);
  });

  it("powershell.exe tidak bisa dijalankan -> error jelas, bukan crash", async () => {
    const { driver, spawnCalls } = driverWith({ spawnThrows: true });
    const result = await run(driver);
    expect(result.ok).toBe(false);
    expect(result.error.message).toMatch(/Gagal menjalankan PowerShell/);
    expect(fs.existsSync(spawnCalls[0].options.env.WINRAW_FILE)).toBe(false);
  });

  it("non-Windows menolak dengan pesan 'Hanya tersedia di Windows'", async () => {
    const { driver, spawnCalls } = driverWith({ platform: "linux" });
    const result = await run(driver);
    expect(result.ok).toBe(false);
    expect(result.error.message).toContain("Hanya tersedia di Windows");
    expect(spawnCalls).toHaveLength(0);
  });

  it("hanya memanggil callback sekali walau error lalu close", async () => {
    let calls = 0;
    const { driver } = driverWith({ spawns: [{ exitCode: 1, stderr: "boom" }] });
    await new Promise((resolve) => {
      driver.printDirect({
        data: Buffer.from([1]),
        printer: "P",
        success: () => { calls += 1; resolve(); },
        error: () => { calls += 1; },
      });
      setTimeout(resolve, 50);
    });
    expect(calls).toBeLessThanOrEqual(1);
  });

  it("chunkSize mengirim seluruh buffer sekaligus (satu spawn)", async () => {
    const { driver, spawnCalls } = driverWith({ spawns: [{ stdout: "WINRAW_JOB=7" }] });
    const result = await run(driver, { data: Buffer.alloc(5000, 0x41) });
    expect(result).toEqual({ ok: true, jobId: 7 });
    expect(spawnCalls).toHaveLength(1);
  });
});

describe("win-raw-printer: getPrinters", () => {
  it("menyaring printer virtual dan mengurutkan printer default dulu", () => {
    const printers = [
      { Name: "Microsoft Print to PDF", Default: true },
      { Name: "XP-Q833L", Default: false },
      { Name: "OneNote (Desktop)", Default: false },
      { Name: "POS-80", Default: true },
      { Name: "Fax", Default: false },
      { Name: "Microsoft XPS Document Writer", Default: false },
    ];
    const { driver, execCalls } = driverWith({ exec: () => JSON.stringify(printers) });

    const list = driver.getPrinters();
    expect(list.map((p) => p.name)).toEqual(["POS-80", "XP-Q833L"]);
    expect(list[0].attributes).toEqual(["RAW-ONLY"]);
    expect(execCalls).toHaveLength(1);
    expect(execCalls[0].options.timeout).toBe(5000);
  });

  it("cache 30 detik: tidak spawn ulang", () => {
    let clock = 1000;
    const { driver, execCalls } = driverWith({ exec: () => JSON.stringify([{ Name: "POS-80", Default: true }]), now: () => clock });
    driver.getPrinters();
    clock += 29000;
    driver.getPrinters();
    expect(execCalls).toHaveLength(1);
    clock += 2000;
    driver.getPrinters();
    expect(execCalls).toHaveLength(2);
  });

  it("PowerShell gagal / tidak ada -> array kosong, tidak melempar", () => {
    const { driver } = driverWith({ exec: null });
    expect(driver.getPrinters()).toEqual([]);
  });

  it("hasil JSON tunggal (bukan array) tetap ditangani", () => {
    const { driver } = driverWith({ exec: () => JSON.stringify({ Name: "XP-Q833L", Default: true }) });
    expect(driver.getPrinters()).toEqual([{ name: "XP-Q833L", attributes: ["RAW-ONLY"] }]);
  });

  it("non-Windows -> array kosong tanpa memanggil PowerShell", () => {
    const { driver, execCalls } = driverWith({ platform: "darwin", exec: () => "[]" });
    expect(driver.getPrinters()).toEqual([]);
    expect(execCalls).toHaveLength(0);
  });
});

describe("win-raw-printer: getPrinter & resolveDriver", () => {
  it("getPrinter melaporkan READY tanpa cek keberadaan", () => {
    const { driver } = driverWith({});
    expect(driver.getPrinter("Nama Apa Saja")).toEqual({ name: "Nama Apa Saja", status: ["READY"] });
  });

  it("resolveDriver memakai driver legacy bila ada, tanpa mengubah perilaku", () => {
    const legacy = { printDirect: () => {} };
    expect(resolveDriver({ legacy, platform: "win32" })).toBe(legacy);
  });

  it("resolveDriver memakai fallback di Windows dan null di platform lain", () => {
    const fallback = { printDirect: () => {} };
    expect(resolveDriver({ legacy: null, platform: "win32", driver: fallback })).toBe(fallback);
    expect(resolveDriver({ legacy: null, platform: "linux", driver: fallback })).toBeNull();
  });

  it("describeFailure menerjemahkan 1801", () => {
    expect(describeFailure("XP-Q833L", 1801, "")).toContain('Printer tidak ditemukan 404: "XP-Q833L" tidak terhubung');
  });
});

describe("main: pemilihan driver", () => {
  it("main memakai fallback hanya bila electron-printer gagal dimuat", () => {
    const source = fs.readFileSync(new URL("./main.cjs", import.meta.url), "utf8");
    expect(source).toMatch(/try \{ NodePrinterDriver = require\("electron-printer"\); \}/);
    expect(source).toMatch(/resolveDriver\(\{ legacy: null \}\)/);
    // Fallback tidak boleh menimpa driver legacy yang berhasil dimuat.
    expect(source).not.toMatch(/NodePrinterDriver = require\("\.\/win-raw-printer\.cjs"\);\s*$/m);
  });
});

describe("printing: executeEscPosInChunks", () => {
  const fakePrinter = (driver, size) => ({
    getBuffer: () => Buffer.alloc(size, 0x41),
    Interface: { driver },
  });

  it("driver dengan chunkSize mengirim 5000 byte dalam satu printDirect", async () => {
    const calls = [];
    const driver = { chunkSize: Number.MAX_SAFE_INTEGER, printDirect: ({ data, success }) => { calls.push(data.length); success(1); } };
    await executeEscPosInChunks(fakePrinter(driver, 5000), "XP-Q833L");
    expect(calls).toEqual([5000]);
  });

  it("driver tanpa chunkSize tetap dipecah 512 byte (perilaku lama)", async () => {
    const calls = [];
    const driver = { printDirect: ({ data, success }) => { calls.push(data.length); success(1); } };
    await executeEscPosInChunks(fakePrinter(driver, 5000), "XP-Q833L");
    expect(calls).toHaveLength(10);
    expect(calls.reduce((a, b) => a + b, 0)).toBe(5000);
  });
});

describe("win-raw-printer: getMaxDpi", () => {
  const make = (reply, calls = []) => createRawPrinterDriver({ platform: "win32", execFile: (_f, _a, options, cb) => { calls.push(options.env.WINRAW_PRINTER); reply(cb); } });

  it("membaca DPI sekali per printer; kosong = default driver", async () => {
    const calls = [];
    const driver = make((cb) => cb(null, "1200\r\n"), calls);
    expect(await driver.getMaxDpi("Laser")).toBe(1200);
    expect(await driver.getMaxDpi("Laser")).toBe(1200);
    expect(calls).toEqual(["Laser"]);
    expect(await make((cb) => cb(null, "")).getMaxDpi("XP-80C")).toBeNull();
  });

  it("PowerShell gagal tidak menggagalkan cetak", async () => {
    expect(await make((cb) => cb(new Error("diblokir"), "")).getMaxDpi("Laser")).toBeNull();
  });
});
