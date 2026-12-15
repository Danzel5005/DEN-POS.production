// Re-export — implementasi pindah ke electron/db/ (Fase 8). Path lama tetap
// dipakai electron/db.test.cjs dan modul lain, jadi dipertahankan.
module.exports = require("./db/migrations.cjs");
