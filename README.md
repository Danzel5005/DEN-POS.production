# DEN POS

Aplikasi kasir Windows untuk usaha FnB dan warung. Transaksi, stok, dan laporan tersimpan di komputer kasir, jadi warung tetap bisa berjualan saat internet mati.

![Layar kasir DEN POS dengan empat menu terpilih, di sampingnya struk untuk pesanan yang sama dengan total Rp 56.000](Pictures/readme/hero.png)

**[Unduh DEN POS untuk Windows](https://github.com/Danzel5005/DEN-POS.production/releases/latest)** · [Buku panduan](<DEN POS Tutorial.md>) · [Catatan rilis](CHANGELOG.md)

## Mulai memakai

Kamu perlu Windows 10 atau 11 64-bit dengan RAM 4 GB. Printer thermal 58 mm atau 80 mm dan scanner barcode USB boleh menyusul.

1. Unduh `DEN-POS-Setup-<versi>.exe` dari tautan di atas, lalu jalankan. Installer belum bertanda tangan digital, jadi Windows bisa menampilkan peringatan SmartScreen. Pilih **More info**, lalu **Run anyway**, hanya untuk berkas dari halaman rilis itu. Baca [Kebijakan Privasi](electron/kebijakan-privasi.txt) yang tampil, lalu tekan **Setuju** untuk melanjutkan.
2. Buka aplikasi dan salin **Hardware ID** yang tampil.
3. Kirim Hardware ID ke [danzeltampilang@gmail.com](mailto:danzeltampilang@gmail.com) untuk meminta token. Token masa coba juga diminta lewat email ini.
4. Masukkan token, lalu masuk dengan akun awal di [buku panduan](<DEN POS Tutorial.md>). Ganti password bawaannya sebelum mulai berjualan.

Satu token berlaku untuk satu komputer. Sesudah aktif, pembaruan diunduh di latar belakang dan dipasang saat aplikasi ditutup. Jendela **Memperbarui DEN POS...** tampil selama pemasangan dan tertutup sendiri.

## Dari pesanan sampai tutup shift

**Melayani pesanan.** Cari menu atau pindai barcode, tambahkan catatan seperti "tanpa telur", lalu terima tunai, QRIS, debit, atau transfer. Pesanan yang belum dibayar disimpan sebagai Open Bill per meja.

**Mencetak struk.** Struk keluar di printer thermal dengan logo, alamat, dan gambar QRIS milik warungmu. Laci kas bisa terbuka otomatis saat pembayaran tunai (in progress).

**Menutup shift.** Laporan per shift berisi pendapatan, modal, pengeluaran, laba bersih, dan margin. Hasilnya bisa dicetak atau disimpan sebagai CSV.

![Halaman Laporan untuk satu shift: pendapatan Rp 1.451.000, modal Rp 722.000, laba bersih Rp 729.000](Pictures/readme/laporan.png)

## Stok yang ikut berkurang

Stok terpotong saat pesanan dibayar atau disimpan sebagai Open Bill. Menu yang habis atau menipis muncul di daftar restock, lengkap dengan saran jumlah yang perlu ditambah.

Untuk dapur yang memasak dari bahan mentah, isi resep tiap menu. DEN POS lalu menghitung harga modal dan jumlah porsi yang masih bisa dibuat dari sisa bahan.

![Daftar restock di halaman Menu: Tahu Isi habis, Mie Ayam Pangsit sisa 3, Nasi Rames sisa 4](Pictures/readme/stok.png)

<sub>Nama warung, menu, dan angka pada semua gambar adalah data contoh.</sub>

## Fitur yang bisa dinyalakan

Bagian ini mati saat pertama dipasang. Admin menyalakannya dari Pengaturan sesuai kebutuhan.

| Kebutuhan | Fitur |
| --- | --- |
| Memberi diskon pelanggan tetap | Loyalty tier dari total belanja |
| Mencatat pemasok dan harga bahan | Bahan baku, supplier, dan resep |
| Melihat jam ramai dan arus kas | Insight penjualan, cash flow, dan laporan PDF |
| Mengirim pesanan ke dapur | KDS (layar dapur) |
| Memantau penjualan dari luar warung | Sync Cloud ke web-app |
| Mencatat kehadiran karyawan | Presensi lewat web-app, dengan lokasi yang dipilih di peta |

Sync Cloud, KDS, dan Presensi memerlukan internet. Perilaku setiap fitur dijelaskan di [rincian fitur](docs/FITUR.md).

## Data dan backup

Data berada di `%APPDATA%\kasir-warung\data\`. DEN POS membuat backup harian dan menyimpan 30 yang terbaru di komputer yang sama. Agar data selamat bila komputer rusak, buat file `.denposbak` dari **Pengaturan → Data → Backup** dan simpan di flashdisk atau komputer lain.

Transaksi yang terhapus masih bisa dipulihkan dari Tempat Sampah selama 30 hari.

## Tombol cepat

Tombol ini bekerja saat kursor tidak berada di kolom isian.

| Tombol | Aksi | Tombol | Aksi |
| --- | --- | --- | --- |
| `K` | Kasir | `M` | Kelola Menu |
| `O` | Open Bill | `F` | Fitur Lanjutan |
| `R` | Riwayat | `P` | Buka atau tutup keranjang |
| `L` | Laporan | `/` | Cari menu |

## Bila ada masalah

Mulai dari [pemecahan masalah](docs/PEMECAHAN-MASALAH.md) untuk printer, scanner, lisensi, dan backup. Bila belum selesai, laporkan lewat **Pengaturan → Pembaruan & Bantuan → Laporkan Bug** atau [GitHub Issues](https://github.com/Danzel5005/DEN-POS.production/issues). Issue bersifat publik, jadi jangan sertakan data pelanggan atau token lisensi.

## Untuk developer

DEN POS dibangun dengan Electron, React, dan SQLite. Gunakan Node.js 22 di Windows.

```powershell
git clone https://github.com/Danzel5005/.kasir-warung.git
Set-Location .kasir-warung
npm install
npm run electron:dev
```

Jalankan `npm test` sebelum mengirim perubahan. Untuk pekerjaan tampilan saja, `npm run dev` membuka UI di browser tanpa printer, SQLite, dan lisensi.

### Mengganti URL backend (mulai v1.6.7)

Sync Cloud memakai server default dan tidak menampilkan kolom URL. Untuk memakai server Supabase sendiri, login sebagai admin, buka **Pengaturan → Data → Sync Cloud**, lalu tekan `Ctrl+Shift+U`. URL wajib `https://`; `http://` hanya diterima untuk localhost. Setelah diganti, perangkat perlu dipasangkan ulang. **Kembalikan ke Default** ada di panel yang sama. Login admin di Pengaturan Presensi tetap memakai server default.

### Resep baru untuk transaksi lama (mulai v1.6.7)

Mengubah resep menghitung ulang pemakaian bahan semua transaksi lama dan stok bahan baku. Untuk mematikannya, login sebagai admin, buka **Laporan**, tekan `Ctrl+Shift+L`, lalu pilih **Ya**. Pemakaian dan stok kembali ke resep saat transaksi dibayar. Pintasan yang sama menyalakannya lagi.

| Dokumen | Isi |
| --- | --- |
| [Panduan developer](docs/PENGEMBANGAN.md) | Struktur kode, penyimpanan data, test, dan keamanan |
| [Build dan rilis](docs/RILIS.md) | Membuat installer dan pemeriksaan sebelum rilis |
| [UPDATER.md](UPDATER.md) | Cara kerja pembaruan otomatis dan langkah merilis versi |
| [Backend Sync Cloud](supabase/PANDUAN-PHASE-B.md) | Menyiapkan Supabase |

## Lisensi

Kode sumber berlisensi [MIT](LICENSE). Aplikasi yang terpasang tetap memerlukan token aktivasi. Dibuat oleh Danzel Tampilang.
