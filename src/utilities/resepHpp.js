// resepHpp.js — hitung HPP dari resep (Fase 1, fitur "Resep HPP Otomatis").
//
// Fungsi murni: HPP suatu menu dihitung dari komposisi bahan baku (resep) x
// harga satuan bahan. Data resep disimpan di settings.advancedData.resep
// (map menuId -> [{ bahanId, qty }]), bahan baku dari utilities/bahanBaku.js.
// Flag: advancedFeatures.resepHpp.

import { isUnpaidTrx } from "./calculations.js";
// Logika pemakaian bahan (efek modifier + delta dari item) tinggal di
// electron/bahan-logic.js supaya main process memakai implementasi yang sama
// saat memotong stok. Re-export menjaga import lama tetap jalan.
import {
  recipeEffectsFromSnapshot,
  hasRecipeEffects,
  hasCustomRecipe,
  effectiveRecipeQuantities,
  bahanDeltasFromItems,
} from "../../electron/bahan-logic.js";

export { recipeEffectsFromSnapshot, hasRecipeEffects, hasCustomRecipe, effectiveRecipeQuantities, bahanDeltasFromItems };

// Hitung HPP satu resep. resep: [{ bahanId, qty }]. bahanList: array bahan baku.
export function hppFromResep(resep = [], bahanList = []) {
  const map = new Map(
    (Array.isArray(bahanList) ? bahanList : []).map((b) => [String(b?.id || "").trim(), b])
  );
  let hpp = 0;
  const missing = [];
  for (const line of Array.isArray(resep) ? resep : []) {
    const id = String(line?.bahanId || "").trim();
    const qty = Number(line?.qty || 0);
    if (!id || qty <= 0) continue;
    const bahan = map.get(id);
    if (!bahan) {
      missing.push(id);
      continue;
    }
    hpp += qty * Number(bahan.hargaSatuan || 0);
  }
  return { hpp: Math.round(hpp), missing };
}

// HPP seluruh menu: map menuId -> resep. Return map menuId -> { hpp, missing }.
export function hppForMenus(resepMap = {}, bahanList = []) {
  const out = {};
  for (const menuId of Object.keys(resepMap || {})) {
    out[menuId] = hppFromResep(resepMap[menuId], bahanList);
  }
  return out;
}

// Margin kotor sebuah menu bila HPP dari resep diketahui.
export function marginFromResep(hargaJual = 0, resep = [], bahanList = []) {
  const { hpp } = hppFromResep(resep, bahanList);
  const jual = Number(hargaJual || 0);
  const profit = jual - hpp;
  return { hpp, profit, marginPct: jual > 0 ? profit / jual : 0 };
}

// HPP per sale unit, using the immutable recipe effects and skipped ingredients
// (tanpaBahan) stored in the item.
export function hppForItem(item = {}, resep = {}, bahanList = []) {
  const menuId = String(item?.id ?? "").trim();
  const lines = Array.isArray(resep?.[menuId]) ? resep[menuId] : [];
  const quantities = effectiveRecipeQuantities(lines, item?.modifierSnapshot, item?.tanpaBahan);
  const bahanMap = new Map((Array.isArray(bahanList) ? bahanList : [])
    .map((bahan) => [String(bahan?.id ?? "").trim(), bahan]));
  let hpp = 0;
  const missing = [];
  for (const [bahanId, qty] of quantities) {
    const bahan = bahanMap.get(bahanId);
    if (!bahan) {
      missing.push(bahanId);
      continue;
    }
    hpp += qty * Number(bahan.hargaSatuan || 0);
  }
  return { hpp: Math.round(hpp), missing };
}

// modalInfo — sumber modal efektif per SATUAN DASAR untuk transaksi baru,
// laporan, dan UI. Resep dianggap VALID bila punya ≥1 baris { bahanId, qty > 0 }
// dan semua bahannya masih ada. Fitur mati / resep tidak valid → modal manual.
// Menerima item katalog maupun baris keranjang/trx (modifierSnapshot ikut
// dihitung lewat hppForItem, termasuk recipeEffects). Fungsi murni tanpa React.
export function modalInfo(menuItem, { enabled = false, resep = {}, bahanList = [] } = {}) {
  const manual = Number(menuItem?.modal) || 0;
  const key = String(menuItem?.id ?? "").trim();
  const lines = Array.isArray(resep?.[key]) ? resep[key] : [];
  const hasResep = lines.some((line) => String(line?.bahanId || "").trim() && Number(line?.qty) > 0);
  if (!enabled || !hasResep) return { modal: manual, fromResep: false, hasResep, missing: [] };
  const { hpp, missing } = hppForItem(menuItem, resep, bahanList);
  if (missing.length) return { modal: manual, fromResep: false, hasResep, missing };
  return { modal: hpp, fromResep: true, hasResep, missing: [] };
}

// effectiveModal — resolver tunggal modal efektif (angka saja).
export function effectiveModal(menuItem, options) {
  return modalInfo(menuItem, options).modal;
}

// bahanDeltasFromItems — lihat electron/bahan-logic.js (satu sumber logika,
// dipakai juga oleh main process). Di-re-export di atas.

// bahanStockRows — baris bahan baku untuk CSV Laporan Stok.
//
// Menggabungkan dua sumber pemakaian:
//  - resep (settings) → "Dipakai di Menu" berisi LABEL menu, bukan id.
//  - transaksi periode → Qty Terjual / Qty Gratis (qty bahan terpakai).
//
// Resep yatim (menu sudah dihapus) TIDAK ditampilkan: dulu id-nya bocor ke
// laporan sebagai "Menu c_1794066113243_27". Bahan yang hanya dipakai menu
// terhapus pun tidak ikut muncul karena memang tidak dipakai lagi.
//
// Return: [{ ...bahan, dipakai: string[], qty, qtyGratis }] urut bahanBaku.
export function bahanStockRows({ resep = {}, bahanBaku = [], menu = [], trxs = [] } = {}) {
  const nameMap = new Map(
    (Array.isArray(menu) ? menu : []).map((m) => [String(m?.id ?? "").trim(), String(m?.nama || "").trim()])
  );
  const used = new Map();
  const addUse = (bahanId, nama) => {
    const id = String(bahanId || "").trim();
    if (!id || !nama) return;
    if (!used.has(id)) used.set(id, new Set());
    used.get(id).add(nama);
  };

  for (const [menuId, lines] of Object.entries(resep || {})) {
    const nama = nameMap.get(String(menuId).trim());
    if (!nama) continue; // menu terhapus → jangan tampilkan key/id-nya
    for (const line of Array.isArray(lines) ? lines : []) {
      if (Number(line?.qty) > 0) addUse(line?.bahanId, nama);
    }
  }

  const list = Array.isArray(trxs) ? trxs : [];
  const consumed = new Map(); // bahanId -> { qty, qtyGratis }
  for (const trx of list) {
    const gratis = isUnpaidTrx(trx);
    for (const item of Array.isArray(trx?.items) ? trx.items : []) {
      const deltas = bahanDeltasFromItems([item], resep, 1);
      const entries = Object.entries(deltas);
      if (!entries.length) continue;
      const nama = String(item?.nama || "").trim();
      for (const [bahanId, qty] of entries) {
        addUse(bahanId, nama);
        const entry = consumed.get(bahanId) || { qty: 0, qtyGratis: 0 };
        entry.qty += qty;
        if (gratis) entry.qtyGratis += qty;
        consumed.set(bahanId, entry);
      }
    }
  }

  return (Array.isArray(bahanBaku) ? bahanBaku : [])
    .filter((b) => b && b.id && used.has(String(b.id).trim()))
    .map((b) => {
      const id = String(b.id).trim();
      const entry = consumed.get(id) || { qty: 0, qtyGratis: 0 };
      // Qty bahan bisa pecahan (kg/liter); 3 desimal cukup untuk laporan.
      const round = (value) => Math.round(value * 1000) / 1000;
      return {
        ...b,
        dipakai: [...used.get(id)].sort((a, c) => a.localeCompare(c)),
        qty: round(entry.qty),
        qtyGratis: round(entry.qtyGratis),
      };
    });
}

// bahanBakuUsage — daftar resep (menu) yang memakai sebuah bahan baku.
// Dipakai modal detail bahan baku: "di resep mana saja bahan ini dipakai".
//
// bahanId : id bahan baku yang dicari.
// resep   : map menuId -> [{ bahanId, qty }].
// menu    : daftar menu [{ id, nama }] untuk label nama menu.
// Return  : [{ menuId, nama, qty }] terurut nama menu (A-Z); qty = per 1 porsi.
export function bahanBakuUsage(bahanId = "", resep = {}, menu = []) {
  const key = String(bahanId || "").trim();
  if (!key) return [];
  const resepMap = resep && typeof resep === "object" && !Array.isArray(resep) ? resep : {};
  const nameMap = new Map(
    (Array.isArray(menu) ? menu : []).map((m) => [String(m?.id ?? "").trim(), String(m?.nama || "").trim()])
  );
  const out = [];
  for (const menuId of Object.keys(resepMap)) {
    const lines = Array.isArray(resepMap[menuId]) ? resepMap[menuId] : [];
    const hits = lines.filter((l) => String(l?.bahanId || "").trim() === key);
    if (hits.length === 0) continue;
    // Menu tak dikenal (mis. sudah dihapus) tetap ditampilkan dengan nama
    // placeholder supaya resep yang masih menunjuk ke sana tidak "hilang".
    const nama = nameMap.get(String(menuId).trim()) || `Menu ${menuId}`;
    const qty = hits.reduce((sum, l) => sum + Number(l?.qty || 0), 0);
    out.push({
      menuId,
      nama,
      qty,
    });
  }
  out.sort((a, b) => a.nama.localeCompare(b.nama));
  return out;
}
