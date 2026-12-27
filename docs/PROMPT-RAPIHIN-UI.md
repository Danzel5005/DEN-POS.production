# Prompt: rapikan UI/UX DEN POS

Salin semua teks di bawah garis ke sesi Claude Code baru di repo ini. Pasang plugin-nya dulu:

```
/plugin marketplace add https://github.com/miqdadbadjuber/anti-slop
/plugin install antislop@anti-slop
```

Kerjakan satu fase per sesi. Ganti angka fase di baris pertama prompt.

---

Kerjakan **Fase 1** dari rencana di bawah. Berhenti setelah fase itu selesai dan laporkan hasilnya.

Pakai antislop mode **during** untuk sesi ini. Muat skill `antislop`, `antislop-ui`, `antislop-human`, `antislop-layoutmobile`, dan `antislop-copywriting`. Audit sudah dilakukan (v1.5.8), jadi langsung kerjakan. Nomor baris di bawah bisa bergeser; cari ulang lewat isinya.

## Arah desain

DEN POS adalah alat kerja kasir warung, dipakai berjam-jam, sering lewat layar sentuh, kadang di ruangan silau. Ukuran keberhasilannya: pesanan masuk dan terbayar dengan cepat tanpa salah tekan.

- **Karakter:** tenang, padat tetapi terbaca. Tanpa ilustrasi, gradasi baru, glow, atau animasi hias.
- **Hijau `#1a5c38`** adalah identitas dan warna aksi utama.
- **Oranye `#e87c2a`** hanya untuk satu hal: jalur menuju pembayaran (tombol Bayar dan Konfirmasi Bayar).
- **Merah** hanya untuk aksi merusak dan error. **Kuning tua** untuk peringatan, termasuk stok menipis.
- **Dial antislop:** ENERGY 1, RHYTHM 1, MOTION 1. Ini aplikasi kerja, bukan landing page.
- Font tetap font sistem (`Segoe UI`). Jangan menambah dependensi UI, Tailwind, atau pustaka ikon. Ikon yang perlu cukup SVG inline.

## Batasan

- Yang berubah hanya tampilan dan interaksi. Jangan ubah perhitungan harga, stok, shift, pembayaran, IPC, skema database, atau format struk. Satu-satunya pengecualian adalah bug total di Fase 1 nomor 1.
- Hotkey yang ada (K, O, R, L, M, F, P, `/`) tetap berfungsi.
- Aplikasi berjalan di Electron dan WebView Android. Cek keduanya lewat ukuran layar di bagian Verifikasi.
- Jangan menulis ulang semua inline style. Ada sekitar 1.850 `style={` di `src`; ubah hanya yang disentuh fase ini.
- Edit file langsung. Jangan pakai skrip cari-ganti massal untuk warna atau ukuran (R-33).
- Satu commit per nomor. Teks antarmuka memakai Bahasa Indonesia yang singkat.

## Fase 1: bug dan alur kasir

1. **Total Riwayat ikut menghitung transaksi VOID.** `src/views/ViewRiwayat.jsx` baris 228, 261, dan 292 menjumlahkan `t.total` tanpa menyaring void. Dengan data uji 5 transaksi (1 void), Riwayat menampilkan Rp 399.000 dan Laporan Rp 281.000. Pakai `nonVoided` dari `src/utilities/utils.js`, termasuk untuk jumlah pax. Transaksi void tetap tampil di daftar. Tambahkan test.
2. **Tombol bulat ✕ menutupi "Cetak Invoice".** Saat keranjang terbuka, tombol mengambang (`ViewKasir.jsx` baris 195) menindih tombol di panel keranjang, di desktop maupun ponsel. Sembunyikan saat keranjang terbuka; panel sudah punya tombol tutup sendiri.
3. **"Bayar Sekarang" kalah menonjol.** Tombol ini hanya setengah lebar dan ukurannya sama dengan dua aksi lain. Jadikan satu baris penuh, paling bawah, tinggi minimal 48px, dengan total di dalamnya, misalnya "Bayar Rp 72.000". "Simpan Open Bill" dan "Cetak Invoice" menjadi aksi sekunder di atasnya. Pertahankan teks "Proses Tanpa Bayar" untuk mode non-sales dan semua syarat `disabled`.
4. **Tombol keranjang terlalu kecil.** Tombol `-` dan `+` berukuran 16x16px, dan `×` hapus berwarna `#ccc` (kontras 1,61:1). Buat area sentuh minimal 40x40px, dan beri jarak antara hapus dan `+`. Susun ulang baris item menjadi dua baris: nama dan subtotal di atas, harga satuan dan pengatur jumlah di bawah.
5. **Kotak "YKK" tertulis permanen di setiap item keranjang** (baris 299), apa pun nama warungnya. Hapus.
6. **Kartu menu tidak bisa dipakai lewat keyboard.** Kartu di baris 177 adalah `<div onClick>` dengan `<div onClick>` lagi di dalamnya. Jadikan satu `<button type="button">` per kartu, pakai `disabled` saat habis, dan ganti tombol `+` di dalamnya dengan penanda visual biasa.
7. **Keranjang yang tertutup masih bisa difokus.** Tab setelah tombol keranjang masuk ke ✕ yang berada di luar layar. Pakai `visibility: hidden` atau `inert` saat tertutup.
8. **Di layar lebar, total selalu terlihat.** Pada lebar 1200px ke atas, tampilkan keranjang sebagai panel tetap di kanan, bukan laci yang menutupi menu. Tombol P tetap bisa menyembunyikannya. Di bawah 1200px perilaku laci tetap, dan tombol mengambangnya menampilkan jumlah item serta total.

## Fase 2: token warna dan teks

1. **Token yang tidak ada.** `COLOR_PALETTE.success`, `successLight`, dan `grayLight` dipakai di `CatModal.jsx` (baris 96, 100, 153) dan `ViewKelola.jsx` (baris 138), tetapi tidak didefinisikan di `src/constants/design.js`. Akibatnya warna di sana tidak muncul. Definisikan, atau ganti dengan token yang sudah ada.
2. **Kontras gagal WCAG AA (minimal 4,5:1).** Hasil ukur dan penggantinya:

   | Dipakai untuk | Sekarang | Rasio | Ganti dengan | Rasio baru |
   | --- | --- | --- | --- | --- |
   | Teks redup di putih | `#888888` | 3,54 | `#5f5f5a` | 6,42 |
   | Teks redup di `#f5f5f0` | `#888888` | 3,24 | `#5f5f5a` | 5,87 |
   | Teks oranye di putih | `#e87c2a` | 2,86 | `#b45309` | 5,02 |
   | Teks di tombol oranye | putih | 2,86 | `#1a1a1a` | 6,09 |
   | Teks merah di `#fef0f0` | `#e84040` | 3,61 | `#c62828` | 5,07 |
   | Label Tunai di `#fff8e0` | `#b87a00` | 3,39 | `#8a5a00` | 5,58 |

   Total belanja memakai warna teks utama, bukan oranye. Ukur setiap pasangan baru dengan alat `check_contrast`.
3. **Teks terlalu kecil.** Ada 225 `fontSize` di bawah 12, sampai ada yang 7px. Di layar keranjang, sekitar 90% teks berukuran 11px atau kurang. Tetapkan 12px sebagai batas bawah, 14px untuk isi di alur kasir, 16px untuk harga, dan 20px untuk total. Naikkan `caption` dan `label` di `TYPOGRAPHY`, lalu hapus pola `label.fontSize - 2` di `PayModal.jsx`.
4. **Radius tidak konsisten.** Selain token, ada angka 3, 5, 6, 7, 9, 10, 14, dan 18. Pakai `sm` untuk badge, `md` untuk tombol, input, dan kartu, `lg` untuk modal.
5. **Satu sumber token.** `index.html` dan `design.js` menyimpan warna yang sama dua kali. Pertahankan `design.js` sebagai sumber, isi CSS variable dari sana saat aplikasi mulai (`main.jsx`), lalu hapus duplikatnya di `index.html`. Nilai di `design.js` tetap hex karena dipakai juga untuk cetak dan grafik.
6. **Fokus keyboard.** `outline: "none"` inline (di `inp` dan 11 tempat lain) mematikan aturan `:focus-visible` di `mobile.css`. Hapus semuanya. Ganti warna ring dari oranye (2,86:1) ke hijau, dan putih untuk elemen di atas latar hijau.
7. **State tombol.** Belum ada gaya hover dan active. Buat kelas `.btn`, `.btn-primary`, `.btn-pay`, `.btn-secondary`, `.btn-danger`, dan `.btn-ghost` lengkap dengan hover, active, focus, dan disabled, lalu pakai di layar yang disentuh. Tombol nonaktif memakai abu-abu, bukan oranye pucat.

## Fase 3: modal

1. Buat satu `src/components/Modal.jsx`: `role="dialog"`, `aria-modal`, judul yang terhubung lewat `aria-labelledby`, fokus terkunci di dalam, Escape untuk menutup, dan fokus kembali ke tombol pemicu. Jangan pakai `<dialog>.showModal()`, karena toast (`position: fixed` di `ModalStack.jsx`) akan tertutup di belakangnya.
2. Pindahkan modal satu per satu, mulai dari `PayModal`, `SettingsModal`, `ConfirmDelModal`, `VoidModal`, `CloseShiftModal`, dan `ReceiptModal`. Ada 18 file di `components/modals/` yang belum menangani Escape sama sekali.
3. Escape dan klik di luar tidak boleh membuang isian yang belum disimpan atau menutup modal saat pembayaran sedang diproses.
4. Hotkey global di `App.jsx` (baris 398 dan seterusnya) tidak boleh berjalan selama ada modal terbuka.
5. `PayModal`: hapus `—` yang tampil di kanan judul saat tidak ada data. Sembunyikan baris "Nama Pelanggan: -" saat kosong. Tambahkan tombol nominal cepat (uang pas dan pecahan di atas total) serta `inputMode="numeric"`. Tampilkan kembalian dengan ukuran besar.
6. Ganti tiga `window.confirm` (`CloudSyncSettingsTab`, `WebAttendanceUsersTab`, `ViewLaporan`) dengan `ConfirmationModal`.

## Fase 4: layar pengelolaan

1. **Header.** Tinggi tombol navigasi hanya 22px. Naikkan ke minimal 36px di desktop. Tandai halaman aktif dengan `aria-current="page"`. Pindahkan unggah dan hapus logo ke Pengaturan > Nama Warung; di header logo cukup tampil. Ganti "Sistem Kasir" dengan nama warung sebagai judul utama. Beri jarak antara "Tutup Shift" dan kontrol lain.
2. **Laporan.** Delapan kartu berukuran sama, satu di antaranya turun sendirian ke baris kedua. Jadikan Pendapatan, Pengeluaran, dan Laba Bersih (dengan margin di bawahnya) angka utama; sisanya daftar ringkas. Pakai warna hanya untuk rugi atau pengeluaran, jangan biru dan kuning tanpa arti. Header kolom angka harus rata kanan seperti isinya. Pemilih shift berupa tombol akan membanjiri layar setelah puluhan shift; ganti dengan dropdown.
3. **Riwayat.** Hapus tulisan "klik untuk lihat resi" di setiap baris. Jadikan baris bisa dibuka dengan keyboard. Perkecil `×` hapus dari 24px dan beri `aria-label`, lalu kelompokkan Ubah Kode, Void, dan Hapus. Sembunyikan "0 pax" saat fitur Pax mati. Jauhkan "Hapus Semua" dari "Unduh CSV".
4. **Kelola Menu.** Hapus dan Hapus Semua Menu saat ini semenonjol Edit. Pindahkan "Hapus Semua Menu" ke menu tambahan bersama impor Excel. Pada kartu, Edit dan Stok Masuk tampil; Hapus menjadi aksi tersier. Label "Stok Masuk" tidak boleh terpotong dua baris.
5. **Pengaturan.** Lima belas tab dalam satu daftar datar. Kelompokkan: Toko (Nama Warung, Metode Bayar, QRIS), Kasir (Tampilan Keranjang, Tag & Modifier, Printer, KDS), Data (Backup, Sync Cloud, Tempat Sampah), Akses (Kelola Pengguna), Aplikasi (Fitur Lanjutan, Status Lisensi, Pembaruan, Laporkan Bug). Cek filter tab khusus Android tetap berlaku.
6. **Form.** Dari 154 input dan select, hanya 5 label yang memakai `htmlFor`. Hubungkan label di setiap form yang disentuh.
7. **Emoji sebagai ikon** (⚙️ 🛒 📅 📄 🟢 🔴 🧾 🔍). Ganti dengan SVG inline yang relevan atau hapus. Status selalu punya teks, tidak hanya warna.
8. **Teks.**
   - "Masukan Pengeluaran" menjadi "Catat Pengeluaran".
   - "Hasil Bersih" mudah tertukar dengan "Laba Bersih"; ganti menjadi "Penjualan setelah diskon".
   - "Table" menjadi "Meja".
   - Samakan "resi", "struk", dan "invoice"; pilih "struk" untuk bukti bayar dan "tagihan" untuk yang belum dibayar.
   - Hapus "Terima kasih berkunjung" dan lokasi data dari footer, karena footer dibaca kasir, bukan pelanggan. Pindahkan lokasi data ke Pengaturan > Backup.

## Fase 5: ponsel dan tablet

1. Header di ponsel memakan sekitar 130px dan baris aksinya terpotong. Sisakan nama warung, status shift, dan satu tombol menu berisi Pengaturan dan Tutup Shift. Navigasi utama pindah ke bilah bawah.
2. Sidebar kategori memakan 116px dari 390px. Ubah menjadi baris yang bisa digeser di atas daftar menu.
3. `mobile.css` menarget elemen lewat urutan (`header > div:nth-of-type(3)`) dan aturan global (`button { min-height: 40px }`), sehingga tombol `-` dan `+` menjadi lonjong. Ganti dengan kelas yang jelas dan hapus `!important` yang tidak lagi perlu.
4. Aturan `font-size: max(16px, 1em)` membuat pemilih jenis shift di header tampil jauh lebih besar daripada teks sekitarnya. Kecualikan yang bukan isian form.
5. Toolbar Laporan dan Kelola Menu menghabiskan sepertiga layar. Tampilkan satu aksi utama, sisanya di menu tambahan.
6. Pengaturan di ponsel: tampilkan daftar kelompok dulu, lalu isinya satu layar penuh.

## Verifikasi (wajib di setiap fase)

1. Jalankan `npx vite`, lalu buka lewat Playwright. Tanpa Electron, aplikasi membaca `localStorage` dan melewati lisensi. Isi data uji pada `ykk_users`, `ykk_cats`, `ykk_menu`, `ykk_trx`, `ykk_settings`, `ykk_shifts` (satu berstatus `open`), dan `ykk_session_user`. Sertakan menu habis, stok menipis, nama panjang, dan satu transaksi void.
2. Ambil screenshot sebelum dan sesudah di 1366x768, 1024x768, dan 390x844. Lihat gambarnya, jangan hanya memastikan file-nya ada.
3. Selesaikan satu transaksi penuh hanya dengan keyboard: cari menu, tambah, ubah jumlah, bayar, tutup struk.
4. Ukur, jangan menebak: tidak ada teks di bawah 12px, tidak ada kontras di bawah 4,5:1, target sentuh di alur kasir minimal 40px, dan tidak ada scroll horizontal pada halaman. Batas 12px dan kontras berlaku mulai Fase 2.
5. `npm test` dan `npm run build` lulus. `license-generator-android/test/cross.test.mjs` butuh `npm ci --prefix license-generator-android --ignore-scripts` lebih dulu.
6. Jalankan Delivery Gate antislop dalam cakupan Scoped.

Mode browser tidak menguji printer, laci kas, backup, atau IPC Electron. Sebutkan itu di laporan sebagai bagian yang perlu dicoba manual di Windows.

## Format laporan

Tulis nomor yang selesai, nomor yang dilewati beserta alasannya, hasil ukur sebelum dan sesudah, dan apa yang perlu saya coba sendiri. Jangan lanjut ke fase berikutnya tanpa persetujuan saya.
