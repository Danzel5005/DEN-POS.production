import { useCallback, useMemo, useRef, useState } from "react";
import { api } from "../utilities/utils.js";
import { DEFAULT_BAHAN_BAKU, normalizeBahan, lowStockBahan, totalNilaiBahan } from "../utilities/bahanBaku.js";
import { DEFAULT_SUPPLIER, normalizeSupplier, findSupplier, supplierLabel } from "../utilities/supplier.js";
import { DEFAULT_LOYALTY_TIERS, normalizeLoyaltyTiers, tierForTotal, tierDiscount, loyalDiscountRules } from "../utilities/loyalty.js";
import { hppFromResep, hppForMenus, hppForItem as calculateItemHpp, marginFromResep, bahanDeltasFromItems } from "../utilities/resepHpp.js";

function normalizeResep(input) {
  const out = {};
  if (input && typeof input === "object" && !Array.isArray(input)) {
    for (const menuId of Object.keys(input)) {
      const lines = Array.isArray(input[menuId]) ? input[menuId] : [];
      out[String(menuId)] = lines
        .map((l) => ({ bahanId: String(l?.bahanId || "").trim(), qty: Number(l?.qty || 0) }))
        .filter((l) => l.bahanId && l.qty > 0);
    }
  }
  return out;
}

// Normalisasi RINGAN untuk baris resep yang sedang diedit di UI: hanya
// menyeragamkan tipe (bahanId string, qty angka boleh 0/kosong) TANPA membuang
// baris. Baris dengan qty kosong tetap dipertahankan supaya user bisa
// mengosongkan input jumlah bahan dulu sebelum mengisinya sendiri.
function coerceResepLines(lines) {
  return (Array.isArray(lines) ? lines : []).map((l) => ({
    bahanId: String(l?.bahanId || "").trim(),
    qty: l?.qty === "" || l?.qty === null || l?.qty === undefined ? "" : Number(l.qty),
  }));
}

// Versi bersih untuk PERSISTENSI/penyimpanan: baris tak lengkap (tanpa bahan
// atau qty <= 0) dibuang agar data tersimpan selalu valid.
function cleanResepLines(lines) {
  return coerceResepLines(lines).filter((l) => l.bahanId && Number(l.qty) > 0);
}

// Hook data fitur advanced (resep/HPP, bahan baku, supplier, loyalty tiers).
// Storage keys terpisah; lihat electron/main.cjs FILES + utilities/utils.js api.
export function useAdvancedData({ toast_, onTransaksiBerubah }) {
  const [resep, setResep] = useState({});
  const [bahanBaku, setBahanBaku] = useState([]);
  const [supplier, setSupplier] = useState([]);
  const [loyaltyTiers, setLoyaltyTiers] = useState(DEFAULT_LOYALTY_TIERS);

  const loadInitial = useCallback((savedResep, savedBahan, savedSupplier, savedTiers) => {
    setResep(normalizeResep(savedResep));
    setBahanBaku(Array.isArray(savedBahan) ? savedBahan.map(normalizeBahan) : [...DEFAULT_BAHAN_BAKU]);
    setSupplier(Array.isArray(savedSupplier) ? savedSupplier.map(normalizeSupplier) : [...DEFAULT_SUPPLIER]);
    setLoyaltyTiers(normalizeLoyaltyTiers(savedTiers));
  }, []);

  // Samakan pemakaian bahan transaksi lama & stok bahan dengan resep tersimpan.
  const hitungUlangTimer = useRef(null);
  const hitungUlangResep = useCallback(async () => {
    clearTimeout(hitungUlangTimer.current);
    try {
      const res = await api.hitungUlangResep();
      if (!res?.ok) throw new Error(res?.error);
      if (Array.isArray(res.ingredients)) setBahanBaku(res.ingredients.map(normalizeBahan));
      if (res.changed) onTransaksiBerubah?.();
      return res;
    } catch {
      toast_?.("Gagal menghitung ulang pemakaian bahan", "err");
      return { ok: false };
    }
  }, [toast_, onTransaksiBerubah]);
  // Form resep menyimpan tiap ketikan; hitung ulang menunggu ketikan berhenti.
  const jadwalkanHitungUlang = useCallback(() => {
    clearTimeout(hitungUlangTimer.current);
    hitungUlangTimer.current = setTimeout(hitungUlangResep, 800);
  }, [hitungUlangResep]);

  // Persist helpers. Ketika dipanggil TANPA argumen (mis. dari AdvancedDataPanel
  // yang hanya ingin "flush" setelah upsert/delete), cukup persist state
  // terkini — JANGAN timpa state dengan undefined. Hanya set state kalau
  // argumen eksplisit diberikan.
  const saveResep = useCallback(async (next) => {
    const value = next === undefined ? resep : normalizeResep(next);
    if (next !== undefined) setResep(value);
    try {
      const res = await api.saveResep(value);
      if (res?.ok === false) throw new Error(res.error);
    } catch (err) {
      if (toast_) toast_("Gagal menyimpan resep", "err");
      return;
    }
    await hitungUlangResep();
  }, [resep, toast_, hitungUlangResep]);

  const saveBahanBaku = useCallback(async (next, { overwriteStock = false } = {}) => {
    const value = next === undefined
      ? bahanBaku
      : (Array.isArray(next) ? next.map(normalizeBahan) : bahanBaku);
    if (next !== undefined) setBahanBaku(value);
    try {
      if (overwriteStock) await api.saveBahanBakuOverwrite(value);
      else await api.saveBahanBaku(value);
    } catch (err) {
      if (toast_) toast_("Gagal menyimpan bahan baku", "err");
    }
  }, [bahanBaku, toast_]);

  const saveSupplier = useCallback(async (next) => {
    const value = next === undefined
      ? supplier
      : (Array.isArray(next) ? next.map(normalizeSupplier) : supplier);
    if (next !== undefined) setSupplier(value);
    try {
      await api.saveSupplier(value);
    } catch (err) {
      if (toast_) toast_("Gagal menyimpan supplier", "err");
    }
  }, [supplier, toast_]);

  const saveLoyaltyTiers = useCallback(async (next) => {
    const normalized = normalizeLoyaltyTiers(next === undefined ? loyaltyTiers : next);
    if (next !== undefined) setLoyaltyTiers(normalized);
    try {
      await api.saveLoyaltyTiers(normalized);
    } catch (err) {
      if (toast_) toast_("Gagal menyimpan loyalty tier", "err");
    }
  }, [loyaltyTiers, toast_]);

  // ── Resep helpers ──────────────────────────────────────────────
  const setMenuResep = useCallback((menuId, lines) => {
    const key = String(menuId);
    setResep((prev) => {
      // State UI: pertahankan baris apa adanya (qty boleh kosong).
      const next = { ...prev, [key]: coerceResepLines(lines) };
      // Persistensi: simpan hanya baris yang valid (punya bahan & qty > 0),
      // tanpa mengubah state edit user.
      api.saveResep({ ...prev, [key]: cleanResepLines(lines) });
      return next;
    });
    jadwalkanHitungUlang();
  }, [jadwalkanHitungUlang]);

  const clearMenuResep = useCallback((menuId) => {
    const key = String(menuId);
    setResep((prev) => {
      const next = { ...prev };
      delete next[key];
      api.saveResep(next);
      return next;
    });
    jadwalkanHitungUlang();
  }, [jadwalkanHitungUlang]);

  // ── Bahan baku helpers ─────────────────────────────────────────
  const upsertBahan = useCallback((input) => {
    const item = normalizeBahan(input);
    if (!item.id) item.id = `bahan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    item.updatedAt = new Date().toISOString();
    const before = bahanBaku.find((b) => b.id === item.id) || null;
    // Stok hanya dikirim lewat bahan-stock-set (satu pintu). bahan-baku-save
    // TIDAK menimpa stok baris yang sudah ada (pola upsertMenuRow), supaya
    // simpan form tidak menghapus pemotongan penjualan yang berjalan.
    const stokChanged = before && Number(before.stok) !== Number(item.stok);
    setBahanBaku((prev) => (before ? prev.map((b) => (b.id === item.id ? item : b)) : [...prev, item]));
    const merged = before ? bahanBaku.map((b) => (b.id === item.id ? item : b)) : [...bahanBaku, item];
    api.saveBahanBaku(merged);
    if (stokChanged) {
      api.setBahanStock({ id: item.id, stok: item.stok }).then((res) => {
        if (Array.isArray(res?.ingredients)) setBahanBaku(res.ingredients.map(normalizeBahan));
      }).catch(() => {});
    }
    return item;
  }, [bahanBaku]);

  const deleteBahan = useCallback((id) => {
    setBahanBaku((prev) => {
      const next = prev.filter((b) => b.id !== id);
      api.saveBahanBaku(next);
      return next;
    });
  }, []);

  // applyBahanUsage — potong/kembalikan stok bahan baku berdasarkan item yang
  // terjual dan resep menu. sign: -1 saat penjualan (potong), +1 saat
  // void/hapus transaksi (kembalikan).
  // Sejak Fase 7b perubahan stok dilakukan SATU pintu di main process
  // (bahan-apply-usage) supaya resep + stok bahan dihitung di sana. Signature
  // tetap (items, sign) sehingga caller lama tidak perlu diubah. State lokal
  // diganti dari daftar yang dikembalikan main agar UI akurat.
  // Mengembalikan { changed, applied } untuk pelaporan/log.
  const applyBahanUsage = useCallback(async (items, sign = -1) => {
    const deltas = bahanDeltasFromItems(items, resep, sign);
    if (!deltas || Object.keys(deltas).length === 0) return { changed: false, applied: deltas || {} };
    try {
      const res = await api.applyBahanUsage(items, sign);
      if (Array.isArray(res?.ingredients)) setBahanBaku(res.ingredients.map(normalizeBahan));
      return { changed: Object.keys(res?.applied || deltas).length > 0, applied: res?.applied || deltas };
    } catch (err) {
      if (toast_) toast_("Gagal memperbarui stok bahan baku", "err");
      return { changed: false, applied: deltas };
    }
  }, [resep, toast_]);

  // setBahanStockBatch — restock massal & set stok banyak baris. Berbeda dari
  // saveBahanBaku (yang menulis seluruh daftar dari state renderer), stok di
  // sini dihitung di main process per baris, jadi aman dijalankan saat kasir
  // sedang melayani transaksi.
  const setBahanStockBatch = useCallback(async ({ deltas, sets, harga } = {}) => {
    try {
      const res = await api.setBahanStockBatch({ deltas, sets, harga });
      if (Array.isArray(res?.ingredients)) setBahanBaku(res.ingredients.map(normalizeBahan));
      return res;
    } catch (err) {
      if (toast_) toast_("Gagal memperbarui stok bahan baku", "err");
      return { ok: false, error: String(err?.message || err) };
    }
  }, [toast_]);

  // restockBanyak — tambah stok banyak bahan sekaligus (satu simpan).
  // qty = delta, dihitung di main process, aman saat transaksi berjalan.
  const restockBanyak = useCallback(async (rows = [], note) => {
    const deltas = {};
    const harga = [];
    for (const r of Array.isArray(rows) ? rows : []) {
      const qty = Number(r?.qty) || 0;
      if (!r?.id || qty <= 0) continue;
      deltas[String(r.id)] = (deltas[String(r.id)] || 0) + qty;
      if (r.modalBaru !== undefined && r.modalBaru !== "" && r.modalBaru !== null) {
        harga.push({ id: r.id, hargaSatuan: Number(r.modalBaru) });
      }
    }
    if (!Object.keys(deltas).length) return { ok: false, error: "Tidak ada bahan dengan jumlah > 0" };
    const res = await setBahanStockBatch({ deltas, harga });
    if (res?.ok !== false) {
      const count = Object.keys(deltas).length;
      toast_?.(`Restock ${count} bahan tersimpan${note ? ` · ${note}` : ""}`, "ok");
    }
    return res;
  }, [setBahanStockBatch, toast_]);

  const applyIncomingRestock = useCallback(async (itemId, qty) => {
    const addQty = Number(qty);
    if (!itemId || !Number.isFinite(addQty) || addQty <= 0) {
      return { ok: false, error: "Jumlah restock tidak valid" };
    }
    const id = String(itemId);
    if (!bahanBaku.some((item) => String(item.id) === id)) {
      return { ok: false, error: "Bahan baku tidak ditemukan" };
    }
    try {
      // Restock = delta positif eksplisit per bahanId (BUKAN lewat resep:
      // item_id di sini adalah id bahan, bukan id menu).
      const res = await api.applyBahanDelta({ [id]: addQty });
      if (!res?.ok) return { ok: false, error: res?.error || "Gagal menyimpan bahan baku" };
      const list = Array.isArray(res.ingredients) ? res.ingredients.map(normalizeBahan) : bahanBaku;
      setBahanBaku(list);
      const stockAfter = list.find((item) => String(item.id) === id)?.stok;
      return { ok: true, stockAfter };
    } catch {
      return { ok: false, error: "Gagal menyimpan bahan baku" };
    }
  }, [bahanBaku]);

  // ── Supplier helpers ───────────────────────────────────────────
  const upsertSupplier = useCallback((input) => {
    const item = normalizeSupplier(input);
    if (!item.id) item.id = `sup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    item.updatedAt = new Date().toISOString();
    setSupplier((prev) => {
      const exists = prev.some((s) => s.id === item.id);
      const next = exists ? prev.map((s) => (s.id === item.id ? item : s)) : [...prev, item];
      api.saveSupplier(next);
      return next;
    });
    return item;
  }, []);

  const deleteSupplier = useCallback((id) => {
    setSupplier((prev) => {
      const next = prev.filter((s) => s.id !== id);
      api.saveSupplier(next);
      return next;
    });
  }, []);

  // ── Derived computations ───────────────────────────────────────
  const hppByMenu = useMemo(() => hppForMenus(resep, bahanBaku), [resep, bahanBaku]);
  const lowStock = useMemo(() => lowStockBahan(bahanBaku), [bahanBaku]);
  const totalNilai = useMemo(() => totalNilaiBahan(bahanBaku), [bahanBaku]);

  const hppFor = useCallback((menuId) => {
    const key = String(menuId);
    const entry = hppByMenu[key];
    return entry ? entry.hpp : null;
  }, [hppByMenu]);

  const hppForItem = useCallback((item) => calculateItemHpp(item, resep, bahanBaku), [resep, bahanBaku]);

  const marginFor = useCallback((menuId, hargaJual) => {
    const key = String(menuId);
    const lines = resep[key] || [];
    return marginFromResep(hargaJual, lines, bahanBaku);
  }, [resep, bahanBaku]);

  return {
    resep,
    bahanBaku,
    supplier,
    loyaltyTiers,
    loadInitial,
    saveResep,
    hitungUlangResep,
    saveBahanBaku,
    saveSupplier,
    saveLoyaltyTiers, setLoyaltyTiers, setMenuResep,
    clearMenuResep,
    upsertBahan,
    deleteBahan,
    applyBahanUsage,
    applyIncomingRestock,
    setBahanStockBatch,
    restockBanyak,
    setBahanBaku,
    upsertSupplier,
    deleteSupplier,
    hppByMenu,
    hppFor,
    hppForItem,
    marginFor,
    lowStock,
    totalNilai,
    // pure re-exports for convenience
    findSupplier,
    supplierLabel,
    tierForTotal,
    tierDiscount,
    loyalDiscountRules,
    hppFromResep,
  };
}
