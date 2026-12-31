# Auto-Update DEN POS

Aplikasi Windows mengambil pembaruan dari GitHub Releases di `Danzel5005/DEN-POS.production`. Repo ini publik, jadi komputer kasir tidak memerlukan token.

## Cara kerja di komputer kasir

1. Pengecekan pertama berjalan 10 detik setelah aplikasi siap, lalu setiap 4 jam.
2. Versi baru diunduh di latar belakang. Bila berkas `.blockmap` versi lama masih tersedia, hanya bagian yang berubah yang diunduh.
3. Setelah selesai, muncul strip kecil di bawah header.
4. Pembaruan terpasang saat aplikasi ditutup, atau saat pengguna menekan **Restart & Pasang** dan mengonfirmasi. Tombol ini nonaktif selama keranjang berisi atau pembayaran berlangsung.
   Selama pemasangan, jendela **Memperbarui DEN POS...** tampil dengan animasi berjalan, lalu tertutup sendiri (`electron/installer.nsh`).
   Bila Kebijakan Privasi versi itu belum pernah disetujui di komputer ini, jendela persetujuan tampil lebih dulu. **Tolak** membatalkan pembaruan dan versi lama tetap dipakai; persetujuan diminta lagi pada pemasangan berikutnya.
5. Bila Windows sedang dimatikan, pemasangan ditunda ke penutupan aplikasi berikutnya.

Status dan tombol **Cek Pembaruan** ada di **Pengaturan → Pembaruan & Bantuan → Pembaruan** (admin). Log tersimpan di `%APPDATA%\kasir-warung\logs\updater.log`.

## Merilis versi baru

### Cara cepat: `rilis.bat`

1. Tambahkan bagian `## v1.5.6 — ...` di paling atas `CHANGELOG.md`.
2. Klik dua kali `rilis.bat`, lalu isi nomor versinya. Bila versi di `package.json` sudah dinaikkan, nomor itu langsung dipakai.
3. Periksa daftar berkas yang tampil, lalu ketik nomor versi sekali lagi untuk merilis.

Skrip menjalankan test dan build, meng-commit **semua** perubahan di folder ini, lalu mengirim `master` dan tag ke GitHub. Installer untuk kasir dibuat oleh GitHub Actions, bukan diambil dari folder `release/`. Jangan membuat rilisnya manual di GitHub, karena workflow menolak versi yang sudah terbit.

### Cara manual

Contoh untuk `1.5.6`:

1. Tambahkan bagian `## v1.5.6 — ...` di paling atas `CHANGELOG.md`. Isinya menjadi catatan rilis.
2. Naikkan versi di `package.json` dan `package-lock.json`:

   ```powershell
   npm version 1.5.6 --no-git-tag-version
   ```

3. Commit dan push:

   ```powershell
   git add -A
   git commit -m "Rilis v1.5.6"
   git push origin master
   ```

4. Buat tag dan push. Langkah ini memicu rilis:

   ```powershell
   git tag v1.5.6
   git push origin v1.5.6
   ```

   Di Bash: `git tag v1.5.6 && git push origin v1.5.6`

5. Pantau tab **Actions** di GitHub.

Workflow memeriksa tag, menjalankan test, membangun installer, lalu mengunggah `.exe`, `.blockmap`, dan `latest.yml` ke draft. Setelah ketiganya lengkap, rilis **langsung terbit** dan semua kasir mulai mengunduhnya. Uji dulu versi baru di komputer sendiri dengan `npm run electron:build` sebelum membuat tag.

### Versi beta

Branch menentukan jalurnya: `master` untuk stabil, `beta` untuk beta. Versi beta bernama `1.7.0-beta.1`, `1.7.0-beta.2`, dan seterusnya, lalu berakhir sebagai `1.7.0`. Hanya kasir yang menyalakan **Ikut versi beta** yang menerimanya, dan pilihan itu baru ada sejak 1.6.6.

1. Buat branch dari `master`: `git switch -c beta`. Bila sudah ada, `git switch beta`, lalu `git merge master`.
2. Tambahkan bagian `## v1.7.0-beta.1 — ...` di `CHANGELOG.md`, lalu jalankan `rilis.bat`. Skrip mengenali branch `beta` dan menawarkan nomor beta berikutnya.
3. Setelah fiturnya siap, gabungkan ke `master` (`git switch master`, `git merge beta`), tulis bagian `## v1.7.0 — ...`, lalu jalankan `rilis.bat`. Kasir yang ikut beta juga pindah ke versi ini.

Beta terbit sebagai prerelease, sehingga tidak pernah menjadi rilis "latest" dan tidak sampai ke kasir lain maupun halaman rilis web.

Perbaikan stabil seperti 1.6.7 boleh terbit selama beta 1.7.0 berjalan. Kasir yang sudah memakai beta tidak ditawari versi itu, jadi masukkan perbaikannya ke beta juga dan terbitkan beta berikutnya. Aplikasi hanya melihat rilis yang paling baru terbit, sehingga kasir yang baru ikut beta tidak menemukan beta lama di belakang 1.6.7.

### Bila rilis bermasalah

- **Workflow gagal:** rilis tetap draft dan kasir tidak menerimanya. Untuk gangguan sesaat, jalankan ulang dari tab Actions. Bila kodenya perlu diperbaiki, hapus tag lalu buat lagi setelah perbaikan di-commit.
- **Versi yang sudah terbit ternyata rusak:** terbitkan versi yang lebih tinggi, misalnya `1.5.7`. Aplikasi tidak pernah turun versi, jadi menghapus rilis hanya menghentikan kasir yang belum mengunduhnya.
- Jangan mengganti berkas pada rilis yang sudah terbit. Checksum di `latest.yml` tidak akan cocok lagi.

## Rilis pertama dengan auto-update (1.5.5)

Versi 1.5.4 ke bawah belum memiliki auto-update, jadi **1.5.5 harus dipasang manual sekali** di setiap komputer kasir. Versi lama membaca `updates/latest.json` di branch `master` dan menampilkan tautan unduh. Berkas ini cukup menunjuk 1.5.5 dan tidak perlu dinaikkan lagi. Jangan dihapus selama masih ada kasir yang memakai versi lama.

Push commit 1.5.5 ke `master` dan tag-nya berurutan, supaya tautan unduh tidak lama menunjuk rilis sebelumnya.

## Mengubah Kebijakan Privasi

Isi kebijakan ada di `electron/kebijakan-privasi.txt` (ASCII saja). Bila isinya berubah, naikkan nomor versi di baris kedua berkas itu dan `PRIVACY_VERSION` di `electron/installer.nsh`, supaya semua kasir diminta menyetujuinya lagi.

## Yang tidak boleh diubah

| Nilai di `package.json` | Nilai | Akibat bila berubah |
| --- | --- | --- |
| `name` | `kasir-warung` | Folder data pindah dari `%APPDATA%\kasir-warung`, sehingga aplikasi tampak kosong |
| `build.appId` | `com.warung.kasir` | Terpasang sebagai aplikasi kedua, bukan menimpa yang lama |
| `build.productName` | `DEN POS` | Folder instalasi dan nama `.exe` berubah |
| `build.publish` | repo di atas | Kasir berhenti menerima pembaruan |

`electron/updater.test.cjs` menggagalkan test bila nilai ini berubah. Data transaksi, pengaturan, dan lisensi berada di `%APPDATA%\kasir-warung`, terpisah dari folder instalasi yang ditimpa installer.

## Uji manual di Windows

Lakukan di komputer uji, bukan komputer kasir yang aktif. Buat backup dari **Pengaturan → Data → Backup** terlebih dahulu.

- [ ] Pasang 1.5.5 di atas 1.5.4. Transaksi, menu, stok, pengguna, shift, dan lisensi tetap ada.
- [ ] Terbitkan versi berikutnya. Unduhan berjalan tanpa mengganggu transaksi, dan persentasenya tampil di Pengaturan.
- [ ] Isi keranjang. Tombol **Restart & Pasang** nonaktif.
- [ ] Kosongkan keranjang dan pasang. Aplikasi terbuka lagi dengan versi baru dan shift tetap berjalan.
- [ ] Ulangi dengan menekan **Nanti**, lalu tutup aplikasi. Versi baru terpasang saat aplikasi dibuka lagi.
- [ ] Matikan Windows saat pembaruan siap. Aplikasi tetap bisa dibuka setelah komputer menyala.
- [ ] Putuskan internet, buka aplikasi, dan tekan **Cek Pembaruan**. Hanya muncul pesan di tab tersebut, dan kasir tetap bisa dipakai.
- [ ] Printer, laci kas, dan scanner tetap berfungsi setelah pembaruan.

## Peringatan Windows

Installer belum memiliki code signing.

- **SmartScreen** dapat menampilkan "Windows protected your PC" saat installer diunduh dan dijalankan manual. Pilih **More info → Run anyway** hanya untuk berkas dari halaman rilis resmi.
- **Defender atau antivirus lain** dapat menahan installer, termasuk pembaruan otomatis. Bila versi tidak berubah setelah aplikasi ditutup, periksa Protection history dan `updater.log`.
- Bila aplikasi dipasang untuk **semua pengguna** (Program Files), Windows meminta izin administrator pada setiap pembaruan. Untuk komputer kasir, pasang untuk **pengguna saat ini** agar pembaruan berjalan tanpa prompt.
- Tanpa tanda tangan, aplikasi hanya memeriksa checksum dari rilis GitHub. Siapa pun yang bisa menerbitkan rilis di repo ini dapat mengirim program ke semua kasir, jadi aktifkan 2FA di akun GitHub dan batasi akses tulis repo.
