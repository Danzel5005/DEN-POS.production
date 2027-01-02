// bahan-logic.js — satu-satunya sumber logika bahan baku yang dipakai
// renderer (src/utilities/*) DAN main process (electron/db.cjs lewat
// dynamic import()). Dulu logika ini hidup di src/utilities/bahanBaku.js dan
// src/utilities/resepHpp.js saja, sehingga main process tidak bisa memotong
// stok bahan di transaksi SQLite yang sama dengan INSERT transaksi.
//
// Sengaja ESM (.js, bukan .cjs) dengan alasan yang sama seperti
// modifier-format.js: Vite menyajikan .cjs apa adanya sehingga `import`
// dari browser gagal. File lama di src/utilities hanya me-re-export dari
// sini, jadi seluruh import yang sudah ada tidak berubah.

// Normalisasi satu entri bahan baku agar aman dibaca UI.
function normalizeBahan(item = {}) {
  return {
    id: item.id || "",
    nama: String(item.nama || "").trim(),
    satuan: String(item.satuan || "").trim(),
    stok: Number(item.stok || 0),
    minStok: Number(item.minStok || 0),
    hargaSatuan: Number(item.hargaSatuan || 0),
    supplierId: item.supplierId || "",
    updatedAt: item.updatedAt || "",
  };
}

// Buang noise pecahan (0.1 + 0.2) supaya stok & porsi tidak meleset.
const roundStok = (n) => Math.round(n * 1e6) / 1e6;

// applyBahanDelta — terapkan delta pemakaian ke daftar bahan baku.
// deltas: { [bahanId]: delta }. Stok BOLEH minus: bahan yang kurang tetap
// tercatat terpakai, lalu tertutup oleh restock berikutnya. Mirror
// applyIngredientDelta di main process. Fungsi murni: mengembalikan list BARU.
//   { list, changed } — changed: true bila ada nilai yang benar-benar berubah.
function applyBahanDelta(list = [], deltas = {}, now = "") {
  const src = Array.isArray(list) ? list : [];
  const map = deltas && typeof deltas === "object" ? deltas : {};
  let changed = false;
  const next = src.map((raw) => {
    const b = normalizeBahan(raw);
    const d = map[b.id];
    if (d === undefined || d === null) return b;
    const delta = Number(d) || 0;
    if (delta === 0) return b;
    const after = roundStok(b.stok + delta);
    if (after === b.stok) return b;
    changed = true;
    return { ...b, stok: after, updatedAt: now || b.updatedAt };
  });
  return { list: next, changed };
}

// ── Efek resep dari modifier (opsional per menu) ──────────────────────────
function recipeEffectsFromSnapshot(snapshot) {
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

function hasRecipeEffects(snapshot) {
  return recipeEffectsFromSnapshot(snapshot).length > 0;
}

// effectiveRecipeQuantities — qty bahan per SATU porsi setelah efek modifier.
// Map bahanId -> qty (hanya qty > 0). Dipakai HPP dan pemotongan stok supaya
// keduanya selalu sepakat. `tanpaBahan` = id bahan yang dicentang kasir
// sebagai tidak dipakai; bahan itu tidak dihitung sama sekali.
function effectiveRecipeQuantities(lines, snapshot, tanpaBahan = []) {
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
  for (const id of Array.isArray(tanpaBahan) ? tanpaBahan : []) result.delete(String(id));
  return result;
}

// true bila pemakaian bahan item ini berbeda dari resep katalognya.
function hasCustomRecipe(item) {
  return hasRecipeEffects(item?.modifierSnapshot) || item?.tanpaBahan?.length > 0;
}

// Menu dianggap ber-resep bila punya minimal satu baris { bahanId, qty > 0 }.
function punyaResep(lines) {
  return effectiveRecipeQuantities(lines).size > 0;
}

// stokMenuResep — stok otomatis menu ber-resep: jumlah porsi yang bisa dibuat
// dari bahan yang paling sedikit. Return { [menuId]: { stok, kurang } };
// `kurang` = nama bahan yang tidak cukup untuk satu porsi. Menu tanpa resep
// tidak muncul di hasil (stoknya tetap manual).
function stokMenuResep(resep = {}, bahanList = []) {
  const bahanMap = new Map((Array.isArray(bahanList) ? bahanList : []).map((b) => [String(b?.id ?? "").trim(), b]));
  const out = {};
  for (const [menuId, lines] of Object.entries(resep || {})) {
    const quantities = effectiveRecipeQuantities(lines);
    if (!quantities.size) continue;
    let stok = Infinity;
    const kurang = [];
    for (const [bahanId, qty] of quantities) {
      const bahan = bahanMap.get(bahanId);
      const porsi = bahan ? Math.max(0, Math.floor((Number(bahan.stok) || 0) / qty + 1e-9)) : 0;
      if (porsi < 1) kurang.push(bahan?.nama || "bahan terhapus");
      stok = Math.min(stok, porsi);
    }
    out[menuId] = { stok, kurang };
  }
  return out;
}

// menuPerBahan — menu mana saja yang memakai tiap bahan, untuk halaman Isi Stok
// di web. Return { [bahanId]: [menuId, ...] }; menu yang sudah dihapus dilewati.
function menuPerBahan(resep = {}, menuIds = []) {
  const adaMenu = new Set([...menuIds].map(String));
  const out = {};
  for (const [menuId, lines] of Object.entries(resep || {})) {
    if (!adaMenu.has(menuId)) continue;
    for (const bahanId of effectiveRecipeQuantities(lines).keys()) (out[bahanId] ||= []).push(menuId);
  }
  for (const list of Object.values(out)) list.sort();
  return out;
}

// bahanDeltasFromItems — konversi item penjualan (cart/trx) menjadi delta
// pemakaian bahan baku berdasarkan resep.
// items   : [{ id, qty, baseQty?, tanpaBahan?, bahanTerpakai? }] (qty selalu satuan dasar;
//           baseQty dipakai kalau ada, mengikuti logika stockDeltasFromTrx).
//           bahanTerpakai ({ [bahanId]: qty }, disimpan saat bayar) mengalahkan resep,
//           supaya pengembalian stok selalu sebesar yang dipotong. Perubahan resep
//           menulis ulang field ini lewat hitungUlangPemakaian (db/ingredients.cjs).
// resep   : map menuId -> [{ bahanId, qty }].
// sign    : -1 = potong stok (penjualan), +1 = kembalikan stok (void/hapus).
// Return  : { [bahanId]: delta }.
function bahanDeltasFromItems(items = [], resep = {}, sign = -1) {
  const deltas = {};
  if (!Array.isArray(items)) return deltas;
  const resepMap = resep && typeof resep === "object" && !Array.isArray(resep) ? resep : {};
  for (const it of items) {
    if (it?.bahanTerpakai) {
      for (const [bahanId, qty] of Object.entries(it.bahanTerpakai)) deltas[bahanId] = (deltas[bahanId] || 0) + sign * qty;
      continue;
    }
    const menuId = String(it?.id ?? "").trim();
    if (!menuId) continue;
    const lines = Array.isArray(resepMap[menuId]) ? resepMap[menuId] : null;
    const soldQty = Math.abs(Number(it?.baseQty ?? it?.qty) || 0);
    if (soldQty === 0) continue;
    for (const [bahanId, perUnit] of effectiveRecipeQuantities(lines, it?.modifierSnapshot, it?.tanpaBahan)) {
      deltas[bahanId] = (deltas[bahanId] || 0) + sign * soldQty * perUnit;
    }
  }
  return deltas;
}

export {
  normalizeBahan,
  applyBahanDelta,
  recipeEffectsFromSnapshot,
  hasRecipeEffects,
  hasCustomRecipe,
  effectiveRecipeQuantities,
  punyaResep,
  stokMenuResep,
  menuPerBahan,
  bahanDeltasFromItems,
};
