/**
 * Driver printer RAW untuk Windows tanpa modul native.
 * Memenuhi kontrak node-thermal-printer (getPrinters/getPrinter/printDirect):
 * buffer ESC/POS dikirim ke spooler lewat PowerShell + P/Invoke winspool.drv.
 * Script dikirim via stdin, jadi tidak bergantung pada path app.asar.
 */
const os = require("os");
const fs = require("fs");
const path = require("path");
const childProcess = require("child_process");

const PRINT_TIMEOUT_MS = 20000;
const LIST_TIMEOUT_MS = 5000;
const PRINTER_CACHE_MS = 30000;
const VIRTUAL_PRINTER_PATTERN = /pdf|onenote|xps|fax|document writer/i;

const LIST_SCRIPT = [
  "$d = (Get-CimInstance Win32_Printer | Where-Object { $_.Default } | Select-Object -First 1).Name;",
  "Get-Printer | Select-Object Name,@{n='Default';e={$_.Name -eq $d}} | ConvertTo-Json -Compress",
].join(" ");

// Resolusi persegi tertinggi yang diakui driver, hanya bila di atas default-nya.
// Maks 1200: di atas itu data cetak membengkak tanpa beda yang terlihat.
const DPI_SCRIPT = [
  "Add-Type -AssemblyName System.Drawing;",
  "$s = New-Object System.Drawing.Printing.PrinterSettings;",
  "if ($env:WINRAW_PRINTER) { $s.PrinterName = $env:WINRAW_PRINTER };",
  "$m = ($s.PrinterResolutions | Where-Object { $_.X -gt 0 -and $_.X -eq $_.Y -and $_.X -le 1200 } | Measure-Object X -Maximum).Maximum;",
  "if ($m -gt $s.DefaultPageSettings.PrinterResolution.X) { $m }",
].join(" ");

// Add-Type pertama bisa lambat (~1 dtk); timeout cetak 20 dtk memberi ruang.
// PowerShell membaca stdin baris demi baris: here-string `@'...'@` TIDAK jalan di
// mode ini (gagal diam-diam, exit 0), jadi source C# dikirim base64 via env.
const CS_SOURCE = `using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

public static class DenPosRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct DOC_INFO_1 { public string pDocName; public string pOutputFile; public string pDatatype; }

  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern bool OpenPrinter(string pPrinterName, out IntPtr phPrinter, IntPtr pDefault);
  [DllImport("winspool.drv", SetLastError = true)]
  private static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  private static extern int StartDocPrinter(IntPtr hPrinter, int level, ref DOC_INFO_1 pDocInfo);
  [DllImport("winspool.drv", SetLastError = true)]
  private static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.drv", SetLastError = true)]
  private static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.drv", SetLastError = true)]
  private static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.drv", SetLastError = true)]
  private static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);

  private static void Fail(int code) {
    throw new Win32Exception(code == 0 ? Marshal.GetLastWin32Error() : code);
  }

  public static int Print(string printerName, string filePath, string docName) {
    if (String.IsNullOrWhiteSpace(printerName)) throw new ArgumentException("Nama printer kosong");
    byte[] bytes = File.ReadAllBytes(filePath);
    IntPtr h;
    if (!OpenPrinter(printerName, out h, IntPtr.Zero)) Fail(0);
    try {
      DOC_INFO_1 info = new DOC_INFO_1();
      info.pDocName = docName;
      info.pDatatype = "RAW";
      int job = StartDocPrinter(h, 1, ref info);
      if (job == 0) Fail(0);
      try {
        if (!StartPagePrinter(h)) Fail(0);
        IntPtr buf = Marshal.AllocCoTaskMem(bytes.Length);
        try {
          Marshal.Copy(bytes, 0, buf, bytes.Length);
          int written;
          if (!WritePrinter(h, buf, bytes.Length, out written)) Fail(0);
          if (written != bytes.Length) throw new IOException("Hanya " + written + " dari " + bytes.Length + " byte terkirim ke printer");
        } finally {
          Marshal.FreeCoTaskMem(buf);
        }
        EndPagePrinter(h);
      } finally {
        EndDocPrinter(h);
      }
      return job;
    } finally {
      ClosePrinter(h);
    }
  }
}`;

const CS_SOURCE_B64 = Buffer.from(CS_SOURCE, "utf8").toString("base64");

// Setiap baris harus statement utuh: stdin PowerShell dieksekusi per baris.
const PRINT_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -TypeDefinition ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:WINRAW_CS))) -ErrorAction Stop",
  "try { $job = [DenPosRawPrinter]::Print($env:WINRAW_PRINTER, $env:WINRAW_FILE, $env:WINRAW_DOC); Write-Output \"WINRAW_JOB=$job\"; exit 0 } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $code = 0; if ($e -is [System.ComponentModel.Win32Exception]) { $code = $e.NativeErrorCode }; [Console]::Error.WriteLine(\"WINRAW_ERRCODE=$code\"); [Console]::Error.WriteLine($e.Message); exit 1 }",
].join("\n") + "\n";

function describeFailure(printer, code, stderr) {
  const message = String(stderr || "").trim();
  if (code === 1801) return `Printer tidak ditemukan 404: "${printer}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.`;
  if (/Add-Type|language mode|ConstrainedLanguage|not recognized|Access is denied|UnauthorizedAccess|tidak diizinkan/i.test(message)) {
    return `Gagal mencetak: PowerShell diblokir di komputer ini (AppLocker/Constrained Language). Pesan: ${message || code}`;
  }
  return `Gagal mencetak ke "${printer}"${code ? ` (kode ${code})` : ""}: ${message || "printer tidak merespons"}`;
}

function createRawPrinterDriver({ execFileSync = childProcess.execFileSync, execFile = childProcess.execFile, spawn = childProcess.spawn, platform = process.platform, tmpdir = os.tmpdir(), now = Date.now } = {}) {
  let printerCache = { at: null, list: [] };
  const dpiCache = new Map();

  function readWindowsPrinters() {
    const raw = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", LIST_SCRIPT], {
      timeout: LIST_TIMEOUT_MS,
      windowsHide: true,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [parsed];
  }

  function getPrinters() {
    if (platform !== "win32") return [];
    const at = now();
    if (printerCache.at !== null && at - printerCache.at < PRINTER_CACHE_MS) return printerCache.list.map((p) => ({ name: p.name, attributes: [...p.attributes] }));
    let list = [];
    try {
      list = readWindowsPrinters()
        .filter((p) => p && typeof p.Name === "string" && p.Name && !VIRTUAL_PRINTER_PATTERN.test(p.Name))
        .sort((a, b) => (b.Default === true ? 1 : 0) - (a.Default === true ? 1 : 0))
        .map((p) => ({ name: p.Name, attributes: ["RAW-ONLY"] }));
    } catch {
      // PowerShell tidak ada / diblokir / Get-Printer gagal: anggap tidak ada printer.
      list = [];
    }
    printerCache = { at, list };
    return list.map((p) => ({ name: p.name, attributes: [...p.attributes] }));
  }

  /** DPI cetak untuk webContents.print; null = biarkan default driver. */
  function getMaxDpi(printer = "") {
    if (platform !== "win32") return Promise.resolve(null);
    if (dpiCache.has(printer)) return Promise.resolve(dpiCache.get(printer));
    return new Promise((resolve) => {
      execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", DPI_SCRIPT], {
        timeout: LIST_TIMEOUT_MS,
        windowsHide: true,
        encoding: "utf8",
        env: { ...process.env, WINRAW_PRINTER: printer },
      }, (err, stdout) => {
        const dpi = err ? null : Number(String(stdout).trim()) || null;
        if (!err) dpiCache.set(printer, dpi);
        resolve(dpi);
      });
    });
  }

  /** getPrinter hanya kabar "bisa dicoba"; cek nyata terjadi di printDirect. */
  function getPrinter(name) {
    return { name, status: ["READY"] };
  }

  function printDirect({ data, printer, docname, success, error }) {
    if (platform !== "win32") return error(new Error("Hanya tersedia di Windows"));

    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      callback(value);
    };

    const tempFile = path.join(tmpdir, `denpos-raw-${process.pid}-${now()}-${Math.random().toString(16).slice(2)}.bin`);
    try {
      fs.writeFileSync(tempFile, Buffer.isBuffer(data) ? data : Buffer.from(data ?? []));
    } catch (err) {
      return finish(error, new Error(`Gagal menyiapkan data cetak: ${err.message}`));
    }
    const cleanup = () => { try { fs.unlinkSync(tempFile); } catch { /* sudah terhapus */ } };

    let child;
    try {
      child = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"],
        {
          windowsHide: true,
          stdio: ["pipe", "pipe", "pipe"],
          // Nilai dikirim lewat environment, bukan interpolasi script (hindari injection/quoting).
          env: { ...process.env, WINRAW_CS: CS_SOURCE_B64, WINRAW_PRINTER: printer, WINRAW_FILE: tempFile, WINRAW_DOC: docname || "DEN POS" },
        }
      );
    } catch (err) {
      cleanup();
      return finish(error, new Error(`Gagal menjalankan PowerShell untuk mencetak: ${err.message}`));
    }

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* sudah berhenti */ }
      cleanup();
      finish(error, new Error(`Waktu cetak habis (20 detik) untuk "${printer}". Periksa printer dan coba lagi.`));
    }, PRINT_TIMEOUT_MS);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.stdin.on("error", () => { /* EPIPE bila proses mati; ditangani lewat close/error */ });
    child.stdin.end(PRINT_SCRIPT);

    child.on("error", (err) => {
      clearTimeout(timer);
      cleanup();
      finish(error, new Error(`Gagal menjalankan PowerShell untuk mencetak: ${err.message}. PowerShell mungkin diblokir antivirus/AppLocker.`));
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      cleanup();
      if (code === 0) {
        const jobId = Number((stdout.match(/WINRAW_JOB=(\d+)/) || [])[1] || 0);
        return finish(success, jobId);
      }
      const win32 = Number((`${stderr}\n${stdout}`.match(/WINRAW_ERRCODE=(-?\d+)/) || [])[1] || 0);
      const detail = stderr.replace(/WINRAW_ERRCODE=-?\d+\s*/g, "");
      finish(error, new Error(describeFailure(printer, win32, detail)));
    });
  }

  return {
    getPrinters,
    getPrinter,
    getMaxDpi,
    printDirect,
    // Satu printDirect = satu spawn PowerShell: kirim seluruh buffer sekaligus.
    chunkSize: Number.MAX_SAFE_INTEGER,
  };
}

/** Fallback hanya dipakai bila electron-printer (legacy native) gagal dimuat. */
function resolveDriver({ legacy, platform = process.platform, driver = defaultDriver } = {}) {
  if (legacy) return legacy;
  return platform === "win32" ? driver : null;
}

const defaultDriver = createRawPrinterDriver();

module.exports = { ...defaultDriver, createRawPrinterDriver, resolveDriver, describeFailure, PRINT_SCRIPT };
