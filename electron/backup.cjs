const fs = require("fs");
const path = require("path");

// getDB disuntik dari database service (main.cjs) — bukan import silang —
// supaya modul ini tetap murni fs/path saat dites.
function createBackupService({ dataDir, files, getDB }) {
  // Retensi backup harian. Dulu dipakai untuk trx_*.json; sekarang untuk
  // kasir_*.db. File trx_*.json lama sengaja dibiarkan (tidak dihapus).
  const DAILY_BACKUP_KEEP = 30;
  function ensureDir() {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  }

  function rJSON(file) {
    ensureDir();
    if (!fs.existsSync(file)) return null;
    try { return JSON.parse(fs.readFileSync(file, "utf-8")); }
    catch { return null; }
  }

  function atomicWrite(filePath, data) {
    ensureDir();
    const tmp = filePath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
    const fd = fs.openSync(tmp, "r+");
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fs.renameSync(tmp, filePath);
  }

  function walAppend(trx) {
    ensureDir();
    fs.appendFileSync(files.wal, JSON.stringify({ ts: Date.now(), trx }) + "\n", "utf-8");
  }

  function walClear() {
    try { if (fs.existsSync(files.wal)) fs.unlinkSync(files.wal); }
    catch { /* not fatal */ }
  }

  function walRecover() {
    if (!fs.existsSync(files.wal)) return;
    const raw = fs.readFileSync(files.wal, "utf-8").trim();
    if (!raw) { walClear(); return; }
    const lines = raw.split("\n").filter(Boolean);
    const existing = rJSON(files.trx) || [];
    const existingIds = new Set(existing.map((t) => t.id));
    let recovered = 0;
    for (const line of lines) {
      try {
        const { trx } = JSON.parse(line);
        if (!existingIds.has(trx.id)) {
          existing.unshift(trx);
          existingIds.add(trx.id);
          recovered++;
        }
      } catch { /* skip corrupt WAL lines */ }
    }
    if (recovered > 0) {
      atomicWrite(files.trx, existing);
      console.log(`[WAL] Recovered ${recovered} transaksi yang belum tersimpan`);
    }
    walClear();
  }

  // Tanggal LOKAL (bukan UTC): backup "hari ini" harus ikut jam dinding kasir,
  // supaya tidak ada dua file untuk satu hari operasional (WIB = UTC+7).
  function localDayKey(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  // pruneDaily — sisakan DAILY_BACKUP_KEEP file kasir_*.db terbaru.
  // Nama file berformat kasir_YYYY-MM-DD.db sehingga urutan leksikografis =
  // urutan tanggal.
  function pruneDaily() {
    try {
      const oldBackups = fs.readdirSync(files.backups)
        .filter((file) => file.startsWith("kasir_") && file.endsWith(".db"))
        .sort();
      if (oldBackups.length > DAILY_BACKUP_KEEP) {
        oldBackups.slice(0, oldBackups.length - DAILY_BACKUP_KEEP).forEach((file) => {
          fs.unlinkSync(path.join(files.backups, file));
          console.log(`[Backup] Hapus backup lama: ${file}`);
        });
      }
    } catch { /* not fatal */ }
  }

  // dailyBackup — salinan UTUH kasir.db sekali per hari.
  //
  // Sebelumnya fungsi ini menyalin transactions.json, yang di era SQLite sudah
  // basi/kosong (sumber kebenaran ada di kasir.db), jadi backup harian tidak
  // berisi data. Sekarang memakai `db.backup()` bawaan better-sqlite3: aman
  // dibaca saat mode WAL dan tidak mengunci aplikasi.
  async function dailyBackup() {
    const db = typeof getDB === "function" ? getDB() : null;
    // Tanpa DB hidup tidak ada yang bisa di-backup; jalur fallback JSON tetap
    // diurus pemanggil lain (lihat walRecover) — jangan bikin file kosong.
    if (!db || !fs.existsSync(files.db)) return null;
    const backupDir = files.backups;
    const backupPath = path.join(backupDir, `kasir_${localDayKey()}.db`);
    if (fs.existsSync(backupPath)) return backupPath;
    try {
      if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
      // db.backup() menulis langsung ke tujuan; tulis ke .tmp lalu rename agar
      // file setengah jadi tidak pernah terlihat sebagai backup sah.
      const tmp = `${backupPath}.tmp`;
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore */ }
      await db.backup(tmp);
      const fd = fs.openSync(tmp, "r+");
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fs.renameSync(tmp, backupPath);
      console.log(`[Backup] Backup harian dibuat: ${path.basename(backupPath)}`);
      pruneDaily();
      return backupPath;
    } catch (err) {
      console.error("[Backup] Backup harian gagal:", err.message);
      try { fs.unlinkSync(`${backupPath}.tmp`); } catch { /* ignore */ }
      return null;
    }
  }

  return { ensureDir, rJSON, atomicWrite, walAppend, walClear, walRecover, dailyBackup, localDayKey };
}

module.exports = { createBackupService };
