# Pemecahan masalah

[Kembali ke README](../README.md)

## Aplikasi crash, layar error, atau menutup sendiri

Buka **Pengaturan → Pembaruan & Bantuan → Laporkan Bug → Buka File Log**. Di layar "Terjadi kesalahan pada tampilan" ada tombol yang sama. Bila aplikasi tidak bisa dibuka, ambil filenya langsung: tekan `Win + R`, ketik `%APPDATA%\kasir-warung\logs`, lalu Enter.

- `crash.log` berisi waktu, versi aplikasi, dan pesan error. File lama ada di `crash.log.old`. Masing-masing paling besar 512 KB.
- Token, lisensi, email, nomor panjang, teks dalam tanda kutip ganda, dan nama folder pengguna disensor otomatis. Nama yang tertulis polos di pesan error tidak bisa dikenali, jadi baca dulu isinya sebelum dikirim.
- Mati listrik atau proses yang dimatikan paksa tidak meninggalkan catatan.

## Data tidak tampil atau transaksi perlu dipulihkan

1. Tutup aplikasi.
2. Salin seluruh `%APPDATA%\kasir-warung\data\` sebagai backup baru.
3. Periksa `kasir.db`, `trx.wal`, dan `backups/`.
4. Jalankan aplikasi kembali. Recovery WAL dilakukan saat startup.
5. Jangan mengedit SQLite atau JSON secara manual sebelum membuat salinan.

## Stok menu berbeda dari angka yang pernah diisi

- Menu yang memiliki resep memakai stok otomatis dari bahan baku selama Resep & Bahan Baku menyala. Ubah stok bahannya, bukan stok menunya.
- Stok bahan minus berarti bahan dijual saat stoknya sudah habis. Lakukan restock atau perbarui sisa stok bahan tersebut.

## Printer thermal gagal

- Pastikan printer terlihat di Windows dan dipilih dari Settings.
- Pastikan printer bukan printer PDF atau virtual ketika memakai jalur ESC/POS.
- Pastikan ukuran kertas Settings sesuai dengan printer.
- Periksa log Electron untuk pesan koneksi printer atau driver RAW.

## Scanner barcode gagal

- Pastikan scanner mengirim input keyboard dengan suffix Enter atau terdeteksi sebagai USB HID.
- Pastikan barcode menu tersimpan sesuai nilai yang dipindai.
- Jalur keyboard wedge adalah jalur utama; pembacaan HID mentah hanya fallback dan bergantung pada perangkat serta driver.

## Native dependency gagal dipasang

- Hapus `node_modules` hanya setelah memastikan tidak ada perubahan lokal yang perlu disimpan, lalu jalankan `npm install` kembali.
- Pastikan Node.js, Python, dan Visual Studio Build Tools kompatibel dengan `node-gyp`.
- Jalankan `npm rebuild` atau `npx @electron/rebuild -f -w node-hid` setelah perubahan versi Electron.

## Lisensi tidak cocok setelah pindah perangkat

Lisensi memang terikat hardware ID dan epoch. Catat Hardware ID yang tampil pada layar aktivasi, lalu terbitkan token Ed25519 baru dari generator internal sesuai epoch perangkat. Jangan menyalin file state lisensi dari komputer lain sebagai solusi.

## Backup atau restore gagal

- Pastikan file backup berekstensi `.denposbak`, atau file JSON dari versi lama. Gunakan preview sebelum memulihkan.
- Tutup aplikasi sebelum mengganti berkas data secara manual.
- Setelah restore, jalankan ulang aplikasi sesuai anjuran restart pada panel backup.
- Snapshot pengaman dan snapshot internal dapat diperiksa dari folder data aplikasi.

## Transaksi void tidak muncul atau hilang dari laporan

- Void hanya dapat dilakukan oleh admin, dan transaksi yang sudah void tidak dapat diproses ulang.
- Transaksi void tetap terlihat pada Riwayat dengan label `VOID`, tetapi sengaja dikeluarkan dari total laporan keuangan serta seluruh ekspor CSV.
- Nilai laporan yang lebih kecil setelah void adalah perilaku yang benar, bukan kehilangan data.

## Fitur lanjutan tidak muncul

- Pastikan master switch fitur lanjutan menyala di Settings → Tampilan & Fitur → Fitur Lanjutan. Halaman Fitur Lanjutan, tombol navigasi, dan hotkey `F` hanya tampil ketika master switch aktif.
- Pastikan pengguna yang login memiliki peran admin. Halaman Fitur Lanjutan bersifat khusus admin.
- Grup per fitur (laporan tambahan, fitur pelanggan tambahan, bahan baku/supplier/harga) menyala secara terpisah. Aktifkan grup yang sesuai agar bagian terkait muncul di Kasir dan Laporan.
- Ketika basis tier loyalty diatur ke `Lifetime`, tier dihitung dari agregasi total belanja pelanggan melalui query `customer-totals`. Pastikan transaksi pelanggan tersebut sudah tersimpan pada database.

## Impor Excel gagal atau sebagian baris ditolak

- Pastikan file berekstensi `.xlsx` dan memiliki sheet bernama `Menu`, `BahanBaku`, `Resep`, atau `Restock`.
- Baris yang bertentangan dengan data yang ada ditandai sebagai konflik dan baris tidak valid ditandai sebagai error pada rencana impor, bukan langsung diterapkan.
- Stok menu yang sudah ada tidak ditimpa oleh file impor; perbarui lewat pengelolaan menu. Stok bahan baku ditimpa hanya bila baris dipilih **Timpa** dan sel `Stok` diisi.
- Ketika sheet `Resep` terisi, nilai HPP mengikuti resep dan mengabaikan kolom `modal` manual pada sheet menu.
