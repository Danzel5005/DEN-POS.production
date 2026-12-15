# electron/db — modul database DEN POS

SQLite (better-sqlite3) dipecah per domain. `electron/db.cjs` hanya re-export
`./db/index.cjs`, jadi `electron/main.cjs` dan semua test tetap memakai path lama.

## Peta modul

| Modul | Isi |
|---|---|
| `index.cjs` | `createDatabaseService`: buka DB, `journal_mode = WAL`, skema, `ensureColumn`, migrasi, `closeDB`/`getDB`, merakit `ctx` dan `registerHandlers` |
| `migrations.cjs` | `runMigrations` + daftar migrasi berurutan (`PRAGMA user_version`) |
| `time.cjs` | `toSqlUtc`, `localDayRangeUtc` (murni, tanpa I/O) |
| `transactions.cjs` | `insertTransaction`, `trx-*`, sync (unsynced/synced), `allocateTrxId`, `freeTrxId`, `process-payment`, `migrateJSONToSQLite` |
| `shifts.cjs` | `insertShift`, `shifts-load`, `shifts-save`, `loadShifts` |
| `products.cjs` | `menu-*`, `applyStockDelta`, `stock-in/opname/movements/set`, `stock_movements`, `migrateMenuToProducts` |
| `ingredients.cjs` | `bahan-*`, `applyIngredientDelta`, `migrateBahanToIngredients` |
| `trash.cjs` | `trashPut`/`trashDrop`/`trashRows`/`purgeTrash`, `trash-*` |
| `activity-log.cjs` | `activity-log-*`, `loadActivityLog`, `restoreActivityLog` |
| `replace-all.cjs` | `replaceAll` — helper DELETE+INSERT atomik lintas tabel |

## Aturan

- **Satu pintu stok & transaksi.** Jangan `UPDATE` stok langsung dari handler lain:
  - `insertTransaction` — satu-satunya jalur INSERT ke `transactions`
    (`created_at` = waktu transaksi asli, bukan waktu insert).
  - `applyStockDelta` — semua perubahan stok produk (ikut menulis `stock_movements`).
  - `applyIngredientDelta` — semua perubahan stok bahan baku.
  - `replaceAll(table, items, insertRow)` — mengganti seluruh isi tabel secara atomik.
- **Dependensi bersama lewat `ctx`.** `index.cjs` membuat satu objek `ctx`
  (`db`, `files`, `rJSON`, `atomicWrite`, `walAppend`, …) lalu setiap modul
  mengambilnya di `create(ctx)`. Tidak ada variabel global antar modul.
- **`ctx.db` boleh `null`.** Jalur fallback JSON (`if (!ctx.db) { ... }`) adalah
  jaring pengaman saat SQLite gagal dibuka — jangan dihapus.
- **Handler didaftarkan modulnya sendiri** lewat `register(ipcMain)`. Nama channel
  IPC adalah kontrak `electron/preload.js`; jangan diganti nama.

## Menambah migrasi

Tambahkan objek baru di akhir `MIGRATIONS` pada `migrations.cjs` dengan `version`
berurutan (naik satu dari yang terakhir), `name`, dan `up(db)`. Migrasi berjalan
di dalam satu transaksi bersama kenaikan `user_version`, jadi aman diulang dan
tidak menaikkan versi bila gagal.

Jangan mengubah migrasi yang sudah terkirim — DB pengguna mungkin sudah melewatinya.
