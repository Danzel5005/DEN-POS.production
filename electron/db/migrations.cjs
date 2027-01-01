// Migrasi skema/data berurutan memakai PRAGMA user_version.
// Setiap migrasi berjalan di dalam satu transaksi bersama kenaikan versinya,
// jadi migrasi yang gagal tidak menaikkan user_version dan akan dicoba lagi
// pada start berikutnya (aman diulang).

const MIGRATIONS = [
  {
    version: 1,
    name: "created_at mengikuti waktu transaksi asli",
    up(db) {
      // Dulu created_at = waktu INSERT, sehingga restore backup / undo "Hapus
      // Semua" menggeser tanggal SEMUA transaksi ke hari restore. Waktu asli
      // masih tersimpan di JSON: timestamp / createdAt / startTime.
      db.exec(`UPDATE transactions
                 SET created_at = datetime(COALESCE(json_extract(data, '$.timestamp'), json_extract(data, '$.createdAt')))
               WHERE datetime(COALESCE(json_extract(data, '$.timestamp'), json_extract(data, '$.createdAt'))) IS NOT NULL`);
      db.exec(`UPDATE shifts
                 SET created_at = datetime(json_extract(data, '$.startTime'))
               WHERE datetime(json_extract(data, '$.startTime')) IS NOT NULL`);
    },
  },
  {
    version: 2,
    name: "index filter laporan shift",
    up(db) {
      // Ekspresi HARUS identik dengan yang dipakai query di db.cjs
      // (json_extract(data, '$.shiftId')). Bentuk lain (mis. data->>'$.shiftId')
      // membuat SQLite tidak memakai index ini.
      db.exec("CREATE INDEX IF NOT EXISTS idx_trx_shift ON transactions(json_extract(data, '$.shiftId'))");
    },
  },
  {
    version: 3,
    name: "tabel ingredients untuk stok bahan baku",
    up(db) {
      // Stok bahan baku pindah dari bahan-baku.json ke SQLite supaya
      // pemotongannya bisa ikut transaksi yang sama dengan INSERT transaksi.
      // Pola sama seperti `products`: stok jadi kolom, sisa field di `data`.
      db.exec(`CREATE TABLE IF NOT EXISTS ingredients (
        id TEXT PRIMARY KEY,
        stok REAL,
        data TEXT NOT NULL,
        updated_at TEXT
      )`);
    },
  },
  {
    version: 4,
    name: "kirim ulang void/Kode & Kategori/pelunasan ke cloud",
    up(db) {
      // Versi lama tidak mengirim ulang perubahan setelah transaksi tersinkron,
      // jadi omzet di web-app masih memuat penjualan yang sudah diubah.
      const changed = `(json_extract(data, '$.status') = 'voided' OR json_extract(data, '$.voided') = 1
        OR json_extract(data, '$.settled') = 1
        OR id IN (SELECT json_extract(detail, '$.trxId') FROM activity_log WHERE action = 'trx_kode_edit'))`;
      db.exec(`UPDATE transactions
                 SET data = json_set(data, '$.syncRev', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), synced_at = NULL
               WHERE ${changed}`);
    },
  },
  {
    version: 5,
    name: "tandai koreksi bahan lama berstok 0",
    up(db) {
      // Koreksinya butuh resep (JSON) dan fitur yang menyala, jadi dikerjakan
      // koreksiBahanNol() di ingredients.cjs, yang menghapus tabel ini setelah selesai.
      db.exec("CREATE TABLE IF NOT EXISTS koreksi_bahan_nol (id INTEGER)");
    },
  },
];

// user_version dibaca lewat PRAGMA biasa (bukan API khusus better-sqlite3)
// agar modul ini juga bisa diuji dengan SQLite asli apa pun.
function currentVersion(db) {
  try { return Number(db.prepare("PRAGMA user_version").get()?.user_version) || 0; }
  catch { return 0; }
}

// runMigrations — jalankan semua migrasi dengan versi > user_version.
// Satu migrasi gagal: log error, berhenti, user_version tidak naik (akan
// dicoba lagi pada start berikutnya) — app tetap bisa dibuka.
function runMigrations(db) {
  if (!db) return;
  let current = currentVersion(db);
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    try {
      db.transaction(() => {
        migration.up(db);
        db.exec(`PRAGMA user_version = ${migration.version}`);
      })();
    } catch (err) {
      console.error(`[DB] Migrasi v${migration.version} (${migration.name}) gagal:`, err.message);
      break;
    }
    current = migration.version;
    console.log(`[DB] Migrasi v${migration.version} selesai: ${migration.name}`);
  }
}

module.exports = { runMigrations };
