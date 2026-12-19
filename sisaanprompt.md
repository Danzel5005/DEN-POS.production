
PERAN & ATURAN KERJA
Kamu Senior Software Engineer (Electron). Repo: Danzel5005/DEN-POS.production, branch kerja `master` (pakai commit terbaru). Ikuti alur Engineer: pahami sistem dulu, identifikasi risiko, rencana scalable, baru koding. UX > scalability > kesederhanaan.
- JANGAN git stage/commit/push/publish. Itu bagianku.
- Jangan tebak. Kalau ada yang belum ada/ambigu di kode, berhenti dan laporkan opsinya.
- Ubah seminimal yang aman. Reuse helper yang ada. Jangan refactor di luar area ini.

TUGAS
Ubah "Laporan Tercetak" (tutup shift) menjadi format "LAPORAN TUTUP HARI (POS)" di bawah, untuk DUA jalur cetak yang independen: ESC/POS (`print-receipt-escpos`) dan HTML/preview (`print-receipt`). Banyak data yang belum ada; tambahkan sekalian.

FASE 0 — INVESTIGASI (tanpa koding), lalu BERHENTI & tunggu "lanjut"
1. Petakan alur: UI → IPC → logika → data → cetak untuk laporan tutup shift sekarang.
2. Cek sudah ada atau belum: Pax, diskon, PB1/service, kategori/Tags, HPP/resep, Petty Cash (kas keluar), void, kasir buka/tutup, metode bayar.
3. Laporkan: file terdampak, caller/consumer, risiko, peringatan scalability, dan rencana langkah.

BATASAN TEKNIS (wajib)
- Dua jalur cetak independen. Jangan sentuh perbaikan HTML (`injectReceiptPrintCSS`, `paperH = 1000`). Jangan pakai `executeEscPosInChunks` di jalur ESC/POS (penyebab potong kertas dini).
- Satu "report builder" bersama (data → struktur baris). ESC/POS dan HTML hanya merender. Jangan duplikasi logika (hindari kasus `getCategoryName` vs `getCategoryLabel`).
- Hitung dari SEMUA transaksi shift lewat IPC khusus, BUKAN dari state paginasi (bug `ViewLaporan.jsx` P0).
- Keamanan Electron: contextIsolation aktif, preload.js hanya expose fungsi sempit + validasi input. Heavy work tetap di main/worker.
- Data baru: ikuti storage yang ada, migrasi aman, data lama tetap terbaca dengan default wajar. Simpan snapshot tarif PB1/service per transaksi agar ubah setting tidak mengubah laporan lama.
- Fitur diskon yang ada: hitungan JANGAN diubah. Hanya tambah field `jenisDiskon`.
- Rupiah format `1.700.000`; negatif/diskon dalam kurung `(80.000)`; desimal koma `6,6%`.
- Lebar 58mm (±32 kolom) dan 80mm (±48 kolom): layout menyesuaikan, label panjang di-wrap, angka rata kanan.

DATA BARU YANG HARUS DITAMBAH
1. Jenis shift: dipilih kasir saat BUKA shift: NORMAL / TANPA TRANSAKSI / PERBAIKAN–UJI COBA.
2. Diskon: field `jenisDiskon` (Member=MBR, Voucher=VCR, dll.) pada diskon yang ada. Diskon lama tanpa jenis → tampil dengan nama aslinya.
3. PB1 & service charge: tarif + on/off di Pengaturan admin. Jika off, baris disembunyikan.
4. Kategori Alkohol: lewat fitur Tags (tag kustom). Cek apakah Tags sudah ada di branch. Jika BELUM, jangan bikin sistem paralel: laporkan opsi dulu.
5. Batch EDC: input opsional per transaksi saat bayar, tampil untuk metode non-tunai. Laporan mengelompokkan per metode + batch.
6. Mode checkout "Non-Sales" (tanpa pembayaran): pilih kode (OWN Pemilik, KRY Karyawan, TST Testing/uji coba, KMP Komplain, PRM Promo/endorse, LNY Lainnya), nama penyetuju WAJIB, keterangan WAJIB. Biaya bahan dihitung dari HPP/resep (sudah ada). Non-sales bukan pendapatan, tanpa PB1/service. Ikuti perilaku potong stok transaksi biasa dan laporkan.
7. Void: wajib pilih nama penyetuju.
8. Cetakan ke-N: counter per shift, tersimpan. Cetak pertama = 1, tiap cetak berikutnya +1 (atomik).

TATA LETAK (tiru persis, 80mm; "·" = spasi)
Header tengah: NAMA TOKO / alamat (dari pengaturan) / LAPORAN TUTUP HARI (POS)
Baris label kiri–nilai kanan: Tanggal `18/12/2026 (Jumat)`, Shift No., Buka / tutup POS `11:02 / 21:10`, Kasir buka / tutup `Sari / Sari`, Jenis shift. Di bawahnya teks kecil: (NORMAL / TANPA TRANSAKSI / PERBAIKAN–UJI COBA)
Garis tebal, lalu:
A. SALES (ADA PEMBAYARAN)
 A1. Sales normal: Transaksi / tamu `14 / 33` (tamu = Pax), Makanan, Minuman non-alkohol, Alkohol, Subtotal normal
 A2. Sales dengan diskon: Transaksi / tamu `4 / 8`, Harga menu sebelum diskon, Diskon MBR (member), Diskon VCR (voucher), Subtotal setelah diskon
 TOTAL SALES (harga menu bersih) = subtotal normal + subtotal setelah diskon
 PB1 10% dan Service charge 6,6%: masing-masing dari TOTAL SALES (TIDAK bertingkat). Cek logika pajak yang sudah ada; jika beda, laporkan.
 TOTAL KOTOR = TOTAL SALES + PB1 + service
 Metode bayar: daftar metode yang ada apa adanya (+ "(batch XXXX)" bila ada). TOTAL BAYAR. Selisih vs total kotor = TOTAL BAYAR − TOTAL KOTOR.
B. NON-SALES (TANPA PEMBAYARAN): catatan "Bukan pendapatan. Tanpa PB1 dan service charge."
 Tabel Kode/kategori (qty) | Harga menu | Biaya bahan, 6 baris kode di atas (qty 0 tetap tampil `0 | 0`), TOTAL NON-SALES. Catatan: "Setiap baris wajib: nama penyetuju + keterangan."
 Void (dibatalkan): Jumlah / nilai `1 / 45.000`, Disetujui oleh.
C. PEMAKAIAN BAHAN BAKU: Untuk sales, Untuk non-sales, TOTAL BIAYA BAHAN, Food cost % sales = (biaya bahan untuk sales ÷ TOTAL SALES), 1 desimal koma. Catatan: "Per kategori (makanan / minuman / alkohol) dan per item: lihat lampiran."
D. KAS TUNAI MENURUT SISTEM: Tunai diterima, Kas keluar tercatat di POS (Petty Cash), KAS SEHARUSNYA = tunai − kas keluar. Catatan: "(belum termasuk modal kasir awal)"
Footer tengah: `Dicetak DD/MM/YYYY HH:mm | Cetakan ke-N`
(Teks "Contoh ilustrasi, angka bukan data riil" JANGAN dicetak.)
LAMPIRAN: dicetak otomatis setelah laporan utama (dipotong kertas terpisah/jelas): biaya bahan per kategori (makanan / minuman / alkohol) dan per item.

CEK ULANG (1 pengecekan runnable, tanpa framework)
Self-check dengan fixture ini harus menghasilkan: TOTAL SALES 4.580.000; PB1 458.000; service 302.280; TOTAL KOTOR 5.340.280; TOTAL NON-SALES 570.000 | 175.000; TOTAL BIAYA BAHAN 1.310.000; Food cost 24,8%; KAS SEHARUSNYA = tunai − kas keluar.
Data fixture: normal 3.500.000 (makanan 1.700.000, minuman 1.500.000, alkohol 300.000); diskon: sebelum 1.200.000, MBR 80.000, VCR 40.000; biaya bahan sales 1.135.000.

LAPORAN AKHIR (setelah selesai)
File:baris yang diubah, perubahan perilaku (jika ada), blast radius yang dicek (caller, ESC/POS vs HTML, 58 vs 80mm), data lama yang dimigrasi, checklist uji manual, dan hal yang tidak dikerjakan.