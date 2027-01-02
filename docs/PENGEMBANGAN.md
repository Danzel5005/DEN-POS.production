# Panduan developer

[Kembali ke README](../README.md)

## Teknologi dan Dependensi

Versi di bawah ini adalah versi yang tercatat di `package.json` saat dokumentasi ini dibuat.

### Dependensi runtime

| Paket | Versi | Kegunaan |
| --- | --- | --- |
| `@supabase/supabase-js` | `^2.119.0` | Klien Supabase untuk presensi Web-App |
| `electron-updater` | `^6.8.11` | Pembaruan otomatis dari GitHub Releases |
| `react` | `^18.3.1` | Komponen dan state antarmuka |
| `react-dom` | `^18.3.1` | Render React ke halaman aplikasi |
| `better-sqlite3` | `^11.8.1` | Database SQLite lokal untuk transaksi dan shift |
| `node-hid` | `^2.0.0` | Pembacaan scanner USB HID sebagai fallback |
| `node-machine-id` | `^1.1.12` | Pembentukan hardware ID untuk lisensi |
| `node-thermal-printer` | `^4.6.1` | Pembuatan dan pengiriman data ESC/POS |
| `xlsx` | `^0.18.5` | Pembacaan file Excel untuk impor menu, bahan baku, dan resep |

### Dependensi pengembangan dan build

| Paket | Versi | Kegunaan |
| --- | --- | --- |
| `electron` | `^31.7.7` | Shell desktop dan Electron main process |
| `vite` | `^5.4.10` | Development server dan bundling renderer |
| `@vitejs/plugin-react` | `^4.3.1` | Integrasi React untuk Vite |
| `electron-builder` | `^25.1.8` | Pembuatan installer Windows NSIS |
| `@electron/rebuild` | `^3.6.0` | Rebuild native module untuk Electron |
| `@electron/fuses` | `^2.1.3` | Mengunci fuse Electron setelah packaging |
| `node-gyp` | `^13.0.1` | Toolchain native module |
| `concurrently` | `^8.2.2` | Menjalankan Vite dan Electron bersamaan |
| `wait-on` | `^8.0.1` | Menunggu Vite siap sebelum Electron dijalankan |
| `vitest` | `^4.1.10` | Unit test |

`npm install` menjalankan `postinstall`, yaitu `npx @electron/rebuild -f -w node-hid`. Native dependency dapat memerlukan toolchain Windows yang sesuai.

## Persyaratan Sistem

### Minimum praktis untuk menjalankan aplikasi

- Windows 10 atau Windows 11 64-bit.
- CPU dua inti 64-bit, sekitar 2 GHz atau lebih.
- RAM 4 GB.
- Ruang kosong 1 GB untuk aplikasi, cache, dan data operasi awal. Sediakan ruang tambahan untuk database, gambar, backup, serta installer.
- Layar minimal 1020 x 680 piksel. Ukuran minimum ini sesuai dengan `BrowserWindow` aplikasi.
- Hak akses untuk memasang aplikasi dan mengakses direktori user-data.

### Perangkat tambahan

- Printer thermal 58 mm atau 80 mm jika ingin mencetak struk fisik.
- Scanner barcode USB yang mendukung keyboard wedge atau USB HID.
- Koneksi internet tidak diperlukan untuk transaksi lokal setelah aplikasi dan lisensi tersedia. Internet mungkin diperlukan untuk distribusi installer, dukungan, atau proses lisensi di luar aplikasi.

Persyaratan RAM dan ruang di atas adalah batas operasional yang disarankan untuk Windows dan Electron, bukan hasil benchmark formal. Database dan jumlah gambar yang besar membutuhkan ruang tambahan.

## Struktur Repository

### File root

| File | Isi dan fungsi |
| --- | --- |
| `package.json` | Metadata aplikasi, versi, dependensi, script development/test/build, serta konfigurasi electron-builder. |
| `index.html` | Dokumen HTML entry point untuk renderer Vite. |
| `vite.config.js` | Konfigurasi Vite dan plugin React. |
| `vitest.config.mjs` | Konfigurasi Vitest. |
| `test-db.js` | Skrip pengujian akses database. |
| `rilis.bat` | Menaikkan versi dan mengirim tag rilis. Lihat [UPDATER.md](../UPDATER.md). |
| `LICENSE` | Lisensi MIT. |
| `README.md` | Dokumentasi penggunaan, build, dan pemeliharaan. |

### `electron/`

| File | Isi dan fungsi |
| --- | --- |
| `main.cjs` | Electron main process: membuat window, mendaftarkan IPC, menginisialisasi database, migrasi, recovery WAL, backup harian, lisensi, scanner, dan printing. |
| `preload.js` | Context bridge terisolasi yang mengekspos API `kasirAPI` dan alias `api` ke renderer. |
| `db.cjs` | Pintu masuk ke modul `db/`. |
| `db/` | SQLite service, tabel transaksi/shift, query terfilter, pagination, penyimpanan, pembayaran atomik, dan migrasi data JSON lama. |
| `backup.cjs` | Pembacaan JSON, atomic write, WAL recovery, dan backup transaksi harian dengan retensi 30 file. |
| `backup-restore.cjs` | Layanan backup penuh dan restore: validasi file backup, ringkasan, snapshot pengaman, penggantian penyimpanan JSON, dan daftar snapshot internal. |
| `printing.cjs` | Printer enumeration, print HTML/PDF, print thermal ESC/POS, normalisasi lebar kertas, dan format struk langsung. |
| `print-manager.cjs` | Modul pendukung alur manajemen printing. |
| `license.cjs` | Pembacaan hardware ID, verifikasi token Ed25519, expiry/high-water/tombstone, gate IPC, dan aktivasi. |
| `license-public-key.cjs` | Public key Ed25519 untuk verifikasi token. Private key tidak ada di desktop. |
| `after-pack.cjs` | Hook electron-builder: mengaktifkan dan memverifikasi Electron fuse (ASAR integrity, OnlyLoadAppFromAsar, inspect off). |
| `auth.cjs` | Hashing password scrypt, verifikasi panjang-tetap, migrasi lazy dari plaintext, dan penyimpanan sesi pengguna. |
| `auth-ipc.cjs` | Registrasi handler IPC untuk autentikasi dan pengelolaan sesi login. |
| `win-raw-printer.cjs` | Driver printer RAW Windows tanpa modul native. |
| `reportBuilder.cjs`, `report-close-day.cjs`, `close-day-renderer.cjs`, `report-print-counter.cjs` | Data, IPC, tampilan, dan nomor cetak Laporan Tutup Hari. |
| `bahan-logic.js`, `modifier-format.js` | Logika bahan baku dan format modifier yang dipakai bersama oleh renderer dan main process. |
| `category-label.cjs` | Resolusi label kategori untuk output printer. |
| `installer.nsh` | Tambahan installer NSIS: persetujuan Kebijakan Privasi dan jendela progres selama pembaruan otomatis. |
| `kebijakan-privasi.txt` | Kebijakan Privasi yang harus disetujui saat memasang atau memperbarui aplikasi. |
| `updater.cjs` | Auto-update dari GitHub Releases: cek berkala, unduhan latar belakang, dan pemasangan saat aplikasi ditutup atau atas permintaan pengguna. Lihat `UPDATER.md`. |
| `device-identity.cjs` | Identitas perangkat (device ID + secret), pembuatan, penandatanganan HMAC, dan penyimpanan credential. |
| `device-sync-client.cjs` | Klien HTTP bertanda tangan untuk register, status, heartbeat, dan upload transaksi ke cloud. |
| `device-sync-service.cjs` | Layanan Sync Cloud: saklar Monitoring, status dan kode pairing, URL backend, timer sinkron, dan handler IPC `device-*`. |
| `windows-location.cjs` | Lokasi perangkat dari Layanan Lokasi Windows lewat PowerShell, tanpa modul native dan tanpa API key. |
| `dev-runner.cjs` | Runner development yang memantau perubahan pada `electron/` dan me-restart main process secara otomatis. Tidak digunakan pada build produksi. |
| `free-port.cjs` | Utilitas development untuk membebaskan port yang tertahan sebelum menjalankan Vite/Electron. |
| `kill-electron.cjs` | Utilitas development untuk menghentikan proses Electron yang masih berjalan. |

### `src/`

| Lokasi | Isi dan fungsi |
| --- | --- |
| `App.jsx` | Koordinator aplikasi: lifecycle lisensi/login/shift, pemuatan data, navigasi, hotkey, pembayaran, printing, dan wiring antar-hook. |
| `main.jsx` | Entry point React renderer. |
| `assets/` | Ikon dan aset statis, termasuk ikon aplikasi. |
| `components/` | Komponen UI bersama seperti detail bill, jam, loader, badge stok, panel peringatan stok, pemilih pelanggan, panel backup/restore, panel data lanjutan, grafik cash flow, error boundary, dan tag. |
| `components/modals/` | Modal item, kategori, additionals minuman, pembayaran, struk, printer, settings, pengguna, konfirmasi, dan tutup shift. |
| `components/modals/settings-tabs/` | Implementasi panel tiap tab Settings: printer, warung, pembayaran, QRIS, receipt, pricing, backup, pengguna, fitur lanjutan, dan Sync Cloud, dengan `index.js` sebagai barrel. |
| `constants/` | Konfigurasi kategori, menu, pembayaran, additionals, receipt fields, fitur lanjutan (`advancedFeatures.js`), dan design tokens. `design.js` adalah sumber token visual utama saat ini. |
| `hooks/` | Domain state dan operasi untuk auth/shift, barcode, bills, cart, customers, history, license, menu, settings, users, data lanjutan, impor Excel, Sync Cloud (`useDeviceSync.js`), dan toast/undo. |
| `utilities/` | Logika murni dan adapter untuk barcode, kalkulasi harga, kategori, CSV, i18n, printer, receipt, shift, stock, user, backup, ipc guard, IPC API, loyalty, pencarian pelanggan, bahan baku, supplier, resep dan HPP, cash flow, insight, report HTML, dan impor Excel. Banyak utilitas memiliki file test berdekatan. |
| `views/` | Layar Kasir, Open Bill, Riwayat, Laporan, Kelola Menu/Kategori, dan Fitur Lanjutan. |

### `supabase/`

Backend cloud (Supabase) untuk Sync Cloud. Berisi migration, Edge Function, konfigurasi, dan panduan:

- `migrations/`: skema tabel (`stores`, `devices`, `pairing_codes`, `store_users`, `synced_transactions`, `device_nonces`), RLS, dan RPC (`pair_device`, `revoke_device`, `activate_device`).
- `functions/`: Edge Function `devices-register`, `devices-status`, `devices-heartbeat`, `sync-upload`, `stock-exchange`, `attendance-exchange`, `kds-create-ticket`, dan `kds-cancel-tickets`.
- `config.toml`: konfigurasi project Supabase.
- `PANDUAN-PHASE-B.md`: panduan setup backend.
- `sync-parity.test.mjs`: tes kecocokan skema sinkronisasi.

### `monitoring-frontend/`

Web-app pemantau (React + Vite) dengan Supabase Auth + RLS pada project yang sama dengan POS. Folder ini masuk `.gitignore`, jadi tidak ada di clone repository.

### `scripts/`

Skrip bantu untuk pengujian integrasi Sync Cloud: `sign-request.mjs` (menandatangani request), `test-register.mjs` (registrasi perangkat), dan `test-status.mjs` (cek status perangkat). `release.mjs` dan `release-notes.mjs` dipakai proses rilis, `check-native.cjs` memeriksa modul native.

### `updates/`

Dokumentasi internal perubahan, desain, rencana, checklist pengujian, format struk, dan catatan implementasi. Berkas di folder ini membantu memahami keputusan historis, tetapi source code dan `package.json` tetap menjadi sumber kebenaran untuk perilaku saat ini.

Panduan menambahkan menu: [TUTORIAL-MENAMBAH-MENU.md](../updates/TUTORIAL-MENAMBAH-MENU.md).

### Direktori generated atau distribusi

- `dist/` dibuat oleh `npm run build` dan berisi renderer production.
- `release/` dibuat oleh electron-builder dan berisi installer, artefak update, serta output packaging lainnya.

Generator lisensi berada di [license-generator-android](../license-generator-android/README.md) dan bukan dependency runtime aplikasi Electron.

## Data Runtime dan Persistensi

Data runtime tidak disimpan di folder repository. Electron menggunakan `app.getPath("userData")`, lalu membuat subfolder `data`.

Pada Windows, lokasi umumnya adalah:

```text
%APPDATA%\kasir-warung\data\
```

Lokasi aktual dapat dilihat dari aplikasi melalui API `getDataPath`.

| Path | Isi |
| --- | --- |
| `kasir.db` | Database SQLite untuk transaksi, tempat sampah transaksi, shift, menu, bahan baku, pergerakan stok, dan log aktivitas. SQLite menggunakan journal mode WAL. |
| `transactions.json` | Format lama atau fallback transaksi ketika database tidak tersedia. |
| `shifts.json` | Format lama atau fallback shift ketika database tidak tersedia. |
| `menu.json` | Cermin tabel `products` di SQLite, bisa tertinggal: daftar menu, harga, harga modal, stok, barcode, kategori, dan metadata menu. |
| `categories.json` | Kategori menu dan tags, termasuk tag `Drinks`. |
| `open-bills.json` | Open bill yang belum dibayar. |
| `customers.json` | Daftar pelanggan atau member untuk pemilih pelanggan. |
| `settings.json` | Identitas warung, printer/Cash Drawer, payment methods, QRIS, receipt fields, tag dan modifier, pricing, serta expense categories. |
| `users.json` | Akun pengguna dan role. |
| `resep.json` | Resep per menu beserta daftar bahan baku dan jumlah pemakaiannya untuk perhitungan HPP. |
| `bahan-baku.json` | Daftar bahan baku dengan satuan, harga beli, dan stok. |
| `supplier.json` | Daftar supplier dengan kontak dan catatan. |
| `loyalty-tiers.json` | Daftar tingkatan loyalty tier beserta ambang total belanja dan persentase diskon. |
| `logo.json` | Logo dalam bentuk data yang disimpan aplikasi. |
| `qris.json` | Gambar QRIS per metode pembayaran. |
| `trx.wal` | Catatan transaksi sementara untuk recovery setelah crash saat pembayaran. |
| `backups/` | Backup harian transaksi dengan retensi maksimal 30 file. |
| `json-backups/` | Salinan `transactions.json` dan `shifts.json` saat migrasi ke SQLite. |
| `receipt-print.html` | HTML sementara yang digunakan alur print HTML/PDF. |
| `.pos_device` | Identitas perangkat (`deviceId` + secret) untuk Sync Cloud, disimpan dengan permission ketat. |
| `device-sync.json` | State Sync Cloud: saklar Monitoring, URL backend pengganti, cabang terpasang, titik lokasi toko, dan waktu sync terakhir. Kode pairing hanya disimpan di memori. |

Penulisan JSON menggunakan file temporary, `fsync`, lalu rename. Saat startup, urutannya adalah inisialisasi SQLite, migrasi JSON lama, recovery WAL, backup harian, lalu pembuatan window.

## Menyiapkan Development

### Prasyarat

1. Windows 10/11 64-bit untuk pengujian Electron dan build installer.
2. Node.js 22, versi yang dipakai workflow rilis. Versi lain harus dapat memasang Electron 31, `better-sqlite3`, dan `node-hid`.
3. npm yang ikut bersama Node.js.
4. Untuk native module di Windows, siapkan toolchain yang dibutuhkan `node-gyp` jika prebuilt binary tidak tersedia, termasuk Python dan Visual Studio Build Tools dengan workload C++.

### Instalasi

```powershell
git clone https://github.com/Danzel5005/.kasir-warung.git
Set-Location .kasir-warung
npm install
```

Jangan menyalin data runtime ke repository. Untuk mempertahankan data pengguna, backup direktori user-data aplikasi sebelum mengganti build.

### Menjalankan

```powershell
# Vite renderer saja; cocok untuk pekerjaan UI
npm run dev

# Vite dan Electron bersamaan; gunakan untuk menguji IPC, database, lisensi,
# barcode, dan printer
npm run electron:dev

# Vite dan Electron tanpa supervisor restart; fallback untuk electron:dev
npm run electron:plain
```

`npm run dev` hanya menjalankan renderer. API Electron seperti SQLite, printer, scanner HID, dan lisensi tidak tersedia sepenuhnya di browser biasa.

`npm run electron:dev` menjalankan Vite dan Electron melalui `electron/dev-runner.cjs`, yang memantau perubahan pada folder `electron/` dan me-restart main process secara otomatis. Main process Electron tidak ikut hot reload oleh Vite, sehingga restart otomatis ini diperlukan ketika mengubah file seperti `main.cjs`, `db.cjs`, atau `printing.cjs`.

Pesan seperti `No handler registered for '<nama>'` pada renderer umumnya berarti main process yang sedang berjalan masih memuat kode lama. Restart aplikasi, bukan menelusuri source code renderer.

## Testing dan Pemeriksaan

```powershell
# Menjalankan seluruh test Vitest satu kali
npm test

# Mode watch
npm run test:watch

# Build renderer tanpa membuat installer
npm run build
```

Test unit renderer berada di `src/utilities/` dan `src/hooks/`, mencakup barcode, kalkulasi, category management, CSP, CSV, printer, receipt, stock, backup, ipc guard, pemulihan sesi login, utilitas IPC, data fitur lanjutan, cash flow, insight penjualan, report HTML, impor Excel, resep/HPP, dan Sync Cloud.

Bila folder `monitoring-frontend/` tersedia di komputer Anda, test berikut ikut dijalankan oleh `npm test`:

| Berkas test | Cakupan |
| --- | --- |
| `worker/release.test.js` | Parser rilis GitHub: pemilihan aset `.exe`, penolakan draft/prerelease, konversi tag ke versi, bentuk manifest. |
| `worker/index.test.js` | Proksi `/api/releases/latest.json`: header GitHub, token opsional, 404 tanpa rilis, 502 saat GitHub gagal tanpa membocorkan isi, 500 bila `RELEASE_REPO` kosong, dan fallback aset SPA. |
| `src/utils/report/csvbuild.test.js` | 57 tes CSV milik desktop yang dijalankan pada salinan web, membuktikan ekspor identik. |

Test unit main process berada di `electron/` dan ikut dijalankan oleh `npm test`:

| Berkas test | Cakupan |
| --- | --- |
| `electron/auth.test.cjs` | Hashing scrypt, verifikasi panjang-tetap, migrasi lazy dari plaintext, seluruh handler IPC `auth-*`. |
| `electron/backup.test.cjs` | `atomicWrite`, `rJSON`, WAL append/clear/recover, backup harian dan pruning. |
| `electron/db.test.cjs` | CRUD transaksi, void, filter/paginasi, agregasi harian, shifts, `process-payment`, migrasi JSON ke SQLite. |
| `electron/backup-restore.test.cjs` | `stats`, `createBackup`, `previewBackup`, `restoreBackup` (termasuk safety snapshot), `listInternalBackups`, registrasi handler. |
| `electron/license.test.cjs` | Aktivasi, penolakan key perangkat lain, lisensi rusak, hardware ID tidak terbaca. |
| `electron/updater.test.cjs` | Jadwal cek, progres unduhan, pemasangan hanya atas permintaan pengguna, offline tanpa error, dan identitas aplikasi yang tidak boleh berubah. |
| `electron/device-identity.test.cjs` | Pembuatan/pembacaan identity perangkat, penyimpanan secret dengan permission ketat, dan `rotate()` yang mengganti `deviceId` + secret. |
| `electron/device-sync-client.test.cjs` | Penandatanganan request HMAC (header `ts`/`nonce`/`sign`), pemanggilan Edge Function, dan penanganan respons gagal. |
| `electron/device-sync-service.test.cjs` | Orkestrasi pairing, heartbeat, dan push transaksi bertanda `synced_at`, termasuk retry saat offline. |

Catatan penting saat menambah test baru di `electron/`:

- Modul main process memakai pola factory dengan dependency injection, jadi cukup menyuntik stub `ipcMain`/`app`/`dialog`. Electron asli tidak perlu dijalankan.
- `better-sqlite3` di-rebuild untuk ABI Electron oleh script `postinstall`, sehingga binary-nya **tidak bisa** di-require dari Node yang dipakai Vitest. `electron/db.test.cjs` mengganti modul itu dengan implementasi in-memory lewat `require.cache` agar tes tetap deterministik.
- Modul `electron` tidak bisa di-`vi.mock` dari test CJS karena `require` bawaan Node melewati mock registry Vitest. Untuk nilai yang bergantung runtime Electron, gunakan opsi injeksi seperti `loadAutoUpdater` pada `updater.cjs`.

Skrip `test-db.js` adalah pemeriksaan manual, terpisah dari `npm test`. `electron/main.cjs` belum punya test otomatis karena butuh `BrowserWindow` asli, jadi diverifikasi dengan `node --check` dan pengujian manual melalui `npm run electron:dev`.

## Keamanan dan Operasional

- Context isolation dan `nodeIntegration: false` digunakan pada window utama.
- Renderer mengakses kemampuan native melalui preload bridge, bukan melalui akses Node.js langsung.
- Panggilan IPC yang dilewatkan utilitas backup dibungkus `safeIpc` sehingga kegagalan handler dilaporkan sebagai hasil terstruktur, bukan promise yang tidak tertangani.
- `ErrorBoundary` menangkap error render pada level React dan menampilkan layar pemulihan, bukan window kosong.
- Jangan mengirim private key generator (`.signing-key.json`), file state lisensi, database produksi, atau data pelanggan ke repository publik.
- Backup harus dilakukan sebelum upgrade, migrasi, pemindahan komputer, atau tindakan pemulihan.
- `package.json` dan source code adalah sumber kebenaran untuk script, versi, dependensi, dan konfigurasi packaging.
