// stockReport.js — periode & koreksi data lama untuk ekspor CSV laporan.
import { bahanDeltasFromItems } from "../../electron/bahan-logic.js";
import { getShiftDateKey } from "./pettyCash.js";

// Tanggal lokal transaksi (YYYY-MM-DD); timestamp dulu, lalu tgl/blnNum/thn.
export function trxDateKey(trx = {}) {
  return getShiftDateKey({ startTime: trx?.timestamp }) || getShiftDateKey(trx || {});
}

// Saring transaksi menurut tanggal lokal, inklusif di kedua ujung.
export function filterTrxByDate(trxs = [], { from = "", to = "" } = {}) {
  if (!from && !to) return trxs;
  return trxs.filter((trx) => {
    const key = trxDateKey(trx);
    return !!key && (!from || key >= from) && (!to || key <= to);
  });
}

// Periode restok untuk stock-summary: irisan rentang tanggal lokal dengan jam
// shift terpilih. `to` eksklusif; null = tanpa batas.
export function stockPeriod({ from = "", to = "", shift = null } = {}) {
  const localMidnight = (key, addDays) => {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day + addDays).getTime();
  };
  const time = (value) => { const ms = Date.parse(value || ""); return Number.isNaN(ms) ? null : ms; };
  const starts = [from ? localMidnight(from, 0) : null, time(shift?.startTime)].filter((v) => v !== null);
  const ends = [to ? localMidnight(to, 1) : null, time(shift?.endTime)].filter((v) => v !== null);
  return {
    from: starts.length ? new Date(Math.max(...starts)).toISOString() : null,
    to: ends.length ? new Date(Math.min(...ends)).toISOString() : null,
  };
}

export const hasLegacyStock = (summary) => Object.values(summary || {}).some((entry) => entry?.legacy);

// Qty keluar satu transaksi per id item, dengan aturan yang sama seperti kolom
// qty di csvStok (menu dicocokkan lewat nama) dan bahanStockRows (lewat resep).
export const menuOutflow = (menu = []) => {
  const idsByName = new Map();
  for (const m of menu) {
    const nama = String(m?.nama || "").trim();
    if (nama) idsByName.set(nama, [...(idsByName.get(nama) || []), m.id]);
  }
  return (trx) => (trx?.items || []).flatMap((item) =>
    (idsByName.get(String(item?.nama || "").trim()) || []).map((id) => [id, Number(item?.qty) || 0]));
};
export const bahanOutflow = (resep = {}) => (trx) => Object.entries(bahanDeltasFromItems(trx?.items, resep, 1));

// Item lama (dibuat sebelum mutasi stok dicatat): Stok Awal dari main process
// adalah stok tepat sebelum catatan pertama. Penjualan sebelum itu tetap muncul
// di Qty Keluar, jadi ditambahkan kembali ke Stok Awal; tanpa ini Stok Tersedia
// bisa minus. `trxs` harus SEMUA transaksi non-void, bukan hanya periode laporan.
export function withLegacyOutflow(summary, trxs = [], outflowOf) {
  if (!hasLegacyStock(summary)) return summary;
  const extra = {};
  for (const trx of trxs) {
    const at = Date.parse(trx?.timestamp || "");
    for (const [id, qty] of outflowOf(trx)) {
      const legacy = summary[id]?.legacy;
      if (!legacy) continue;
      // Penjualan yang menjadi catatan pertama sudah ada di log.
      if (legacy.ref !== null && String(trx?.id) === String(legacy.ref)) continue;
      if (legacy.sejak && !(Number.isNaN(at) || at < Date.parse(legacy.sejak))) continue;
      extra[id] = (extra[id] || 0) + qty;
    }
  }
  return Object.fromEntries(Object.entries(summary).map(([id, entry]) => [
    id, extra[id] ? { ...entry, stokAwal: Math.round((entry.stokAwal + extra[id]) * 1e6) / 1e6 } : entry,
  ]));
}
