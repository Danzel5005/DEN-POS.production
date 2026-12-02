// reportSections.js — agregasi laporan per TAG. MURNI (tanpa React/api).
//
// Basis pendapatan: `harga × qty` per item — persis basis yang sudah dipakai
// csvPerMenu/csvSalesRate. Modifier sudah termasuk karena adjustment diterapkan
// ke `harga` di keranjang. Diskon tetap di level transaksi dan TIDAK dialokasikan
// ulang per item (kalau dialokasikan, angka "Hasil Bersih"/HPP di laporan lain
// bisa tidak konsisten).
//
// Snapshot mempertahankan label saat rename; jika tag sudah dihapus, transaksi
// historis dipindahkan ke fallback agar laporan tidak menampilkan tag yatim.

import { normalizeConfig, resolveCategoryTag, resolveTagReference, FALLBACK_TAG_KEY, FALLBACK_TAG_LABEL } from "./categoryTags.js";

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const clean = (value) => String(value ?? "").trim();

function categoryLabelOf(item, cats) {
  const key = clean(item?.kategori);
  if (!key) return FALLBACK_TAG_LABEL;
  const found = (Array.isArray(cats) ? cats : []).find((cat) => String(cat?.key ?? cat?.id) === key);
  return clean(found?.label || found?.name) || key;
}

// tagOf — urutan prioritas: snapshot transaksi → konfigurasi tag kategori.
function tagOf(item, cats, config) {
  const snapshot = item?.modifierSnapshot;
  if (snapshot && snapshot.tagKey) {
    const savedTag = resolveTagReference(snapshot.tagKey, config);
    if (savedTag) return { key: savedTag.key, label: clean(snapshot.tagLabel) || savedTag.label };
    return resolveCategoryTag(undefined, config);
  }
  const category = (Array.isArray(cats) ? cats : []).find((cat) => String(cat?.key ?? cat?.id) === clean(item?.kategori));
  return resolveCategoryTag(category, config);
}

// resolveItemTag — tag sebuah item (menu katalog maupun item transaksi).
// Dipakai laporan yang butuh pengelompokan per tag tanpa agregasi transaksi,
// mis. Sales Rate yang juga memuat menu belum terjual.
export function resolveItemTag(item, cats = [], config = null) {
  return tagOf(item, cats, config);
}

/**
 * buildTagSections — pecah transaksi jadi section per tag.
 *
 * @returns {Array<{key,label,rows,total,qty}>} urut sesuai registry,
 *          section kosong tidak disertakan.
 */
export function buildTagSections(trxs = [], cats = [], categoryTags = null) {
  const config = normalizeConfig(categoryTags);
  const buckets = new Map();

  const ensure = (key, label) => {
    if (!buckets.has(key)) buckets.set(key, { key, label, rows: new Map(), total: 0, qty: 0 });
    return buckets.get(key);
  };

  const list = Array.isArray(trxs) ? trxs : [];
  for (const trx of list) {
    if (!trx || trx.status === "voided" || trx.voided === true) continue;
    const trxItems = Array.isArray(trx.items) ? trx.items : [];
    for (const item of trxItems) {
      const qty = num(item?.qty);
      if (!qty) continue;
      const tag = tagOf(item, cats, config);
      const bucket = ensure(tag.key, tag.label);
      const kategori = categoryLabelOf(item, cats);
      const nama = clean(item?.nama) || "-";
      const harga = num(item?.harga);
      const rowKey = `${kategori}||${nama}`;
      const row = bucket.rows.get(rowKey) || { kategori, nama, qty: 0, hargaSatuan: harga, total: 0 };
      row.qty += qty;
      row.total += harga * qty;
      bucket.rows.set(rowKey, row);
      bucket.total += harga * qty;
      bucket.qty += qty;
    }
  }

  // Urutan: ikut registry, lalu tag yang hanya muncul di snapshot historis.
  const ordered = [];
  const emitted = new Set();
  config.registry.forEach((tag) => {
    const bucket = buckets.get(tag.key);
    if (bucket) {
      // Label dari snapshot menang supaya rename tidak menulis ulang history;
      // label registry hanya dipakai untuk data yang belum punya snapshot.
      ordered.push({ ...bucket, rows: [...bucket.rows.values()] });
      emitted.add(tag.key);
    }
  });
  buckets.forEach((bucket, key) => {
    if (!emitted.has(key)) ordered.push({ ...bucket, rows: [...bucket.rows.values()] });
  });

  // Section kosong disembunyikan.
  return ordered.filter((section) => section.rows.length > 0);
}

export { FALLBACK_TAG_KEY };
