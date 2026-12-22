// bahanBaku.js — stok bahan mentah (Fase 1, fitur "Bahan Baku").
//
// Fungsi murni untuk menghitung status stok bahan baku. Logika inti
// (normalizeBahan, applyBahanDelta) tinggal di electron/bahan-logic.js supaya
// main process memakai implementasi yang PERSIS sama saat memotong stok di
// transaksi SQLite. File ini me-re-export agar import lama tidak berubah.
// Flag: advancedFeatures.bahanBaku.

import { normalizeBahan, applyBahanDelta } from "../../electron/bahan-logic.js";

export { normalizeBahan, applyBahanDelta };

export const DEFAULT_BAHAN_BAKU = [];

// Daftar bahan yang stoknya di bawah (atau sama dengan) minStok.
export function lowStockBahan(list = []) {
  return (Array.isArray(list) ? list : [])
    .map(normalizeBahan)
    .filter((b) => b.nama && b.minStok > 0 && b.stok <= b.minStok);
}

// Nilai total persediaan bahan baku (stok * hargaSatuan). Stok minus = tidak ada barang.
export function totalNilaiBahan(list = []) {
  return (Array.isArray(list) ? list : [])
    .map(normalizeBahan)
    .reduce((sum, b) => sum + Math.max(0, b.stok) * b.hargaSatuan, 0);
}
