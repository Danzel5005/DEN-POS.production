// Helper waktu murni (tanpa I/O) untuk kolom created_at.
// created_at disimpan dalam format SQL UTC ('YYYY-MM-DD HH:MM:SS') supaya sama
// dengan DEFAULT CURRENT_TIMESTAMP, tetapi nilainya waktu TRANSAKSI asli.

function pad(n) { return String(n).padStart(2, "0"); }

// toSqlUtc — ISO string / Date -> 'YYYY-MM-DD HH:MM:SS' UTC. null bila tidak valid.
function toSqlUtc(value) {
  if (value === undefined || value === null || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

// Awal hari lokal (zona waktu OS) ditambah `addDays` hari, dikembalikan sebagai
// string SQL UTC. `new Date(y, m-1, d)` membuat JS memakai zona OS, termasuk
// rollover akhir bulan/tahun.
function localDayStart(ymd, addDays = 0) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || "").trim());
  if (!m) return null;
  return toSqlUtc(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + addDays));
}

// localDayRangeUtc — rentang [from, to) UTC untuk filter tanggal lokal.
// to = 00:00 lokal HARI SETELAH fTo, jadi batas atas eksklusif. Boleh kosong.
function localDayRangeUtc(fFrom, fTo) {
  return { from: localDayStart(fFrom), to: localDayStart(fTo, 1) };
}

module.exports = { toSqlUtc, localDayRangeUtc };
