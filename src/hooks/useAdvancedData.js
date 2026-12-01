import { useCallback, useMemo, useState } from "react";
import { api } from "../utilities/utils.js";
import { DEFAULT_BAHAN_BAKU, normalizeBahan, lowStockBahan, totalNilaiBahan, applyBahanDelta } from "../utilities/bahanBaku.js";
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
export function useAdvancedData({ toast_ }) {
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

  // Persist helpers. Ketika dipanggil TANPA argumen (mis. dari AdvancedDataPanel
  // yang hanya ingin "flush" setelah upsert/delete), cukup persist state
  // terkini — JANGAN timpa state dengan undefined. Hanya set state kalau
  // argumen eksplisit diberikan.
  const saveResep = useCallback(async (next) => {
    const value = next === undefined ? resep : normalizeResep(next);
    if (next !== undefined) setResep(value);
    try {
      await api.saveResep(value);
    } catch (err) {
      if (toast_) toast_("Gagal menyimpan resep", "err");
    }
  }, [resep, toast_]);

  const saveBahanBaku = useCallback(async (next) => {
    const value = next === undefined
      ? bahanBaku
      : (Array.isArray(next) ? next.map(normalizeBahan) : bahanBaku);
    if (next !== undefined) setBahanBaku(value);
    try {
      await api.saveBahanBaku(value);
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
  }, []);

  const clearMenuResep = useCallback((menuId) => {
    const key = String(menuId);
    setResep((prev) => {
      const next = { ...prev };
      delete next[key];
      api.saveResep(next);
      return next;
    });
  }, []);

  // ── Bahan baku helpers ─────────────────────────────────────────
  const upsertBahan = useCallback((input) => {
    const item = normalizeBahan(input);
    if (!item.id) item.id = `bahan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    item.updatedAt = new Date().toISOString();
    setBahanBaku((prev) => {
      const exists = prev.some((b) => b.id === item.id);
      const next = exists ? prev.map((b) => (b.id === item.id ? item : b)) : [...prev, item];
      api.saveBahanBaku(next);
      return next;
    });
    return item;
  }, []);

  const deleteBahan = useCallback((id) => {
    setBahanBaku((prev) => {
      const next = prev.filter((b) => b.id !== id);
      api.saveBahanBaku(next);
      return next;
    });
  }, []);

  // applyBahanUsage — potong/kembalikan stok bahan baku berdasarkan item yang
  // terjual dan resep menu. sign: -1 saat penjualan (potong), +1 saat
  // void/hapus transaksi (kembalikan). Persist dilakukan di dalam updater agar
  // selalu memakai state terkini (menghindari stale-closure saat pembayaran).
  // Mengembalikan { changed, applied } untuk pelaporan/log.
  const applyBahanUsage = useCallback((items, sign = -1) => {
    const deltas = bahanDeltasFromItems(items, resep, sign);
    if (!deltas || Object.keys(deltas).length === 0) return { changed: false, applied: deltas || {} };
    let changed = false;
    setBahanBaku((prev) => {
      const { list, changed: c } = applyBahanDelta(prev, deltas, new Date().toISOString());
      changed = c;
      if (c) api.saveBahanBaku(list);
      return c ? list : prev;
    });
    return { changed, applied: deltas };
  }, [resep]);

  const applyIncomingRestock = useCallback((itemId, qty) => new Promise((resolve) => {
    const addQty = Number(qty);
    if (!itemId || !Number.isFinite(addQty) || addQty <= 0) {
      resolve({ ok: false, error: "Jumlah restock tidak valid" });
      return;
    }
    setBahanBaku((prev) => {
      const id = String(itemId);
      if (!prev.some((item) => String(item.id) === id)) {
        resolve({ ok: false, error: "Bahan baku tidak ditemukan" });
        return prev;
      }
      const { list } = applyBahanDelta(prev, { [id]: addQty }, new Date().toISOString());
      api.saveBahanBaku(list).then((result) => {
        resolve(result?.ok ? { ok: true, stockAfter: list.find((item) => String(item.id) === id)?.stok } : { ok: false, error: "Gagal menyimpan bahan baku" });
      }).catch(() => resolve({ ok: false, error: "Gagal menyimpan bahan baku" }));
      return list;
    });
  }), []);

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
    saveBahanBaku,
    saveSupplier,
    saveLoyaltyTiers, setLoyaltyTiers, setMenuResep,
    clearMenuResep,
    upsertBahan,
    deleteBahan,
    applyBahanUsage,
    applyIncomingRestock,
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
