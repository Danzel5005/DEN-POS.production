// resepHpp.js — hitung HPP dari resep (Fase 1, fitur "Resep HPP Otomatis").
//
// Fungsi murni: HPP suatu menu dihitung dari komposisi bahan baku (resep) x
// harga satuan bahan. Data resep disimpan di settings.advancedData.resep
// (map menuId -> [{ bahanId, qty }]), bahan baku dari utilities/bahanBaku.js.
// Flag: advancedFeatures.resepHpp.

import { isFreeTrx } from "./calculations.js";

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

export function recipeEffectsFromSnapshot(snapshot) {
  const effects = [];
  for (const group of Array.isArray(snapshot?.groups) ? snapshot.groups : []) {
    effects.push(...(Array.isArray(group?.optionRecipeEffects) ? group.optionRecipeEffects : []));
    for (const sub of Array.isArray(group?.subOptions) ? group.subOptions : []) {
      effects.push(...(Array.isArray(sub?.recipeEffects) ? sub.recipeEffects : []));
    }
  }
  return effects.filter((effect) => effect && String(effect.bahanId || "").trim()
    && ["exclude", "multiply", "add"].includes(effect.mode));
}

export function hasRecipeEffects(snapshot) {
  return recipeEffectsFromSnapshot(snapshot).length > 0;
}

function effectiveRecipeQuantities(lines, snapshot) {
  const base = new Map();
  for (const line of Array.isArray(lines) ? lines : []) {
    const bahanId = String(line?.bahanId || "").trim();
    const qty = Number(line?.qty || 0);
    if (bahanId && Number.isFinite(qty) && qty > 0) base.set(bahanId, (base.get(bahanId) || 0) + qty);
  }

  const effectsByBahan = new Map();
  for (const effect of recipeEffectsFromSnapshot(snapshot)) {
    const bahanId = String(effect.bahanId).trim();
    const list = effectsByBahan.get(bahanId) || [];
    list.push(effect);
    effectsByBahan.set(bahanId, list);
  }

  const result = new Map();
  const bahanIds = new Set([...base.keys(), ...effectsByBahan.keys()]);
  for (const bahanId of bahanIds) {
    const effects = effectsByBahan.get(bahanId) || [];
    const hasRecipe = base.has(bahanId);
    let qty = base.get(bahanId) || 0;
    // Order is deterministic: exclude clears the recipe baseline, multiply
    // composes on that baseline, then add contributes extra usage (even if no recipe row exists).
    if (hasRecipe && effects.some((effect) => effect.mode === "exclude")) qty = 0;
    if (hasRecipe) {
      qty *= effects
        .filter((effect) => effect.mode === "multiply")
        .reduce((factor, effect) => {
          const value = Number(effect.qty);
          return Number.isFinite(value) && value >= 0 ? factor * value : factor;
        }, 1);
    }
    qty += effects
      .filter((effect) => effect.mode === "add")
      .reduce((sum, effect) => {
        const value = Number(effect.qty);
        return Number.isFinite(value) && value >= 0 ? sum + value : sum;
      }, 0);
    if (qty > 0) result.set(bahanId, qty);
  }
  return result;
}

// HPP per sale unit, using the immutable recipe effects stored in the item.
export function hppForItem(item = {}, resep = {}, bahanList = []) {
  const menuId = String(item?.id ?? "").trim();
  const lines = Array.isArray(resep?.[menuId]) ? resep[menuId] : [];
  const quantities = effectiveRecipeQuantities(lines, item?.modifierSnapshot);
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

<<<<<<< HEAD
=======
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

>>>>>>> Multi-Branch-Store
// bahanDeltasFromItems — konversi item penjualan (cart/trx) menjadi delta
// pemakaian bahan baku berdasarkan resep. Untuk tiap item yang punya resep,
// setiap baris resep (bahanId, qty) dikalikan dengan qty yang terjual (dalam
// satuan dasar), lalu diagregasi per bahanId.
//
// items   : [{ id, qty, baseQty? }] (qty selalu satuan dasar; baseQty dipakai
//           kalau ada, mengikuti logika stockDeltasFromTrx).
// resep   : map menuId -> [{ bahanId, qty }].
// sign    : -1 = potong stok (penjualan), +1 = kembalikan stok (void/hapus).
// Return  : { [bahanId]: delta }.
export function bahanDeltasFromItems(items = [], resep = {}, sign = -1) {
  const deltas = {};
  if (!Array.isArray(items)) return deltas;
  const resepMap = resep && typeof resep === "object" && !Array.isArray(resep) ? resep : {};
  for (const it of items) {
    const menuId = String(it?.id ?? "").trim();
    if (!menuId) continue;
    const lines = Array.isArray(resepMap[menuId]) ? resepMap[menuId] : null;
    const soldQty = Math.abs(Number(it?.baseQty ?? it?.qty) || 0);
    if (soldQty === 0) continue;
    for (const [bahanId, perUnit] of effectiveRecipeQuantities(lines, it?.modifierSnapshot)) {
      deltas[bahanId] = (deltas[bahanId] || 0) + sign * soldQty * perUnit;
    }
  }
  return deltas;
}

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
    const gratis = isFreeTrx(trx);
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
