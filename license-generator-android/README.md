# DEN POS License Generator (Android, internal)

Generator token lisensi Ed25519 untuk DEN POS. **Hanya untuk owner.** Jangan pernah membagikan APK ini ke pengguna POS: seed penandatangan ada di dalam APK.

## Format token

`base64url(payload JSON) + "." + base64url(signature Ed25519)`

Payload (urutan kunci tidak penting, tetapi set kunci harus persis ini):

```json
{
  "v": 1,
  "hwid": "A1B2C3D4E5F67890",
  "epoch": 1,
  "tipe": "week | month | year | lifetime",
  "licenseId": "LIC-XXXXXXXXXXXX",
  "issuedAt": "2026-01-01T00:00:00Z",
  "expiresAt": "2026-01-08T00:00:00Z"
}
```

- `expiresAt: null` hanya untuk `lifetime`.
- Masa trial dihitung dari `issuedAt` (7/30/365 hari), bukan dari aktivasi pertama.
- Satu epoch hanya boleh mengonsumsi **satu** token `week`/`month`/`year`. Token tipe lain pada epoch yang sama ditolak desktop.
- Desktop memverifikasi signature atas byte payload, mencocokkan HWID + epoch, lalu menyimpan tombstone `licenseId`.

## Alur owner

1. Pengguna mengirim Hardware ID dari layar aktivasi (`A1B2-...-7890`, atau `...#2` setelah regenerate).
2. Buka app → masukkan HWID → **Setujui epoch ini**.
3. App menampilkan empat token (1 minggu, 1 bulan, 1 tahun, lifetime) dan mencatat epoch di riwayat.
4. Kirim satu token yang dipilih pengguna. Untuk trial baru setelah habis, pengguna menekan **Regenerate HWID**, lalu ulangi dengan HWID `#2`, `#3`, dst.

Riwayat lokal bisa di-export/import sebagai JSON. Import hanya menambah epoch yang belum ada; tidak menurunkan epoch dan tidak menerbitkan token.

## Build

Butuh Node 20+, JDK 17+, Android SDK. Dari folder ini:

```powershell
npm install
node scripts/generate-keypair.mjs     # sekali saja; JANGAN diulang setelah ada lisensi terbit
npm run build                          # isi www/ dari src/ + seed privat
npx cap sync android
cd android; .\gradlew.bat assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`

Untuk rilis, buat keystore Android sendiri dan konfigurasi signing release; tanpa itu APK release tidak bisa di-install.

## Kunci

- Private seed: `.signing-key.json` (gitignored) atau env `DENPOS_SIGNING_SEED` saat build.
- Public key desktop: `../electron/license-public-key.cjs`.
- **Backup `.signing-key.json` di tempat aman.** Jika hilang, semua token baru tidak akan cocok dengan desktop. Jika bocor, terbitkan keypair baru dan rilis desktop dengan public key baru; lisensi lama harus diterbitkan ulang.

## Batas keamanan

Seed tertanam di APK. Siapa pun yang memegang APK bisa mengekstraknya. Karena itu APK ini hanya untuk perangkat owner, bukan untuk distribusi. Enforcement desktop bersifat offline best-effort: pengguna dengan kontrol penuh atas OS tetap bisa memodifikasi binary atau state.
