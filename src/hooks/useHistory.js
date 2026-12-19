import { useState, useMemo, useCallback, useEffect } from "react";
import { api, nonVoided } from "../utilities/utils.js";
import { isAdmin } from "../utilities/permissions.js";
import { logReportExport } from "../utilities/reportLog.js";

// fetchAllPages — ambil SELURUH halaman hasil loadTrxFiltered. Satu panggilan
// dengan pageSize besar tetap memotong rentang yang lebih panjang, jadi loop
// sampai jumlah terkumpul >= total server atau halaman kosong.
// ponytail: seluruh rentang dimuat ke memori renderer; upgrade path = generate
// CSV streaming di main process supaya data tidak perlu menyeberang IPC sekaligus.
async function fetchAllPages(params = {}) {
  const FETCH_ALL_PAGE_SIZE = 10000;
  const transactions = [];
  let page = 0;
  let total = null; // null = server tidak melaporkan total
  for (;;) {
    const result = await api.loadTrxFiltered({ ...params, page, pageSize: FETCH_ALL_PAGE_SIZE });
    const batch = result?.transactions || [];
    if (result?.total != null && Number.isFinite(Number(result.total))) total = Number(result.total);
    transactions.push(...batch);
    page += 1;
    if (!batch.length) break;
    if (total !== null && transactions.length >= total) break;
  }
  return { transactions, total: total === null ? transactions.length : total };
}

// useHistory — transaksi history dengan server-side filtering & pagination untuk skalabilitas
// collapse-by-day UI state, delete + undo, dan CSV download generic.
// Juga mendukung view mode per shift (shiftIdFilter).
function useHistory({ toast_, addUndo, getNow, authH, applyBahanUsage = null }) {
  // ── State untuk pagination & filtering
  const [history, setHistory] = useState([]);       // current page transactions
  const [totalCount, setTotalCount] = useState(0);  // total matching transactions
  const [currentPage, setCurrentPage] = useState(0);
  const [pageSize] = useState(100);                 // fixed page size
  const [isLoading, setIsLoading] = useState(false);
  
  const [fFrom, setFFrom]     = useState("");
  const [fTo, setFTo]         = useState("");
  const [expandedDays, setExpandedDays] = useState(null);
  const [viewMode, setViewMode] = useState("day");
  const [shiftIdFilter, setShiftIdFilter] = useState(null);
  const [sortOrder, setSortOrder] = useState("desc");

  // Generate TRX ID in format: TRX-ddmmyyN where N is sequential for the day
  const generateTrxId = useCallback((date = new Date()) => {
    const d = getNow ? getNow() : {
      tgl: String(date.getDate()).padStart(2, "0"),
      blnNum: String(date.getMonth() + 1).padStart(2, "0"),
      thn: String(date.getFullYear())
    };
    const dateStr = `${d.tgl}${d.blnNum}${d.thn.slice(-2)}`;
    // The final sequence is allocated against stored IDs during payment.
    return `TRX-${dateStr}1`;
  }, [getNow]);

  // ── Core: Load filtered & paginated transactions from backend
  const loadFiltered = useCallback(async (page = 0, filters = {}) => {
    setIsLoading(true);
    try {
      const { fFrom: ff = fFrom, fTo: ft = fTo, shiftId = shiftIdFilter, sort = sortOrder } = filters;
      const result = await api.loadTrxFiltered({
        fFrom: ff,
        fTo: ft,
        shiftId,
        page,
        pageSize,
        sort
      });
      setHistory(result.transactions || []);
      setTotalCount(result.total || 0);
      setCurrentPage(result.page || 0);
    } catch (err) {
      console.error("[useHistory] loadFiltered error:", err);
      setHistory([]);
      setTotalCount(0);
    } finally {
      setIsLoading(false);
    }
  }, [fFrom, fTo, shiftIdFilter, sortOrder, pageSize]);

  // Initial load — tanpa argumen berarti ambil halaman pertama dari backend
  // (loadTrxFiltered) beserta total, bukan menerima daftar transaksi penuh.
  // Argumen `savedTrx` hanya untuk pemanggil lama yang sudah punya datanya.
  const loadInitial = useCallback((savedTrx) => {
    // If data is passed directly (e.g., from initial load), use it
    if (savedTrx && savedTrx.length) {
      const list = savedTrx;
      setHistory(list.slice(0, pageSize));
      setTotalCount(list.length);
      setCurrentPage(0);
    } else {
      // Otherwise load from backend with current filters
      loadFiltered(0);
    }
  }, [loadFiltered, pageSize]);

  // Load more (next page)
  const loadMore = useCallback(() => {
    if (!isLoading && (currentPage + 1) * pageSize < totalCount) {
      loadFiltered(currentPage + 1);
    }
  }, [currentPage, pageSize, totalCount, isLoading, loadFiltered]);

  // Refresh current page (after filter changes, delete, etc.)
  const refresh = useCallback(() => {
    loadFiltered(currentPage);
  }, [currentPage, loadFiltered]);

  // Auto-load when filters change
  useEffect(() => {
    loadFiltered(0, { fFrom, fTo, shiftId: shiftIdFilter, sort: sortOrder });
  }, [fFrom, fTo, shiftIdFilter, sortOrder, loadFiltered]);

  // Memoized sorted history (already sorted by backend, but keep for safety)
  const sortedHistory = useMemo(() => [...history].sort((a, b) => {
    const ta = new Date(a.timestamp).getTime() || 0;
    const tb = new Date(b.timestamp).getTime() || 0;
    return sortOrder === "asc" ? ta - tb : tb - ta;
  }), [history, sortOrder]);

  // Group by day for day-view
  const histByDay = useMemo(() => sortedHistory.reduce((acc, t) => {
    const k = `${t.hari}, ${t.tgl} ${t.bln} ${t.thn}`;
    if (!acc[k]) acc[k] = [];
    acc[k].push(t);
    return acc;
  }, {}), [sortedHistory]);

  // ── Shift-based filtering & grouping (client-side on current page)
  // Note: shift filtering is done server-side via shiftIdFilter
  // This groups the current page by shift for shift-view mode
  const histByShift = useMemo(() => {
    const base = sortedHistory; // Already filtered by shiftId if set
    const map = {};
    base.forEach(t => {
      if (!t.shiftId) {
        const k = "Tanpa Shift";
        if (!map[k]) map[k] = { shift: null, trxs: [] };
        map[k].trxs.push(t);
        return;
      }
      const k = t.shiftId;
      if (!map[k]) map[k] = { shift: { id: t.shiftId, shiftNum: t.shiftNum }, trxs: [] };
      map[k].trxs.push(t);
    });
    return map;
  }, [sortedHistory]);

  // For CSV export - we need all filtered transactions, not just current page
  // We'll fetch all (or a large batch) when CSV is requested
  const filteredHistoryForExport = useMemo(() => sortedHistory, [sortedHistory]);

  // Append new transaction (optimistic update)
  const appendHistory = useCallback((trx) => {
    setHistory(h => [trx, ...h].slice(0, pageSize));
    setTotalCount(c => c + 1);
  }, [pageSize]);

  // Delete transaction
  const deleteTrx = useCallback(async (id, { restoreStock = false, applyStockView } = {}) => {
    // Only admin can delete transactions
    if (!isAdmin(authH?.currentUser)) {
      toast_("Hanya admin yang dapat menghapus riwayat transaksi", "err");
      return;
    }
    const res = await api.deleteTrx(id, { restoreStock });
    // Ambil objek transaksi yang BENAR-BENAR dihapus dari main process. Kalau
    // tidak ada (baris di luar halaman yang dimuat), jatuh ke history sebagai
    // cadangan. Undo memakai saveTrx (INSERT tunggal) — bukan restoreTrx yang
    // menimpa SELURUH tabel dengan satu halaman riwayat.
    const deleted = res?.trx || history.find(t => t.id === id) || null;
    // Langkah 2b: main mengembalikan peta stok final {id: stok}; patch view.
    const applied = res?.applied || {};
    if (Object.keys(applied).length && applyStockView) applyStockView(applied);
    // Bahan baku: kembalikan pemakaian bila stok diminta dipulihkan.
    const restorable = restoreStock && deleted && deleted.status !== "voided" && !deleted.voided;
    if (restorable && applyBahanUsage) applyBahanUsage(deleted.items || [], 1);
    setHistory(h => h.filter(t => t.id !== id));
    setTotalCount(c => c - 1);
    addUndo("Hapus Transaksi", async () => {
      if (!deleted) return false;
      await api.saveTrx(deleted);
      setHistory(h => [deleted, ...h]);
      setTotalCount(c => c + 1);
      // Kembalikan stok ke kondisi semula: delta dinegasikan (Langkah 2b).
      if (Object.keys(applied).length) {
        // Hitung ulang dari trx yang dihapus: delta negatif dari item transaksi
        // tsb (negasi penuh tak selalu benar karena clamp 0 di main).
        const reDeduct = (deleted.items || []).reduce((acc, it) => {
          const q = Math.abs(Number(it.baseQty ?? it.qty) || 0);
          if (it?.id && q) acc[it.id] = (acc[it.id] || 0) - q;
          return acc;
        }, {});
        const r = await api.applyStock(reDeduct, { type: "un-delete-trx", ref: id });
        if (r?.ok && r.stock && applyStockView) applyStockView(r.stock);
        if (applyBahanUsage) applyBahanUsage(deleted.items || [], -1);
      }
      return true;
    });
  }, [history, totalCount, addUndo, authH, toast_, applyBahanUsage]);

  // Clear all transactions
  const clearAllTrx = useCallback(async ({ restoreStock = false, applyStockView } = {}) => {
    if (!isAdmin(authH?.currentUser)) {
      toast_("Hanya admin yang dapat menghapus riwayat transaksi", "err");
      return;
    }
    const res = await api.clearTrx({ restoreStock });
    const backupFile = res?.backupFile || null;
    const applied = res?.applied || {};
    if (Object.keys(applied).length && applyStockView) applyStockView(applied);
    // Bahan baku: kembalikan pemakaian seluruh transaksi non-void bila diminta.
    if (restoreStock && applyBahanUsage && Array.isArray(res?.cleared)) {
      for (const t of res.cleared) {
        if (t && t.status !== "voided" && !t.voided) applyBahanUsage(t.items || [], 1);
      }
    }
    setHistory([]);
    setTotalCount(0);
    addUndo("Hapus Semua Riwayat", async () => {
      if (!backupFile) return false;
      const r = await api.restoreClearedTrx(backupFile);
      if (!r?.ok) return false;
      await refresh();
      return true;
    });
  }, [refresh, addUndo, authH, toast_, applyBahanUsage]);

  // ── Tempat sampah (Pengaturan → Tempat Sampah) ────────────────────────────
  // Transaksi yang dihapus disimpan 30 hari di main process. Restore memasukkan
  // kembali ke riwayat lewat INSERT tunggal (bukan restoreTrx) dan menahan stok
  // lagi bila stok sempat dikembalikan saat dihapus.
  const restoreTrashTrx = useCallback(async (id, { applyStockView } = {}) => {
    if (!isAdmin(authH?.currentUser)) {
      toast_("Hanya admin yang dapat memulihkan transaksi", "err");
      return false;
    }
    const res = await api.restoreTrash(id);
    if (!res?.ok) {
      toast_(res?.error || "Gagal memulihkan transaksi", "err");
      return false;
    }
    const applied = res.applied || {};
    if (Object.keys(applied).length && applyStockView) applyStockView(applied);
    if (res.restored && res.stockRestored && applyBahanUsage) applyBahanUsage(res.trx?.items || [], -1);
    if (res.restored) refresh();
    toast_(res.trx && res.trx.id !== id ? `Transaksi dipulihkan sebagai ${res.trx.id}` : "Transaksi dipulihkan", "ok");
    return true;
  }, [refresh, authH, toast_, applyBahanUsage]);

  const purgeTrashTrx = useCallback(async (id) => {
    if (!isAdmin(authH?.currentUser)) {
      toast_("Hanya admin yang dapat menghapus transaksi", "err");
      return false;
    }
    const res = await api.deleteTrash(id);
    if (!res?.ok) {
      toast_(res?.error || "Gagal menghapus transaksi", "err");
      return false;
    }
    toast_("Transaksi dihapus permanen", "ok");
    return true;
  }, [authH, toast_]);

  // CSV timestamp
  const at = useCallback(() => {
    const t = getNow();
    return `${t.hari} ${t.tgl}-${t.bln}-${t.thn} ${t.jam}:${t.mnt}:${t.dtk}`;
  }, [getNow]);

  // CSV export. `log` (opsional) = detail penarikan laporan; dicatat hanya
  // setelah file benar-benar tersimpan.
  const doCSV = useCallback(async (filename, content, log = null) => {
    const t = getNow();
    const fn = `${filename}_${t.tgl}-${t.blnNum}-${t.thn}.csv`;
    try {
      const res = await api.saveCSV({ filename: fn, content });
      const path = res?.path || res?.filePath;
      if (res?.ok) toast_(path ? `${filename} disimpan: ${path}` : `${filename} disimpan`, "ok", path ? 8000 : 3000);
      else toast_(res?.error || "Unduhan CSV dibatalkan", "err");
      if (res?.ok && log) await logReportExport(authH?.currentUser, { ...log, format: "csv", filename: fn, filePath: path });
      return !!res?.ok;
    } catch (error) {
      toast_(error?.message || "Gagal menyimpan CSV", "err");
      return false;
    }
  }, [getNow, toast_, authH?.currentUser]);

  // Load all for export (fetch all pages)
  const loadAllForExport = useCallback(async () => {
    setIsLoading(true);
    try {
      const { transactions, total } = await fetchAllPages({
        fFrom,
        fTo,
        shiftId: shiftIdFilter,
        sort: sortOrder
      });
      // Jangan ekspor data parsial diam-diam: kalau jumlah terkumpul tidak sama
      // dengan total server, batalkan export dan beri tahu user.
      if (transactions.length !== total) {
        toast_(
          `Export dibatalkan: hanya ${transactions.length} dari ${total} transaksi terbaca. Coba lagi atau persempit rentang tanggal.`,
          "err"
        );
        return [];
      }
      // Exclude voided sales from every CSV export. A voided trx is kept in the
      // DB for audit but must never contribute to exported totals, sales-rate,
      // per-menu or per-metode figures.
      return nonVoided(transactions);
    } catch (err) {
      console.error("[useHistory] loadAllForExport error:", err);
      toast_(err?.message || "Gagal memuat data untuk export", "err");
      return [];
    } finally {
      setIsLoading(false);
    }
  }, [fFrom, fTo, shiftIdFilter, sortOrder, toast_]);

  const loadAllForReport = useCallback(async (shiftId, { throwOnError = false } = {}) => {
    try {
      const { transactions, total } = await fetchAllPages({
        shiftId: shiftId || undefined,
        sort: sortOrder,
      });
      if (transactions.length !== total) {
        throw new Error(`Data transaksi tidak lengkap: ${transactions.length} dari ${total} terbaca`);
      }
      return transactions;
    } catch (err) {
      console.error("[useHistory] loadAllForReport error:", err);
      if (throwOnError) throw err;
      return [];
    }
  }, [sortOrder]);

  // Toggle sort order
  const toggleSort = useCallback(() => {
    setSortOrder(prev => prev === "asc" ? "desc" : "asc");
  }, []);

  return {
    // Data
    history,              // current page transactions
    filteredHistory: filteredHistoryForExport, // for backward compat (used in CSV)
    histByDay,
    histByShift,
    
    // Pagination
    totalCount,
    currentPage,
    pageSize,
    isLoading,
    hasMore: (currentPage + 1) * pageSize < totalCount,
    loadMore,
    refresh,
    
    // Filters
    fFrom, fTo, setFFrom, setFTo,
    shiftIdFilter, setShiftIdFilter,
    viewMode, setViewMode,
    sortOrder, toggleSort,
    
    // UI state
    expandedDays, setExpandedDays,
    
    // Actions
    generateTrxId,
    loadInitial,
    appendHistory,
    deleteTrx,
    clearAllTrx,
    restoreTrashTrx,
    purgeTrashTrx,
    at,
    doCSV,
    loadAllForExport,
    loadAllForReport,
  };
}

export { useHistory };
