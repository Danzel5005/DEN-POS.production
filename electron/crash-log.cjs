/**
 * Log crash dan error yang tidak tertangani: <userData>/logs/crash.log.
 *
 * Isinya bisa dikirim pemilik usaha ke orang lain, jadi setiap teks disensor
 * dulu dan objek tidak pernah ditulis (bisa berisi data pelanggan). Ukuran
 * dibatasi: berkas penuh menjadi crash.log.old, yang lebih lama dibuang.
 */
const fs = require("fs");
const path = require("path");

const MAX_LOG_BYTES = 512 * 1024;
const MAX_ENTRY_CHARS = 4000;
const MAX_ENTRIES_PER_MINUTE = 30;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Urutan penting: aturan khusus dulu, aturan umum (string panjang, angka) belakangan.
const RULES = [
  // Pesan JSON.parse mengutip potongan datanya sendiri.
  [/[^\n]*is not valid JSON[^\n]*/g, "SyntaxError: data JSON tidak valid"],
  [/(on (?:string|number) )'[^\n]*'/g, "$1'[disensor]'"],
  [/"[^\n]*"/g, "\"[disensor]\""],
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, "$1[disensor]@"],
  [/(https?:\/\/[^\s?#)]+)[?#][^\s)]*/gi, "$1?[disensor]"],
  [/\b(bearer)\s+\S+/gi, "$1 [disensor]"],
  [/\b(password|passwd|sandi|pin|token|secret|api[_-]?key|authorization|license[_-]?key)(["']?\s*[:=]\s*)[^\s,;)]+/gi, "$1$2[disensor]"],
  [/\bsb_(?:secret|publishable)_[\w-]+/g, "[token]"],
  // Token lisensi dan JWT: beberapa bagian base64url dipisah titik.
  [/[A-Za-z0-9_-]{20,}(?:\.[A-Za-z0-9_-]{20,})+/g, "[token]"],
  [/[A-Za-z0-9_+=-]{32,}/g, "[token]"],
  [/\b[0-9A-F]{4}(?:-[0-9A-F]{4}){3}\b/gi, "[hwid]"],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]"],
  // Nomor telepon, kartu, dan deretan angka panjang lain.
  [/\+?\d(?:[ -]?\d){7,}/g, "[angka]"],
];

function redact(text, privateDirs = []) {
  let out = String(text);
  // Folder pengguna memuat nama akun Windows.
  for (const [dir, label] of privateDirs) {
    if (!dir) continue;
    for (const variant of new Set([dir, dir.replace(/\\/g, "/"), encodeURI(dir.replace(/\\/g, "/"))])) {
      out = out.replace(new RegExp(escapeRegExp(variant), "gi"), label);
    }
  }
  out = out.replace(/([\\/](?:Users|home)[\\/])[^\\/\n:]+/g, "$1[user]");
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
  return out;
}

function describe(error) {
  if (error && typeof error === "object") {
    if (typeof error.stack === "string" && error.stack) {
      // Node bisa menempelkan baris kode sumber di depan stack; buang.
      const start = error.stack.indexOf(`${error.name}: ${error.message}`);
      const stack = start > 0 ? error.stack.slice(start) : error.stack;
      return error.code ? `${stack}\ncode: ${error.code}` : stack;
    }
    if (typeof error.message === "string") return `${error.name || "Error"}: ${error.message}`;
    return "[objek tanpa pesan error]";
  }
  return String(error);
}

function createCrashLog({ file, version = "?", privateDirs = [], maxBytes = MAX_LOG_BYTES, now = () => Date.now() }) {
  let windowStart = 0;
  let written = 0;
  let skipped = 0;

  function ensureFile() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, "");
    return file;
  }

  // Sinkron supaya baris sudah ada di disk sebelum proses mati.
  function record(kind, error) {
    try {
      const time = now();
      if (time - windowStart >= 60 * 1000) { windowStart = time; written = 0; }
      // Error berulang dalam loop tidak boleh membekukan kasir atau mengusir log lain.
      if (written >= MAX_ENTRIES_PER_MINUTE) { skipped += 1; return; }
      written += 1;

      const body = redact(describe(error), privateDirs).slice(0, Math.min(MAX_ENTRY_CHARS, maxBytes / 4));
      const note = skipped ? ` (${skipped} error sebelumnya tidak dicatat)` : "";
      skipped = 0;
      const entry = `${new Date(time).toISOString()} v${version} [${kind}]${note} ${body.replace(/\r?\n/g, "\n    ")}\n`;

      ensureFile();
      const size = fs.statSync(file).size;
      if (size > 0 && size + Buffer.byteLength(entry) > maxBytes) fs.renameSync(file, `${file}.old`);
      fs.appendFileSync(file, entry);
    } catch { /* log tidak boleh mengganggu kasir */ }
  }

  return { file, record, ensureFile };
}

module.exports = { createCrashLog, redact, MAX_LOG_BYTES, MAX_ENTRIES_PER_MINUTE };
