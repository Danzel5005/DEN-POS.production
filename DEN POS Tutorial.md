# DEN POS: Buku Panduan Pengguna
## Selamat Datang 

Buku ini adalah **panduan pengguna DEN POS versi 1.6.6**, mulai dari aktivasi dan transaksi harian sampai pengelolaan stok, laporan, fitur lanjutan, KDS, dan sinkronisasi cabang.

Setiap fitur dijelaskan dengan tiga hal:

1. **Apa itu** fitur ini.
2. **Kapan** kamu memakainya.
3. **Bagaimana** cara memakainya, langkah demi langkah.

> **Tips:** Kamu tidak perlu membaca dari awal sampai akhir. Kalau bingung dengan satu fitur, langsung lompat ke bagiannya pakai daftar isi di bawah.

---

## Daftar Isi

1. [Kenalan Dulu dengan DEN POS](#1-kenalan-dulu-dengan-den-pos)
2. [Aktivasi Lisensi (Pertama Kali Buka)](#2-aktivasi-lisensi-pertama-kali-buka)
3. [Halaman Login & Mulai Shift](#3-halaman-login--mulai-shift)
4. [Halaman Kasir](#4-halaman-kasir)
5. [Open Bill (Pesanan Belum Dibayar)](#5-open-bill-pesanan-belum-dibayar)
6. [Riwayat Transaksi](#6-riwayat-transaksi)
7. [Laporan](#7-laporan)
8. [Menu (Kelola Menu & Kategori)](#8-menu-kelola-menu--kategori)
9. [Fitur Lanjutan (dan Cara Mengaktifkannya)](#9-fitur-lanjutan-dan-cara-mengaktifkannya)
10. [Cloud Sync (Sync ke Awan / Web Sync)](#10-cloud-sync-sync-ke-awan--web-sync)
11. [Pengaturan (Semua Tab Dijelaskan)](#11-pengaturan-semua-tab-dijelaskan)
12. [Tanya Jawab (FAQ) & Pemecahan Masalah](#12-tanya-jawab-faq--pemecahan-masalah)
13. [Hotkey (Tombol Pintas)](#13-hotkey-tombol-pintas)

---

## 1. Kenalan Dulu dengan DEN POS

### Apa itu DEN POS?

**DEN POS** adalah aplikasi kasir (*Point of Sale*) yang berjalan di komputer/laptop Windows. Aplikasi ini membantu kamu:

- Mencatat penjualan dengan cepat.
- Menghitung total belanja, kembalian, dan diskon otomatis.
- Membuat laporan harian dan laporan per-shift.
- Mencetak struk ke printer thermal.
- Mengelola menu, stok bahan baku, dan resep (supaya tahu keuntungan sebenarnya).
- Mengelola modifier menu, catatan per item, stok masuk, stok opname, dan laporan stok.
- Memperbarui dirinya sendiri saat ada versi baru.
- (Opsional) Mengirim data ke cloud untuk monitoring web, KDS, presensi, dan pertukaran restock.

> **Catatan platform:** Tersedia juga wrapper Android uji coba dengan dukungan printer thermal Bluetooth atau dialog cetak/PDF. Fitur khusus desktop, termasuk Backup dan Sync Cloud, tidak tersedia pada build Android.

### Hal Penting yang Perlu Kamu Tahu

| Istilah | Artinya |
| --- | --- |
| **Shift** | Satu sesi kerja kasir (misalnya shift pagi). Setiap shift punya laporan sendiri. |
| **Open Bill** | Pesanan yang belum dibayar. Bisa ditambahkan pesanan lagi sebelum dibayar. |
| **Void** | Membatalkan transaksi yang sudah dibayar (misalnya pelanggan minta batal). |
| **HPP** | Harga Pokok Penjualan, yaitu modal sebuah menu. Dipakai untuk menghitung laba. |
| **Bahan Baku** | Bahan mentah untuk membuat menu (misalnya gula, kopi, susu). |
| **Resep** | Daftar bahan baku + jumlahnya untuk membuat 1 menu. |
| **Cloud Sync** | Fitur mengirim data ke server online (Supabase) untuk dipantau dari web. |
| **Fitur Lanjutan** | Fitur tambahan yang harus dinyalakan dulu sebelum bisa dipakai. |
| **Modifier** | Pilihan tambahan untuk menu (misalnya ukuran atau topping) yang dapat mengubah harga dan pemakaian bahan. |
| **Petty Cash** | Uang kas operasional per shift; terpisah dari pendapatan penjualan. |
| **Cabang** | Lokasi usaha yang ditetapkan pada Web-App; satu perangkat desktop hanya terhubung ke satu cabang. |

### Tampilan Umum Aplikasi

Setelah login, kamu akan melihat bagian atas layar yang berisi:

- **Logo warung** (diganti lewat **Pengaturan → Warung**).
- **Menu navigasi:** Kasir, Open Bill, Riwayat, Laporan, serta (khusus admin) Menu dan Fitur Lanjutan. Fitur Lanjutan hanya muncul saat fiturnya dinyalakan.
- **Badge Shift**: nomor shift, jam mulai, kasir, dan jenis shift. Admin dapat mengganti jenis antara **NORMAL** dan **TANPA TRANSAKSI** di sini.
- **Tombol "Tutup Shift"**: untuk mengakhiri sesi kerja.
- **Tombol Pengaturan**: **hanya muncul untuk akun admin.**

---

## 2. Aktivasi Lisensi (Pertama Kali Buka)

Saat aplikasi pertama kali dibuka, kamu akan melihat halaman **Aktivasi Software**. Lisensi ditandatangani secara digital dan terikat pada perangkat.

### Langkah-langkah Aktivasi

1. **Lihat HARDWARE ID.**
   Di halaman ini akan muncul **HARDWARE ID**, kode unik yang mewakili komputer ini.

2. **Salin kode.** Klik tombol **Salin** di sebelah Hardware ID. Kode akan tersalin ke clipboard.

3. **Kirim ke penjual.**
   Kirim Hardware ID tersebut ke penjual/vendor tempat kamu membeli DEN POS.

4. **Terima token lisensi.**
   Penjual akan mengirimkan **token lisensi**. Format token versi baru bukan kode pendek dengan pola tetap.

5. **Masukkan token lisensi.**
   Tempel token ke kolom **TOKEN LISENSI**.

6. **Klik Aktifkan Software.**
   Kalau token benar, aplikasi akan terbuka dan kamu dibawa ke halaman login.

> **Penting:** Lisensi **terikat pada perangkat ini**. Hubungi penjual untuk reset aktivasi bila ingin pindah komputer. Lisensi tersedia untuk masa 1 minggu, 1 bulan, 1 tahun, atau Lifetime. Pada aktivasi ulang setelah trial berakhir, tombol **Regenerate HWID** hanya mengajukan epoch baru; penjual tetap harus menyetujui dan menerbitkan token.
>
> Lisensi lama berbasis HMAC tidak kompatibel dengan versi 1.5.0 ke atas. Jika setelah upgrade lisensi lama ditolak, minta token baru kepada penjual.

### Saat Memasang dan Memperbarui

Pemasang DEN POS menampilkan **Kebijakan Privasi** yang harus disetujui. Kalau ditolak, pemasangan atau pembaruan dibatalkan dan versi lama (bila ada) tetap dipakai.

---

## 3. Halaman Login & Mulai Shift

Setelah lisensi aktif, kamu akan masuk ke **halaman login**. Halaman ini juga tempat memulai shift.

### Apa yang Ada di Halaman Login?

- **Logo & nama warung** di bagian tengah.
- Tulisan **Powered by DEN POS** di bawah nama warung.
- Kotak **Shift terakhir**: menampilkan informasi shift yang terakhir dijalankan (berguna untuk mengetahui kapan terakhir buka).
- Kolom **Username** dan **Password**.
- Ikon **mata**: tahan untuk melihat password, lepas untuk menyembunyikannya lagi.
- Pilihan **Jenis Shift**.
- Tombol **Mulai Shift**.

### Cara Login

1. Ketik **Username** kamu.
2. Ketik **Password** kamu.
3. (Opsional) Tahan ikon mata kalau ingin melihat password yang diketik.
4. Pilih **Jenis Shift** (biarkan **NORMAL** untuk jualan biasa).
5. Klik tombol **Mulai Shift**.

Setelah berhasil, kamu akan masuk ke **halaman Kasir** dan shift akan tercatat mulai berjalan.

Saat shift baru dimulai, aplikasi meminta tambahan modal **Petty Cash**. Sisa Petty Cash shift sebelumnya diteruskan otomatis; tambahan yang dimasukkan akan menambah saldo awal shift ini. Petty Cash adalah kas operasional, bukan pendapatan penjualan.

### Jenis Shift

| Jenis | Kapan dipakai | Efeknya |
| --- | --- | --- |
| **NORMAL** | Jualan sehari-hari. | Transaksi dicatat seperti biasa. |
| **TANPA TRANSAKSI** | Buka aplikasi tanpa berjualan, misalnya untuk cek stok. | Pembayaran ditolak selama shift berjalan. |
| **PERBAIKAN–UJI COBA** | Latihan kasir atau mencoba fitur. | Saat shift ditutup, transaksi, stok, Open Bill, dan Petty Cash kembali seperti sebelum shift. Perubahan menu, harga, dan pengaturan tetap tersimpan. Sync Cloud berhenti selama shift ini. |

### Menutup Shift

1. Klik **Tutup Shift** (di layar sempit ada di **Menu lain**).
2. Periksa ringkasan, lalu pilih **Tutup & Cetak Laporan** untuk menutup sekaligus mencetak **Laporan Tutup Hari**, atau tutup tanpa mencetak.

Sisa Petty Cash dibawa ke shift berikutnya dan Open Bill tidak ikut terhapus. Untuk mencetak, printer harus sudah dipilih di **Pengaturan → Perangkat → Printer**.

### Akun Bawaan (Default)

Saat pertama kali memakai aplikasi, gunakan akun default ini:

| Username | Password | Peran |
| --- | --- | --- |
| `admin` | `admin123` | Administrator (bisa semua hal) |

> **Wajib dilakukan:** Segera ganti password default lewat **Pengaturan → Pengguna → Ganti Password Saya**. Password `admin123` tidak aman untuk dipakai jangka panjang.

### Peran Pengguna (Role)

Ada dua peran di DEN POS:

- **Admin**: bisa membuka **Pengaturan**, mengelola pengguna, melihat laba/modal, dan memakai semua fitur.
- **Kasir (non-admin)**: hanya bisa mengakses Kasir, Open Bill, Riwayat, dan Laporan. **Tidak bisa** membuka Pengaturan, halaman Menu, atau Fitur Lanjutan.

---

## 4. Halaman Kasir

Ini halaman yang paling sering kamu pakai. Di sini kamu memilih menu dan memproses pembayaran.

### Bagian-bagian Halaman Kasir

1. **Daftar Kategori (kiri).** Menyaring menu berdasarkan kategori (misalnya Makanan, Minuman, Snack).
2. **Kolom Pencarian.** Ketik nama menu atau Menu ID. Tekan **/** untuk langsung ke kolom ini.
3. **Grid Menu (tengah).** Setiap kartu menunjukkan nama, harga, dan **Badge Stok**.
4. **Tombol Keranjang.** Tombol bulat di kanan bawah yang menampilkan jumlah item dan total.
5. **Keranjang.** Panel **Pesanan** yang meluncur dari kanan.

### Cara Melakukan Transaksi

1. **Cari menu** dengan klik kategori atau ketik di kolom pencarian.
2. **Klik menu** untuk menambahkannya ke keranjang. Klik beberapa kali untuk menambah jumlah. Kalau menu punya modifier, pilih dulu di jendela yang muncul.
3. **Buka keranjang** (klik tombol Keranjang atau tekan **P**). Untuk menambah menu lagi, tutup keranjang dulu (tombol silang, **P**, atau **Esc**); pindai barcode tetap bisa saat keranjang terbuka.
4. Periksa daftar belanjaan. Kamu bisa:
   - Mengubah jumlah (**-** dan **+**) atau menghapus item (**×**).
   - Menulis **+ Catatan** pada item, misalnya `(tanpa telur)`.
   - Memilih **satuan** bila menu punya satuan tambahan (misalnya pcs atau dus).
   - Mengosongkan keranjang dengan **Reset**.
5. Isi **pelanggan** (opsional), serta **Meja** dan **Pax** kalau diaktifkan di **Pengaturan → Kasir → Struk**.
6. Isi field wajib dan **Diskon Manual** kalau kolomnya muncul.
7. Klik tombol **Bayar**.
8. Pilih **Metode Pembayaran** (Tunai, QRIS, Debit, dll.). Untuk kartu, **Nomor Batch EDC** boleh diisi.
9. Untuk pembayaran tunai, masukkan **Jumlah Bayar** (atau pilih **Uang pas**). Kembalian dihitung otomatis.
10. Klik **Konfirmasi Bayar**.
11. Struk akan muncul. Klik **Cetak Struk** untuk mencetak.

Tombol **Cetak Tagihan** di keranjang mencetak tagihan sementara sebelum pelanggan membayar.

### Catatan per Item

Klik **+ Catatan** pada baris keranjang. Porsi biasa dan porsi bercatatan menjadi dua baris terpisah. Catatan tampil di keranjang, pembayaran, struk, Open Bill, Riwayat, dan layar dapur (KDS).

### Kode & Kategori (Pesanan Tanpa Pembayaran)

Untuk pesanan yang tidak dibayar, pilih **Kode & Kategori** di keranjang:

| Kode | Arti |
| --- | --- |
| `OWN` | Pemilik |
| `KRY` | Karyawan |
| `TST` | Testing / uji coba |
| `KMP` | Komplain |
| `PRM` | Promo / endorse |
| `LNY` | Lainnya |

Tombol bayar berubah menjadi **Proses Tanpa Bayar**. Isi **Disetujui oleh** dan **Keterangan**, lalu konfirmasi. Stok tetap terpotong, tetapi pesanan tidak dihitung sebagai pendapatan. Admin dapat mematikan pilihan ini di **Pengaturan → Kasir → Keranjang & Harga**.

### Menu dengan Resep (Stok Otomatis)

Kalau fitur **Resep & Bahan Baku** menyala, stok menu ber-resep adalah jumlah porsi yang masih bisa dibuat dari bahan yang paling sedikit. Saat bahan habis, ada dua pilihan di **Pengaturan → Tampilan & Fitur → Fitur Lanjutan**:

- **Peringatan** (bawaan): menu tetap bisa dijual. Kasir memilih bahan yang tidak dipakai dan menulis catatan.
- **Blokir**: menu tidak bisa dipesan sampai bahannya diisi lagi.

### Modifier, Barcode, dan Laci Kas

Kategori/tag yang memiliki konfigurasi modifier akan membuka pilihan tambahan saat menu dipilih. Contohnya ukuran, tingkat gula, suhu, atau topping; pilihan yang wajib ditentukan harus diisi sebelum item masuk ke keranjang. Modifier dapat menambah/mengurangi harga dan tercatat pada struk. Konfigurasi dikelola di **Pengaturan → Kasir → Tag & Modifier**.

> Pilihan seperti ukuran, gula, atau suhu hanya muncul jika admin telah membuat grup dan opsi modifier untuk tag tersebut; tidak otomatis tersedia untuk semua kategori minuman.

- Scanner barcode bertindak seperti keyboard: fokuskan kolom pencarian di halaman Kasir, lalu scan barcode yang sudah disimpan pada data menu.
- Jika laci kas terhubung ke port laci printer thermal, admin dapat menyalakan buka otomatis setelah pembayaran tunai berhasil atau memakai tombol **Buka Laci** di halaman Kasir. Pengaturan printer, pin, mode perintah, dan tes laci ada di **Pengaturan → Perangkat → Printer**. Pastikan jenis port, kabel, dan tegangan sesuai printer.

### Peringatan Stok Menipis

- **Badge Stok** pada kartu menu menunjukkan sisa stok. Menu yang habis tidak bisa diklik.
- **Panel peringatan stok** ada di halaman **Menu** dan merangkum menu yang habis atau menipis. Batasnya diatur di **Pengaturan → Kasir → Keranjang & Harga → Batas Stok Menipis**.

---

## 5. Open Bill (Pesanan Belum Dibayar)

**Open Bill** dipakai saat pesanan **belum dibayar**. Cocok untuk warung makan/cafe di mana pelanggan memesan dulu lalu bayar setelah selesai.

### Apa yang Bisa Kamu Lakukan?

- Melihat daftar semua bill yang masih terbuka.
- Melihat berapa lama bill sudah terbuka (contoh: **"12 mnt lalu"**).
- Melihat pratinjau item pada setiap bill.
- **Menambah pesanan** ke bill yang sudah ada.
- **Membayar** bill.
- **Menghapus** satu bill.
- **Menghapus semua** bill sekaligus (periksa dulu sebelum menekannya).

### Cara Membuat Open Bill

1. Di halaman Kasir, isi keranjang seperti biasa.
2. Alih-alih klik Bayar, klik **Simpan Open Bill**.
3. Bill tersimpan dan muncul di halaman **Open Bill** (judulnya **Tagihan Berjalan**).

Kalau nomor meja yang diisi sudah punya Open Bill, aplikasi menawarkan untuk menggabungkan pesanan ke bill meja itu.

### Cara Menambah Pesanan ke Open Bill

1. Di halaman **Open Bill**, klik **+ Pesanan** pada bill yang dimaksud.
2. Pilih menu tambahan.
3. Buka keranjang, lalu klik **Perbarui Open Bill**.

### Cara Membayar Open Bill

1. Di halaman **Open Bill**, klik **Bayar** pada bill yang dimaksud.
2. Pilih metode pembayaran, isi uang diterima (untuk tunai), lalu konfirmasi.
3. Transaksi pindah ke **Riwayat** dan struk bisa dicetak.

---

## 6. Riwayat Transaksi

Halaman **Riwayat** menampilkan semua transaksi yang sudah terjadi. Ini tempat untuk mengecek, mengoreksi, dan mengekspor.

### Filter dan Tampilan

- **Filter tanggal** (dari – sampai) dengan tombol **Reset**.
- **Filter Shift**: semua atau satu shift.
- **Hari / Shift**: kelompokkan daftar per hari atau per shift. Shift yang sedang berjalan ditandai **(Aktif)**.
- Daftar menampilkan 30 kelompok sekali tampil, sisanya dimuat lewat tombol berikutnya.
- **Unduh CSV**: simpan data ke file.
- Klik satu transaksi untuk melihat struknya.

### Void (Membatalkan Transaksi)

Kalau ada transaksi yang perlu dibatalkan (misalnya pelanggan minta batal), gunakan fitur **Void**.

1. Cari transaksi di Riwayat.
2. Klik tombol **Void**.
3. Pilih **alasan void**:

   | Alasan | Keterangan |
   | --- | --- |
   | Pembatalan pelanggan | Pelanggan membatalkan pesanan. |
   | Pengembalian | Uang dikembalikan ke pelanggan. |
   | Kesalahan input | Kasir salah memasukkan pesanan. |
   | Promo gratis | Transaksi digratiskan karena promo. |
   | Lainnya | Alasan lain. |

4. Konfirmasi. Transaksi akan ditandai sebagai **void** dan tercatat di laporan.

> Transaksi void **tetap tercatat** untuk audit, tetapi tidak dihitung sebagai penjualan.

Saat void, pilih juga **Disetujui oleh**. Catatan tambahan boleh dikosongkan.

### Ubah Kode

Admin dapat memakai **Ubah Kode** untuk mengubah transaksi biasa menjadi Kode & Kategori (atau sebaliknya). Angka penjualan asli disimpan, sehingga bisa dikembalikan persis.

### Hapus dan Tempat Sampah

Void, Ubah Kode, **Hapus**, dan **Hapus Semua** hanya tersedia untuk **admin**. Transaksi yang dihapus masuk ke **Pengaturan → Data → Tempat Sampah**, tempat ia bisa dipulihkan atau dihapus permanen. Isinya dibuang otomatis setelah 30 hari. Gunakan Void untuk pembatalan yang perlu tetap terlihat dalam audit.

---

## 7. Laporan

Halaman **Laporan** adalah tempat kamu melihat keadaan usaha: berapa penjualan, apa yang laku, dan berapa labanya.

### Memilih Shift

Di **Pilih Shift**, pilih satu shift atau **Semua Shift**.

### Ringkasan yang Ditampilkan

- **Total Pendapatan**, **Total Pengeluaran**, dan **Laba Bersih** di bagian atas. Klik Pendapatan atau Pengeluaran untuk melihat rinciannya.
- Penjualan setelah diskon, biaya service, pajak, total modal, transaksi gratis, dan HPP dari resep (bila aktif).
- **Total Pax** dan **Rata-rata Belanja / Pax**: muncul kalau kolom Pax aktif.
- **Ringkasan Petty Cash per Shift**: klik **Lihat Ringkasan**.
- **Penjualan per Tag**: menampilkan 5 item yang terakhir terjual; klik **Lihat Semua** untuk daftar lengkap.
- **Pendapatan per Metode Bayar**.
- **Buku Hutang**: piutang yang belum lunas (bila Cash Flow aktif).

### Petty Cash dan Pengeluaran

Klik **Catat Pengeluaran** untuk mencatat nominal, keterangan, dan kategori. Pengeluaran tidak boleh melebihi saldo. Saldo kas shift aktif terlihat lewat **Sisa Petty Cash Shift** (di menu **⋯**). Saat shift ditutup, sisanya diteruskan ke shift berikutnya.

### Laporan Tutup Hari

Laporan ini tersedia untuk satu shift atau gabungan **Semua Shift** (mengikuti filter tanggal), dan dicetak saat menutup shift. Bila **Ekspor Laporan PDF** aktif, tombol **Ekspor PDF** dan **Cetak Laporan** ada di menu **⋯**. PDF-nya berukuran A4.

Bagian penjualan disusun sesuai cara hitungnya: Total Sales, Service charge, Total sales + service, PB1, lalu Total Kotor. PB1 dihitung dari sales ditambah service charge, sama dengan yang ditagih ke pelanggan. Sebelum v1.6.4 PB1 hanya dihitung dari sales, jadi cetak ulang shift lama bisa berbeda dari kertas yang sudah dicetak.

Daftar pembayaran selalu menampilkan Tunai, walaupun Rp0. Di bawah Total Bayar ada jumlah transaksi (bill), rata-rata per bill (table), dan rata-rata per pax.

### Unduh CSV

Atur **Filter Tanggal CSV** dulu bila perlu (pilih **Semua Shift** agar semua shift dalam rentang itu ikut). Ada enam unduhan:

| Laporan | Isi |
| --- | --- |
| Petty Cash Report | Modal awal, pengeluaran, dan sisa per shift. |
| Sales Rate | Terlaris, paling sedikit terjual, dan belum terjual, dipisah per tag. |
| Sales Report (Per Item) | Qty, pendapatan, modal, laba, margin, service, dan pajak. |
| Laporan Stok | Stok awal, restok, akumulasi, qty keluar, dan stok tersedia untuk menu serta bahan baku. |
| Semua Transaksi Detail | Setiap transaksi, dipisah per hari. |
| Laporan Per Metode Bayar | Jumlah transaksi dan total per metode. |

Admin dapat melihat riwayat unduhan lewat **Log Penarikan**.

### Laporan Lanjutan (Harus Dinyalakan Dulu)

Setelah master switch **Fitur Tingkat Lanjut** dan fitur terkait dinyalakan, halaman Laporan menampilkan:

- **Analitik Penjualan** (Insight): jam ramai, rata-rata per order, metode pembayaran, dan menu terlaris.
- **Cash Flow (Arus Kas)**: pemasukan per sumber, pengeluaran per kategori, dan piutang.
- **Ekspor PDF / Cetak Laporan**: tersedia bila Ekspor Laporan PDF aktif.
- **Log Presensi**: catatan masuk/keluar shift dan ekspor PDF bila Presensi aktif dan sinkronisasi tersedia.

> **Info:** Bila **Batasi HPP & Laba** aktif, angka modal dan laba hanya terlihat oleh admin. Transaksi diskon 100% ditampilkan sebagai gratis: barang tetap terhitung sebagai barang keluar dan modalnya tetap diperhitungkan.

---

## 8. Menu (Kelola Menu & Kategori)

Halaman **Menu** dipakai untuk mengatur semua jualanmu: menambah, mengedit, dan menghapus menu serta kategori.

### Mengelola Kategori

1. Di halaman **Menu** (khusus admin), buka **Stok & kategori → Kelola Kategori**.
2. Tambah kategori, lalu atur label/tag untuk pengelompokan menu dan modifier.
3. Edit atau hapus kategori dari pengelola kategori. Periksa menu yang memakai kategori sebelum menghapus.

### Mengelola Menu

1. Di halaman **Menu**, klik **+ Tambah Menu** dan isi:
   - **Nama menu.**
   - **Harga jual.**
   - **Harga modal** (untuk hitung laba; hanya admin yang bisa lihat).
   - **Stok.**
   - **Barcode** (opsional, kalau pakai scanner).
   - **Kategori.**
   - **Satuan tambahan** (opsional), misalnya dus berisi 24 pcs.
   - **Tier harga** (opsional), harga berbeda untuk pembelian dalam jumlah tertentu.
3. Simpan. Menu langsung muncul di halaman Kasir.

### Stok Masuk dan Stok Opname

- **Stok Masuk** pada kartu menu mencatat barang datang untuk satu menu; **Stok & kategori → Stok Masuk Banyak** untuk beberapa menu sekaligus. Isikan jumlah tambahan, bukan stok akhir.
- **Opname** (di panel peringatan stok) mencocokkan stok sistem dengan hasil hitung fisik.
- Daftar restock dari panel peringatan stok dapat diekspor sebagai CSV.
- Menu ber-resep tidak ikut Stok Masuk maupun Opname. Tambah stoknya lewat **bahan baku**.
- Permintaan restock dari Web-App muncul sebagai inbox; admin memilih **Terima** atau **Tolak**. Stok hanya berubah setelah diterima.

### Impor Menu & HPP dari Excel

Kalau kamu punya banyak menu, kamu tidak perlu memasukkannya satu per satu. Gunakan **impor Excel**:

1. Siapkan file Excel dengan sheet yang sesuai: **Menu**, **BahanBaku**, dan **Resep**. Sheet **Restock** bersifat opsional.
2. Di halaman **Menu**, buka **Lainnya → Impor menu dari Excel** (atau panel impor di **Fitur Lanjutan**).
3. Unggah file Excel.
4. Periksa ringkasan rencana impor. Untuk data yang bentrok, pilih **Simpan lama** atau **Timpa**, lalu jalankan impor. Baris yang tidak bisa diproses ditampilkan terpisah.
5. Setelah selesai, **daftar menu akan otomatis diperbarui** (tidak perlu restart).

**Restock bahan baku massal**: sheet **`Restock`** memakai kolom `Bahan | qty | HargaSatuan | Catatan`. `qty` berarti **jumlah tambahan**, bukan stok akhir. Bahan harus sudah terdaftar dan setiap bahan hanya boleh muncul sekali dalam sheet; harga satuan dan catatan opsional. Tanpa Excel, gunakan **Restock Banyak** pada panel Bahan Baku. Stok menu massal memakai **Stok Masuk Banyak**.

> Stok menu yang sudah ada tidak pernah ditimpa. Bahan baku yang dipilih **Timpa** mendapat stok dan Stok Awal sama dengan kolom **Stok** di Excel, dan Total Restok dihitung ulang dari 0. Sel **Stok** yang kosong tidak mengubah stok, dan bahan yang tidak disebut tidak berubah. Kolom **Stok Minimum** juga dibaca.


---

## 9. Fitur Lanjutan (dan Cara Mengaktifkannya)

Banyak fitur DEN POS mati secara default agar tampilan tetap sederhana. Nyalakan dulu sebelum memakainya.

### Cara Mengaktifkan Fitur Lanjutan

1. Login sebagai **admin**.
2. Klik tombol **Pengaturan** di kanan atas.
3. Pilih **Tampilan & Fitur → Fitur Lanjutan**.
4. Nyalakan **sakelar utama** ("Nyalakan Fitur Tingkat Lanjut" / *master switch*).
5. Setelah menyala:
   - Muncul halaman **Fitur Lanjutan** di navigasi atas.
   - Panel pengelolaan bahan baku, supplier, resep/HPP, loyalty, dan impor Excel tersedia sesuai sakelar masing-masing.
6. Kamu juga bisa menyalakan/mematikan fitur satu per satu sesuai kebutuhan.

### Fitur-fitur Lanjutan & Kegunaannya

Fitur lanjutan dibagi menjadi beberapa kelompok:

#### Bahan Baku, Supplier, dan Resep (HPP)

- **Bahan Baku**: catat bahan mentah (misalnya gula, kopi, susu) beserta satuan, harga beli, dan stoknya.
  - Saat kamu menjual menu, stok bahan baku **otomatis berkurang** sesuai resep.
  - Ada **kolom pencarian**, daftar lengkap, dan **modal detail** untuk setiap bahan.
- **Supplier**: catat daftar pemasok beserta kontak dan catatan.
  - Daftar supplier dapat dicari.
- **Resep & HPP** (satu sakelar dengan Bahan Baku: **Resep & Bahan Baku**): tentukan bahan + jumlah untuk membuat 1 menu.
  - Aplikasi menghitung **HPP (modal)** dan **laba** secara otomatis.
  - Ada **panel Resep/HPP** dengan **bar pencarian**.
  - Ada indikator **"bisa dibuat berapa porsi"** berdasarkan stok bahan yang ada.
  - Mengubah resep juga **mengubah transaksi lama** (mulai v1.6.7). Contoh: kerupuk diubah dari 10 menjadi 0, maka semua penjualan lama menu itu dihitung tanpa kerupuk dan stok kerupuknya kembali.
  - Untuk mematikannya: login sebagai **admin**, buka **Laporan**, tekan **Ctrl+Shift+L**, lalu pilih **Ya**. Tekan lagi untuk menyalakannya.
- **Batasi HPP & Laba**: saat diaktifkan, modal dan laba hanya terlihat oleh admin.

#### Fitur Pelanggan Tambahan (Loyalty)

- **Loyalty Tier**: program pelanggan setia.
  - Buat tingkatan (misalnya Bronze, Silver, Gold).
  - Setiap tingkatan punya **ambang total belanja** dan **persentase diskon**.
  - Kamu bisa memilih **dasar perhitungan tier**:
    - **Per Transaksi**: berdasarkan nilai transaksi saat itu.
    - **Lifetime**: berdasarkan total belanja seumur hidup pelanggan.
  - Diskon tier otomatis diterapkan saat checkout.

#### Laporan Tambahan

- **Insight Penjualan**: analisis penjualan otomatis.
- **Ekspor Laporan PDF**: simpan atau cetak Laporan Tutup Hari.
- **Cash Flow**: pemasukan per sumber, pengeluaran per kategori, dan daftar piutang yang belum lunas.
- **Presensi**: pertukaran data presensi shift dengan Web-App. Admin mengatur akun/akses presensi di bagian Pengaturan Presensi pada tab Fitur Lanjutan; hasil sinkron dapat dilihat dan diekspor dari Laporan. Lokasi presensi dipilih dengan mengklik peta (saat offline, koordinat bisa diketik), dan jarak maksimum bisa diatur 1–1000 meter.

#### Impor Excel

- Impor menu, bahan baku, dan resep sekaligus dari file Excel.

### Piutang dan Penyelesaian Transaksi

- **Buku Hutang / Piutang**: melihat transaksi yang memiliki sisa pembayaran.
- **Tandai Lunas**: catat pembayaran piutang dari bagian Buku Hutang di Laporan. Piutang tersedia saat Cash Flow aktif.

---

## 10. Cloud Sync (Sync ke Awan / Web Sync)

**Cloud Sync** menghubungkan aplikasi kasir desktop ini dengan **server online (cloud)**. Tujuannya agar kamu bisa **memantau penjualan dari web** (HP atau komputer lain), walaupun kamu tidak sedang di depan komputer kasir.

> Fitur ini **opsional**. Tanpa Cloud Sync, aplikasi tetap berjalan normal secara lokal. Aktifkan hanya kalau kamu memang ingin memantau dari jarak jauh.

### Cara Kerjanya (Singkat)

- Aplikasi kasir menyimpan data secara lokal (di komputer).
- Setelah URL backend diisi dan perangkat dipasangkan ke cabang, aplikasi mengirim transaksi baru otomatis setiap 5 menit. Tombol **Kirim Sekarang** dapat dipakai untuk mengirim transaksi yang masih menunggu.
- KDS, presensi, dan pertukaran restock memakai koneksi perangkat/cloud yang sama, tetapi pengaturan serta hak aksesnya berbeda.
- Data kasir tetap disimpan lokal. Saat offline, pengiriman tertunda sampai koneksi kembali.

### Cara Mengaktifkan Cloud Sync

1. Login sebagai **admin**.
2. Buka **Pengaturan → Data → Sync Cloud**.
3. **Isi URL Backend.** Masukkan alamat Supabase Functions (bukan alamat Web-App) yang diberikan pihak teknis atau penjual. Klik **Simpan**.
4. **Lihat bagian "Perangkat Ini".** Di sana tampil nama perangkat, **Device ID** (dapat disalin), dan tanggal perangkat didaftarkan.
5. **Pairing Perangkat.**
   - Klik **Daftarkan & Minta Kode**.
   - Berikan kode pairing yang tampil kepada **admin cabang tujuan**. Admin harus memilih cabang aktif yang benar dan memasukkan kode pada Web-App untuk menghubungkan perangkat.
   - Pemilik aplikasi membuat cabang dan memberikan kode klaim kepada admin Web-App cabang. Admin mengklaim cabang satu kali, lalu memasangkan perangkat. Pairing tidak membuat cabang baru secara otomatis.
   - Satu perangkat desktop hanya terikat ke satu cabang. Untuk memindahkannya, cabut/revoke dari cabang lama terlebih dahulu, lalu pairing ulang ke cabang tujuan.
6. **Cek Status.** Di halaman Sync Cloud ada indikator status:

   | Tampilan Status | Artinya |
   | --- | --- |
   | **Terhubung** | Perangkat sudah terhubung dan siap mengirim data. |
   | **Belum terhubung** | Belum pairing atau belum diisi URL backend. |
   | **Gagal kirim** | Ada masalah saat mengirim (misalnya internet mati atau server bermasalah). |

7. **Auto-Sync.** Setelah terhubung, transaksi dikirim otomatis setiap 5 menit. Kamu juga bisa menekan **Kirim Sekarang** untuk mencoba mengirim transaksi tertunda.

### Pengelolaan Cabang dan Perangkat

Admin Web-App cabang yang berwenang dapat memasangkan, mencabut, atau mengaktifkan perangkat untuk cabangnya. Staff tidak dapat mengelola perangkat, dan admin satu cabang tidak dapat mengubah perangkat cabang lain. Web-App menampilkan data sesuai cabang aktif, bukan gabungan cabang. Riwayat pairing, pencabutan, aktivasi, klaim cabang, dan perubahan akses dicatat pada audit perangkat di Web-App.

### Menambah Karyawan ke Web-App

1. Karyawan mendaftar akun di Web-App dengan emailnya.
2. Admin membuka **Pengaturan → Pengguna** di POS, lalu bagian **Pengguna Web-App**.
3. Ketik email karyawan, pilih role, klik **Tambah**.

Akun yang aksesnya pernah dicabut aktif lagi bila ditambahkan ulang dengan cara yang sama.

### Kalau Perangkat Dicabut (Revoked)

Kalau admin web melakukan **revoke** (mencabut) perangkat, aplikasi akan menampilkan **peringatan** bahwa perangkat sudah tidak lagi terhubung. Untuk menghubungkan kembali:

1. Lakukan **Pairing Perangkat** ulang dari halaman Sync Cloud (minta kode baru).
2. Masukkan lagi kode pairing di web-app.

### KDS dan Pertukaran Restock

- **KDS:** buka **Pengaturan → Perangkat → KDS**, aktifkan KDS, buat station (misalnya Dapur/Bar), lalu pilih kategori yang dikirim ke tiap station. Pastikan Sync Cloud sudah terhubung. Tiket yang belum terkirim akan masuk antrean dan dicoba lagi saat jaringan tersedia; status antrean/error ditampilkan di aplikasi.
- **Permintaan restock dari Web-App:** POS menampilkan inbox permintaan. Admin memeriksa item dan jumlah, lalu memilih **Terima** atau **Tolak**. Stok baru berubah setelah diterima.

### Yang Bisa Dilihat di Web-App

Web-App menyediakan pemantauan data dan pengelolaan perangkat sesuai cabang yang sedang dipilih dan hak akses akun. Nama menu/halaman yang tersedia bergantung pada konfigurasi Web-App dan peran akun; minta alamat backend serta akses cabang dari pemilik/administrator.

### Catatan Penting untuk Cloud Sync

> Jangan membagikan kredensial perangkat (device secret) kepada siapa pun. Tombol **Tampilkan kredensial** hanya untuk keperluan teknis dan kredensial disembunyikan otomatis. Jangan regenerasi kredensial kecuali siap memasangkan perangkat ulang.

- Jika status menunjukkan gagal kirim, periksa URL backend, status pairing, dan koneksi internet. Transaksi tetap tersimpan lokal sambil menunggu koneksi.

### Mengganti URL Backend (mulai v1.6.7, untuk pihak teknis)

Mulai v1.6.7, alamat server sudah terisi dan kolom URL Backend tidak tampil lagi. Ganti alamatnya hanya bila kamu memakai server Supabase sendiri.

1. Login sebagai **admin**, lalu buka **Pengaturan → Data → Sync Cloud**.
2. Tekan **Ctrl+Shift+U**. Panel **URL Backend** muncul.
3. Isi alamat Supabase Functions yang diawali `https://`, lalu klik **Simpan** dan setujui konfirmasinya.
4. Pasangkan perangkat ulang dengan kode dari server yang baru.

Untuk kembali ke server semula, buka panel yang sama dan klik **Kembalikan ke Default**. Login admin di **Pengaturan Presensi** tetap memakai server default.

---

## 11. Pengaturan (Semua Tab Dijelaskan)

Halaman **Pengaturan** **hanya bisa dibuka oleh admin**. Isinya dibagi dalam 8 kategori:

1. **Warung**: nama, alamat, telepon, logo
2. **Pembayaran**: Metode Bayar, QRIS
3. **Kasir**: Struk, Keranjang & Harga, Tag & Modifier
4. **Perangkat**: Printer, KDS
5. **Pengguna**
6. **Data**: Backup, Sync Cloud, Tempat Sampah
7. **Tampilan & Fitur**: Ukuran Huruf, Fitur Lanjutan
8. **Pembaruan & Bantuan**: Pembaruan, Lisensi, Laporkan Bug

Berikut penjelasan satu per satu.

### 11.1 Warung

Identitas usaha kamu.

- **Nama Warung**: nama yang tampil di aplikasi dan struk.
- **Alamat**: alamat warung.
- **Telepon**: nomor telepon/WA.

> Logo warung bisa diganti lewat **Unggah logo** di kategori ini.

### 11.2 Metode Bayar

Mengatur cara pelanggan membayar.

- Tambah/edit/hapus **metode pembayaran** (misalnya Cash, QRIS, Transfer, E-Wallet).
- Urutkan metode bayar sesuai keinginan.

### 11.3 QRIS

Mengatur gambar QRIS.

- Upload **gambar QRIS** untuk setiap metode pembayaran yang menggunakan QRIS.
- Gambar ini akan tampil saat pelanggan memilih bayar QRIS.

### 11.4 Struk

Mengatur tampilan struk, dengan **Preview Resi** di layar.

- **Header & Footer Struk**: teks di bawah logo dan di bagian paling bawah.
- **Gaya Struk**: **Warung** atau **Resto**.
- **Fitur Pelanggan**: nyalakan/matikan pencatatan pelanggan.
- **Pax & Meja**: nyalakan kolom **Nomor meja** dan **Jumlah Pax** di kasir.
- **Field Resi**: tambah/hapus field khusus (teks atau angka); tiap field bisa ditandai wajib diisi.

### 11.5 Keranjang & Harga

Mengatur stok minimum dan perhitungan harga transaksi.

- **Batas Stok Menipis**: batas kapan sebuah menu dianggap menipis (nilai default: **5**). Kalau stok di bawah angka ini, akan muncul peringatan.
- **Pajak / Service**: aktifkan dan atur persentase pajak serta biaya layanan. Di keranjang, pembayaran, dan struk, Service tampil di atas Pajak karena pajak dihitung dari belanja setelah ditambah service.
- **Diskon**: buat diskon persentase atau nominal dengan cakupan semua item, kategori, atau item tertentu; dapat diberi syarat jumlah minimum dan diterapkan per kelompok jumlah.
- **Diskon Manual di Keranjang**: tampilkan kolom diskon manual (persen atau rupiah), bisa dibuat wajib. Bila diisi, ia menggantikan diskon otomatis pada transaksi itu.
- **Kode & Kategori**: nyalakan/matikan pilihan pesanan tanpa pembayaran.

### 11.6 Tag & Modifier

Atur grup pilihan untuk menu berdasarkan tag kategori. Setiap grup dapat diwajibkan atau opsional, mengizinkan satu atau beberapa pilihan, dan memiliki harga tambahan/pengurang. Pilihan dapat memiliki sub-opsi. Jika memakai resep bahan baku, modifier juga dapat mengatur efek bahan (tidak dipotong, ditambah, atau dikalikan). Pengaturan berlaku untuk semua kategori dengan tag yang sama.

### 11.7 Printer

Mengatur printer thermal untuk mencetak struk.

- **Pilih Printer**: pilih printer yang terhubung ke komputer.
- **Lebar Kertas (mm)**: atur lebar kertas printer, dari **30 sampai 210 mm** (nilai default: **80 mm**).
- **Ketebalan Cetak (desktop)**: 100% sampai 200% (nilai default: **150%**). Naikkan bila cetakan tipis atau buram, turunkan bila huruf menyatu. Printer yang memakai huruf bawaan (ESC/POS) hanya mengenal dua tingkat: 100% normal, di atasnya tebal. PDF tidak berubah.
- Cetak percobaan (dari struk transaksi) untuk memastikan printer bekerja.
- **Cash Drawer (desktop):** setelah memastikan printer benar-benar memiliki port laci RJ11/RJ12 dan laci terhubung, konfirmasi port, pilih pin 2/5 dan mode ESC/POS, lalu tes. Opsi otomatis membuka laci setelah pembayaran tunai berhasil. Aplikasi tidak dapat mendeteksi koneksi fisik laci.

### 11.8 KDS

Aktifkan pengiriman tiket pesanan ke layar dapur/bar melalui perangkat yang sudah dipasangkan di Sync Cloud. Tambahkan station, petakan kategori menu ke station, tentukan tujuan kategori tanpa station, lalu simpan. Tab ini menampilkan status koneksi, jumlah tiket antre, dan tombol **Coba lagi** saat ada antrean.

### 11.9 Pengguna

Mengatur akun yang bisa memakai aplikasi.

- **Ganti Password Saya**: ubah password akunmu sendiri.
- **Tambah Pengguna**: buat akun baru dengan **username**, **password**, **nama**, dan **role** (admin/kasir).
- **Hapus Pengguna**: hapus akun yang tidak diperlukan.
- **Manajemen Pengguna bersifat admin-only**: hanya admin yang bisa mengelola.
- **Ganti password pengguna lain**: admin bisa mengisinya langsung di daftar pengguna.
- **Pengguna Web-App**: tambah akun lewat email dan atur role-nya (lihat [Bab 10](#10-cloud-sync-sync-ke-awan--web-sync)).

### 11.10 Backup

Melindungi datamu dari kehilangan.

- **Backup Sekarang**: simpan salinan data ke satu file.
- **Melihat Pratinjau Backup**: cek isi backup sebelum restore.
- **Pulihkan dari File**: kembalikan data dari backup (aplikasi otomatis membuat **snapshot keamanan** dulu sebelum restore).
- **Backup Internal**: daftar backup di komputer ini (maksimal 20 terbaru).
- **Buka Folder Data**: membuka folder tempat data disimpan.
- **Backup Harian Otomatis**: aplikasi membuat backup harian, dengan **retensi maksimal 30 file** (yang paling lama otomatis dihapus).

> **Kebiasaan baik:** Buat backup sebelum melakukan perubahan besar (misalnya impor Excel atau restore).

### 11.11 Sync Cloud

Mengatur koneksi ke cloud (lihat [Bab 10](#10-cloud-sync-sync-ke-awan--web-sync)).

- **URL Backend**: alamat server cloud.
- **Perangkat Ini**: nama, Device ID, dan tanggal dibuat.
- **Pairing Perangkat**: minta kode untuk admin cabang memasangkan perangkat dari Web-App.
- **Status**: Terhubung / Belum terhubung / Gagal kirim.
- **Kirim Data**: jumlah transaksi tertunda serta tombol **Kirim Sekarang**; auto-sync transaksi berjalan setiap 5 menit setelah perangkat terhubung.
- **Lanjutan**: tampilkan atau regenerasi kredensial perangkat. Jangan bagikan kredensial; regenerasi mengharuskan pairing ulang.

### 11.12 Tempat Sampah

Daftar transaksi yang dihapus. Admin dapat memulihkan transaksi ke Riwayat atau menghapusnya permanen. Transaksi yang tersimpan di sini akan dibuang otomatis setelah 30 hari.

### 11.13 Ukuran Huruf

Mengubah ukuran huruf, tombol, dan jarak sekaligus: Paling kecil (70%), Lebih kecil, Kecil, Normal, Besar, sampai Sangat besar (130%). Langsung berlaku dan tersimpan di komputer ini. Hanya di aplikasi desktop.

### 11.14 Fitur Lanjutan

Ini sakelar utama untuk fitur-fitur bonus (lihat [Bab 9](#9-fitur-lanjutan-dan-cara-mengaktifkannya)).

- **Master Switch "Nyalakan Fitur Tingkat Lanjut"**: menyalakan/mematikan semua fitur lanjutan.
- **Sakelar per fitur**: Insight Penjualan, Ekspor Laporan PDF, Cash Flow Lanjutan, Presensi, Loyalty Tier, Resep & Bahan Baku, Database Supplier, dan Batasi HPP & Laba.
- **Saat bahan habis**: Peringatan atau Blokir.
- **Basis Loyalty Tier**: total transaksi saat ini atau total belanja pelanggan.
- Jika Presensi aktif, admin dapat mengatur pengguna serta hak akses presensi di bagian **Pengaturan Presensi** pada tab ini.

### 11.15 Pembaruan

Aplikasi mengunduh versi baru di latar belakang dan memasangnya saat ditutup. Ia tidak pernah restart sendiri.

- Melihat versi terpasang, status, dan progres unduhan.
- **Cek Pembaruan**: periksa sekarang.
- **Restart & Pasang Pembaruan**: pasang langsung. Tombol ini nonaktif selama keranjang berisi atau pembayaran berlangsung.
- **Ikut versi beta**: terima fitur baru lebih dulu, sebelum teruji penuh. Buat backup dulu. Bila dimatikan, versi beta tetap terpasang sampai versi stabil yang lebih baru terbit.

### 11.16 Lisensi

Menampilkan Hardware ID dan status lisensi perangkat. Lisensi Lifetime ditampilkan sebagai berlaku tanpa batas; lisensi berbatas waktu menampilkan jenis serta hitung mundur masa berlaku. Jika lisensi tidak aktif, tab ini menampilkan alasannya; aktivasi atau pemindahan perangkat tetap memerlukan token/ bantuan penjual.

### 11.17 Laporkan Bug

Tulis apa yang terjadi, lalu klik **Buka GitHub** untuk mengirim laporan (perlu akun GitHub dan internet). **Buka File Log** membuka folder `crash.log`; periksa isinya sebelum mengirimnya ke orang lain.

---

## 12. Tanya Jawab (FAQ) & Pemecahan Masalah

### Menemukan bug di aplikasi

Buka **Pengaturan → Pembaruan & Bantuan → Laporkan Bug**, tulis apa yang terjadi, lalu klik **Buka GitHub**. Browser membuka laporan yang sudah terisi; kirim dari sana dengan akun GitHub. Laporan bisa dibaca siapa saja, jadi jangan tulis data pelanggan atau password. Data transaksi tidak ikut terkirim.

### Lisensi tidak cocok setelah pindah perangkat

Lisensi terikat pada satu perangkat. **Hubungi penjual** untuk reset aktivasi, lalu masukkan token lisensi untuk perangkat baru. Token lisensi HMAC versi lama tidak berlaku pada versi 1.5.0 ke atas.

### Printer thermal gagal mencetak

1. Pastikan printer sudah **terhubung** dan menyala.
2. Cek **Pengaturan → Perangkat → Printer**, lalu pilih printer yang benar.
3. Sesuaikan **lebar kertas** dengan kertas printer (default 80 mm).
4. Coba cetak satu struk.

### Scanner barcode tidak mendeteksi

1. Pastikan scanner terhubung dan menyala.
2. Pastikan menu sudah punya **barcode** yang tersimpan.
3. Klik kolom pencarian dulu, baru scan.

### Bayar tidak bisa diklik

Periksa jenis shift (**TANPA TRANSAKSI** menolak pembayaran), field wajib, diskon manual wajib, Pax, dan stok yang tidak mencukupi.

### Transaksi latihan hilang setelah shift ditutup

Itu shift **PERBAIKAN–UJI COBA**: datanya memang dikembalikan seperti semula.

### Data tidak tampil / transaksi hilang

1. Cek file data dan backup.
2. Buka **Pengaturan → Data → Backup**, lakukan **restore** dari backup terakhir kalau perlu.

### Fitur lanjutan tidak muncul

Pastikan kamu sudah login sebagai **admin** dan sudah menyalakan **master switch** di **Pengaturan → Tampilan & Fitur → Fitur Lanjutan**. Coba keluar dan masuk lagi kalau masih belum muncul.

### Impor Excel gagal sebagian

- Pastikan nama sheet benar: **Menu**, **BahanBaku**, **Resep**.
- Untuk sheet **Restock**, pastikan kolom `Bahan`, `qty`, `HargaSatuan`, dan `Catatan` digunakan sesuai format; `qty` adalah tambahan stok dan bahan harus sudah terdaftar.
- Aplikasi akan memberi tahu baris mana yang ditolak. Perbaiki, lalu ulangi.

### Transaksi void tidak muncul/hilang dari laporan

Transaksi void **tetap tercatat** tapi tidak dihitung sebagai penjualan. Cek filter tanggal/shift di halaman Riwayat.

### Cloud Sync tidak terhubung

1. Pastikan **URL Backend** sudah diisi dan disimpan.
2. Pastikan perangkat dipasangkan oleh admin Web-App pada cabang aktif yang benar.
3. Cek koneksi internet dan status cabang; cabang nonaktif menghentikan koneksi perangkat.
4. Kalau perangkat pernah di-**revoke**, minta kode baru dan lakukan pairing ulang melalui admin cabang.

### Perangkat tidak bisa dipasangkan ke cabang lain

Satu perangkat hanya dapat terikat ke satu cabang pada satu waktu. Minta admin cabang lama mencabut perangkat terlebih dahulu, lalu pairing ulang ke cabang tujuan. Pastikan akun yang memasangkan memiliki peran admin pada cabang tujuan.

### Tiket KDS menunggu atau gagal terkirim

Pastikan Sync Cloud sudah terhubung dan KDS aktif, lalu periksa pemetaan kategori ke station. Saat perangkat offline, tiket masuk antrean; sambungkan kembali internet dan gunakan **Coba lagi** pada tab KDS bila perlu.

### Laci kas tidak terbuka

Pastikan printer thermal memiliki port laci RJ11/RJ12, kabel dan tegangan laci sesuai, lalu konfirmasi port dan tes pin/mode dari **Pengaturan → Perangkat → Printer**. Perintah berhasil dikirim tidak selalu berarti laci fisik terbuka; periksa koneksi dan spesifikasi perangkat.

### Lupa password admin

Hubungi penjual/pihak teknis untuk bantuan pemulihan akun.

---

## 13. Hotkey (Tombol Pintas)

Supaya lebih cepat, gunakan tombol pintas berikut saat aplikasi aktif:

| Tombol | Fungsi |
| --- | --- |
| **K** | Buka halaman **Kasir** |
| **O** | Buka halaman **Open Bill** |
| **R** | Buka halaman **Riwayat** |
| **L** | Buka halaman **Laporan** |
| **M** | Buka halaman **Menu** (admin) |
| **F** | Buka halaman **Fitur Lanjutan** (hanya kalau sudah diaktifkan) |
| **P** | Buka/tutup **Keranjang** |
| **Esc** | Tutup Keranjang (juga menutup jendela dialog yang belum diubah) |
| **/** | Langsung ke kolom pencarian Kasir |


---

## Penutup

Panduan ini ditulis untuk DEN POS versi **1.6.6**. Kalau ada tampilan yang berbeda, cek versi aplikasi di **Pengaturan → Pembaruan & Bantuan → Pembaruan**.

### Saran Penggunaan Sehari-hari

1. **Selalu mulai dengan login** agar shift tercatat.
2. **Tutup shift** di akhir kerja supaya laporan rapi; periksa Open Bill dan saldo Petty Cash terlebih dahulu.
3. **Buat backup** setiap hari atau sebelum perubahan besar.
4. **Ganti password default** sesegera mungkin.
5. Kalau stok menipis, **tambah stok** lewat halaman Menu atau impor Excel.
