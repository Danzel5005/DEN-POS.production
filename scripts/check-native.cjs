// Dijalankan dengan runtime Electron (ELECTRON_RUN_AS_NODE=1) sebelum packaging.
// better-sqlite3 untuk ABI Node biasa tetap lolos build, tetapi membuat kasir
// gagal membuka database.
const Database = require("better-sqlite3");
const { v } = new Database(":memory:").prepare("SELECT sqlite_version() AS v").get();
require("node-hid");
console.log(`Modul native OK (SQLite ${v}, Electron ABI ${process.versions.modules})`);
