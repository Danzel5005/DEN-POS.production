// Domain module — dipindah apa adanya dari electron/db.cjs (Fase 8).
// Dependensi bersama masuk lewat `ctx` yang dirakit ./index.cjs.

function create(ctx) {
  // Ganti SELURUH isi `table`: DELETE + semua INSERT di dalam SATU transaksi.
  // Sebelumnya DELETE di luar transaksi, jadi crash/mati lampu setelah DELETE
  // meninggalkan tabel kosong permanen. better-sqlite3 mendukung transaksi
  // bersarang (savepoint), jadi aman dipanggil dari dalam transaksi lain.
  function replaceAll(table, items, insertRow) {
    const list = Array.isArray(items) ? items : [];
    ctx.db.transaction((rows) => {
      ctx.db.exec(`DELETE FROM ${table}`);
      rows.forEach((item) => insertRow(item));
    })(list);
  }


  return { replaceAll };
}

module.exports = { create };
