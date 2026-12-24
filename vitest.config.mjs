import { defineConfig } from 'vitest/config';

// Test tanggal lokal ditulis untuk zona waktu kasir. Diatur di sini karena Git
// Bash di GitHub Actions tidak meneruskan TZ dari workflow ke Node.
process.env.TZ = 'Asia/Jakarta';

export default defineConfig({
  test: {
    environment: 'node',
  },
});