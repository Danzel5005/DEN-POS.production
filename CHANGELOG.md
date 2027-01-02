# Changelog

All notable changes to this project are documented in this file.

## v1.6.7-beta.3 — Resep Baru Berlaku untuk Transaksi Lama

- **Mengubah resep kini ikut mengubah transaksi lama.** Bila kerupuk di sebuah menu diubah
  dari 10 menjadi 0, semua penjualan menu itu dihitung memakai 0 kerupuk. Qty Keluar di
  Laporan Stok, tombol LBB, dan stok bahan baku di aplikasi ikut berubah. Ini menggantikan
  penguncian pemakaian bahan di v1.6.7-beta.1.
- **Resep yang sudah diubah sebelum versi ini ikut dihitung** saat aplikasi pertama dibuka,
  jadi stok bahan baku bisa langsung bergeser. Transaksi sebelum stok disetel ulang (edit
  stok atau **Timpa** dari Excel) juga ikut menggeser stok.
- **Penjualan yang dulu tidak memakai bahan tetap nol**, yaitu menu yang saat itu belum punya
  resep atau terjual saat **Resep & Bahan Baku** mati.
- **Saklar tersembunyi Ctrl+Shift+L** di halaman Laporan, khusus admin. Bila dimatikan,
  pemakaian dan stok kembali ke resep saat transaksi dibayar.
- **Impor Excel menyimpan resep sebelum stok**, sehingga stok hasil **Timpa** tetap sama
  dengan angka di Excel.

---

## v1.6.7-beta.2 — Monitoring, Status Pairing, dan Lokasi Perangkat

- **Sync Cloud tidak lagi meminta URL.** Alamat server sudah terisi. Tekan **Gunakan
  Monitoring**, jawab **Ya**, lalu masukkan kode yang tampil di Web-App. Perangkat yang sudah
  terhubung tetap terhubung.
- **Satu saklar untuk semua koneksi cloud.** **Hentikan Monitoring** mematikan pengiriman
  transaksi, stok, KDS, dan presensi sekaligus. Transaksi tetap tersimpan di komputer dan
  dikirim saat Monitoring dinyalakan lagi.
- **Status pairing mengikuti server.** Perangkat yang dicabut atau cabangnya dinonaktifkan
  tidak lagi tampil Terhubung, perangkat yang baru dipasangkan langsung Terhubung, dan kode
  pairing tidak hilang saat Pengaturan ditutup. Gagal kirim kini tampil di baris terpisah.
- **Shift tetap bisa ditutup** saat Monitoring mati atau perangkat dicabut, dengan peringatan
  bahwa presensinya belum ditutup di server.
- **Gunakan lokasi perangkat ini** di Pengaturan Presensi mengisi titik dari lokasi Windows.
  Geser penanda di peta bila akurasinya kurang tepat.
- **Buka shift memakai titik presensi yang tersimpan.** Lokasi yang dibuat sebelum versi ini
  perlu dibuka lewat **Edit** dan disimpan sekali di komputer kasir.
- **Bahan Baku hilang di semua tampilan saat Resep & Bahan Baku dimatikan**, termasuk di Tag &
  Modifier, Impor Excel, dan permintaan restock. Datanya tetap tersimpan dan kembali saat
  fitur dinyalakan.

---

## v1.6.7-beta.1 — Lihat Bahan Baku dan Laporan Stok

- **Tombol LBB (Lihat Bahan Baku) di Riwayat**, di samping Ubah Kode dan Void, menampilkan
  bahan baku dan jumlah yang dipakai satu transaksi. Hanya untuk admin, dan hanya bila
  **Resep & Bahan Baku** menyala.
- **Pemakaian bahan setiap transaksi kini dikunci.** Transaksi baru menyimpannya saat
  dibayar. Transaksi lama dikunci sekali dari resep yang berlaku saat versi ini pertama
  dibuka, dan ditandai sebagai perkiraan di LBB. Sesudah itu, mengubah resep atau mengimpor
  Excel tidak mengubah pengeluaran transaksi yang sudah ada.
- **Laporan Stok selalu dihitung dari awal sampai sekarang**, tidak lagi mengikuti filter
  shift dan tanggal. Sebelumnya Stok Tersedia salah bila filter dipakai.
- **Stok Tersedia bahan baku selalu sama dengan stok di aplikasi.**
- **Bahan lama yang stoknya 0 tetapi sudah terpakai menjadi minus sebesar pemakaiannya**,
  sekali saat aplikasi pertama dibuka. Sebelumnya Laporan Stok menampilkan Stok Awal yang
  tidak pernah diisi. Restok berikutnya menutup minus itu lebih dulu; bila stok fisiknya
  berbeda, ubah stok bahan ke angka sebenarnya.
- **Impor Excel menerima stok 0.** Sheet `BahanBaku` dengan **Timpa** menyetel stok menjadi
  0, dan baris `qty` 0 di sheet `Restock` tidak lagi dianggap salah. Sel kosong tetap tidak
  mengubah stok.

---

## v1.6.6 — Cetakan Lebih Tajam dan Versi Beta

- **Hasil cetak lebih tebal dan jelas**, terutama Laporan Tutup Hari. Teks kini hitam
  pekat, bukan abu-abu tua yang menjadi titik-titik di printer thermal.
- **Ketebalan Cetak** di **Pengaturan → Perangkat → Printer**: 100% sampai 200%, dengan
  default 150%. Naikkan bila cetakan tipis, turunkan bila huruf menyatu. Printer yang
  memakai huruf bawaan (ESC/POS) hanya mengenal dua tingkat: 100% normal, di atasnya
  tebal. PDF tidak berubah.
- **Ikut versi beta** di **Pengaturan → Pembaruan & Bantuan → Pembaruan**, untuk mencoba
  fitur baru lebih dulu. Mati sampai dinyalakan. Bila dimatikan lagi, versi beta tetap
  terpasang sampai versi stabil yang lebih baru terbit.
- **Baris "Selisih vs total kotor" dihapus** dari Laporan Tutup Hari.

---

## v1.6.5 — Urutan Service dan Pajak

- **Service kini tampil di atas Pajak** di keranjang, pembayaran, detail bill, dan
  struk: Subtotal, Diskon (bila ada), Service, Pajak, lalu Total. Hanya urutan
  tampilan yang berubah; cara hitung dan totalnya tetap sama.

---

## v1.6.4 — Perbaikan PB1 di Laporan Tutup Hari

- **PB1 di Laporan Tutup Hari kini dihitung dari sales + service charge**, sama
  dengan yang ditagih ke pelanggan. Sebelumnya hanya dihitung dari sales, sehingga
  PB1 dan Total Kotor terlalu rendah bila service charge aktif. Tagihan dan struk
  tidak berubah. Cetak ulang shift lama memakai hitungan yang benar, jadi angkanya
  bisa berbeda dari kertas yang sudah dicetak.
- **Urutannya mengikuti cara hitungnya:** Total Sales, Service charge, Total sales +
  service, PB1, lalu Total Kotor. Baris "Selisih vs total kotor" hanya tampil bila
  ada selisih.
- **Tunai selalu tampil** di daftar pembayaran, walaupun Rp0.
- **Jumlah transaksi (bill), rata-rata per bill (table), dan rata-rata per pax**
  dicetak di bawah Total Bayar.

---

## v1.6.3 — PDF Laporan Tutup Hari terbaca normal

- **PDF Laporan Tutup Hari kini berukuran A4** dengan isi di tengah halaman dan
  huruf ukuran biasa. Sebelumnya ukuran halamannya sangat besar, sehingga isinya
  tampak kecil di pojok kiri atas dan harus diperbesar berkali-kali. Berlaku
  untuk tombol PDF di Laporan dan untuk cetak ke printer PDF. Cetak ke printer
  struk tidak berubah.

---

## v1.6.2 — Timpa bahan baku ikut menyetel Stok Awal

- **Timpa dari Excel kini juga menyetel Stok Awal di Laporan Stok.** Stok Awal
  dan Stok Tersedia sama dengan kolom Stok di Excel, dan Total Restok dihitung
  ulang dari 0. Qty Terjual, Qty Gratis, dan Total Qty Keluar tidak berubah.
  Bahan yang sudah ditimpa di v1.6.1 perlu diimpor sekali lagi.
- Karena penjualan sebelum impor tetap tampil di Total Qty Keluar, Stok Tersedia
  bahan yang ditimpa diambil langsung dari stok aplikasi, bukan dari Total
  Akumulasi Stok dikurangi Total Qty Keluar.

---

## v1.6.1 — Perbaikan impor bahan baku dari Excel

- **Timpa kini benar-benar menimpa stok bahan baku.** Stok bahan menjadi sama
  dengan kolom Stok di Excel. Sebelumnya angka itu dianggap stok awal, lalu
  restock dan pemakaian lama dihitung lagi di atasnya, sehingga mengimpor ulang
  file yang sama tidak mengubah apa pun. Di Laporan Stok, selisihnya masuk ke
  Total Restok, sama seperti mengubah stok lewat form.
- **Kolom `Stok Minimum` dikenali.** Sebelumnya hanya `MinStok` yang terbaca dan
  batas minimum bahan yang ditimpa menjadi 0. Bila kolom itu tidak ada atau
  selnya kosong, batas minimum lama dipertahankan. Bahan yang batasnya telanjur
  0 pulih dengan mengimpor ulang file yang memuat kolom tersebut.
- **Cetak lewat driver Windows memakai DPI tertinggi printer** (maksimal 1200),
  bukan lagi DPI default driver. Printer yang default-nya sudah tertinggi,
  misalnya thermal 203 DPI, tidak berubah.

---

## v1.6.0 — Tampilan baru Kasir, Pengaturan, dan Laporan

- **Pengaturan dibagi menjadi 8 kategori berikon.** Menu yang sejenis kini
  berkumpul dalam satu kategori. Contoh: Backup, Sync Cloud, dan Tempat Sampah
  ada di **Data**.
- **Keranjang meluncur dari kanan** di semua ukuran layar dan tidak lagi
  mempersempit daftar menu. Tutup keranjang untuk memilih menu lagi. Pindai
  barcode tetap bisa saat keranjang terbuka.
- **Laporan lebih ringkas.** Penjualan per Tag menampilkan 5 item yang terakhir
  terjual, dengan tombol **Lihat Semua**. Ringkasan Petty Cash dibuka lewat
  **Lihat Ringkasan**.
- **Ukuran huruf dan tampilan bisa diatur** dari 70% sampai 130% di Pengaturan →
  Tampilan & Fitur → Ukuran Huruf.
- **Tombol, teks, dan kontras lebih mudah dibaca dan ditekan**, termasuk tata
  letak ponsel. Dropdown dan pemilih tanggal memakai tampilan baru.
- **Jendela dialog bisa ditutup dengan Escape** selama belum ada isian yang
  diubah.
- **Total Riwayat tidak lagi menghitung transaksi VOID.**
- **Hotkey `P` tidak lagi mengisi kotak pencarian**, sehingga daftar menu tidak
  ikut tersaring.

---

## v1.5.8 — Peta lokasi presensi dan Kebijakan Privasi

- **Lokasi presensi dipilih lewat peta.** Admin mengklik peta atau menggeser
  penandanya di Pengaturan Presensi, tanpa mengetik latitude dan longitude.
  Lokasi yang sudah tersimpan tampil di peta saat diedit. Saat offline,
  koordinat tetap bisa diketik.
- **Lokasi presensi dengan koordinat kosong kini ditolak.** Sebelumnya
  tersimpan di titik 0,0.
- **Kebijakan Privasi harus disetujui** saat memasang atau memperbarui DEN POS.
  Bila ditolak, pemasangan atau pembaruan dibatalkan dan versi lama tetap
  dipakai.
- **Pembaruan otomatis menampilkan jendela progres**, sehingga layar tidak lagi
  kosong selama pemasangan.
- **Pesan "DEN POS berhasil diperbarui"** muncul sekali setelah versi berganti,
  mulai pembaruan sesudah v1.5.8.

---

## v1.5.7 — Perbaikan omzet Web-App dan log crash

- **Void, ubah Kode & Kategori, dan pelunasan setelah transaksi tersinkron kini
  sampai ke Web-App**, termasuk void lama yang belum terkirim.
- **Penjualan bernomor sama dari dua perangkat tidak lagi hilang** dari Web-App.
- **Transaksi yang dihapus tidak lagi dihitung sebagai omzet** di Web-App.
  "Hapus Semua" tidak mengubah omzet Web-App.
- **Crash dan error dicatat ke file di komputer kasir.** Buka lewat Pengaturan →
  Laporkan Bug → Buka File Log. Data rahasia disensor dan ukuran file dibatasi.
- **Belanja per pax di Laporan** dibulatkan ke rupiah penuh.

---

## v1.5.6 — Perbaikan Sync Cloud dan Presensi

- **Pengaturan Presensi berfungsi di aplikasi yang terpasang.** Sebelumnya
  installer tidak membawa alamat server dan koneksinya diblokir, sehingga admin
  tidak bisa menambah lokasi atau menyetujui perangkat karyawan.
- **Presensi karyawan dari Web-App bisa dikirim**, dan hasilnya tampil di Log
  Presensi pada halaman Laporan.
- **URL Backend yang salah tidak lagi memutus pairing.** Bila yang diisi alamat
  Web-App, aplikasi menampilkan pesan kesalahan.
- Tombol **Minta Kode Pairing Tambahan** dihapus. Kode pairing kini hanya
  menghubungkan perangkat ke cabang, bukan menambah pengguna Web-App.
- **Admin menambah akun Web-App lewat email** di Pengaturan → Pengguna →
  Pengguna Web-App. Karyawan mendaftar dulu di Web-App, lalu admin mengetik
  emailnya dan memilih role. Akun yang aksesnya dicabut aktif lagi bila
  ditambahkan ulang. Server perlu migrasi `0013_pos_add_member.sql` dan deploy
  ulang fungsi `attendance-exchange`.
- **Tab baru Pengaturan → Laporkan Bug** membuka issue GitHub yang sudah terisi.
  Data transaksi tidak ikut terkirim.

---

## v1.5.5 — Pembaruan aplikasi otomatis

- **Aplikasi memperbarui diri dari GitHub Releases.** Versi baru diunduh di latar
  belakang dan dipasang saat aplikasi ditutup. Aplikasi tidak pernah restart
  sendiri.
- **Tab baru Pengaturan → Pembaruan Aplikasi** menampilkan versi, status, progres
  unduhan, tombol **Cek Pembaruan**, dan tombol **Restart & Pasang Pembaruan**.
- Strip kecil di bawah header muncul saat pembaruan siap dipasang. Tombol pasang
  nonaktif selama keranjang berisi atau pembayaran berlangsung.
- **Versi ini perlu dipasang manual sekali**, karena versi 1.5.4 ke bawah belum
  memiliki pembaruan otomatis.
- Rilis dibuat otomatis oleh GitHub Actions saat tag `v*` di-push. Panduan ada di
  `UPDATER.md`.

---

## v1.5.4 — Stok menu otomatis dari resep, catatan item, dan perapian shift & laporan

### Stok Menu Otomatis dari Resep

- **Menu yang punya resep menghitung stoknya sendiri dari bahan baku.** Stok =
  jumlah porsi yang masih bisa dibuat dari bahan yang paling sedikit. Berlaku
  hanya jika fitur **Resep & Bahan Baku** menyala. Menu tanpa resep tetap
  memakai stok manual.
- **Bahan yang dipakai bersama langsung ikut berkurang.** Begitu satu menu masuk
  keranjang, stok menu lain yang memakai bahan yang sama ikut turun. Efek resep
  dari modifier ikut dihitung.
- **Pilihan "Saat bahan habis"** di Settings → Fitur Lanjutan:
  - `Peringatan` (default): menu tetap bisa dijual. Nama bahan yang habis tampil
    di kartu menu, dan form catatan terbuka otomatis saat menu diklik.
  - `Blokir`: menu tidak bisa dipesan sampai bahannya diisi lagi. Nama bahan yang
    habis tetap tampil.
- **Bahan yang dicentang "tidak dipakai" tidak dihitung sama sekali**, baik di
  stok maupun HPP. Harga jual tetap.
- **Stok bahan boleh minus.** Bahan yang habis tetapi tidak dicentang tetap
  dihitung terpakai; restock berikutnya menutup kekurangannya.

### Catatan per Item

- Setiap baris keranjang punya **+ Catatan**, misalnya `(tanpa telur)`, yang
  tampil di bawah nama item. Untuk menu ber-resep, catatan terisi otomatis dari
  bahan yang dicentang dan masih bisa diubah.
- Catatan tampil di keranjang, pembayaran, resi, Open Bill, Riwayat, dan layar
  dapur (KDS).
- Porsi biasa dan porsi dengan catatan menjadi dua baris terpisah.

### Shift

- **Jenis shift bisa dipilih saat login**, dan admin bisa menggantinya antara
  `NORMAL` dan `TANPA TRANSAKSI` dari header selama shift berjalan.
- **`PERBAIKAN–UJI COBA` tidak mengubah data penjualan.** Transaksi, stok, open
  bill, dan Petty Cash kembali seperti sebelum shift dimulai saat shift ditutup.
  Perubahan menu, harga, dan pengaturan tetap tersimpan. Sync Cloud berhenti
  sementara selama shift ini.
- **`TANPA TRANSAKSI`** menolak pembayaran selama shift berjalan.

### Kode & Kategori

- Kode & Kategori (`OWN`, `KRY`, `TST`, `KMP`, `PRM`, `LNY`) dipilih langsung di
  keranjang untuk pesanan tanpa pembayaran.
- Admin dapat mengubah Kode & Kategori transaksi dari Riwayat, dua arah. Angka
  penjualan asli disimpan, sehingga bisa dikembalikan persis. Perubahan tercatat
  di log aktivitas.
- Fitur ini dapat dimatikan di Settings → Tampilan Keranjang.

### Pengaturan dan Resi

- Tab `Resi` dan `Harga` digabung menjadi **Tampilan Keranjang**, lengkap dengan
  **Preview Resi**.
- **Gaya Resi** dapat dipilih: `Warung` atau `Resto`. Header dan footer kustom
  ikut tercetak di printer thermal.
- Gambar QRIS menyesuaikan ukuran otomatis tanpa terpotong.

### Laporan dan Riwayat

- **Laporan Tutup Hari** menampilkan semua tag kategori, termasuk tag baru dan
  yang nilainya 0. Header laporan kini tepat di tengah. Bagian Non-Sales kini
  menjelaskan dua angkanya: harga menu | modal bahan.
- **Laporan "Semua Shift"** menggabungkan beberapa shift menjadi satu laporan
  dengan format yang sama, mengikuti filter tanggal.
- **Filter tanggal** berlaku untuk semua ekspor CSV di halaman Laporan.
- **Laporan Stok** memuat Stok Awal, Total Restok, dan Total Akumulasi Stok. Untuk
  menu ber-resep, Stok Tersedia memakai angka otomatis, sedangkan Stok Awal dan
  Total Restok berisi `-` karena dicatat di bahan bakunya.
- Riwayat menampilkan 30 grup hari/shift per tampilan, dan totalnya dihitung dari
  seluruh transaksi sesuai filter.

### Perbaikan

- **POS bisa dibuka lagi setelah ditutup.** Sebelumnya proses lama dapat tertinggal
  di Task Manager dan menahan aplikasi. Sekarang aplikasi benar-benar keluar
  (paling lama 3 detik), dan membuka ikon lagi memunculkan jendela kasir.
- Pilihan jenis shift tidak lagi kembali ke `NORMAL` saat login.
- Teks badge stok tidak lagi patah menjadi dua baris.

### Perubahan Perilaku yang Disengaja

- **Resep dan Bahan Baku menjadi satu fitur** dengan satu saklar. Jika salah satu
  sudah menyala di versi lama, keduanya menyala setelah update.
- **Angka stok menu ber-resep dapat berubah setelah update**, karena stok manualnya
  tidak dipakai lagi. Angka manual tetap disimpan dan dipakai kembali jika fitur
  dimatikan.
- Stok manual menu ber-resep terkunci di form Edit Menu, dan menu tersebut tidak
  muncul di Stok Masuk maupun Opname. Restock dilakukan pada bahan bakunya.

### Batasan

- Web-app menampilkan stok bahan yang minus sebagai 0.
- Transaksi yang Kode & Kategori-nya diubah setelah tersinkron tidak dikirim ulang
  ke cloud.
- Struk Bluetooth Android belum mengikuti Gaya Resi dan belum menampilkan catatan
  item.

## v1.5.3 — Store sebagai cabang, akses perangkat lewat admin cabang, Restock UI dipermudah

## Belum dirilis — Restock massal aman saat transaksi berjalan

### Fitur Restock Baru

- **Sheet `Restock` di impor Excel.** Kolom `Bahan | qty | HargaSatuan | Catatan`.
  `qty` di sheet ini berarti **tambahan** (delta), bukan stok akhir. Bahan harus
  sudah ada; satu bahan hanya boleh muncul sekali per file. Harga satuan
  opsional untuk memperbarui harga beli terakhir.
- **Restock Banyak** di panel Bahan Baku (Fitur Lanjutan): isi qty tambahan
  untuk banyak bahan lalu simpan sekali.
- **Stok Masuk Banyak** di halaman Kelola Menu: catat kedatangan stok banyak
  menu sekaligus, dengan modal baru opsional per baris.
- IPC baru `bahan-stock-batch` dan `stock-in-batch`; keduanya menerapkan delta
  per baris di dalam satu transaksi SQLite.

### Perbaikan

- **Impor Excel tidak lagi menimpa stok seluruh daftar bahan.** Sebelumnya
  jalur impor mengirim daftar lengkap dengan `overwriteStock`, sehingga stok
  bahan yang tidak disebut di file ikut kembali ke nilai lama dan penjualan
  yang terjadi selama impor bisa hilang. Sekarang hanya baris yang diminta
  yang berubah: sheet `Restock` menambah delta, dan sheet `BahanBaku` hanya
  menyetel stok barang yang sel Stok-nya benar-benar diisi.
- Sel `Stok` kosong pada sheet `BahanBaku` tidak lagi dianggap 0 saat memilih
  Timpa, sehingga tidak mengosongkan stok bahan existing.


### Fitur Cabang

- **`stores` kini diperlakukan sebagai cabang.** Satu desktop tetap terikat satu
  cabang (`devices.store_id`), sementara `store_users` menjadi daftar akses web
  user ke cabang. Web app punya pemilih cabang di topbar; seluruh halaman
  (Presensi, Isi Stok, Laporan, Riwayat, Data Tersinkron, Perangkat, Dapur)
  mengikuti cabang aktif dan tidak lagi mencampur data beberapa cabang.
- **Pairing perangkat wajib lewat admin cabang.** `pair_device(p_code,
  p_store_id)` hanya berhasil bila pemanggil adalah `web_role = 'admin'` pada
  cabang tujuan, cabang berstatus aktif, dan desktop belum terikat cabang lain.
  Pairing **tidak lagi membuat cabang baru** bernama "Toko Baru"; cabang dibuat
  oleh pemilik aplikasi lalu diklaim sekali lewat RPC `claim_store(kode)`.
- **RPC baru untuk akses cabang:** `grant_store_access`, `revoke_store_access`,
  `list_my_stores`, `list_store_devices`, `claim_store`. Cabang tidak bisa
  kehilangan admin terakhirnya, dan admin tidak dapat mencabut aksesnya sendiri.
- **Audit akses perangkat.** Tabel `device_events` mencatat pairing, revoke,
  activate, klaim cabang, serta perubahan membership (siapa, cabang mana,
  kapan). Riwayat ini tampil di halaman Perangkat untuk admin cabang.
- **Halaman Perangkat sadar cabang:** daftar perangkat, tombol pairing, dan
  tombol Cabut/Aktifkan hanya untuk cabang aktif dan hanya untuk admin cabang.

### Perbaikan Keamanan

- **Pendaftaran ulang perangkat tidak bisa lagi menimpa kredensial.** Perangkat
  yang sudah terdaftar diverifikasi terhadap `credential_hash` di database, bukan
  terhadap `secretProof` kiriman body, sehingga pihak lain tidak dapat mengambil
  alih perangkat aktif (`DEVICE_CREDENTIAL_MISMATCH`).
- **Kode pairing sekali pakai lebih ketat:** kode lama yang belum dipakai
  dibatalkan setiap kali perangkat meminta kode baru.
- **CORS tidak lagi wildcard.** `Access-Control-Allow-Origin` hanya diberikan
  untuk origin di secret `ALLOWED_ORIGINS` (default: localhost untuk dev).
- **Rate limit per perangkat** pada `devices-register`, `devices-status`,
  `devices-heartbeat`, `sync-upload`, `stock-exchange`, dan endpoint KDS.
- **Cabang nonaktif menghentikan perangkat**, bukan hanya menyembunyikan UI
  (`STORE_INACTIVE`).
- **Staff tidak dapat memasangkan, mencabut, atau mengaktifkan perangkat**, dan
  admin cabang A tidak dapat menyentuh perangkat cabang B.
- Tabel `devices` kini hanya bisa dibaca web app; semua perubahan lewat RPC.
- Pesan error Edge Function tidak lagi memuat detail internal database.

### Perubahan Perilaku yang Disengaja

- RPC `pair_device(text)` dihapus dan diganti `pair_device(text, uuid)`; web app
  versi lama harus memuat ulang. Perpindahan desktop antar cabang kini ditolak
  (`DEVICE_ALREADY_PAIRED`) sampai perangkat dicabut lebih dulu.
- Hak isi stok mengikuti `web_role` cabang (`purchasing`/`admin`), bukan kolom
  `permission` historis.
- Logout dan pergantian sesi menghapus pilihan cabang dari cache browser.

## v1.5.2 — Nilai rupiah Laporan Stok, modal dari HPP resep, dan perapian Open Bill

### Fitur Baru dan Penyempurnaan

- **Laporan Stok menambah tiga kolom nilai.** Bagian menu kini memuat
  `Harga Terjual`, `Harga Gratis`, dan `Harga Total` (qty × modal), bagian bahan
  baku memuat kolom yang sama dengan qty × harga satuan (rupiah dibulatkan
  karena qty bahan bisa pecahan). Qty yang dipakai persis sama dengan kolom
  `Qty Terjual` / `Qty Gratis` / `Total Qty Keluar`.
- **Modal efektif item menu = HPP resep** bila Fitur Tingkat Lanjut
  "Resep & HPP Otomatis" aktif dan resepnya valid (punya minimal satu baris
  bahan dengan qty > 0 dan semua bahannya masih ada). Perhitungannya lewat satu
  resolver murni `modalInfo` / `effectiveModal` di
  `src/utilities/resepHpp.js`, termasuk recipeEffects modifier. Fitur dimatikan
  atau resep tidak lengkap → modal manual kembali otomatis; `modal` di data
  menu/tabel `products` tidak pernah ditimpa.
- **Transaksi baru menyimpan modal efektif** (HPP resep) di tiap baris item saat
  checkout, sehingga laba per transaksi akurat. Transaksi lama tidak dimigrasi
  dan open bill tetap memakai modal katalog.
- **UI Kelola & editor menu menampilkan modal otomatis.** Baris menu menulis
  `Modal: Rp X (HPP otomatis)` (plus peringatan "Resep tidak lengkap, memakai
  modal manual" bila ada bahan hilang), dan field "Harga Modal" di form menu
  menjadi read-only dengan hint "Diambil otomatis dari HPP resep" — nilai manual
  tetap tersimpan.
- **CSV "Semua Transaksi Detail" memuat field resi tambahan.** Field
  `settings.receiptAdditionals` berkategori `receipt` dan tidak disembunyikan
  kini menjadi kolom sendiri sebelum `Waktu Unduh`, baik di baris item maupun di
  blok `RINCIAN PER TRANSAKSI`. Tanpa field resi, CSV tetap identik dengan
  sebelumnya. Nilai teks bebas (koma, kutip, newline, formula `=+-@`) di-escape
  dengan `csvCell`. Helper baru: `receiptExtraFields` dan `trxHeaderWith`.
- **BillDetailModal mengikuti gaya PayModal:** dialog tengah dengan bagian
  header / body scroll / footer, ringkasan order bergaya kotak LT, kotak info
  pelanggan + field resi bergaya infoLight, dan tombol "Bayar" oranye. `zIndex`
  tetap 400 dan semua aksi (Bayar, Tambah Pesanan, Hapus, Esc, klik luar) tidak
  berubah.
- **Halaman Open Bill disamakan dengan halaman lain:** toolbar `page-toolbar`
  bergaya ViewKelola, kartu tagihan bergaya kartu Riwayat (border, radius,
  hover), tombol "Hapus Semua" memakai gaya danger yang konsisten.

### Perbaikan Bug

- **Tag meja pada kartu Open Bill akhirnya menyala.** Strip status dan border
  meja sebelumnya hanya membaca `bill.tableNum`, padahal bill baru menyimpan
  `tableNumber` — akibatnya tagihan baru tidak pernah ter-highlight.
- **Padding CSS tidak valid di Open Bill & BillDetailModal.** Nilai
  `${SPACING.x} ...` tanpa satuan menghasilkan padding yang diabaikan browser;
  semuanya diganti angka px valid.
- **Emoji rusak pada empty state Open Bill.** Karakter pengganti (U+FFFD) diganti
  ikon struk 🧾.
- Subjudul toolbar Open Bill tidak lagi memakai ternary yang kedua cabangnya
  sama.

### Perubahan Perilaku yang Disengaja

- Header CSV Laporan Stok berubah (kolom nilai baru), sehingga file lama tidak
  bisa dibaca balik dengan format baru. File CSV transaksi hanya berubah bila
  field resi tambahan diaktifkan.
- Kolom nilai Laporan Stok memakai modal katalog **saat ini**, bukan snapshot
  per transaksi; item bermodifier dengan recipeEffects bisa berbeda dari HPP
  aktual per baris transaksi. Sudah ditandai `ponytail:` di `csvbuild.js`.
- Transaksi baru ber-modal HPP tidak lagi ikut dihitung pada blok estimasi
  "HPP dari Resep" di Laporan (tidak dobel hitung).
- `updates/latest.json` masih menunjuk versi 1.5.0; versi di aplikasi dan
  package sudah 1.5.2.

### Pengujian

- `src/utilities/csvbuild.test.js`: kolom nilai Laporan Stok (qty × modal,
  transaksi gratis, `modalOf` vs `m.modal`), header baru, serta field resi
  (header, urutan, escape, sel kosong, ringkasan per transaksi) dan jaminan
  output lama identik tanpa field resi.
- `src/utilities/advancedData.test.js`: `modalInfo` / `effectiveModal` (fitur
  mati, resep valid, bahan hilang, tanpa resep, recipeEffects).
- `src/hooks/useCart.resepModal.test.jsx`: modal HPP di transaksi baru, modal
  manual saat fitur mati, dan resolver belum siap.
- `src/components/BillDetailModal.test.jsx`: total sama dengan `calcPrice`,
  aksi Bayar / Tambah Pesanan / Hapus berurutan dengan `onClose`, Esc, klik luar,
  dan field resi kosong tampil "—".

## v1.5.1 — Laporan Stok dan Barang Keluar digabung

### Perbaikan Bug

- **Kolom "Dipakai di Menu" pada CSV Laporan Stok tidak lagi menampilkan key
  menu.** Sebelumnya resep yang menunjuk ke menu yang sudah dihapus bocor
  sebagai `Menu c_1794066113243_27`. Sekarang baris resep yatim seperti itu
  dibuang, dan semua entri memakai label menu.

### Perubahan

- **CSV Laporan Stok dan CSV Barang Keluar digabung menjadi satu CSV Laporan
  Stok.** Kolom `Qty Terjual`, `Qty Gratis`, dan `Total Qty Keluar` kini ada di
  bagian menu maupun bagian bahan baku resep HPP, sehingga kartu ekspor "Barang
  Keluar" dihapus (fungsi `csvStokKeluar` dihapus).
- Bagian menu dipisah per tag (`=== TAG: ... ===`) seperti laporan lain; qty
  keluar diagregasi untuk seluruh periode/shift yang sedang dilaporkan.

## Transaksi gratis dan pendapatan per menu ternet diskon

### Perbaikan Bug

- **Pendapatan per menu/tag sekarang ternet diskon.** Sebelumnya `csvPerMenu`
  dan `csvSalesRate` (serta section per tag dan ringkasan per tag di
  ViewLaporan) menghitung `harga × qty` (harga kotor), sehingga transaksi
  berdiskon parsial tampak menghasilkan lebih banyak daripada kenyataan dan
  totalnya tidak cocok dengan Hasil Bersih transaksi. Diskon kini dibagi
  proporsional ke tiap item, dan sisa pembulatan (< Rp 1) dibebankan ke item
  terakhir supaya Σ pendapatan item = `subtotal - diskon`. Kolom
  `Subtotal Jual` per baris di CSV transaksi **tetap harga kotor** karena sudah
  ada kolom Hasil Bersih per transaksi.
- **Transaksi diskon 100% (total 0) kini terlacak.** Stok tetap terpotong dan
  muncul sebagai barang keluar di seluruh CSV, tetapi tidak dihitung sebagai
  pendapatan. Transaksi seperti ini ditandai `isFree: true` saat pembayaran;
  data lama tanpa field tersebut tetap terbaca karena statusnya diturunkan dari
  `subtotal`, `discount`, dan `total`.

### Fitur Baru dan Penyempurnaan

- **Badge GRATIS** di Riwayat Transaksi, detail Open Bill, dan modal resi.
  ViewLaporan menampilkan kartu "Trx Gratis" berisi jumlah transaksi dan modal
  barang gratis tanpa memasukkannya ke pendapatan.
- **CSV Barang Keluar (`csvStokKeluar`)** baru: Tanggal, Nama Item, Qty
  Terjual, Qty Gratis, Total Qty Keluar — diunduh dari kartu ekspor di
  ViewLaporan.
- **CSV Per Menu** menambah kolom `Qty Gratis`; Total Qty tetap menghitung item
  gratis dan Total Modal tetap dihitung.
- **CSV Laporan** menambah kolom `Jumlah Trx Gratis` dan
  `Modal Barang Gratis (Rp)`. Modal gratis sudah termasuk di Total Modal Item
  (tidak dobel), tetapi dilaporkan terpisah agar laba tidak terlihat lebih baik.
- **CSV Metode Bayar** menampilkan baris `Gratis (Diskon 100%)` berisi jumlah
  transaksi dengan nominal 0, tanpa mencampurnya ke pendapatan per metode.
- Status baris transaksi gratis menjadi `GRATIS` (VOID tetap menang).

### Perubahan Perilaku yang Disengaja

- Laporan periode lama yang memuat transaksi diskon parsial akan menghasilkan
  angka pendapatan per menu/tag yang **lebih kecil** bila diekspor ulang. Ini
  adalah nilai yang benar; angka lama adalah bug.
- Transaksi tanpa diskon menghasilkan CSV yang identik byte-per-byte dengan
  versi sebelumnya.

### Pengujian

- `src/utilities/csvbuild.test.js`: kasus transaksi normal (output identik),
  diskon parsial (pendapatan per menu ternet diskon dan jumlahnya cocok dengan
  hasil bersih transaksi), serta transaksi gratis (status GRATIS, Qty Gratis,
  modal tetap terhitung, metode bayar, dan CSV barang keluar).
- `src/utilities/calculations.test.js`, `src/utilities/reportSections.test.js`,
  dan `src/utilities/insights.test.js` mencakup helper `isFreeTrx`,
  `itemNetRevenue`, `trxNetRevenues`, agregasi per tag, dan menu terlaris.
- `src/components/modals/ReceiptModal.test.jsx` mencakup badge GRATIS.
- `electron/db.test.cjs`: `process-payment` dengan total 0 tetap memotong stok
  dan menulis baris `stock_movements` type `sale`; void mengembalikannya.


## v1.5.0 — Lisensi Ed25519, kerapihan CSV, dan backup menyeluruh

### Fitur Baru dan Penyempurnaan

- **Lisensi Ed25519 + epoch:** token lisensi kini ditandatangani Ed25519 dan
  memuat `hwid`, `epoch`, `tipe`, `licenseId`, `issuedAt`, serta `expiresAt`.
  Tipe yang tersedia: `week` (7 hari), `month` (30 hari), `year` (365 hari), dan
  `lifetime`. Masa trial dihitung dari tanggal terbit, bukan dari aktivasi
  pertama.
- **Generator lisensi internal:** `license-generator-android/` menerbitkan token
  untuk satu Hardware ID pada satu epoch, lengkap dengan riwayat epoch yang
  dapat diekspor/diimpor. Private key hanya ada di generator; aplikasi desktop
  hanya menyimpan public key.
- **Regenerate HWID:** ketika masa trial habis, pengguna dapat mengajukan epoch
  baru dari layar aktivasi. Hardware ID tampil dengan sufiks `#N`, dan token
  tetap harus disetujui serta diterbitkan owner dari generator.
- **Tab Status Lisensi:** Settings → Status Lisensi menampilkan lisensi Lifetime
  atau hitung mundur sisa waktu (`hari jam:menit:detik`) yang berdetak tiap
  detik, beserta tipe lisensi dan tanggal berakhir.
- **Anti-rollback:** high-water mark waktu, tombstone `licenseId`, dan aturan
  satu token trial per epoch disimpan di dua lokasi state. Jam sistem yang
  dimundurkan melebihi toleransi membuat lisensi dianggap tidak valid.
- **Backup dan restore menyeluruh:** item menu dibaca dari tabel `products` di
  SQLite, bukan dari `menu.json` yang bisa basi. Transaksi dan shift juga dibaca
  dari database. Backup tetap berhasil bila salah satu reader database gagal,
  dan `menu.json` hanya dipakai sebagai fallback bila reader mengembalikan
  `null`.
- **CSV Sales Rate dipisah per tag:** TOP 10 terlaku, TOP 10 paling sedikit, dan
  daftar menu belum terjual kini dikelompokkan per tag (Makanan, Minuman, dst)
  mengikuti urutan registry. Menu tanpa tag masuk Lainnya, section kosong tidak
  ditulis, dan format lama tetap dipakai bila konfigurasi tag belum ada.
- **CSV Semua Transaksi Detail:** ditambah blok `RINCIAN PER TRANSAKSI` di paling
  bawah file — satu baris per TRX ID berisi Subtotal Trx, Hasil Bersih
  (Subtotal), Total Biaya Service, Total Biaya Pajak, Total Trx, Bayar,
  Kembalian, Status, Alasan Void, dan Waktu Unduh.
- **CSV Petty Cash:** keterangan modal awal kini menuliskan kedua komponen, misal
  `Modal awal termasuk sisa shift sebelumnya 1926000 + 150000`. Angka tambahan
  tidak ditampilkan bila kas yang ditambahkan saat mulai shift nol.

### Perbaikan Bug

- Baris **Hasil Bersih** pada laporan cetak/PDF (58 mm maupun 80 mm) tidak lagi
  terbelah atau terpotong: nominal dijamin satu baris (`white-space:nowrap`
  tanpa batas lebar), sedangkan label boleh turun baris bila perlu. Ukuran font
  baris ini sama dengan baris lain (tidak dikecilkan). Label ESC/POS thermal
  ikut dipendekkan menjadi "Hasil Bersih" agar muat di 32 kolom kertas 58 mm.
- Alasan void pada CSV transaksi dikutip dengan benar sehingga alasan yang
  mengandung koma atau tanda kutip tidak merusak kolom — berlaku untuk baris
  item maupun baris rincian per transaksi.
- Ekspor transaksi tanpa data tidak lagi menulis header kosong.

### Keamanan

- Build produksi mengaktifkan Electron fuse (integritas ASAR,
  `OnlyLoadAppFromAsar`, enkripsi cookie) lewat `electron/after-pack.cjs`, lalu
  membaca ulang binary untuk memastikan nilai fuse benar-benar tersimpan.
- Argumen `--inspect`, `--inspect-brk`, dan `--remote-debugging-*` ditolak pada
  build produksi. DevTools dimatikan, dan F12 maupun Ctrl+Shift+I/J/C tidak
  membuka DevTools.
- Seluruh IPC data diblokir selama lisensi tidak valid, dan renderer baru memuat
  data bisnis setelah lisensi valid — saat terkunci, data tidak disentuh sama
  sekali.
- Status lisensi dikirim dari main process ke renderer dan diperiksa ulang tiap
  60 detik, sehingga layar terkunci tanpa perlu restart. Auto-sync dan stock
  sync dihentikan ketika lisensi tidak valid.

### Pengujian

- Test baru: `src/components/modals/settings-tabs/LicenseSettingsTab.test.jsx`
  untuk format hitung mundur (hari + `jam:menit:detik`, dan tidak pernah
  negatif setelah lisensi habis).
- `src/utilities/csvbuild.test.js`, `src/utilities/pettyCash.test.js`, dan
  `src/utilities/reportSections.test.js` mencakup blok rincian per transaksi,
  kutipan alasan void yang mengandung koma, section per tag, serta keterangan
  modal awal.
- `electron/backup-restore.test.cjs`: menu dari database menang atas
  `menu.json`, fallback ke `menu.json` hanya saat reader `null`, reader error
  tidak menggagalkan backup, dan `main.cjs` benar-benar menyuntik `loadMenu`.
- `src/utilities/reportHtml.test.js`: CSS baris subtotal (tanpa `max-width`,
  nilai `nowrap`) dan nominal besar tetap satu baris.

### Dokumentasi dan Pembersihan

- `README.md` diperbarui: versi `1.5.0`, bagian lisensi Ed25519, backup dari
  database, serta tangkapan layar Settings, Tag & Modifier, Fitur Lanjutan, dan
  Backup & Restore.
- Dokumen lama dipindahkan ke `updates/` (`Changelog v1.2.2.md`,
  `MONITORING-README.md`, `Presensi.md`, `monitoring-plan.md`, dan
  `Template Laporan Perhari.pdf`).
- **Dihapus:** `electron/license-secret.cjs` (HMAC lama), `generator.cjs`,
  `generator.py` (diganti `license-generator-android/`),
  `COPILOT_PROMPT_Laporan_Omset.md`, dan `latestupdates120.md`.
- Ditambah `verify-asar.mjs` untuk memeriksa isi `app.asar` hasil build.

### Catatan Upgrade

- **Lisensi HMAC lama tidak kompatibel.** Pelanggan harus mengirim Hardware ID
  dari layar aktivasi dan menerima token Ed25519 baru sebelum upgrade. Jangan
  menyalin file state lisensi (`.ykk_lic` maupun `state.json`) dari komputer
  lain.
- Generate ulang keypair hanya sekali. Menjalankan `generate-keypair.mjs` setelah
  ada lisensi terbit membuat seluruh token lama tidak valid.
- Versi aplikasi disetel ke `1.5.0` pada `package.json`, `package-lock.json`,
  `src/App.jsx`, `README.md`, dan `updates/latest.json`.

## v1.4.5 — Modifier, Cash Drawer, dan audit aktivitas

### Fitur Baru dan Penyempurnaan

- **Cash Drawer desktop:** perintah buka laci dikirim langsung ke printer melalui
  RAW ESC/POS. Laci dapat dibuka otomatis setelah pembayaran berhasil dengan
  metode bernama tepat `Cash` atau `Tunai` (tanpa membedakan kapitalisasi), atau
  secara manual oleh admin dari layar kasir.
- Pengaturan laci mendukung pin 2/pin 5 dan mode ESC/POS standar/real-time.
  Aplikasi meminta konfirmasi port RJ11/RJ12 karena keberadaan port, kabel, dan
  laci tidak dapat dideteksi oleh software.
- **Tag & Modifier:** grup modifier dapat mengizinkan beberapa opsi dipilih
  sekaligus. Penyesuaian harga, sub-opsi, dan efek resep/bahan baku mengikuti
  seluruh opsi yang dipilih.
- **Log aktivitas:** mencatat tombol **Unduh CSV Per Item** pada kartu Sales
  Report dan setiap percobaan buka laci manual, termasuk hasilnya. Log disimpan
  pada database lokal dan disertakan dalam backup/restore.
- Struk HTML/PDF dan ESC/POS menampilkan harga dasar item terpisah dari
  modifier, sementara total baris tetap mencakup penyesuaian modifier.

## v1.4.4 — Penyempurnaan sejak v1.4.2

### Fitur Baru dan Penyempurnaan

- **Tempat Sampah transaksi:** transaksi yang dihapus disimpan selama 30 hari
  dan dapat dipulihkan atau dihapus permanen dari Pengaturan.
- **Laporan omset harian:** menampilkan data omset per hari dan menyediakan
  template cetak PDF khusus.
- **Laporan stok:** mencakup pemakaian bahan baku resep dan tetap menampilkan
  transaksi dengan diskon 100%.
- **Modal resi setelah pembayaran:** menampilkan tag kategori dan modifier
  setiap item agar rincian pesanan mudah diperiksa sebelum mencetak.
- Input label tag dan modifier kini mempertahankan spasi internal saat mengetik.
- Referensi tag menerima key maupun label, tetapi kategori tetap menyimpan key;
  tampilan dan laporan menggunakan label, sementara tag yang sudah dihapus
  masuk ke Lainnya.
- Perhitungan **Hasil Bersih** kini memperhitungkan pajak dan service.

### Perbaikan Bug

- Mencegah ID transaksi baru bentrok dengan transaksi yang sudah ada.
- Memperbaiki label Hasil Bersih, menampilkan transaksi bersubtotal nol pada
  laporan, dan mengizinkan transaksi saat tanggal laporan berada di masa depan.

## v1.4.2

### Fitur Baru dan Penyempurnaan

- **Kitchen Display System (KDS):** tampilan pesanan dapur dan pengiriman tiket
  dari kasir ke perangkat KDS melalui pairing Sync Cloud.
- **Pertukaran stok:** inbox restock untuk menerima atau menolak permintaan
  stok dari perangkat/toko lain, dengan konfirmasi status ke cloud.
- **Presensi dan hak akses:** pertukaran data presensi serta kontrol akses
  berbasis peran.
- **Monitoring Web:** dashboard web untuk melihat data sinkronisasi dan
  mengelola perangkat yang terhubung; backend monitoring menggunakan Supabase.
- **Android POS (uji coba):** wrapper Android untuk POS dengan dukungan printer
  thermal Bluetooth. Fitur khusus Electron, termasuk backup dan Sync Cloud,
  belum tersedia pada build Android.

### Perbaikan Bug

- Memperbaiki tampilan kode pairing Sync Cloud agar langsung terlihat setelah
  pendaftaran berhasil, tanpa bergantung pada status pengiriman transaksi.
- Kode pairing tetap ditampilkan selama perangkat menunggu persetujuan; polling
  status "belum dipasangkan" tidak lagi menghapus kode sebelum kedaluwarsa.
- Memperbaiki pemetaan label status/kategori pada monitoring KDS dan mencegah
  render ulang berulang pada antrean tiket KDS.
- Memperbaiki pencetakan struk pada sebagian perangkat Android.

## v1.2.1-D

Rilis perbaikan kedua dan penyempurnaan setelah v1.2.0. Berfokus pada stabilitas fitur lanjutan, pengalaman pengguna (search bar, dropdown, modal), diskon loyalty tier, kustomisasi resi, serta perbaikan import Excel dan backup.

### Ringkasan

- **Baseline:** `v1.2.0` (commit `359b7ec7`, 21 Sep 2026)
- **HEAD saat dokumen ini ditulis:** `a2d24bd4` (commit "HOLY PUSH: UX
  Improvements, search bars on everythang, fitur lanjutan also now included in
  backups", 23 Sep 2026)
- **Rentang:** 23 commit
- **Total perubahan:** 111 file berubah (di luar `node_modules` dan artifact
  rilis) dengan sekitar +6.989 / -3.289 baris

---

### Fitur Baru

#### Fitur Tingkat Lanjut (Advanced Features)

- Master switch "Nyalakan Fitur Tingkat Lanjut" di Settings, dengan sub-flag
  terpisah: `insights`, `pdfReport`, `cashFlow`, `loyalty`, `bahanBaku`,
  `supplier`, `canViewCost`, dan `resepHpp`.
- Halaman **Fitur Lanjutan** tersendiri, hanya tampil saat master switch aktif
  dan hanya bisa diakses admin (hotkey `F` di header).
- Mematikan master switch tidak menghapus sub-flag, hanya menggerbangi
  penggunaannya.
- Implementasi: `src/constants/advancedFeatures.js`,
  `src/hooks/settings/advancedFeatures.js`, `src/views/ViewFiturLanjutan.jsx`,
  serta integrasi pada `App.jsx`, `Header.jsx`, dan `ModalStack.jsx`.

#### Resep dan HPP Otomatis

- HPP (harga modal) menu dihitung dari komposisi bahan baku x harga satuan,
  bukan lagi input manual.
- Data resep disimpan pada `settings.advancedData.resep` (map `menuId ->
  [{ bahanId, qty }]`).
- Helper baru: `hppFromResep()`, `hppForMenus()`, `marginFromResep()`,
  `bahanDeltasFromItems()`, dan `bahanBakuUsage()` di
  `src/utilities/resepHpp.js`.

#### Bahan Baku (Stok Bahan Mentah)

- Pelacakan stok bahan mentah terpisah dari menu jual.
- Pemakaian bahan dari penjualan dihitung otomatis melalui resep, dan
  dikembalikan saat transaksi void/hapus/clear.
- Implementasi: `src/utilities/bahanBaku.js`,
  `src/hooks/useAdvancedData.js`, dan `src/components/AdvancedDataPanel.jsx`.

#### Database Supplier

- Daftar pemasok dengan kontak, catatan, serta relasi ke stock-in dan riwayat
  pembelian.
- Implementasi: `src/utilities/supplier.js`.

#### Loyalty Tier

- Tingkatan pelanggan (Bronze sampai Platinum) beserta diskon per tier.
- Diskot tier otomatis diterapkan ke keranjang dan dapat ditumpuk dengan
  diskon bertingkat yang sudah ada (`loyalDiscountRules()` di
  `src/utilities/loyalty.js`).
- Badge tier tampil pada keranjang dan layar kasir.

#### Import Menu dan HPP dari Excel

- Import dari file `.xls` / `.xlsx` dengan tiga sheet: `Menu`, `BahanBaku`,
  dan `Resep`.
- Status per baris: `new` / `conflict` / `error`.
- Kategori baru dibuat otomatis; stok menu existing tidak pernah ditimpa;
  sheet `Resep` menang atas kolom `modal`.
- Ditambahkan dependensi `xlsx@^0.18.5`.
- Implementasi: `src/utilities/excelImport.js` dan `src/hooks/useExcelImport.js`.

#### Buku Hutang / Settle Transaksi

- Menandai transaksi sebagai `settled` dengan `settledAt` dan `settledBy`,
  termasuk validasi transaksi void.

#### Laporan Lanjutan

- **Insight Penjualan:** distribusi transaksi dan pendapatan per jam (jam
  ramai), rata-rata per order. Transaksi void dikecualikan.
- **Cash Flow Lanjutan:** pemasukan/pengeluaran per sumber, laba rugi,
  pelacakan hutang, pengelompokan per hari (tahan shift lintas-hari), plus
  grafik arus kas.
- **Ekspor PDF:** laporan dirender menjadi HTML lalu dicetak ke PDF melalui
  dialog penyimpanan Windows.

#### Kustomisasi Header dan Footer Resi

- Teks header khusus (di bawah logo/nama warung) dan footer khusus (paling
  bawah resi) dapat diatur dari tab Resi di Settings.
- Mendukung teks multi-baris.
- Teks otomatis di-escape sebelum dimasukkan ke HTML untuk mencegah masalah
  karakter khusus.
- Berlaku baik pada resi yang dicetak maupun pratinjau.

#### Search Bar dan Daftar Ringkas (Bahan Baku, Supplier, Menu, Pelanggan)

- Search bar untuk daftar bahan baku dan supplier. Daftar ringkas dibatasi 5
  item, sisanya dibuka melalui tombol "Lihat semua" ke modal daftar lengkap.
- Searching bahan baku dan supplier dapat dilakukan langsung di dalam modal
  daftar.
- Dropdown pencarian bahan baku pada tiap baris resep, dengan opsi membuka
  modal daftar menu ketika hasil terlalu banyak.
- Pencarian pelanggan pada keranjang Kasir: dropdown alfabetis yang menyempit
  mengikuti ketikan, dengan navigasi keyboard (panah atas/bawah, Enter, Esc).
- Modal baru: `BahanDetailModal`, `BahanListModal`, `MenuListModal`, dan
  `SupplierListModal`.

#### Auto-Update (Perbaikan)

- URL manifest diperbaiki menjadi `Danzel5005/.kasir-warung/master`.
- Hasil `checkForUpdate()` kini di-cache dan diekspos melalui IPC
  `update-check`, sehingga startup tidak pernah gagal.

---

### Perubahan dan Penyempurnaan

#### Basis Perhitungan Loyalty Tier

- Opsi baru "Basis Loyalty Tier" di tab Fitur Lanjutan, muncul hanya saat
  fitur loyalty aktif:
  - **Total transaksi saat ini** (default): tier dihitung dari nilai pesanan
    yang sedang dibuat.
  - **Total belanja pelanggan (lifetime):** tier dihitung dari akumulasi
    seluruh transaksi pelanggan terpilih, diambil dari agregasi
    `customer-totals` pada database.
- Menghindari feedback loop: tier dihitung dari baseline sebelum diskon.

#### Backup dan Restore

- Fitur lanjutan kini ikut serta dalam backup: `resep`, `bahanBaku`,
  `supplier`, dan `loyaltyTiers` ditambahkan ke `BACKUP_KEYS` dan
  `ARRAY_KEYS`.
- Ringkasan backup menampilkan jumlah item baru tersebut.

#### Refresh Menu Setelah Import Excel

- Import Excel kini langsung memperbarui UI tanpa perlu restart aplikasi,
  melalui `refreshFromStore()` pada `useMenu.js`.

#### Resi

- Struktur render teks tambahan distandarkan (`renderTextBlock()`), dengan
  escaping HTML untuk teks yang disediakan pengguna.

#### Editor Baris Resep

- Input resep kini mempertahankan baris dengan jumlah kosong selama diedit,
  namun hanya menyimpan baris valid (punya bahan dan jumlah > 0).

---

### Perubahan Backend (Electron)

- **`electron/main.cjs`** — storage file baru: `resep.json`, `bahan-baku.json`,
  `supplier.json`, `loyalty-tiers.json`, beserta handler IPC load/save. Update
  check di-refactor menjadi IPC `update-check`.
- **`electron/db.cjs`** — handler baru `menu-bulk-upsert`, `trx-settle`, dan
  `customer-totals`. `stock-set` mengembalikan `{ stock: { id: value } }`;
  `trx-void` mengembalikan `items`; `trx-clear` mengembalikan `cleared` (untuk
  pemulihan stok bahan baku).
- **`electron/printing.cjs`** — handler baru `export-report-pdf`; pembacaan
  lebar kertas distandarkan melalui `normalizePaperWidthMm()` dan
  `charsPerLineForWidth()`.
- **`electron/preload.js`** — API baru: `settleTrx`, `bulkUpsertMenu`,
  `loadResep`/`saveResep`, `loadBahanBaku`/`saveBahanBaku`,
  `loadSupplier`/`saveSupplier`, `loadLoyaltyTiers`/`saveLoyaltyTiers`,
  `exportReportPdf`, `checkUpdate`, dan `customerTotals`.

---

### Perubahan Frontend

- **`src/App.jsx`** — wiring `useAdvancedData`, view `fitur-lanjutan`, hotkey
  `F`, perhitungan diskon loyalty otomatis, pemuatan total belanja kumulatif
  pelanggan, serta penerusan header/footer resi ke pencetakan.
- **`Header.jsx`** — navigasi dinamis dan tombol "Fitur Lanjutan" (muncul saat
  master switch aktif).
- **`ViewKasir.jsx`** — badge loyalty tier pada ringkasan keranjang.
- **`ViewLaporan.jsx`** — integrasi insight, cash flow, hutang, dan ekspor PDF.
- **`AdvancedSettingsTab.jsx`** — opsi basis loyalty tier.
- **`ReceiptSettingsTab.jsx`** — editor header dan footer resi.
- Penyesuaian hooks: `useBills`, `useCart`, `useHistory`, `useHistoryVoid`,
  `useSettings`, `useMenu`, `useAdvancedData`.
- Atribut aksesibilitas `id`/`name` ditambahkan pada berbagai modal dan input.

---

### Pengujian

Test baru:

- `src/utilities/advancedData.test.js`
- `src/utilities/cashflow.test.js`
- `src/utilities/customerSearch.test.js`
- `src/utilities/excelImport.test.js`
- `src/utilities/insights.test.js`
- `src/utilities/receipt.test.js`
- `src/utilities/reportHtml.test.js`

Test yang disesuaikan: `electron/db.test.cjs`, `electron/backup-restore.test.cjs`,
`src/utilities/permissions.test.js`, `src/utilities/backup.test.js`, dan
`src/utilities/ipc-guard.test.js` (termasuk regresi urutan z-index modal bahan).

---

### Perbaikan Bug

- Diskon loyalty tier kini benar-benar diterapkan dan dihitung bersama diskon
  lain.
- Setelah import dari file Excel, item langsung muncul di UI tanpa restart.
- Auto-update tidak lagi gagal karena URL manifest lama.
- Modal detail bahan selalu berada di atas modal daftar bahan (urutan z-index).
- Teks header/footer resi di-escape sehingga aman terhadap karakter khusus.

---

### Dokumentasi dan Pembersihan

- **Ditambah:** `updates/EXCEL_TEMPLATE.md`,
  `updates/PLAN_IMPORT_EXCEL_MENU_HPP.md`, dan pembaruan `updates/PLANNING.md`.
- **Dihapus:** banyak dokumen perencanaan lama dan script stress-test lama
  (`stress-test-console.js`, `stress-test-node.cjs`, `stress-test.js`,
  `test-printer.js`, `TestResi40.pdf`).
- `README.md` diperbarui dengan penjelasan fitur lanjutan, loyalitas,
  bahan baku/supplier/resep, serta halaman Fitur Lanjutan.

---

### Catatan Versi

Versi aplikasi disetel ke `1.2.1` di seluruh berkas berikut:

- `package.json` (`version`)
- `package-lock.json` (`version` dan `packages[""].version`)
- `updates/latest.json` (`version` dan `notes`)
- `README.md` (versi aplikasi saat ini)

Rilis ini ditandai sebagai **v1.2.1-Beta**. Dokumen ini mencakup seluruh
perubahan sejak `v1.2.0`.
