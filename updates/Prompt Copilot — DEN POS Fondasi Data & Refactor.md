# Prompt Copilot — DEN POS: Fondasi Data (Poin 1–7) + Refactor Maintainability

Basis: `Danzel5005/DEN-POS.production`, branch `Trial-Keys`, commit `78137fb` (v1.5.2). Nomor baris = perkiraan per commit tersebut; Copilot wajib cek ulang sebelum edit.

## Cara pakai

- Kirim **satu fase per sesi Copilot**, tempel **Fase 0** di awal setiap sesi.
- Satu fase = satu commit (Danzel yang stage/commit). Jangan gabung fase.
- Urutan wajib: 1 → 2 → 3 → 4 → 5 → 6 → 7a → 7b → 8. Fase 1 adalah prasyarat (sistem migrasi + `insertTransaction`).
- Refactor dipisah ke Fase 8 dan bersifat **mekanis** (pindah kode tanpa ubah perilaku). Alasannya: kalau perbaikan data dan refactor ada di satu diff, regresi tidak kelihatan di review.
- Setelah tiap fase: `npm test` harus hijau, lalu uji manual singkat sesuai checklist fase itu.

## Fase 0 — Aturan umum (tempel di setiap sesi)

```
Kamu bekerja di repo DEN POS (Electron + React/Vite, better-sqlite3), branch master.

ATURAN WAJIB:
1. JANGAN git stage/commit/push/publish. Itu bagian user.
2. Edit terarah (per fungsi/baris). Jangan tulis ulang file utuh.
3. JANGAN sentuh fitur diskon sama sekali.
4. JANGAN ganti nama channel IPC atau fungsi di electron/preload.js (window.kasirAPI). Kontrak renderer harus tetap sama kecuali fase ini menyebut sebaliknya. Catatan: electron/db.test.cjs ~baris 472 mengenumerasi nama handler IPC; handler yang ada tidak boleh hilang.
5. JANGAN hapus jalur fallback JSON (`if (!db) { ... }`) di electron/db.cjs. Itu jaring pengaman saat SQLite gagal dibuka.
6. Main process memegang semua I/O (SQLite, file). Renderer hanya lewat preload contextBridge. contextIsolation tetap aktif.
7. Data user hanya di app.getPath('userData') (lewat objek `files` yang sudah ada).
8. Sebelum mengubah fungsi bersama: grep SEMUA caller, cek apakah ada caller yang bergantung pada perilaku lama.
9. Tidak ada dependency baru kecuali fase menyebut eksplisit.
10. Setiap logika non-trivial meninggalkan SATU test kecil di file *.test.cjs / *.test.js yang sudah ada (vitest, environment node). Ikuti gaya test yang ada.
11. Penyederhanaan dengan batas yang diketahui: beri komentar `// ponytail:` berisi batasnya dan jalur upgrade.
12. Komentar kode berbahasa Indonesia, gaya sama dengan kode sekitar.
13. Jalankan `npm test` di akhir. Semua test lama harus tetap lulus.

LAPORAN AKHIR (wajib, singkat):
- Root cause / tujuan:
- Perubahan: (file:baris)
- Blast radius dicek: (caller/test yang dicek, apa yang bisa rusak, kenapa tidak)
- Test ditambahkan:
- Hal yang sengaja TIDAK dikerjakan:
```

## Fase 1 — Sistem migrasi + created\_at benar + tanggal lokal (Poin 1)

```
TUJUAN
Kolom transactions.created_at saat ini diisi DEFAULT CURRENT_TIMESTAMP (UTC, waktu INSERT), bukan waktu transaksi. Akibatnya:
(a) restore backup / undo "Hapus Semua" mengubah tanggal SEMUA transaksi menjadi hari restore,
(b) filter tanggal memakai date(created_at) dalam UTC, sehingga transaksi 00:00–06:59 WIB masuk ke tanggal kemarin.
Transaksi sudah membawa waktu aslinya di JSON: `timestamp` (ISO UTC dari getNow() di src/utilities/receipt.js), kadang `createdAt`.

BACA DULU
- electron/db.cjs: initDB (~baris 15–90), ensureColumn (~150), migrateJSONToSQLite (~165), trx-save (~650), trx-restore (~790), process-payment (~1035–1060), trx-load-filtered (~600), helper filter() (~614), trx-get-daily-stats (~622), shifts-save (~1072)
- electron/db.test.cjs (gaya test + test trx-get-daily-stats ~baris 601)
- src/hooks/useAuth.js (~baris 108: shift punya field startTime = ISO UTC)

TUGAS
1. Buat electron/db-migrations.cjs: daftar migrasi berurutan memakai PRAGMA user_version.
   - Export `runMigrations(db)` yang menjalankan setiap migrasi dengan versi > user_version, masing-masing di dalam db.transaction, lalu set user_version.
   - ensureColumn yang sudah ada TETAP dipakai dan dipanggil sebelum runMigrations (DB lama tanpa synced_at).
   - Panggil runMigrations di initDB setelah ensureColumn dan sebelum purgeTrash. Jika migrasi gagal: log error, initDB tetap return true (jangan bikin app tidak bisa dibuka), dan user_version tidak naik.
2. Buat electron/db-time.cjs (helper murni):
   - `toSqlUtc(value)` → 'YYYY-MM-DD HH:MM:SS' UTC (format sama dengan CURRENT_TIMESTAMP) dari ISO string/Date; return null jika tidak valid.
   - `localDayRangeUtc(fFrom, fTo)` → { from, to } dalam format SQL UTC: from = 00:00 lokal tanggal fFrom, to = 00:00 lokal HARI SETELAH fTo (eksklusif). Pakai zona waktu OS (new Date(y, m-1, d)). Salah satu boleh kosong.
3. Satu pintu insert: di db.cjs buat `insertTransaction(trx, { syncedAt = null } = {})` yang INSERT (id, data, created_at, synced_at) dengan created_at = toSqlUtc(trx.timestamp) ?? toSqlUtc(trx.createdAt) ?? toSqlUtc(new Date()).
   Ganti SEMUA INSERT INTO transactions ke helper ini: trx-save, trx-restore, process-payment, migrateJSONToSQLite (yang migrate memakai INSERT OR IGNORE: beri opsi { ignoreExisting: true }). Grep ulang `INSERT INTO transactions` dan `INSERT OR IGNORE INTO` setelahnya; harus nol di luar helper.
   Untuk shifts (shifts-save dan migrateJSONToSQLite): created_at = toSqlUtc(shift.startTime) ?? now.
4. Migrasi v1 (perbaiki data lama, termasuk yang sudah rusak karena restore):
   UPDATE transactions SET created_at = datetime(COALESCE(json_extract(data,'$.timestamp'), json_extract(data,'$.createdAt')))
   WHERE datetime(COALESCE(json_extract(data,'$.timestamp'), json_extract(data,'$.createdAt'))) IS NOT NULL;
   Lakukan hal setara untuk shifts memakai '$.startTime'.
5. Filter tanggal: ubah helper filter() DAN query di trx-load-filtered agar memakai `created_at >= ? AND created_at < ?` dari localDayRangeUtc (bisa pakai index idx_trx_created). Jangan lagi memakai date(created_at) di WHERE.
   trx-get-daily-stats: GROUP BY / ORDER BY / kolom `date` memakai date(created_at, 'localtime').
   Kontrak return (nama field, bentuk objek) tidak berubah.
6. JANGAN drop index idx_trx_created_date (biarkan, tidak berbahaya).

BLAST RADIUS YANG WAJIB DICEK
- trx-list-unsynced (~baris 668) ORDER BY created_at: urutan sekarang = waktu transaksi asli. Pastikan tidak ada asumsi lain.
- Semua pemanggil getTrxDailyStats / loadTrxFiltered di src/ (useHistory.js, ViewLaporan.jsx): cek format tanggal fFrom/fTo yang dikirim ('YYYY-MM-DD').
- Jalur JSON fallback (!db) tidak berubah.

TEST (electron/db.test.cjs)
- Set process.env.TZ = 'Asia/Jakarta' di awal blok test.
- Transaksi timestamp '2026-12-10T18:30:00.000Z' (= 01:30 WIB 11 Des) → filter fFrom=fTo='2026-12-11' menemukannya; fFrom=fTo='2026-12-10' tidak.
- trx-restore dengan transaksi bertimestamp lama → created_at tetap tanggal lama.
- Migrasi v1 memperbaiki baris dengan created_at salah; menjalankan initDB dua kali tidak mengulang migrasi (user_version).
- Test kecil untuk localDayRangeUtc (rentang eksklusif, salah satu kosong).

UJI MANUAL
Transaksi jam 06:30 WIB muncul di tanggal hari ini di Riwayat & Laporan harian.
```

## Fase 2 — Backup berbasis file SQLite (Poin 2)

```
TUJUAN
(a) Backup harian otomatis (electron/backup.cjs dailyBackup ~baris 61) menyalin transactions.json yang sudah basi; file kasir.db tidak pernah di-backup.
(b) Backup manual (electron/backup-restore.cjs ~baris 155) membuat seluruh DB jadi satu string JSON.stringify(payload, null, 2). Di data besar ini gagal dengan "Invalid string length" (batas string V8). Restore juga JSON.parse satu file utuh → gagal di ukuran yang sama. Safety backup sebelum restore (~baris 279) punya masalah yang sama.
(c) Restore saat ini menghapus kasir.db lalu impor ulang, sehingga tabel stock_movements, trx_deleted, remote_restock_events dan kolom synced_at hilang.

BACA DULU
electron/backup.cjs, electron/backup-restore.cjs (seluruhnya), electron/main.cjs (~baris 55–80 objek FILES, ~256 pemanggilan dailyBackup), electron/db.cjs (initDB, closeDB, migrateJSONToSQLite), src/components/BackupRestorePanel.jsx, electron/backup.test.cjs, electron/backup-restore.test.cjs.

TUGAS
1. Backup harian: ganti isi dailyBackup menjadi `await db.backup(path)` (API bawaan better-sqlite3, online & aman saat WAL) ke files.backups/kasir_YYYY-MM-DD.db (tanggal LOKAL). Retensi 30 file kasir_*.db (pakai ulang logika retensi yang ada). File lama trx_*.json biarkan, jangan dihapus.
   Restoran sering membiarkan PC menyala berhari-hari: selain saat startup, cek tiap 1 jam (setInterval di main.cjs, bersihkan saat app quit) apakah backup hari ini sudah ada.
   dailyBackup butuh akses db: inject lewat fungsi getter dari database service, jangan import silang.
2. Format backup manual v2 = satu file SQLite (ekstensi .denposbak, filter dialog disesuaikan):
   - db.backup(tmpPath) → buka tmp dengan better-sqlite3 → CREATE TABLE kv_stores(key TEXT PRIMARY KEY, json TEXT NOT NULL) → isi semua store JSON kecil yang sekarang ada di STORES (settings, users, customers, resep, bahanBaku, supplier, loyalty, bills, kategori, logo, dll; ikuti daftar STORES yang ada) → set PRAGMA user_version tetap → tutup → fsync → rename ke path tujuan.
   - Simpan juga metadata (format, version: 2, exportedAt, counts) di kv_stores key '__meta'.
3. Restore v2:
   - Buka file readonly, PRAGMA integrity_check harus 'ok', tabel transactions & kv_stores & '__meta' harus ada. Gagal → tolak dengan pesan jelas, data sekarang tidak disentuh.
   - Safety backup data sekarang memakai db.backup (bukan JSON) ke files.jsonBackups/pre-restore_<stamp>.db.
   - closeDB → salin file backup ke files.db (hapus -wal/-shm lama dulu) → buka salinan, tulis tiap kv_stores ke file JSON-nya (atomicWrite yang ada) → DROP TABLE kv_stores → tutup → initDB() (migrasi akan jalan untuk backup dari versi lama).
   - JANGAN panggil migrateJSONToSQLite di jalur v2.
4. Restore v1 (file JSON lama) TETAP didukung apa adanya (kompatibilitas). Berkat Fase 1, created_at-nya sekarang benar. Tambahkan komentar `// ponytail:` bahwa v1 tetap terbatas ukuran string V8.
5. Export manual baru selalu v2. UI BackupRestorePanel: hanya ubah teks/filter ekstensi bila perlu, jangan ubah alur.

BLAST RADIUS
- Semua pemanggil IPC backup/restore di renderer & preload: kontrak return ({ ok, canceled, error, ... }) tetap.
- Aktivitas log: restoreActivityLog hanya untuk v1; di v2 log ikut di dalam DB.
- Pastikan tidak ada handle DB yang tertinggal terbuka (Windows mengunci file → copy gagal).

TEST
- Backup v2 → restore v2 → jumlah baris transactions, shifts, products, stock_movements, trx_deleted sama; synced_at & created_at sama; store JSON terpulihkan.
- File rusak / bukan SQLite → restore ditolak, kasir.db tidak berubah.
- dailyBackup tidak membuat file kedua di hari yang sama; retensi menyisakan 30.
- Restore v1 lama masih lulus test yang ada.

UJI MANUAL
Backup → tambah 1 transaksi → restore → transaksi tambahan hilang, riwayat lain utuh dengan tanggal asli.
```

## Fase 3 — Startup tanpa memuat semua transaksi (Poin 3)

```
TUJUAN
src/App.jsx ~baris 324 memanggil api.loadTrx() di Promise.all saat startup → IPC trx-load (electron/db.cjs ~596) SELECT + JSON.parse SELURUH transaksi lalu dikirim ke renderer. useHistory.loadInitial (src/hooks/useHistory.js ~61) hanya memakai list.slice(0, pageSize) dan list.length. Dengan ratusan ribu transaksi ini membuat startup lambat lalu renderer kehabisan memori.

TUGAS
1. Hapus api.loadTrx() dari Promise.all di App.jsx dan sesuaikan destructuring (urutan variabel lain jangan bergeser).
2. Panggil historyH.loadInitial() tanpa data → otomatis jatuh ke loadFiltered(0) (cabang else yang sudah ada). Argumen kedua voidH.openVoidModal memang tidak dipakai loadInitial; biarkan atau hapus, pilih yang paling kecil.
3. Pastikan healVoidedTrx tetap diterapkan pada data hasil loadFiltered (cek utils.js ~83 vs ~198). Jika loadTrxFiltered belum melewatkan healVoidedTrx, terapkan di satu tempat (wrapper api), bukan di tiap caller.
4. JANGAN hapus handler IPC trx-load, preload loadTrx, atau api.loadTrx (masih dipakai mode browser LS & terdaftar di db.test.cjs). Beri komentar bahwa jangan dipakai di jalur startup.

BLAST RADIUS
- Grep semua pemakaian variabel `trxs` di efek startup App.jsx dan api.loadTrx di src/: tidak boleh ada konsumen lain yang butuh daftar penuh.
- totalCount di Riwayat harus tetap benar (berasal dari result.total loadFiltered).

TEST
Test kecil untuk loadInitial tanpa data memanggil loadTrxFiltered page 0 (mock api), jika setup test hook memungkinkan; jika tidak, cukup laporkan uji manual.

UJI MANUAL
Startup → Riwayat menampilkan 100 transaksi terbaru, jumlah total benar, void tetap tampil benar.
```

## Fase 4 — Export CSV berpaging (Poin 4)

```
TUJUAN
src/hooks/useHistory.js loadAllForExport (~265) memanggil loadTrxFiltered sekali dengan pageSize 10000 → rentang > 10000 transaksi terpotong DIAM-DIAM. loadAllForReport (~288) sudah benar memakai loop paging.

TUGAS
1. Ekstrak satu helper di dalam useHistory.js: `fetchAllPages(params)` yang melakukan loop paging (pola dari loadAllForReport) sampai jumlah terkumpul >= total atau halaman kosong.
2. loadAllForExport dan loadAllForReport sama-sama memakai helper ini. Perilaku masing-masing (filter, nonVoided di export, throwOnError di report, setIsLoading) tetap.
3. Jika jumlah terkumpul != total dari server → jangan ekspor data parsial diam-diam: tampilkan toast_ peringatan dan batalkan export (export) / lempar error sesuai opsi (report).
4. Tambahkan `// ponytail:` bahwa seluruh rentang tetap dimuat ke memori renderer; upgrade path = generate CSV streaming di main process.

BLAST RADIUS
Semua pemanggil loadAllForExport & loadAllForReport (grep di src/views dan src/components): bentuk return sama.

TEST
Mock api.loadTrxFiltered dengan total 25.000 → helper mengembalikan 25.000 item dalam 3 panggilan; mock yang mengembalikan total tidak konsisten → peringatan, bukan data parsial.
```

## Fase 5 — Replace tabel atomik (Poin 5)

```
TUJUAN
Beberapa handler menjalankan DELETE FROM <tabel> DI LUAR db.transaction lalu INSERT di dalam transaction. Crash/mati lampu di antaranya = tabel kosong permanen.
- shifts-save (electron/db.cjs ~1072): menulis ulang SEMUA shift setiap buka shift (dipanggil useAuth.js ~128).
- trx-restore (~790).
- replaceMenuList (~227): cek apakah semua caller sudah membungkus dengan db.transaction.

TUGAS
1. Buat satu helper `replaceAll(table, items, insertRow)` di db.cjs: DELETE + semua INSERT di dalam SATU db.transaction. better-sqlite3 mendukung transaksi bersarang (savepoint), jadi aman dipanggil dari dalam transaksi lain.
2. Pakai helper ini di shifts-save, trx-restore, replaceMenuList. Insert transaksi tetap lewat insertTransaction (Fase 1), insert shift tetap dengan created_at dari startTime.
3. trx-restore: trashDrop per item tetap terjadi di transaksi yang sama.
4. Semantik tidak berubah (tetap replace penuh, bukan upsert). Tambahkan `// ponytail:` di shifts-save: tulis ulang O(n) per buka shift, aman untuk ribuan shift; upgrade path = upsert per shift.

TEST
Simulasikan insertRow yang melempar error di item ke-3 → isi tabel sebelum pemanggilan tetap utuh (rollback). Lakukan untuk shifts-save dan trx-restore.
```

## Fase 6 — Index untuk filter shift (Poin 6)

```
TUJUAN
Filter json_extract(data, '$.shiftId') (electron/db.cjs ~606 dan ~619, juga trx-get-shift-ids ~629) tidak punya index → full table scan setiap laporan shift; makin lambat seiring data bertambah.

TUGAS
1. Tambah migrasi v2 di electron/db-migrations.cjs:
   CREATE INDEX IF NOT EXISTS idx_trx_shift ON transactions(json_extract(data, '$.shiftId'));
2. Pastikan ekspresi di semua query identik secara struktur dengan ekspresi index (json_extract(data, '$.shiftId')). Jangan ubah ke bentuk lain (mis. data->>'$.shiftId'), karena SQLite tidak akan memakai index.
3. Jangan tambah index lain di fase ini.

TEST
EXPLAIN QUERY PLAN untuk query filter shift mengandung 'idx_trx_shift'.
```

## Fase 7a — Bahan baku pindah ke SQLite, kontrak sama (Poin 7, bagian 1)

```
TUJUAN
Stok bahan baku disimpan di bahan-baku.json (electron/main.cjs ~73, ~155–156) dan dipotong dari renderer (src/hooks/useAdvancedData.js applyBahanUsage ~150) TERPISAH dari transaksi SQLite. Crash di antara keduanya → stok bahan drift dan tidak cocok saat stok opname. Fase 7a hanya memindahkan penyimpanan; kontrak renderer tetap sama.

TUGAS
1. Migrasi v3: CREATE TABLE ingredients (id TEXT PRIMARY KEY, stok REAL, data TEXT NOT NULL, updated_at TEXT). Ikuti pola tabel products (stok sebagai kolom, sisa field di data).
2. Impor sekali dari bahan-baku.json jika tabel kosong dan file ada (pola migrateMenuToProducts). File JSON TIDAK dihapus (rollback & restore backup v1).
3. Pindahkan handler bahan-baku-load / bahan-baku-save dari main.cjs ke database service di db.cjs. Kontrak IPC sama: load → array, save(list) → { ok }.
   - save: replace penuh dalam satu transaksi (helper replaceAll Fase 5), KARENA renderer saat ini mengirim daftar lengkap termasuk stok. Perilaku sama dengan sekarang.
   - Fallback !db: tetap ke file JSON seperti sekarang.
4. main.cjs ~105–112 (pembacaan bahan baku untuk fitur lain) membaca dari service baru, bukan langsung dari JSON.
5. Backup v2 (Fase 2) otomatis mencakup tabel ini; pastikan restore v1 yang membawa store bahanBaku mengimpor ulang ke tabel (tabel kosong setelah DB baru → impor jalan).

TEST
Load/save round-trip; impor dari JSON sekali saja; restore v1 dengan bahanBaku terimpor.
```

## Fase 7b — Potong stok bahan baku atomik di main process (Poin 7, bagian 2)

```
TUJUAN
Pemotongan bahan baku saat penjualan masuk ke db.transaction yang sama dengan INSERT transaksi di process-payment, dan semua perubahan stok bahan lewat satu pintu di main process.

BACA DULU (semua call site applyBahanUsage)
- src/hooks/useAdvancedData.js: upsertBahan, applyBahanUsage, applyIncomingRestock
- src/hooks/useCart.js: cari kapan applyBahanUsage dipanggil saat bayar langsung vs saat open bill dibuat/diubah
- src/hooks/useHistory.js ~154, ~173, ~190–192, ~222 (hapus, undo hapus, hapus semua, restore dari tempat sampah)
- src/utilities/resepHpp.js bahanDeltasFromItems (~159), src/utilities/bahanBaku.js applyBahanDelta (~42)
- electron/modifier-format.js (contoh pola modul ESM bersama renderer + main via dynamic import())

TUGAS
1. Satu sumber logika: pindahkan bahanDeltasFromItems dan applyBahanDelta (beserta dependensi murninya, mis. isFreeTrx) ke electron/bahan-logic.js (ESM, pola modifier-format.js). File lama di src/utilities re-export dari sana supaya import yang ada tidak berubah. Jangan duplikasi logika.
2. Main: fungsi `applyIngredientDelta(deltas)` di db.cjs yang meng-update ingredients.stok dan updated_at dalam transaksi, clamp seperti applyBahanDelta, return daftar bahan terbaru. Resep dibaca main dari store resep yang ada.
3. process-payment: jika fitur bahan baku aktif (kondisi PERSIS sama dengan yang sekarang dipakai renderer sebelum memanggil applyBahanUsage saat bayar) dan TIDAK dari open bill (stok bill sudah dipotong saat bill dibuat; samakan dengan aturan stok produk ~1050), hitung delta dari item transaksi dan panggil applyIngredientDelta DI DALAM run = db.transaction yang sama. Return tambahkan field `ingredients` (field lama tetap).
4. IPC baru `bahan-apply-usage` ({ items, sign }) dan `bahan-stock-set` ({ id, stok }) di db.cjs + preload. Ganti implementasi di useAdvancedData:
   - applyBahanUsage memanggil bahan-apply-usage lalu setBahanBaku(response.ingredients). Signature tetap → caller di useHistory TIDAK perlu diubah.
   - applyIncomingRestock memakai bahan-apply-usage/delta.
   - upsertBahan: bahan-baku-save TIDAK lagi menimpa stok baris yang sudah ada (pola upsertMenuRow overwriteStock=false). Jika user mengubah stok di form, panggil bahan-stock-set.
5. useCart: HAPUS pemanggilan applyBahanUsage untuk pembayaran langsung (sudah dilakukan main); setBahanBaku dari response.ingredients. Pemotongan saat open bill dibuat tetap seperti sekarang, tapi lewat applyBahanUsage versi baru. Pastikan TIDAK ada potong ganda.
6. Excel import (useExcelImport.js ~157) tetap memakai saveBahanBaku; cek apakah import memang dimaksudkan menimpa stok. Jika ya, gunakan jalur yang menimpa stok secara eksplisit dan sebutkan di laporan.

BLAST RADIUS
- Potong ganda / tidak terpotong: bayar langsung, bayar open bill, void, hapus 1 transaksi, undo hapus, hapus semua + kembalikan stok, restore dari tempat sampah, restock remote (device-sync).
- Fitur bahan baku nonaktif: tidak ada perubahan stok sama sekali.
- HPP/margin (resepHpp.js) tetap membaca daftar bahan dari state renderer.

TEST
- process-payment dengan resep: stok bahan berkurang di transaksi yang sama; jika INSERT transaksi gagal, stok bahan tidak berubah (rollback).
- Bayar open bill tidak memotong bahan lagi.
- bahan-baku-save tidak menimpa stok yang baru dipotong.
- Tabel kebenaran 8 skenario di blast radius → stok akhir benar.
```

## Fase 8 — Refactor mekanis electron/db.cjs (maintainability)

```
Kamu bekerja di repo DEN POS (Electron + React/Vite, better-sqlite3), branch master.

ATURAN WAJIB:
1. JANGAN git stage/commit/push/publish. Itu bagian user.
2. Edit terarah (per fungsi/baris). Jangan tulis ulang file utuh.
3. JANGAN sentuh fitur diskon sama sekali.
4. JANGAN ganti nama channel IPC atau fungsi di electron/preload.js (window.kasirAPI). Kontrak renderer harus tetap sama kecuali fase ini menyebut sebaliknya. Catatan: electron/db.test.cjs ~baris 472 mengenumerasi nama handler IPC; handler yang ada tidak boleh hilang.
5. JANGAN hapus jalur fallback JSON (`if (!db) { ... }`) di electron/db.cjs. Itu jaring pengaman saat SQLite gagal dibuka.
6. Main process memegang semua I/O (SQLite, file). Renderer hanya lewat preload contextBridge. contextIsolation tetap aktif.
7. Data user hanya di app.getPath('userData') (lewat objek `files` yang sudah ada).
8. Sebelum mengubah fungsi bersama: grep SEMUA caller, cek apakah ada caller yang bergantung pada perilaku lama.
9. Tidak ada dependency baru kecuali fase menyebut eksplisit.
10. Setiap logika non-trivial meninggalkan SATU test kecil di file *.test.cjs / *.test.js yang sudah ada (vitest, environment node). Ikuti gaya test yang ada.
11. Penyederhanaan dengan batas yang diketahui: beri komentar `// ponytail:` berisi batasnya dan jalur upgrade.
12. Komentar kode berbahasa Indonesia, gaya sama dengan kode sekitar.
13. Jalankan `npm test` di akhir. Semua test lama harus tetap lulus.

LAPORAN AKHIR (wajib, singkat):
- Root cause / tujuan:
- Perubahan: (file:baris)
- Blast radius dicek: (caller/test yang dicek, apa yang bisa rusak, kenapa tidak)
- Test ditambahkan:
- Hal yang sengaja TIDAK dikerjakan:
```

```
TUJUAN
electron/db.cjs (~1.150 baris + tambahan fase 1–7) memegang semua domain. Pecah per domain supaya perubahan berikutnya lokal. INI PEMINDAHAN KODE MURNI: nol perubahan perilaku.

STRUKTUR TARGET
electron/db/
  index.cjs        // createDatabaseService: open, pragma WAL, ensureColumn, runMigrations, merakit modul; API publik SAMA dengan sekarang
  migrations.cjs   // dari electron/db-migrations.cjs
  time.cjs         // dari electron/db-time.cjs
  transactions.cjs // insertTransaction, trx-* handler, handler sync (unsynced/synced), allocateTrxId, freeTrxId, process-payment
  shifts.cjs
  products.cjs     // menu/products, applyStockDelta, stock_movements, stock-set
  ingredients.cjs
  trash.cjs        // trashPut/Drop/Rows/purge
  activity-log.cjs
  replace-all.cjs  // helper Fase 5
electron/db.cjs    // tinggal re-export dari ./db/index.cjs supaya main.cjs dan semua test TIDAK berubah importnya

ATURAN
1. Pindahkan fungsi apa adanya. Tidak ada rename IPC, tidak ada perubahan logika, tidak ada "sekalian perbaiki". Temuan bug dicatat di laporan saja.
2. Dependensi bersama (db handle, files, atomicWrite, rJSON, walAppend) dioper lewat satu objek context dari index.cjs, bukan variabel global antar modul.
3. Setiap modul mendaftarkan handler IPC-nya sendiri lewat fungsi register(ipcMain, ctx).
4. Pastikan electron-builder tetap memaketkan folder baru (package.json build.files sudah "electron/**/*"; verifikasi) dan after-pack.cjs tidak bergantung pada nama file lama.
5. `npm test` harus lulus TANPA mengubah satu pun file test. Jika ada test yang perlu diubah, berhenti dan laporkan alasannya.
6. Tambahkan electron/db/README.md singkat: peta modul, aturan "satu pintu" (insertTransaction, applyStockDelta, applyIngredientDelta, replaceAll), dan cara menambah migrasi.

UJI MANUAL
npm run electron:dev → transaksi, void, laporan shift, backup/restore berjalan. Lalu npm run electron:build → installer .exe terbentuk dan app terpasang bisa membuka DB lama.
```

## Checklist regresi akhir (setelah Fase 8)

- Data lama dari v1.5.2 terbuka tanpa error dan migrasi v1–v3 jalan sekali.
- Transaksi dini hari tercatat di tanggal lokal yang benar.
- Backup otomatis kasir\_YYYY-MM-DD.db terbentuk, restore v2 mempertahankan tanggal, synced\_at, dan riwayat stok.
- Startup cepat walau data besar; Riwayat & total benar.
- Export rentang besar lengkap, atau gagal dengan peringatan (tidak pernah parsial diam-diam).
- Stok produk dan bahan baku konsisten di 8 skenario Fase 7b.
- Printer ESC/POS & struk HTML tidak tersentuh.
- Installer .exe ter-build dan native module (better-sqlite3, node-hid) ter-rebuild dengan benar.
