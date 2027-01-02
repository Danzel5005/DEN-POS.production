# Rincian fitur

[Kembali ke README](../README.md)

Perilaku tiap fitur DEN POS secara lengkap. Untuk panduan langkah demi langkah, baca [Buku Panduan Pengguna](<../DEN POS Tutorial.md>).

## Kasir dan transaksi

- Login pengguna dan pemilihan operator aktif.
- Shift kerja dengan nomor shift, Petty Cash awal dan pengeluaran, status aktif/tertutup, serta ringkasan saldo saat shift ditutup.
- Jenis shift dipilih saat login:
	- `NORMAL`: transaksi biasa.
	- `TANPA TRANSAKSI`: pembayaran ditolak selama shift berjalan. Admin dapat berganti antara `NORMAL` dan `TANPA TRANSAKSI` dari header.
	- `PERBAIKAN–UJI COBA`: transaksi, stok, open bill, dan Petty Cash dikembalikan seperti semula saat shift ditutup. Perubahan menu, harga, dan pengaturan tetap tersimpan. Sync Cloud dijeda selama shift ini.
- Pencarian menu, filter kategori, keranjang, ubah kuantitas, hapus item, dan drawer keranjang.
- Dukungan barcode melalui keyboard wedge. Pada Windows, aplikasi juga mencoba membaca scanner USB HID secara langsung melalui `node-hid`.
- Harga menu, harga modal, stok terbatas atau stok tanpa batas. Menu yang memiliki resep memakai stok otomatis dari bahan baku.
- Catatan per item, misalnya `(tanpa telur)`, melalui **+ Catatan** pada setiap baris keranjang. Catatan tampil di keranjang, pembayaran, resi, Open Bill, Riwayat, dan KDS. Porsi biasa dan porsi dengan catatan menjadi baris terpisah.
- Kode & Kategori untuk pesanan tanpa pembayaran: `OWN` pemilik, `KRY` karyawan, `TST` testing, `KMP` komplain, `PRM` promo, dan `LNY` lainnya. Stok tetap terpotong, tetapi pesanan tidak dihitung sebagai pendapatan.
- Diskon bertingkat berdasarkan kuantitas item.
- Diskon loyalty tier yang dapat ditumpuk dengan diskon bertingkat ketika fitur pelanggan tambahan aktif.
- Pajak dan service yang dapat diaktifkan serta dikonfigurasi dari Settings.
- Nomor Table dan jumlah Pax opsional yang dapat diaktifkan pada Settings → Kasir → Struk.
- Field tambahan checkout dan struk yang dapat dibuat, diubah, diwajibkan, disembunyikan, atau dihapus.
- Data pelanggan atau member yang dipilih dari pemilih pelanggan, lalu disimpan pada transaksi dan ditampilkan di struk.
- Modal pembayaran menampilkan ringkasan subtotal, diskon, service, pajak, total, serta informasi pelanggan/Table/Pax sesuai pengaturan.
- Open bill untuk menyimpan pesanan yang belum dibayar, melanjutkan pesanan, menambah atau menghapus item, membayar, serta membatalkan dengan pengembalian stok.
- Pembayaran tunai, QRIS, metode debit, transfer, dan metode custom yang dikelola dari Settings.
- Perhitungan kembalian untuk pembayaran tunai.
- Pencegahan pemotongan stok ganda ketika open bill dibayar.
- Void transaksi oleh admin dengan alasan, catatan, waktu, dan operator pencatat void.

## Pelanggan dan member

- Pemilih pelanggan pada layar kasir untuk mengaitkan transaksi ke pelanggan atau member.
- Saat fitur pelanggan aktif dan keyboard masuk ke kolom nama pelanggan, daftar pelanggan yang tersimpan langsung muncul sebagai dropdown yang bisa diklik, berurutan secara alfabet, dan menyempit mengikuti ketikan. Navigasi keyboard `↑`/`↓`/`Enter`/`Esc` juga didukung.
- Data pelanggan disimpan pada transaksi dalam bentuk salinan (`customerId`, `customerNama`, `customerTelepon`) sehingga riwayat dan struk lama tetap terbaca meskipun pelanggan kemudian diubah namanya atau dihapus.
- Nama pelanggan, atau nama beserta telepon jika tersedia, ditampilkan pada baris `PELANGGAN` di struk dan pada jalur thermal ESC/POS.
- Pelanggan yang dipilih otomatis dilepas setelah transaksi selesai agar tidak terbawa ke transaksi berikutnya.

## Pembatalan transaksi (void)

- Void hanya tersedia bagi pengguna dengan peran admin.
- Modal void meminta alasan dari daftar yang tersedia dan catatan tambahan.
- Transaksi void menyimpan status, alasan, catatan, waktu, dan operator yang melakukan void, lalu ditampilkan sebagai baris dengan label `VOID` pada Riwayat.
- Transaksi void dikeluarkan dari seluruh total laporan keuangan dan dari seluruh ekspor CSV, termasuk laporan keuangan, sales rate, rangkuman per item, dan rincian transaksi.
- Ekspor transaksi menambahkan kolom `Status` dan `Alasan Void`.

## Tag kategori dan modifier

![Tab Tag & Modifier berisi grup Additional dengan opsi Nasi dan Telur](<../Pictures/Tags & Modifier.png>)

Tag dan modifier kategori diatur dari Settings → Kasir → Tag & Modifier. Setiap tag dapat memiliki grup modifier, pilihan, sub-opsi, dan penyesuaian harga.

- Setiap grup dapat ditandai wajib dipilih atau mengizinkan pilihan kosong.
- Opsi **Multi Opsi** mengizinkan beberapa opsi dalam grup yang sama dipilih sekaligus. Harga dan efek resep/bahan baku dari semua opsi terpilih dijumlahkan.
- Modifier dan sub-opsi dapat memiliki penyesuaian harga serta efek resep, seperti mengurangi bahan tertentu atau menambahkan pemakaian bahan.
- Pilihan modifier disimpan sebagai snapshot pada item transaksi/open bill agar label, harga, dan efek resep tetap mengikuti pilihan saat pesanan dibuat.
- Rincian tag dan modifier tampil pada keranjang dan struk.

## Riwayat, laporan, dan ekspor

- Riwayat transaksi dengan filter tanggal, filter shift, pengurutan, pagination, dan tampilan per hari atau per shift.
- Tampilan per shift dapat dipilih melalui pemilih shift dan dikelompokkan per shift. Shift aktif diberi penanda hijau serta ditampilkan di atas shift terbaru hingga terlama. Ketika terdapat lebih dari lima shift, daftar ditampilkan secara ringkas dengan opsi menampilkan semua shift.
- Riwayat menampilkan 30 grup hari atau shift per tampilan, dengan tombol untuk memuat berikutnya.
- Admin dapat mengubah Kode & Kategori transaksi dari Riwayat. Angka penjualan asli disimpan sehingga transaksi dapat dikembalikan ke Normal.
- Admin dapat melihat bahan baku yang dipakai tiap transaksi lewat tombol **LBB** di Riwayat, bila Resep & Bahan Baku menyala.
- Detail transaksi dan penghapusan transaksi individual.
- Penghapusan seluruh transaksi dengan buffer undo selama 9 detik.
- Tempat sampah transaksi di Settings → Data → Tempat Sampah: transaksi yang dihapus (satu per satu atau seluruhnya) disimpan 30 hari, dapat dipulihkan bersama stoknya, atau dihapus permanen lebih awal. Bila nomor transaksinya sudah dipakai transaksi baru, nomor yang dipulihkan digeser otomatis (+100, lalu +1000, dan seterusnya) sampai tidak bentrok.
- Laporan keuangan per shift atau seluruh shift: pendapatan, modal, laba/rugi, dan margin.
- Total Pax dan rata-rata belanja per Pax hanya ditampilkan jika fitur Pax pada Settings → Kasir → Struk aktif.
- Pilihan rincian Total Pendapatan atau Total Pengeluaran diberi highlight saat dipilih.
- Sales rate: item terlaris, item paling sedikit terjual, serta item yang belum pernah terjual.
- Rangkuman per item: kuantitas, pendapatan, modal, laba, dan margin.
- Laporan Tutup Hari per shift, atau gabungan **Semua Shift** sesuai filter tanggal, dengan format yang sama. Semua tag kategori dan baris Tunai ditampilkan walaupun nilainya 0. PB1 dihitung dari sales + service charge. Jumlah transaksi (bill), rata-rata per bill, dan rata-rata per pax ikut dicetak.
- Filter tanggal berlaku untuk semua ekspor CSV di halaman Laporan.
- Laporan stok lengkap: stok awal, total restok, total akumulasi, dan stok tersedia per menu (dipisah per tag) beserta qty terjual, qty gratis, dan total qty keluar dalam satu CSV; termasuk stok bahan baku resep HPP. Pada menu ber-resep, stok awal dan restok berisi `-` karena dicatat pada bahan bakunya. Laporan ini selalu dihitung dari awal sampai sekarang, tidak mengikuti filter shift dan tanggal.
- Rincian transaksi.
- Ringkasan pendapatan berdasarkan metode pembayaran mengikuti metode bayar yang dikonfigurasi di Settings.
- Ekspor laporan ke CSV melalui dialog penyimpanan Windows.
- Log aktivitas mencatat klik **Unduh CSV Per Item** pada kartu Sales Report, termasuk aktor, shift, nama file, dan jumlah transaksi. Log juga mencatat hasil sukses/gagal dari setiap pembukaan Cash Drawer manual. Pencatatan ekspor bersifat best-effort; kegagalan mencatat log tidak membatalkan ekspor. Riwayat penarikan laporan dapat dilihat lewat tombol **Log Penarikan** di halaman Laporan.

## Halaman Fitur Lanjutan

![Halaman Fitur Lanjutan dengan impor Excel, resep, dan bahan baku](<../Pictures/Halaman Fitur Lanjutan.png>)

Halaman Fitur Lanjutan tampil ketika master switch fitur lanjutan dinyalakan, dan hanya dapat diakses oleh admin.

- Menampilkan status ringkasan tiap fitur lanjutan yang aktif.
- Menyediakan akses ke impor menu dari Excel, pengelolaan bahan baku, supplier, resep dan HPP, serta pengaturan loyalty tier.
- Laporan tambahan (insight penjualan, cash flow, ekspor PDF) tetap berada pada halaman Laporan.

## Laporan lanjutan

Fitur laporan lanjutan aktif ketika grup "Laporan Tambahan" dinyalakan dari tab Fitur Lanjutan di Settings.

- Insight penjualan: jam tersibuk, hari tersibuk, tren penjualan per periode, serta perbandingan performa antar periode.
- Cash flow: analitik arus kas yang menggabungkan pendapatan transaksi dan pengeluaran shift, dikelompokkan per hari beserta grafik arus kas.
- Ekspor laporan ke PDF melalui dialog penyimpanan Windows, dihasilkan dari HTML laporan yang dirender oleh aplikasi.
- Seluruh perhitungan laporan lanjutan menggunakan kode murni di `src/utilities/insights.js` dan `src/utilities/cashflow.js`, dengan transaksi void dikeluarkan dari total.

## Presensi Web-App

Fitur Presensi dapat dinyalakan atau dimatikan melalui Settings → Tampilan & Fitur → Fitur Lanjutan. Saat mati, sinkronisasi presensi, peringatan presensi saat tutup shift, dan Log Presensi di halaman Laporan tidak ditampilkan.

- Saat fitur aktif, DEN POS mengirim lokasi perangkat ketika membuka shift agar pengguna Web-App dapat melakukan presensi dalam radius yang ditentukan.
- Login shift tetap dapat dilanjutkan jika lokasi atau layanan presensi tidak tersedia; aplikasi memberi informasi bahwa presensi Web-App tidak tercatat.
- Admin DEN POS dapat mengatur jarak maksimum presensi (default 20 meter, rentang 1–1000 meter), menambahkan akun Web-App yang sudah terdaftar lewat email, mengubah role pengguna Web-App (Kasir, Bar, Purchasing, Manager, atau Admin), dan mencabut akses.
- Pengguna Web-App hanya dapat presensi masuk pada shift yang sudah dibuka. Ketika masih ada pengguna yang belum presensi keluar, DEN POS menampilkan peringatan saat shift akan ditutup dan menyediakan opsi untuk menutup shift dengan menandai mereka keluar.
- Log presensi per shift tampil pada halaman Laporan dan dapat diekspor sebagai PDF.
- Pengaturan pengguna Web-App dan presensi hanya tersedia bagi admin DEN POS, pada Settings → Tampilan & Fitur → Fitur Lanjutan setelah fitur Presensi diaktifkan.

## Loyalty tier dan diskon pelanggan

Fitur loyalty aktif ketika grup "Fitur Pelanggan Tambahan" dinyalakan dari tab Fitur Lanjutan di Settings.

- Tingkat loyalty (tier) didefinisikan sebagai daftar tingkatan dengan ambang total belanja dan persentase diskon.
- Tier pelanggan ditentukan otomatis dari total belanja pelanggan tersebut dan diskon tier otomatis diterapkan pada keranjang.
- Dasar perhitungan tier dapat dipilih dari Settings pada tab Fitur Lanjutan:
	- `Transaksi` (default): tier dihitung dari subtotal transaksi yang sedang berjalan.
	- `Lifetime`: tier dihitung dari akumulasi seluruh belanja pelanggan, diambil dari agregasi `customer-totals` pada database.
- Badge tier pelanggan ditampilkan pada keranjang dan pada layar kasir.
- Tingkatan tier dapat diatur dan diubah dari panel loyalty, dengan normalisasi nilai agar data tier yang tersimpan tetap valid.

## Bahan baku, supplier, dan resep (HPP)

Resep dan bahan baku adalah satu fitur dengan satu saklar, **Resep & Bahan Baku**, pada Settings → Tampilan & Fitur → Fitur Lanjutan. Database Supplier memiliki saklar terpisah.

- Bahan baku: daftar bahan dengan satuan, harga beli, dan stok, beserta operasi tambah, ubah, dan hapus.
- Supplier: daftar pemasok dengan kontak dan catatan, beserta operasi tambah, ubah, dan hapus.
- Resep dan HPP: setiap menu dapat memiliki resep berisi bahan baku beserta jumlah pemakaian. Harga modal (HPP) menu dihitung dari resep, sehingga biaya modal tidak lagi diisi manual.
- Pemakaian bahan baku dari resep ikut dipotong ketika transaksi dibayar atau disimpan sebagai open bill.
- Mengubah resep menghitung ulang pemakaian bahan semua transaksi lama dan mengoreksi stok bahan baku sebesar selisihnya. Penjualan yang dulu tidak memakai bahan tetap nol. Admin dapat mematikannya lewat pintasan tersembunyi `Ctrl+Shift+L` di halaman Laporan; pemakaian dan stok lalu kembali ke resep saat transaksi dibayar.
- **Stok menu otomatis:** stok menu ber-resep adalah jumlah porsi yang masih bisa dibuat dari bahan yang paling sedikit. Isi keranjang dan efek resep modifier ikut dihitung, sehingga menu lain yang memakai bahan yang sama langsung ikut berkurang.
- Stok manual menu ber-resep dikunci di form Edit Menu, dan menu tersebut tidak muncul di Stok Masuk maupun Opname. Angka manualnya tetap disimpan dan dipakai kembali jika fitur dimatikan.
- **Saat bahan habis** (Settings → Tampilan & Fitur → Fitur Lanjutan):
	- `Peringatan` (default): menu tetap bisa dijual. Form catatan terbuka otomatis dengan daftar bahan resep; bahan yang dicentang tidak dipakai, tidak memotong stok, dan tidak masuk HPP. Bahan habis yang tidak dicentang tetap dihitung, sehingga stoknya menjadi minus sampai direstock.
	- `Blokir`: menu tidak bisa dipesan sampai bahannya diisi lagi.
- Harga jual tidak berubah ketika ada bahan yang tidak dipakai.
- **Restock Banyak** pada panel Bahan Baku mencatat tambahan stok banyak bahan sekaligus.
- Opsi `canViewCost` mengatur apakah harga modal dan laba ditampilkan pada antarmuka.

## Impor menu dan HPP dari Excel

- Impor membaca satu file `.xlsx` dengan empat sheet yang dikenali: `Menu`, `BahanBaku`, `Resep`, dan `Restock` (tambahan stok bahan, bukan stok akhir).
- Setiap baris divalidasi dan diklasifikasikan sebagai baris baru, baris yang bertentangan dengan data yang ada, atau baris error, lalu ditampilkan sebagai rencana impor sebelum diterapkan.
- Kategori baru dibuat otomatis ketika belum tersedia.
- Stok menu yang sudah ada tidak pernah ditimpa. Stok bahan baku yang dipilih **Timpa** menjadi sama dengan kolom `Stok` di sheet `BahanBaku`; sel kosong tidak mengubah stok.
- Ketika sheet `Resep` terisi, nilai tersebut yang dipakai dan mengalahkan nilai `modal` manual pada sheet menu.
- Pemrosesan Excel memakai modul `xlsx` yang diimpor secara dinamis di `src/utilities/excelImport.js`.

## Piutang dan penyelesaian transaksi

- Open bill yang belum dibayar dapat dibayar sebagian atau diselesaikan di lain waktu.
- Penyelesaian transaksi (`trx-settle`) memproses pelunasan dan memperbarui status open bill menjadi transaksi selesai.
- Riwayat open bill dan transaksi selesai dapat dibedakan dari statusnya.

## Peringatan stok menipis

- Panel peringatan stok pada halaman Kelola Menu yang memisahkan item habis (`stok` sama dengan 0) dan item menipis.
- Ambang batas stok menipis diatur dari Settings → Kasir → Keranjang & Harga dan dibatasi ke rentang 1 sampai 999, dengan default 5.
- Item dengan stok tanpa batas (`stok` bernilai `null`) tidak pernah memicu peringatan. Nilai `NaN` dan `Infinity` tidak diperlakukan sebagai stok yang valid.
- Menu ber-resep tidak masuk panel ini karena restocknya dilakukan pada bahan baku.
- Saran jumlah pembelian ulang untuk tiap item: cukup untuk mengisi stok sampai tiga kali batas stok menipis.
- Ekspor daftar pengisian ulang ke CSV.

## Pengguna

- Pengelolaan pengguna dari Settings pada tab Kelola Pengguna, termasuk menambah pengguna dan menghapus pengguna.
- Akun `admin` dan pengguna yang sedang aktif tidak dapat dihapus.
- Setiap pengguna dapat mengubah password miliknya sendiri dari Settings.

## Struk dan printer

- Preview struk sebelum transaksi dicetak, dan Preview Resi pada Settings → Kasir → Struk.
- Dua Gaya Resi: `Warung` dan `Resto`. Header dan footer kustom ikut tercetak pada printer thermal.
- Catatan item tampil di bawah nama item. Struk Bluetooth Android belum mendukung Gaya Resi dan catatan item.
- Printer thermal melalui ESC/POS dan `node-thermal-printer`.
- Baris item menampilkan total di sisi kanan, harga dasar di bawah nama, lalu rincian modifier. Total baris tetap mencakup penyesuaian modifier.
- Printer sistem atau printer PDF melalui API print Electron.
- Lebar kertas yang dapat diatur. Kode printer membatasi nilai ke rentang 30 sampai 210 mm, dengan default 80 mm.
- Ketebalan cetak 100% sampai 200% dengan default 150% (desktop, tidak berlaku untuk PDF).
- Kompatibilitas format 58 mm dan 80 mm melalui jumlah karakter per baris yang disesuaikan.
- Isi struk dapat mencakup logo, nama warung, alamat, telepon, waktu, nomor transaksi, kasir, pelanggan, metode pembayaran, item, tambahan minuman, subtotal, diskon, service, pajak, total, pembayaran, kembalian, gambar QRIS, dan catatan footer.
- Nama warung pada struk mengikuti nilai yang diisi pengguna di Settings, bukan label umum.
- Baris pelanggan hanya muncul ketika nama pelanggan tersedia, dan menampilkan nama beserta telepon jika nomor telepon ada.
- Gambar QRIS yang diunggah pengguna pada pengaturan QRIS tampil pada struk ketika pembayaran memakai metode QRIS. Ukurannya menyesuaikan otomatis tanpa terpotong.
- Pajak dan service hanya muncul pada struk ketika diaktifkan di Settings.
- Printer dipilih dari Settings. Printer PDF tidak diproses sebagai printer thermal ESC/POS.
- **Cash Drawer (desktop):** perintah RAW ESC/POS dikirim ke nama printer Windows yang dipilih; tidak bergantung pada fitur drawer dari driver vendor. Pembukaan otomatis hanya terjadi setelah pembayaran berhasil jika label metode pembayaran adalah tepat `Cash` atau `Tunai` (tanpa membedakan kapitalisasi). Admin juga dapat membuka laci secara manual dari layar Kasir.
- Pengaturan Cash Drawer menyediakan pin 2/pin 5 dan mode ESC/POS standar/real-time alternatif. Tombol tes hanya memastikan perintah terkirim, bukan mendeteksi laci terbuka.
- Aplikasi tidak dapat mendeteksi port RJ11/RJ12, kabel, atau laci. Pastikan printer memiliki port DRAWER/DK/CD, tegangan laci 12V/24V sesuai printer, dan kabel terhubung ke port printer (bukan ke PC). Fitur ini tidak tersedia pada Android.

## Settings

![Jendela Pengaturan pada tab Printer (tangkapan layar v1.5.0)](<../Pictures/Settings Modal.png>)

Settings ditampilkan sebagai modal dengan 8 kategori: Warung, Pembayaran (Metode Bayar, QRIS), Kasir (Struk, Keranjang & Harga, Tag & Modifier), Perangkat (Printer, KDS), Pengguna, Data (Backup, Sync Cloud, Tempat Sampah), Tampilan & Fitur (Ukuran Huruf, Fitur Lanjutan), serta Pembaruan & Bantuan (Pembaruan, Lisensi, Laporkan Bug). Isi tiap bagian:

| Tab | Isi |
| --- | --- |
| `Printer` | Daftar printer, pemilihan printer, lebar kertas struk, dan ketebalan cetak. |
| `Tag & Modifier` | Mengelola tag kategori dan grup modifier, termasuk opsi wajib dan **Multi Opsi**. |
| `Warung` | Nama warung, alamat, dan nomor telepon yang tampil di struk. |
| `Metode Bayar` | Metode pembayaran beserta kategori cash, QRIS, atau custom. |
| `QRIS` | Gambar QRIS per metode pembayaran yang sesuai. |
| `Struk` | Preview Resi, Gaya Resi, header/footer, serta field checkout dan struk. |
| `Keranjang & Harga` | Diskon bertingkat, diskon manual, pajak dan service, Kode & Kategori, serta batas stok menipis. |
| `Backup` | Backup, restore, dan pemeriksaan data. |
| `Pengguna` | Menambah dan menghapus pengguna, serta mengubah password. |
| `Fitur Lanjutan` | Master switch dan saklar tiap fitur: laporan tambahan (Insight, PDF, Cash Flow, Presensi), Loyalty Tier beserta basisnya, Resep & Bahan Baku, Database Supplier, dan pilihan **Saat bahan habis**. |
| `Sync Cloud` | Mengaktifkan atau menghentikan DEN POS Monitoring, pairing perangkat, dan status pengiriman. |
| `KDS` | Pengaturan layar dapur. |
| `Ukuran Huruf` | Ukuran huruf dan tampilan dari 70% sampai 130%. Hanya di aplikasi desktop. |
| `Tempat Sampah` | Transaksi yang dihapus, dapat dipulihkan selama 30 hari. |
| `Lisensi` | Status dan sisa waktu lisensi perangkat. |
| `Pembaruan` | Versi terpasang, status dan progres unduhan, tombol **Cek Pembaruan** dan **Restart & Pasang**, serta pilihan **Ikut versi beta**. Tidak tampil di Android. |
| `Laporkan Bug` | Membuka issue GitHub yang sudah terisi tulisan admin, versi aplikasi, dan versi Windows. Perlu akun GitHub. Tidak tampil di Android. |

Catatan:

- Nama warung memakai nilai yang diisi pengguna, sehingga struk menampilkan nama tempat usaha dan bukan label umum.
- Metode pembayaran dapat ditambah dan dihapus, dengan minimal satu metode aktif.
- Field struk dapat ditambah, diubah, diwajibkan, atau dihapus, termasuk field bawaan seperti nomor meja dan jumlah pax.
- Fitur Table, Pax, dan nama pelanggan mengatur informasi yang ditampilkan pada checkout dan modal resi; metrik Pax pada Laporan hanya muncul saat fitur Pax aktif.
- Diskon bertingkat dan kategori pengeluaran shift tetap dikelola dari Settings.
- Basis tier loyalty (`Transaksi` atau `Lifetime`) diatur dari tab Fitur Lanjutan.
- Tab Fitur Lanjutan mengatur master switch dan tiap fitur lanjutan; halaman Fitur Lanjutan dan pengaturan Presensi hanya dapat diakses oleh admin.
- Cash Drawer desktop dikonfigurasi pada tab Printer; konfirmasi port RJ11/RJ12 wajib sebelum tes, pembukaan otomatis, atau tombol manual tersedia.

## Backup dan restore

![Panel backup dan restore](<../Pictures/Backup & Restore.png>)

- Backup dibuat dari panel pada tab Backup dan disimpan sebagai satu file `.denposbak` (SQLite). File backup JSON versi lama tetap dapat dipulihkan.
- Backup mencakup penyimpanan data utama: menu, kategori, settings, pengguna, pelanggan, QRIS, open bill, shift, transaksi, log aktivitas, dan logo, serta data Fitur Lanjutan (resep, bahan baku, supplier, loyalty tiers).
- Item menu dibaca dari tabel `products` di SQLite, bukan dari `menu.json` yang hanya cermin/bisa basi. Transaksi dan shift juga dibaca dari SQLite.
- File backup dapat divalidasi dan diringkas sebelum dipulihkan.
- Pemulihan selalu menulis snapshot pengaman `pre-restore_*` di folder `json-backups` sebelum mengubah data.
- Snapshot internal dibuat otomatis dan dibatasi hingga 20 file terbaru.
- Setelah pemulihan, aplikasi menyarankan restart.
- Folder data dapat dibuka dari panel backup.

## Lisensi

Aplikasi memeriksa lisensi sebelum memuat workspace utama. Lisensi terikat ke hardware ID yang dibaca dari `node-machine-id`.

![Hitung mundur sisa waktu lisensi satu minggu](<../Pictures/Liscense Time Display Example.jpeg>)

- Hardware ID ditampilkan dalam format empat kelompok karakter, dengan sufiks `#N` untuk epoch hasil Regenerate.
- Token lisensi ditandatangani Ed25519 dan berisi `hwid`, `epoch`, `tipe`, `licenseId`, `issuedAt`, dan `expiresAt`. Tipe: `week` (7 hari), `month` (30 hari), `year` (365 hari), `lifetime`.
- Verifikasi signature, expiry, HWID/epoch, dan tombstone hanya di main process (`electron/license.cjs`). Renderer hanya menerima status ringkas.
- Masa trial dihitung dari tanggal terbit. Satu epoch hanya boleh mengonsumsi satu token trial pendek; trial berikutnya memerlukan epoch baru yang disetujui owner.
- State anti-rollback (high-water mark waktu, tombstone, trial per epoch) disimpan di dua lokasi: `userData/.denpos-license/state.json` dan `%LOCALAPPDATA%/DEN POS/license-state/state.json`. Jika jam sistem dimundurkan, lisensi dianggap tidak valid.
- Desktop hanya memuat public key (`electron/license-public-key.cjs`). Private key berada di generator Android internal (`license-generator-android/`), tidak di repositori.
- Pelanggan dengan key HMAC lama harus diterbitkan ulang token Ed25519 sebelum upgrade; jalur HMAC sudah dihapus.
- Enforcement bersifat offline best-effort: pengguna dengan kontrol penuh atas OS tetap dapat memodifikasi binary atau state.
- Tab **Pengaturan → Pembaruan & Bantuan → Lisensi** menampilkan status perangkat: "Perangkat ini memiliki Lisensi Lifetime" untuk lifetime, atau countdown "Sisa waktu lisensi" yang berdetak tiap detik untuk week/month/year.

## Sync Cloud (Web Sync)

Sync Cloud menghubungkan aplikasi kasir desktop (POS) dengan sebuah backend cloud berbasis Supabase, sehingga transaksi yang terjadi di warung dapat dipantau dari web-app terpisah. Fitur ini bersifat opsional: selama DEN POS Monitoring mati, aplikasi tetap berjalan normal secara lokal.

Cara kerja singkat:

- **Gunakan Monitoring** di tab Sync Cloud menyalakan semua koneksi cloud: transaksi, stok, KDS, dan presensi. **Hentikan Monitoring** mematikan semuanya; transaksi tetap antre di komputer dan pairing di server tidak dihapus.
- URL backend terkunci ke server default. Admin dapat menggantinya lewat panel tersembunyi `Ctrl+Shift+U` di tab Sync Cloud. URL pengganti hanya dipakai untuk sinkron perangkat; login admin Presensi tetap ke server default.
- Status pairing mengikuti server. Perangkat yang dicabut atau cabangnya dinonaktifkan langsung terputus; saat offline, status terakhir dipertahankan.
- Setiap perangkat memiliki **identitas perangkat** sendiri (`deviceId` + `deviceSecret`) yang dibuat otomatis dan disimpan secara lokal.
- Perangkat **dipasangkan (pairing)** ke sebuah store pada web-app menggunakan **kode pairing** sekali pakai. Kode ditampilkan oleh POS pada tab Sync Cloud dan dimasukkan pada halaman "Hubungkan Perangkat" di web-app.
- Setelah terpasang, POS **mengirim transaksi yang belum tersinkron secara otomatis setiap 5 menit** (auto-sync). Pengiriman manual juga tersedia.
- Transaksi yang sudah berhasil dikirim ditandai `synced_at` pada database lokal, sehingga tidak dikirim ulang. Transaksi yang gagal **tidak** ditandai, dan akan dicoba lagi pada siklus berikutnya.
- Setiap request ditandatangani dengan **HMAC-SHA256** (`timestamp.nonce.rawBody`) memakai kunci turunan dari device secret; server memverifikasi tanda tangan, batas waktu (300 detik), dan mencegah pengiriman ulang (replay) melalui tabel nonce.

Komponen sisi POS:

| Lokasi | Isi dan fungsi |
| --- | --- |
| `electron/device-identity.cjs` | Membuat, membaca, dan menandatangani identitas perangkat. Credential disimpan base64-JSON di `userData/.pos_device` (di luar `data/`, sehingga tidak ikut backup bisnis). |
| `electron/device-sync-client.cjs` | Klien HTTP (fetch) bertanda tangan untuk register, status, heartbeat, dan upload transaksi. |
| `electron/device-sync-service.cjs` | Menggabungkan identitas + klien, menjadi pemilik status Monitoring, pairing, dan kode pairing (`userData/device-sync.json`), menjalankan timer auto-sync dan pengecekan pairing, dan mendaftarkan IPC. |
| `electron/windows-location.cjs` | Membaca lokasi perangkat lewat Layanan Lokasi Windows untuk pengaturan presensi. |
| `electron/main.cjs` | Membuat `deviceIdentity` + `deviceSync`, menyuntikkan helper database dan `notify`, serta menghentikan auto-sync saat keluar. |
| `src/hooks/useDeviceSync.js` | Menampilkan status dari main process, menjalankan aksi UI, dan berlangganan notifikasi sync. |
| `src/components/modals/settings-tabs/CloudSyncSettingsTab.jsx` | Tab admin Sync Cloud pada modal Settings. |

Komponen sisi cloud (folder `supabase/`):

- `supabase/migrations/0001_init.sql`: tabel `stores`, `devices`, `pairing_codes`, `store_users`, `synced_transactions`, `device_nonces`, beserta RLS dan RPC `pair_device(code)`.
- `supabase/migrations/0002_device_management.sql`: RPC `revoke_device(text)` dan `activate_device(text)`.
- `supabase/migrations/0003_fix_search_path.sql`: perbaikan `search_path` (`public, extensions`) untuk fungsi security definer (pgcrypto).
- `supabase/migrations/0005_kds.sql`: tiket KDS, station, RLS, state machine, rate limit, audit status, dan RPC retensi.
- Migrasi lain di folder yang sama menangani restock (`0004`), presensi (`0006` sampai `0011`), akses cabang (`0012`), penambahan anggota dari POS (`0013`), dan daftar menu pemakai bahan baku (`0014`).
- `supabase/functions/`: Edge Function `devices-register`, `devices-status`, `devices-heartbeat`, `sync-upload`, `stock-exchange`, dan `attendance-exchange`.
- `supabase/functions/kds-create-ticket` dan `kds-cancel-tickets`: endpoint KDS bertanda tangan HMAC.
- `supabase/config.toml`: konfigurasi `verify_jwt=false` untuk fungsi mesin.

Web-app pemantau (`monitoring-frontend/`, React + Vite) tidak ikut di repository ini. Web-app memakai Supabase Auth + RLS pada project yang sama. Halaman utamanya mencakup Laporan, Riwayat, Data Tersinkron, Isi Stok, Perangkat (pairing/revoke), dan Akun. Di Isi Stok, mengetuk nama bahan baku menampilkan menu yang memakainya.

Panduan operasional: [PANDUAN-PHASE-B.md](../supabase/PANDUAN-PHASE-B.md) (setup backend), serta [PLAN-WEBSYNC.md](../updates/PLAN-WEBSYNC.md) dan [PLAN-WEBSYNC-UI-CLOUD.md](../updates/PLAN-WEBSYNC-UI-CLOUD.md) (dokumen desain).

Catatan:

- Jalankan migrasi `0014` sebelum deploy `stock-exchange`, lalu deploy web, dan terakhir rilis POS. Bila POS lebih dulu, daftar menu per bahan baru terkirim saat stok atau resepnya berubah.
- Endpoint Edge Function **tidak** diperbarui otomatis. Deploy `kds-create-ticket` dan `kds-cancel-tickets` saat mengaktifkan KDS.
- Perubahan pada `electron/*.cjs` memerlukan restart aplikasi POS.
- Rotasi credential perangkat mengubah `deviceId` + secret dan melepas pairing, sehingga perangkat harus dipasangkan ulang.
