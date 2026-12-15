const fs = require("fs");
const path = require("path");

// createBackupRestoreService — full-workspace backup & restore for the desktop app.
//
// Unlike backup.cjs (which only snapshots transactions for daily WAL safety),
// this service can:
//   • collect EVERY persisted store (JSON files + the SQLite DB) into one file
//   • restore that file back, always taking a safety snapshot first
//   • expose the on-disk data folder and quick stats for the settings UI
//
// Storage map is derived from `files` so it stays in sync with main.cjs.
function createBackupRestoreService({ app, ipcMain, dialog, files, ensureDir, rJSON, atomicWrite, closeDB, initDB, migrateJSONToSQLite, getDB, loadTrx, loadShifts, loadMenu, loadBahanBaku, loadActivityLog, restoreActivityLog }) {
  const FORMAT = "kasir-warung-backup";
  // v1 = satu file JSON (masih bisa dibaca/dipulihkan). v2 = satu file SQLite
  // berisi salinan kasir.db + tabel kv_stores untuk store JSON kecil.
  const VERSION = 2;
  const BACKUP_EXT = "denposbak";

  // Lazy require: modul ini tetap bisa dimuat di test tanpa SQLite.
  let SqliteDatabase = null;
  function sqlite() {
    if (!SqliteDatabase) SqliteDatabase = require("better-sqlite3");
    return SqliteDatabase;
  }

  // Bug #5: transaksi & shift hidup di SQLite (tabel `transactions`/`shifts`),
  // sementara file JSON-nya (files.trx / files.shifts) hanya dicermin pada
  // jalur fallback dan sering kosong/basi. Jadi saat menyusun backup, kita
  // baca DUA store ini langsung dari DB lewat reader opsional yang
  // di-inject dari main.cjs (loadTrx/loadShifts dari database service).
  // Opsional supaya modul tetap bisa dites tanpa SQLite (test menyuntik JSON).
  const DB_READERS = { transactions: loadTrx, shifts: loadShifts, activityLog: loadActivityLog, menu: loadMenu, bahanBaku: loadBahanBaku };

  // The JSON stores that make up "all the data". `db` (SQLite) is handled
  // separately because it must be closed before/after the file copy.
  const STORES = [
    ["menu", files.menu],
    ["categories", files.cats],
    ["settings", files.settings],
    ["users", files.users],
    ["customers", files.customers],
    ["qris", files.qris],
    ["bills", files.bills],
    ["shifts", files.shifts],
    ["transactions", files.trx],
    ["logo", files.logo],
    // Data "Fitur Lanjutan" (resep/HPP, bahan baku, supplier, loyalty tiers)
    // tersimpan di file JSON terpisah lewat useAdvancedData(). Tanpa entri di
    // sini, data fitur lanjutan TIDAK ikut terbawa saat backup/restore.
    ["resep", files.resep],
    ["bahanBaku", files.bahanBaku],
    ["supplier", files.supplier],
    ["loyaltyTiers", files.loyaltyTiers],
  ];

  const ARRAY_STORES = new Set(["menu", "categories", "users", "customers", "bills", "shifts", "transactions", "bahanBaku", "supplier", "loyaltyTiers"]);

  const STORE_MAP = new Map(STORES);
  // Store yang sumber kebenarannya tabel SQLite. Isinya sudah ikut salinan
  // kasir.db di dalam file backup, jadi TIDAK diduplikasi ke kv_stores —
  // supaya file backup tidak lagi membawa satu string JSON raksasa (penyebab
  // "Invalid string length" pada V8 di data besar).
  const DB_ONLY_STORES = new Set(["transactions", "shifts"]);

  const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");
  const today = () => new Date().toISOString().slice(0, 10);

  function ensureBackupDir() {
    ensureDir();
    if (!fs.existsSync(files.backups)) fs.mkdirSync(files.backups, { recursive: true });
    return files.backups;
  }

  // collectStores — read every JSON store, substituting safe defaults so the
  // backup file is always structurally complete (and therefore restorable).
  // skipDbOnly: jangan baca transaksi/shift ke memori — di backup v2 isinya
  // sudah ikut salinan kasir.db, dan memuat semuanya lalu JSON.stringify
  // adalah persis penyebab "Invalid string length" pada data besar.
  function collectStores({ skipDbOnly = false } = {}) {
    ensureDir();
    const out = {};
    const counts = {};
    for (const [key, file] of STORES) {
      if (skipDbOnly && DB_ONLY_STORES.has(key)) continue;
      let value = null;
      // Bug #5: untuk store yang sumber kebenarannya SQLite, baca dari DB
      // lebih dulu. Kalau reader tak tersedia / mengembalikan null (mis. DB
      // belum ada), baru jatuh ke file JSON seperti sebelumnya.
      const reader = DB_READERS[key];
      if (reader) {
        try { value = reader(); } catch { value = null; }
      }
      if (value === null || value === undefined) {
        try { value = rJSON(file); } catch { value = null; }
      }
      if (value === null || value === undefined) value = ARRAY_STORES.has(key) ? [] : {};
      out[key] = value;
      counts[key] = Array.isArray(value) ? value.length : value && typeof value === "object" ? Object.keys(value).length : 1;
    }
    // Log aktivitas hidup di tabel activity_log (ikut salinan DB v2), jadi
    // tidak perlu dibaca ke memori saat menyusun file backup v2.
    let activityLog = null;
    if (!skipDbOnly && DB_READERS.activityLog) {
      try { activityLog = DB_READERS.activityLog(); } catch { activityLog = null; }
    }
    out.activityLog = Array.isArray(activityLog) ? activityLog : [];
    counts.activityLog = out.activityLog.length;
    return { stores: out, counts };
  }

  // ── Helper file untuk format v2 (satu file SQLite) ──────────────────────
  // fsync supaya file benar-benar sampai ke disk sebelum di-rename.
  function fsyncFile(filePath) {
    let fd = null;
    try { fd = fs.openSync(filePath, "r+"); fs.fsyncSync(fd); }
    catch { /* fsync bukan alasan menggagalkan backup */ }
    finally { if (fd !== null) { try { fs.closeSync(fd); } catch { /* ignore */ } } }
  }

  function removeSqliteFiles(filePath) {
    for (const suffix of ["", "-wal", "-shm"]) {
      try { if (fs.existsSync(`${filePath}${suffix}`)) fs.unlinkSync(`${filePath}${suffix}`); }
      catch { /* ignore */ }
    }
  }

  // File v2 selalu diawali header SQLite. Dipakai untuk membedakan v2 (.denposbak)
  // dari backup v1 (JSON) tanpa bergantung pada ekstensi file.
  function isSqliteFile(filePath) {
    try {
      const fd = fs.openSync(filePath, "r");
      try {
        const head = Buffer.alloc(16);
        const read = fs.readSync(fd, head, 0, 16, 0);
        return read === 16 && head.toString("latin1") === "SQLite format 3\u0000";
      } finally { fs.closeSync(fd); }
    } catch { return false; }
  }

  // copyDatabase — salinan utuh kasir.db ke `dest`.
  // Pakai handle hidup bila ada (db.backup: online, aman saat WAL). Kalau DB
  // belum terbuka (mis. lisensi/init gagal) buka file langsung; READONLY
  // .backup() tetap menghasilkan salinan yang konsisten.
  async function copyDatabase(dest) {
    removeSqliteFiles(dest);
    const handle = typeof getDB === "function" ? getDB() : null;
    if (handle) { await handle.backup(dest); return true; }
    if (!fs.existsSync(files.db)) return false;
    const Database = sqlite();
    const src = new Database(files.db, { readonly: true, fileMustExist: true });
    try { await src.backup(dest); } finally { src.close(); }
    return true;
  }

  function writeAtomicJson(file, value) {
    // atomicWrite disuntik dari backup.cjs; fallback lokal untuk test.
    if (typeof atomicWrite === "function") { atomicWrite(file, value); return; }
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), "utf-8");
    fsyncFile(tmp);
    fs.renameSync(tmp, file);
  }

  // readV2File — buka file .denposbak readonly & validasi strukturnya.
  // Dipakai preview dan restore, sehingga file rusak ditolak SEBELUM data
  // hidup disentuh.
  function readV2File(filePath) {
    const Database = sqlite();
    let db = null;
    try {
      db = new Database(filePath, { readonly: true, fileMustExist: true });
      const integrity = db.prepare("PRAGMA integrity_check").all();
      if (!integrity.length || integrity.some((row) => String(Object.values(row)[0]).toLowerCase() !== "ok")) {
        throw new Error("File backup rusak (integrity_check gagal)");
      }
      const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
      if (!tables.has("transactions") || !tables.has("kv_stores")) {
        throw new Error("File backup tidak berisi struktur DEN POS yang dikenali");
      }
      const metaRow = db.prepare("SELECT json FROM kv_stores WHERE key = '__meta'").get();
      if (!metaRow) throw new Error("File backup tidak memiliki metadata");
      let meta = null;
      try { meta = JSON.parse(metaRow.json); } catch { throw new Error("Metadata file backup rusak"); }
      if (!meta || meta.format !== FORMAT || Number(meta.version) !== VERSION) throw new Error("Versi file backup tidak didukung");
      const stores = {};
      for (const row of db.prepare("SELECT key, json FROM kv_stores WHERE key <> '__meta'").all()) {
        try { stores[row.key] = JSON.parse(row.json); }
        catch { console.warn(`[Restore] kv_stores '${row.key}' rusak, dilewati`); }
      }
      const dbCounts = {};
      for (const table of ["transactions", "shifts", "products", "stock_movements", "trx_deleted", "activity_log"]) {
        try { dbCounts[table === "activity_log" ? "activityLog" : table] = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n; }
        catch { dbCounts[table] = 0; }
      }
      return { meta, stores, dbCounts };
    } finally {
      if (db) { try { db.close(); } catch { /* ignore */ } }
    }
  }

  // countDB — used by the settings panel to show what will be backed up.
  function countDB(table) {
    // Lazy require so this module stays loadable in tests without sqlite.
    try {
      const Database = require("better-sqlite3");
      if (!fs.existsSync(files.db)) return 0;
      const db = new Database(files.db, { readonly: true, fileMustExist: true });
      const row = db.prepare(`SELECT COUNT(*) as n FROM ${table}`).get();
      db.close();
      return row ? row.n : 0;
    } catch { return null; }
  }

  // stats — used by the settings panel to show what will be backed up.
  function stats() {
    const { counts } = collectStores();
    return {
      ok: true,
      dataDir: files.dataDir,
      counts,
      dbTransactions: countDB("transactions"),
      dbShifts: countDB("shifts"),
      dbExists: fs.existsSync(files.db),
      lastBackup: latestBackupInfo(),
    };
  }

  function latestBackupInfo() {
    try {
      const dir = files.backups;
      if (!fs.existsSync(dir)) return null;
      const entry = fs.readdirSync(dir)
        .filter((f) => /\.(json|kwbak|denposbak|db)$/.test(f) && !f.endsWith(".tmp"))
        .map((f) => ({ file: f, mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime)[0];
      if (!entry) return null;
      return { file: entry.file, at: new Date(entry.mtime).toISOString() };
    } catch { return null; }
  }

  const countOf = (value) => (Array.isArray(value) ? value.length : value && typeof value === "object" ? Object.keys(value).length : value === null || value === undefined ? 0 : 1);

  function countTable(db, table) {
    try { return db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n || 0; }
    catch { return 0; }
  }

  // createBackup — menulis SATU file SQLite (.denposbak) berisi salinan utuh
  // kasir.db + semua store JSON kecil di tabel kv_stores.
  //
  // Sebelumnya seluruh data digabung jadi satu string JSON. Pada data besar itu
  // melewati batas panjang string V8 ("Invalid string length") dan gagal total,
  // jadi format v2 menyalin file database apa adanya dan hanya membungkus
  // store kecil sebagai baris tabel.
  // `target` may be undefined, in which case a save dialog is shown.
  async function createBackup(target, options = {}) {
    let tmp = null;
    try {
      let filePath = target;
      if (!filePath) {
        const suggested = `Kasir_Warung_Backup_${today()}.${BACKUP_EXT}`;
        const res = await dialog.showSaveDialog({
          title: "Simpan Backup Kasir Warung",
          defaultPath: suggested,
          filters: [{ name: "Backup DEN POS", extensions: [BACKUP_EXT] }],
        });
        if (res.canceled || !res.filePath) return { ok: false, canceled: true };
        filePath = res.filePath;
      }

      const { stores, counts } = collectStores({ skipDbOnly: true });
      const exportedAt = new Date().toISOString();
      tmp = `${filePath}.tmp`;
      removeSqliteFiles(tmp);
      // Tanpa file DB (instalasi baru / SQLite gagal dibuka) backup tetap sah:
      // salinan kosong dengan skema `transactions` minimal.
      const copied = await copyDatabase(tmp);

      const Database = sqlite();
      const out = new Database(tmp);
      try {
        // Satu file tanpa sidecar -wal/-shm: hasil rename harus utuh sendirian.
        out.pragma("journal_mode = DELETE");
        out.exec("CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, synced_at DATETIME)");
        out.exec("CREATE TABLE IF NOT EXISTS kv_stores (key TEXT PRIMARY KEY, json TEXT NOT NULL)");
        for (const key of DB_ONLY_STORES) counts[key] = countTable(out, key);
        counts.activityLog = countTable(out, "activity_log");

        const insert = out.prepare("INSERT OR REPLACE INTO kv_stores (key, json) VALUES (?, ?)");
        const meta = {
          format: FORMAT,
          version: VERSION,
          app: "Kasir Warung",
          exportedAt,
          dataDir: files.dataDir,
          counts,
          hasDatabase: copied,
        };
        out.transaction(() => {
          for (const [key, value] of Object.entries(stores)) insert.run(key, JSON.stringify(value));
          insert.run("__meta", JSON.stringify(meta));
        })();
        // user_version sengaja dibiarkan apa adanya (milik skema kasir.db).
      } finally {
        out.close();
      }

      fsyncFile(tmp);
      fs.renameSync(tmp, filePath);
      tmp = null;

      // Keep an automatic copy in the app data folder too, regardless of where
      // the user saved it — so a "restore" is always possible without hunting
      // for the file they exported weeks ago.
      let internalCopy = null;
      if (options.keepInternal !== false) {
        try {
          internalCopy = path.join(ensureBackupDir(), `full_${stamp()}.${BACKUP_EXT}`);
          fs.copyFileSync(filePath, internalCopy);
          pruneInternal();
        } catch { internalCopy = null; }
      }

      return {
        ok: true,
        filePath,
        internalCopy,
        counts,
        total: Object.values(counts).reduce((a, b) => a + b, 0),
        exportedAt,
      };
    } catch (err) {
      if (tmp) { try { removeSqliteFiles(tmp); } catch { /* ignore */ } }
      console.error("[Backup] createBackup failed:", err.message);
      return { ok: false, error: err.message };
    }
  }

  // Keep only the 20 newest full_* snapshots so the data folder never grows
  // without bound. Daily kasir_*.db backups are pruned separately in backup.cjs.
  function pruneInternal() {
    try {
      const dir = files.backups;
      const list = fs.readdirSync(dir).filter((f) => f.startsWith("full_") && /\.(json|denposbak)$/.test(f)).sort();
      if (list.length > 20) list.slice(0, list.length - 20).forEach((f) => { try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ } });
    } catch { /* ignore */ }
  }

  // listInternalBackups — newest-first snapshots living in the data folder.
  function listInternalBackups() {
    try {
      const dir = files.backups;
      if (!fs.existsSync(dir)) return { ok: true, backups: [] };
      const backups = fs.readdirSync(dir)
        .filter((f) => f.startsWith("full_") && /\.(json|denposbak)$/.test(f))
        .map((f) => {
          const st = fs.statSync(path.join(dir, f));
          return { file: f, path: path.join(dir, f), size: st.size, at: new Date(st.mtime).toISOString() };
        })
        .sort((a, b) => (a.at < b.at ? 1 : -1));
      return { ok: true, backups };
    } catch (err) {
      return { ok: false, error: err.message, backups: [] };
    }
  }

  // readBackupFile — backup v1 (JSON) warisan.
  // ponytail: v1 tetap membaca SATU string utuh ke memori, jadi file lama yang
  // sangat besar masih bisa gagal ("Invalid string length"). Batas ini hanya
  // bisa hilang dengan mengganti format — dan itu sudah jadi v2; jalur ini
  // dipertahankan hanya untuk memulihkan file lama.
  function readBackupFile(filePath) {
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") throw new Error("Isi file backup tidak valid");
    return parsed;
  }

  // v1Counts — hitungan store dari file JSON (dipakai preview v1).
  function v1Counts(stores) {
    const counts = {};
    for (const [key] of STORES) counts[key] = countOf(stores[key]);
    counts.activityLog = Array.isArray(stores.activityLog) ? stores.activityLog.length : 0;
    return counts;
  }

  // v2Counts — hitungan untuk UI: store JSON dari file + tabel dari salinan DB.
  function v2Counts(stores, dbCounts = {}) {
    const counts = {};
    for (const [key] of STORES) {
      if (DB_ONLY_STORES.has(key)) counts[key] = dbCounts[key] || 0;
      else counts[key] = countOf(stores[key]);
    }
    counts.activityLog = dbCounts.activityLog ?? (Array.isArray(stores.activityLog) ? stores.activityLog.length : 0);
    return counts;
  }

  // previewBackup — parse + summarise without touching any live data.
  async function previewBackup(candidate) {
    try {
      let filePath = candidate;
      if (!filePath) {
        const res = await dialog.showOpenDialog({
          title: "Pilih File Backup",
          properties: ["openFile"],
          filters: [
            { name: "Backup DEN POS", extensions: [BACKUP_EXT, "json"] },
            { name: "Semua File", extensions: ["*"] },
          ],
        });
        if (res.canceled || !res.filePaths?.length) return { ok: false, canceled: true };
        [filePath] = res.filePaths;
      }

      // v1 (JSON lama) atau v2 (SQLite) ditentukan dari isi file, bukan ekstensi.
      if (isSqliteFile(filePath)) {
        const { meta, stores, dbCounts } = readV2File(filePath);
        const counts = v2Counts(stores, dbCounts);
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        return { ok: true, filePath, counts, total, empty: total === 0, exportedAt: meta.exportedAt || null, version: VERSION };
      }

      const parsed = readBackupFile(filePath);
      const stores = parsed.format === FORMAT ? parsed.data : parsed.data || parsed;
      if (!stores || typeof stores !== "object" || Array.isArray(stores)) return { ok: false, error: "File backup tidak berisi data" };

      const counts = v1Counts(stores);
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      return { ok: true, filePath, counts, total, empty: total === 0, exportedAt: parsed.exportedAt || null, version: 1 };
    } catch (err) {
      return { ok: false, error: `Gagal membaca file backup: ${err.message}` };
    }
  }

  // restoreBackup — replaces every store with the backup contents.
  // Safety: a full snapshot of the CURRENT state is written to the data folder
  // before anything is overwritten, so a bad restore is always recoverable.
  async function restoreBackup(candidate) {
    try {
      let filePath = candidate;
      if (!filePath) {
        const res = await dialog.showOpenDialog({
          title: "Pilih File Backup untuk Dipulihkan",
          properties: ["openFile"],
          filters: [
            { name: "Backup DEN POS", extensions: [BACKUP_EXT, "json"] },
            { name: "Semua File", extensions: ["*"] },
          ],
        });
        if (res.canceled || !res.filePaths?.length) return { ok: false, canceled: true };
        [filePath] = res.filePaths;
      }

      if (isSqliteFile(filePath)) return await restoreV2(filePath);

      const parsed = readBackupFile(filePath);
      const stores = parsed.format === FORMAT ? parsed.data : parsed.data || parsed;
      if (!stores || typeof stores !== "object" || Array.isArray(stores)) return { ok: false, error: "File backup tidak berisi data" };

      // 1. Safety snapshot of the current state (never pruned away silently —
      //    it is named pre-restore_* and kept alongside the regular snapshots).
      //    Ditulis sebagai JSON v1: safety snapshot selalu bisa dibaca jalur v1.
      const safetyPath = path.join(ensureBackupDir(), `pre-restore_${stamp()}.json`);
      const current = collectStores();
      fs.writeFileSync(safetyPath, JSON.stringify({ format: FORMAT, version: 1, exportedAt: new Date().toISOString(), counts: current.counts, data: current.stores }, null, 2), "utf-8");

      // 2. Close SQLite so its files are quiescent before we touch them.
      let dbWasOpen = false;
      try { if (typeof closeDB === "function") { closeDB(); dbWasOpen = true; } } catch { /* ignore */ }

      // 3. Write JSON stores back.
      const restored = {};
      for (const [key, file] of STORES) {
        if (!(key in stores)) continue;
        const value = stores[key];
        try {
          rJSON; // (rJSON intentionally unused here; kept for signature symmetry)
          fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2), "utf-8");
          const fd = fs.openSync(`${file}.tmp`, "r+");
          fs.fsyncSync(fd);
          fs.closeSync(fd);
          fs.renameSync(`${file}.tmp`, file);
          restored[key] = Array.isArray(value) ? value.length : value && typeof value === "object" ? Object.keys(value).length : 1;
        } catch (err) {
          console.error(`[Restore] Gagal memulihkan ${key}:`, err.message);
        }
      }

      // 4. Reflect restored transactions/shifts into SQLite. We delete the DB
      //    file entirely rather than re-inserting rows: it is recreated by
      //    initDB() + migrated from the freshly written JSON on next start.
      try {
        for (const suffix of ["", "-wal", "-shm"]) {
          const f = `${files.db}${suffix}`;
          if (fs.existsSync(f)) fs.unlinkSync(f);
        }
      } catch (err) { console.warn("[Restore] Could not remove sqlite files:", err.message); }

      // 5. Re-open the DB and re-import from the JSON we just wrote.
      try {
        if (typeof initDB === "function") initDB();
        if (typeof migrateJSONToSQLite === "function") migrateJSONToSQLite();
      } catch (err) { console.warn("[Restore] DB re-init failed:", err.message); }
      let activityLogWarning = null;
      if (typeof restoreActivityLog === "function") {
        try {
          const seen = new Set();
          const activityLog = [...current.stores.activityLog, ...(Array.isArray(stores.activityLog) ? stores.activityLog : [])]
            .filter((entry) => {
              const identity = `${entry.ts}\0${entry.actor}\0${entry.action}\0${JSON.stringify(entry.detail)}`;
              if (seen.has(identity)) return false;
              seen.add(identity);
              return true;
            });
          restored.activityLog = restoreActivityLog(activityLog);
        } catch (err) {
          console.error("[Restore] Gagal memulihkan activity log:", err.message);
          activityLogWarning = `Log aktivitas gagal dipulihkan: ${err.message}`;
        }
      }

      // 6. Clear the WAL — the restored state is now authoritative.
      try { if (fs.existsSync(files.wal)) fs.unlinkSync(files.wal); } catch { /* ignore */ }

      pruneInternal();

      return {
        ok: true,
        filePath,
        safetyPath,
        restored,
        total: Object.values(restored).reduce((a, b) => a + b, 0),
        ...(activityLogWarning ? { warning: activityLogWarning } : {}),
        dbReopened: dbWasOpen,
        restartRecommended: true,
        version: 1,
      };
    } catch (err) {
      console.error("[Restore] restoreBackup failed:", err.message);
      return { ok: false, error: err.message };
    }
  }

  // restoreV2 — pulihkan dari satu file SQLite (.denposbak).
  //
  // Salinan kasir.db di dalam file dipakai UTUH: tabel stock_movements,
  // trx_deleted, remote_restock_events dan kolom synced_at ikut kembali apa
  // adanya. Jalur v1 lama menghapus kasir.db lalu migrasi dari JSON, dan itu
  // membuang tabel-tabel tersebut.
  //
  // Migrasi JSON→SQLite sengaja TIDAK dipanggil di sini: file JSON hasil
  // restore bisa kosong/basi dan akan menimpa/menggandakan isi DB yang benar.
  async function restoreV2(filePath) {
    // Menimpa kasir.db dengan dirinya sendiri akan menghapus sumber salinan
    // sebelum sempat dibaca — tolak lebih awal.
    if (path.resolve(filePath) === path.resolve(files.db)) {
      return { ok: false, error: "File backup tidak boleh sama dengan database kasir.db" };
    }
    // 1. Validasi dulu — file rusak harus ditolak SEBELUM data hidup disentuh.
    const { meta, stores, dbCounts } = readV2File(filePath);
    const restored = v2Counts(stores, dbCounts);

    // 2. Safety snapshot data sekarang: salinan DB asli, bukan JSON.
    //    Disimpan di jsonBackups/ supaya tidak tercampur daftar "Backup Internal".
    if (!fs.existsSync(files.jsonBackups)) fs.mkdirSync(files.jsonBackups, { recursive: true });
    const safetyPath = path.join(files.jsonBackups, `pre-restore_${stamp()}.db`);
    const hasCurrentDb = await copyDatabase(safetyPath);
    if (!hasCurrentDb) { try { removeSqliteFiles(safetyPath); } catch { /* ignore */ } }

    // 3. Tutup DB supaya file tidak terkunci (Windows: copy akan gagal).
    try { if (typeof closeDB === "function") closeDB(); }
    catch (err) { console.warn("[Restore] closeDB gagal:", err.message); }

    // 4. Ganti kasir.db dengan salinan dari file backup. Salinan ditempel ke
    //    .tmp lalu di-rename supaya kasir.db tidak pernah setengah tertulis.
    const tmpDb = `${files.db}.tmp`;
    removeSqliteFiles(tmpDb);
    fs.copyFileSync(filePath, tmpDb);
    fsyncFile(tmpDb);
    // Sidecar -wal/-shm lama wajib hilang: kalau tertinggal, SQLite akan
    // mencoba memutar WAL milik DB lama di atas file baru.
    removeSqliteFiles(files.db);
    fs.renameSync(tmpDb, files.db);

    // 5. Tulis tiap store JSON kembali ke file aslinya, lalu buang tabel
    //    kv_stores dari kasir.db (isinya sudah dipindah ke file JSON).
    let db = null;
    try {
      const Database = sqlite();
      db = new Database(files.db);
      db.pragma("journal_mode = DELETE");
      const writeAll = db.transaction(() => {
        for (const [key, file] of STORES) {
          if (!(key in stores)) continue;
          try { writeAtomicJson(file, stores[key]); }
          catch (err) { console.error(`[Restore] Gagal memulihkan ${key}:`, err.message); }
        }
        db.exec("DROP TABLE IF EXISTS kv_stores");
      });
      writeAll();
    } finally {
      if (db) { try { db.close(); } catch { /* ignore */ } }
    }

    // 6. Buka ulang lewat service DB (skema lama dimigrasi oleh initDB).
    let dbReopened = false;
    try {
      if (typeof initDB === "function") { initDB(); dbReopened = true; }
    } catch (err) { console.warn("[Restore] DB re-init failed:", err.message); }

    // 7. WAL lama tidak berlaku lagi.
    try { if (fs.existsSync(files.wal)) fs.unlinkSync(files.wal); } catch { /* ignore */ }

    pruneInternal();

    return {
      ok: true,
      filePath,
      safetyPath: hasCurrentDb ? safetyPath : null,
      restored,
      total: Object.values(restored).reduce((a, b) => a + b, 0),
      dbReopened,
      restartRecommended: true,
      exportedAt: meta.exportedAt || null,
      version: VERSION,
    };
  }

  function registerHandlers() {
    ipcMain.handle("backup-stats", () => stats());
    ipcMain.handle("backup-summary", (_e, candidate) => previewBackup(candidate || undefined));
    ipcMain.handle("backup-create", (_e, target) => createBackup(target || undefined));
    ipcMain.handle("backup-preview", (_e, candidate) => previewBackup(candidate || undefined));
    ipcMain.handle("backup-restore", (_e, candidate) => restoreBackup(candidate || undefined));
    ipcMain.handle("backup-list-internal", () => listInternalBackups());
    ipcMain.handle("backup-open-folder", async () => {
      try {
        ensureDir();
        const err = await require("electron").shell.openPath(files.dataDir);
        return err ? { ok: false, error: err } : { ok: true, path: files.dataDir };
      } catch (err) { return { ok: false, error: err.message }; }
    });
    ipcMain.handle("backup-relaunch", () => {
      try { app.relaunch(); app.exit(0); return { ok: true }; }
      catch (err) { return { ok: false, error: err.message }; }
    });
  }

  return { registerHandlers, createBackup, restoreBackup, previewBackup, listInternalBackups, stats, STORES };
}

module.exports = { createBackupRestoreService };
