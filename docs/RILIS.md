# Build dan rilis

[Kembali ke README](../README.md)

## Build Installer Windows

Build production saat ini didefinisikan sebagai:

```powershell
npm run electron:build
```

Script tersebut menjalankan `vite build`, lalu `electron-builder --win`. Konfigurasi packaging berada di `package.json`:

- Product name: `DEN POS`.
- App ID: `com.warung.kasir`.
- Target: installer NSIS Windows x64.
- Output: `release/`.
- Ikon: `src/assets/icon.ico`.
- Installer bukan one-click; pengguna dapat memilih folder instalasi.
- Desktop shortcut dan Start Menu shortcut dibuat otomatis.
- Nama shortcut: `DEN POS`.
- File yang dipaketkan: `dist/**/*`, `electron/**/*`, `node_modules/**/*`, dan `package.json`.

File installer yang dihasilkan mengikuti versi `package.json`, sehingga nama file tidak boleh diasumsikan selalu sama. Periksa isi `release/` setelah build.

## Prosedur Update dan Release

Langkah merilis ada di [UPDATER.md](../UPDATER.md). Bagian ini adalah daftar pemeriksaan sebelum rilis.

1. Backup direktori `%APPDATA%\kasir-warung\data\` pada komputer pengguna. Pastikan backup mencakup `kasir.db`, JSON konfigurasi, `open-bills.json`, `customers.json`, dan folder `backups`. Aplikasi juga menyediakan backup penuh melalui Settings pada tab Backup.
2. Catat perubahan dan naikkan `version` di `package.json` sesuai jenis release.
3. Perbarui source code secara lokal dan jangan menghapus file data pengguna.
4. Jalankan `npm install` jika dependency berubah. `postinstall` akan melakukan Electron rebuild untuk `node-hid`.
5. Jalankan `npm test`.
6. Jalankan `npm run build` untuk memastikan renderer production berhasil dibundel.
7. Jalankan `npm run electron:build` pada Windows x64 untuk membuat installer.
8. Uji installer di komputer bersih: instalasi, startup, license screen, login, shift, tambah menu, transaksi, open bill, pembayaran, pelanggan, void transaksi, peringatan stok, laporan, ekspor CSV, backup dan restore, dan printing.
9. Verifikasi fitur berikut sebelum distribusi:
	- **Void transaksi**: lakukan void pada satu transaksi sebagai admin, pastikan transaksi tetap tampil dengan penanda void dan alasan, bukan terhapus, dan tidak lagi dihitung pada total laporan.
	- **Pelanggan pada nota**: pilih pelanggan, selesaikan penjualan, lalu pastikan baris `PELANGGAN` muncul di nota thermal dan preview (format `Nama (telepon)` bila nomor tersedia). Setelah pembayaran selesai, pastikan pilihan pelanggan tereset untuk transaksi berikutnya.
	- **Peringatan stok**: atur "Batas Stok Menipis" di Pengaturan → Kasir → Keranjang & Harga, pastikan panel peringatan stok muncul di Kelola Menu dan ekspor daftar restock (CSV) berisi item yang perlu ditambah.
	- **Ekspor CSV bebas void**: ekspor dari Riwayat dan Laporan, lalu pastikan transaksi yang sudah di-void tidak ikut menyumbang angka pada file CSV.
	- **Backup & Restore**: buat backup dari Settings → Data → Backup (file `.denposbak`), pulihkan dari file, dan pastikan aplikasi meminta restart, data kembali utuh, serta snapshot pengaman `pre-restore_<stamp>.db` terbentuk di folder `json-backups`. Pastikan juga backup harian `backups/kasir_<tanggal>.db` terbentuk sekali per hari.
	- **Fitur lanjutan**: nyalakan master switch di Settings → Tampilan & Fitur → Fitur Lanjutan, pastikan halaman Fitur Lanjutan dapat dibuka oleh admin melalui hotkey `F`, dan tampil ringkasan status tiap grup.
	- **Loyalty tier**: atur tier, pilih pelanggan, lalu pastikan badge tier muncul dan diskon tier otomatis diterapkan pada keranjang. Uji kedua basis tier (`Transaksi` dan `Lifetime`).
	- **Bahan baku, supplier, dan resep**: tambah bahan baku dan supplier, isi resep sebuah menu, lalu pastikan HPP menu mengikuti resep dan pemakaian bahan baku terpotong setelah transaksi dibayar.
	- **Impor Excel**: siapkan file `.xlsx` dengan sheet `Menu`, `BahanBaku`, dan `Resep`, lalu pastikan rencana impor menandai baris baru, konflik, dan error dengan benar tanpa menimpa stok yang sudah ada.
	- **Laporan lanjutan**: buka halaman Laporan dan pastikan insight penjualan, cash flow, dan ekspor PDF berjalan serta konsisten dengan transaksi yang ada.
10. Uji printer thermal pada lebar yang dipakai dan uji printer PDF secara terpisah.
11. Simpan installer dan checksum internal sesuai prosedur distribusi. Jangan memasukkan license secret atau license key pelanggan ke repository.
12. Terbitkan lewat `rilis.bat`. GitHub Actions membangun installer dan membuat rilisnya, jadi jangan membuat rilis manual di GitHub.
13. Aplikasi versi 1.5.5 ke atas memperbarui diri. Versi 1.5.4 ke bawah perlu dipasangi installer baru secara manual, lalu verifikasi data dan lisensi. Migrasi JSON ke SQLite dilakukan saat startup dan membuat salinan migrasi di `json-backups`.

## Distribusi Installer

Installer **tidak** disimpan di Cloudflare. R2 memerlukan aktivasi akun dan bucket yang sudah dibuat sebelum deploy, sehingga Cloudflare hanya dipakai untuk menyajikan web app. File `.exe` tetap di **GitHub Releases** repo `Danzel5005/DEN-POS.production`.

Frontend monitoring berjalan sebagai Cloudflare Worker (`monitoring-frontend/wrangler.jsonc`) dengan aset statis dari `dist/` dan satu endpoint:

| Endpoint | Akses | Fungsi |
| --- | --- | --- |
| `GET /api/releases/latest.json` | publik | Menerjemahkan rilis terbaru GitHub menjadi manifest untuk halaman rilis web. |

Worker memanggil `https://api.github.com/repos/<RELEASE_REPO>/releases/latest`, memilih aset `.exe`, lalu mengembalikan `version`, `notes`, `url` (halaman rilis GitHub), dan `asset` (nama, ukuran, URL unduh). Hasilnya di-cache 5 menit. Rilis berstatus draft atau prerelease tidak diumumkan.

Alur rilis:

1. Jalankan `rilis.bat` untuk menaikkan versi dan mengirim tag `v<versi>`.
2. GitHub Actions (`.github/workflows/release.yml`) membangun installer dan menerbitkan rilis.
3. Aplikasi pengguna mengunduh versi baru di latar belakang dan memasangnya saat ditutup.

Langkah lengkap ada di [UPDATER.md](../UPDATER.md).

`updates/latest.json` hanya dibaca aplikasi versi 1.5.4 ke bawah untuk menampilkan tautan unduh. Berkas ini tidak perlu dinaikkan pada rilis berikutnya.

Halaman `/{domain}/rilis` **tidak ada di navigasi** dan hanya bisa dibuka akun dengan `web_role = admin`. Halaman itu hanya menampilkan info rilis dan tautan unduhan; tidak ada unggahan atau penyimpanan file di Cloudflare.

Deploy: `npx wrangler deploy` dari `monitoring-frontend/`. Tidak ada binding R2, jadi tidak ada prasyarat bucket. `RELEASE_REPO` di `wrangler.jsonc` menentukan repo sumber rilis. Bila rate limit GitHub (60 permintaan/jam per IP) mulai terasa, tambahkan secret `GITHUB_TOKEN` lewat `npx wrangler secret put GITHUB_TOKEN`. Nilai `SUPABASE_URL` dan `SUPABASE_ANON_KEY` di `wrangler.jsonc` adalah kredensial publik yang memang dipakai browser.
