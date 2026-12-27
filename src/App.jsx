import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from "react";
import { METODE_LABELS, isCashPaymentName } from "./constants/payments.js";
import { OR, W, LT, BD, TX, MT } from "./constants/design.js";
import { api } from "./utilities/utils.js";
import { AppSkeleton } from "./components/AppSkeleton.jsx";
import LicenseScreen from "./screens/LicenseScreen.jsx";
import LoginScreen from "./screens/LoginScreen.jsx";
import Header from "./screens/Workspace/Header.jsx";
import ModalStack from "./screens/Workspace/ModalStack.jsx";
import RestockInbox from "./components/RestockInbox.jsx";
import ConfirmationModal from "./components/modals/ConfirmationModal.jsx";
import UpdateBanner from "./components/UpdateBanner.jsx";
import { version as APP_VERSION } from "../package.json";

import { useToast } from "./hooks/useToast.js";
import { useAppUpdate, updateBlockReason } from "./hooks/useAppUpdate.js";
import { syncShiftAttendance } from "./utilities/shiftAttendance.js";
import { normalizeConfig } from "./utilities/categoryTags.js";
import { useSettings } from "./hooks/useSettings.js";
import { useLicense } from "./hooks/useLicense.js";
import { useAuth } from "./hooks/useAuth.js";
import { useMenu } from "./hooks/useMenu.js";
import { useBills } from "./hooks/useBills.js";
import { useCart } from "./hooks/useCart.js";
import { useHistory } from "./hooks/useHistory.js";
import { useBarcodeScanner } from "./hooks/useBarcodeScanner.js";
import { useMediaQuery } from "./hooks/useMediaQuery.js";
import { useCustomers } from "./hooks/useCustomers.js";
import { useReceiptPrinting } from "./hooks/useReceiptPrinting.js";
import { useAdvancedData } from "./hooks/useAdvancedData.js";
import { loyalDiscountRules } from "./utilities/loyalty.js";
import { LOYALTY_TIER_BASIS, normalizeLoyaltyTierBasis, isAdvancedFeatureOn } from "./constants/advancedFeatures.js";
import { modalInfo } from "./utilities/resepHpp.js";
import { stokMenuResep } from "../electron/bahan-logic.js";
import { useShiftCashFlow } from "./hooks/useShiftCashFlow.js";
import { shiftJenisLabel, isSandboxShift, isNoTrxShift } from "./utilities/shiftState.js";
import { row } from "./constants/design.js";
import { canAccessView, isAdmin } from "./utilities/permissions.js";

// Views di-lazy-load: hanya satu view yang tampil pada satu waktu, jadi view
// yang tidak aktif tidak perlu ikut di chunk awal. Ini memangkas bundle
// startup (khususnya rangkaian laporan/chart di ViewLaporan).
const ViewOpenBill = lazy(() => import("./views/ViewOpenBill.jsx"));
const ViewKasir = lazy(() => import("./views/ViewKasir.jsx"));
const ViewRiwayat = lazy(() => import("./views/ViewRiwayat.jsx"));
const ViewLaporan = lazy(() => import("./views/ViewLaporan.jsx"));
const ViewKelola = lazy(() => import("./views/ViewKelola.jsx"));
const ViewFiturLanjutan = lazy(() => import("./views/ViewFiturLanjutan.jsx"));
import CustomerPicker from "./components/CustomerPicker.jsx";

  import { useHistoryVoid } from "./hooks/useHistoryVoid.js";

const HARI  = ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];
const BULAN = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];

function getNow() {
  const d = new Date();
  return {
    timestamp:d.toISOString(),
    hari:HARI[d.getDay()], tgl:String(d.getDate()).padStart(2,"0"),
    bln:BULAN[d.getMonth()], blnNum:String(d.getMonth()+1).padStart(2,"0"),
    thn:String(d.getFullYear()),
    jam:String(d.getHours()).padStart(2,"0"),
    mnt:String(d.getMinutes()).padStart(2,"0"),
    dtk:String(d.getSeconds()).padStart(2,"0"),
  };
}

// ─── MAIN APP (coordinator) ───────────────────────────────────────────────
function KasirWorkspace() {
  // ── Hooks: panggil semua di sini, App.jsx jadi satu-satunya tempat yang
  // tahu seluruh data flow antar domain. Tidak ada hook yang import hook lain.
  const toastH    = useToast();
  // historyRefreshRef & menuSetRef break declaration-order cycles: voidH is
  // declared before both historyH and menuH, but after a void it must be able
  // to reload history AND push the menu whose stock was just restored.
  const historyRefreshRef = useRef(null);
  const menuSetRef = useRef(null);
  const kdsEnabledRef = useRef(false);
  // bahanUsageRef — bahan baku dipotong di renderer (resep+bahan ada di sini),
  // tetapi useCart dibuat SEBELUM useAdvancedData. Ref memutus siklus urutan
  // deklarasi itu (pola sama seperti historyRefreshRef/menuSetRef).
  const bahanUsageRef = useRef(null);
  // bahanEnabledRef — gate fitur, diisi setelah settingsH ada (deklarasi juga
  // setelah useCart). Fitur mati = tidak ada perubahan stok bahan sama sekali.
  const bahanEnabledRef = useRef(false);
  const applyBahanUsage = useCallback((items, sign) => {
    if (!bahanEnabledRef.current) return Promise.resolve({ changed: false });
    return bahanUsageRef.current?.(items, sign);
  }, []);
  // bahanSetRef — setter daftar bahan dari hasil process-payment (main sudah
  // memotong stok). Sama seperti bahanUsageRef: memutus urutan deklarasi.
  const bahanSetRef = useRef(null);
  const setBahanBakuList = useCallback((list) => bahanSetRef.current?.(list), []);
  // modalResolverRef — modal efektif (HPP resep) juga butuh data advanced yang
  // dideklarasikan SETELAH useCart. Resolver tetap stabil, isinya diisi setelah
  // advDataH & settingsH ada; null = pakai modal manual (perilaku lama).
  const modalResolverRef = useRef(null);
  const resolveModal = useCallback((line) => modalResolverRef.current?.(line) ?? null, []);
  const voidH     = useHistoryVoid({
    toast_: toastH.toast_,
    addUndo: toastH.addUndo,
    applyBahanUsage,
    kdsEnabledRef,
    onVoided: (_id, menu) => {
      if (Array.isArray(menu) && menu.length) menuSetRef.current?.(menu);
      historyRefreshRef.current?.();
    },
  });
  const licenseH  = useLicense();
  const authH     = useAuth({ getNow, toast_: toastH.toast_ });
  // useMenu dideklarasikan sebelum useSettings (dependensi useCart), tetapi
  // deleteTagAndReassign butuh settingsH. Ref diisi tepat setelah useSettings
  // dibuat — tidak menambah state dan tidak memicu render ulang.
  const settingsHRef = useRef(null);
  const menuH     = useMenu({ toast_: toastH.toast_, addUndo: toastH.addUndo, settingsRef: settingsHRef });
  menuSetRef.current = menuH.setMenu;
  const billsH    = useBills({ toast_: toastH.toast_, addUndo: toastH.addUndo, applyBahanUsage, kdsEnabledRef });
  const advDataH = useAdvancedData({ toast_: toastH.toast_ });
  const cartH     = useCart({
    toast_: toastH.toast_, getNow, receiptAdditionals: [], menu: menuH.menu, categories: menuH.cats,
    applyBahanUsage, setBahanBaku: setBahanBakuList, resolveModal,
    resep: advDataH.resep, bahanBaku: advDataH.bahanBaku,
  });  const historyH  = useHistory({ toast_: toastH.toast_, addUndo: toastH.addUndo, getNow, authH, applyBahanUsage });
  historyRefreshRef.current = historyH.refresh;
  // refreshKey = jumlah riwayat transaksi — total belanja kumulatif pelanggan
  // (basis tier "lifetime") dimuat ulang setiap transaksi bertambah. Pakai
  // totalCount (server), bukan history.length, karena riwayat kini per halaman.
  const customersH = useCustomers({ toast_: toastH.toast_, refreshKey: historyH.totalCount });
  bahanUsageRef.current = advDataH.applyBahanUsage;
  bahanSetRef.current = advDataH.setBahanBaku;
  // settingsH needs cartH to be defined first for onChange callback
  const settingsH = useSettings({ 
    toast_: toastH.toast_, 
    onChange: (newSettings) => {
      kdsEnabledRef.current = newSettings.kdsSettings?.enabled === true;
      cartH.setReceiptAdditionals(newSettings.receiptAdditionals || []);
      cartH.setPaxEnabled(newSettings.receiptPaxEnabled === true);
      cartH.setTableEnabled(newSettings.receiptTableEnabled === true);
      cartH.setNonSalesEnabled(newSettings.nonSalesEnabled !== false);
      cartH.setKdsSettings(newSettings.kdsSettings || { enabled: false, stations: [], unmappedStationId: "" });
      cartH.setTagConfig(normalizeConfig(newSettings.categoryTags));
      cartH.setResepConfig({ enabled: isAdvancedFeatureOn(newSettings, "resepHpp"), blokir: newSettings.bahanHabisMode === "blokir" });
      cartH.setPricingConfig({
        discounts: newSettings.discounts || [],
        manualCartDiscount: newSettings.manualCartDiscount || { enabled: false, required: false, type: "percentage" },
        pajak: newSettings.pajak || { enabled: false, value: 0 },
        service: newSettings.service || { enabled: false, value: 0 },
      });
    }
  });
  settingsHRef.current = settingsH;
  // Gate yang sama dengan main process & device-sync (saklar induk + flag).
  bahanEnabledRef.current = isAdvancedFeatureOn(settingsH.settings, "bahanBaku");
  // Stok otomatis menu ber-resep dari stok bahan yang TERCATAT (isi keranjang
  // tidak dihitung) untuk Kelola Menu & Laporan. Layar kasir memakai
  // cartH.stokResep, yang sudah dikurangi isi keranjang.
  const resepAktif = isAdvancedFeatureOn(settingsH.settings, "resepHpp");
  const stokResep = useMemo(
    () => (resepAktif ? stokMenuResep(advDataH.resep, advDataH.bahanBaku) : {}),
    [resepAktif, advDataH.resep, advDataH.bahanBaku],
  );
  // Modal efektif untuk transaksi baru: hanya bila fitur resepHpp aktif DAN
  // resepnya valid; selain itu null → modal manual baris dipakai apa adanya.
  modalResolverRef.current = (line) => {
    const info = modalInfo(line, {
      enabled: isAdvancedFeatureOn(settingsH.settings, "resepHpp"),
      resep: advDataH.resep,
      bahanList: advDataH.bahanBaku,
    });
    return info.fromResep ? info.modal : null;
  };

  // ── Cetak struk & preview tagihan (thermal ESC/POS + PDF/HTML fallback).
  const { printReceipt, printPreview, printingPreview } = useReceiptPrinting({
    settingsH, menuH, cartH, toast_: toastH.toast_,
  });

  // ── Navigasi (UI-level, tidak dimiliki domain manapun)
  const [view, setView] = useState("menu");

  const navigate = useCallback((nextView) => {
    if (canAccessView(authH.currentUser, nextView)) setView(nextView);
    else toastH.toast_("Akses hanya tersedia untuk admin", "err");
  }, [authH.currentUser, toastH.toast_]);

  useEffect(() => {
    if (authH.currentUser && !canAccessView(authH.currentUser, view)) setView("menu");
    // Halaman Fitur Lanjutan ikut hilang saat saklar induk dimatikan — pindah
    // kembali ke kasir supaya user tidak terjebak di halaman kosong.
    if (view === "fitur-lanjutan" && !settingsH.settings.advancedFeatures?.enabled) setView("menu");
  }, [authH.currentUser, view]);

  useEffect(() => {
    const openSettings = () => {
      if (isAdmin(authH.currentUser)) settingsH.setSettingsModal(true);
      else toastH.toast_("Pengaturan hanya tersedia untuk admin", "err");
    };
    window.addEventListener("denpos-open-settings", openSettings);
    return () => window.removeEventListener("denpos-open-settings", openSettings);
  }, [authH.currentUser, settingsH.setSettingsModal, toastH.toast_]);

  // ── Loyalty Tier → Diskon otomatis (Fase 1).
  // Basis tier bisa dipilih di Settings:
  //   - "transaction" (default): TOTAL TRANSAKSI SAAT INI (subtotal keranjang)
  //   - "lifetime": TOTAL BELANJA KUMULATIF pelanggan terpilih
  // Diskon otomatis diterapkan HANYA kalau: flag advancedFeatures.loyalty
  // menyala, pelanggan dipilih, dan tier punya diskon > 0. Rule di-scope
  // "global" sehingga dihitung calcPrice bersama diskon lain dari settings.
  // Baseline dipakai apa adanya (sebelum diskon) supaya tier tidak berubah
  // karena diskonnya sendiri (tidak ada feedback loop).
  useEffect(() => {
    const loyaltyOn = !!settingsH.settings.advancedFeatures?.loyalty;
    const customer = customersH.selectedCustomer;
    const basis = normalizeLoyaltyTierBasis(settingsH.settings.loyaltyTierBasis);
    const basisTotal = (basis === LOYALTY_TIER_BASIS.LIFETIME)
      ? (customersH.customerTotals[customer?.id] || 0)
      : cartH.subtotal;
    const baseDiscounts = settingsH.settings.discounts || [];
    const loyaltyRules = (loyaltyOn && customer)
      ? loyalDiscountRules(basisTotal, advDataH.loyaltyTiers)
      : [];
    cartH.setPricingConfig({
      discounts: [...baseDiscounts, ...loyaltyRules],
      manualCartDiscount: settingsH.settings.manualCartDiscount || { enabled: false, required: false, type: "percentage" },
      pajak: settingsH.settings.pajak || { enabled: false, value: 0 },
      service: settingsH.settings.service || { enabled: false, value: 0 },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settingsH.settings.advancedFeatures?.loyalty,
    settingsH.settings.discounts,
    settingsH.settings.manualCartDiscount,
    settingsH.settings.pajak,
    settingsH.settings.service,
    settingsH.settings.loyaltyTierBasis,
    customersH.selectedCustomer,
    customersH.customerTotals,
    advDataH.loyaltyTiers,
    cartH.subtotal,
  ]);

  // ── confirmDel: SENGAJA tetap di App.jsx, bukan di salah satu hook.
  // Dipakai lintas domain (hapus trx/bill/item/kategori) dengan shape
  // {type, id}. Memilikinya di satu hook tertentu akan membuat hook itu
  // harus tahu tentang domain lain (melanggar constraint "no cross-hook
  // import") — jadi dia tinggal di coordinator level.
  const [confirmDel, setConfirmDel] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const askConfirm = useCallback((message) => new Promise((res) => setConfirmState({ message, res })), []);
  const closeConfirm = (v) => { confirmState?.res(v); setConfirmState(null); };
  const [closeShiftWarning, setCloseShiftWarning] = useState([]);

  // ── Snake loader state for button actions
  const [showSnakeLoader, setShowSnakeLoader] = useState(false);
  const [snakeLoaderTrigger, setSnakeLoaderTrigger] = useState(null); // "login" | "license"
  const [loginTransitioning, setLoginTransitioning] = useState(false); // keeps login screen visible during loader
  // Menunggu login: toast dan strip pembaruan hanya dirender di layar utama.
  const appUpdate = useAppUpdate(licenseH.licenseStatus?.valid && !!authH.activeShift && !loginTransitioning, toastH.toast_);
  const [licenseTransitioning, setLicenseTransitioning] = useState(false); // keeps license screen visible during loader
  const [showPw, setShowPw] = useState(false); // hold-to-show password

  // ── Petty Cash per shift
  const {
    openingCashModal,
    openingCashInput, setOpeningCashInput,
    expenseModal, setExpenseModal,
    expenseForm, setExpenseForm,
    expenseCategoryDraft, setExpenseCategoryDraft,
    handleSaveOpeningCash,
    handleSkipOpeningCash,
    handleSaveExpense,
    expenseCategories,
    currentShiftExpenses,
    totalExpenses,
    openingCashCarryIn,
    pettyCashRemaining,
    openOpeningCashModal,
    isSavingExpense,
  } = useShiftCashFlow({ authH, toastH, settingsH });

  // ── Shared login handler (button click + Enter key)
  const handleLogin = useCallback(async () => {
    if (!authH.loginForm.username || !authH.loginForm.password || showSnakeLoader) return;

    const ok = await authH.doLogin(async (shift) => {
      // Uji coba tidak boleh meninggalkan jejak presensi di server.
      if (isSandboxShift(shift) || !settingsH.isAdvancedActive("attendance")) return shift;
      const attendance = await syncShiftAttendance(shift, {
        getDeviceStatus: () => api.deviceStatus(),
        getPosition: () => new Promise((resolve, reject) => {
          if (!navigator.geolocation) { reject(new Error("GPS tidak tersedia")); return; }
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
        }),
        exchange: (payload) => api.deviceAttendanceExchange(payload),
      });
      if (attendance.error) {
        const error = attendance.error;
        const reason = error?.code === 1
          ? "izin lokasi ditolak"
          : error?.code === 3
            ? "permintaan lokasi melewati batas waktu"
            : error?.message || "lokasi atau server tidak tersedia";
        toastH.toast_(`Shift tetap dimulai, tetapi presensi Web-App tidak tercatat: ${reason}.`, "err");
      }
      return attendance.shift;
    });
    if (!ok) return;

    setSnakeLoaderTrigger("login");
    setShowSnakeLoader(true);
    setLoginTransitioning(true);
    await new Promise(r => setTimeout(r, 1200));
    setShowSnakeLoader(false);
    setLoginTransitioning(false);
    openOpeningCashModal();
  }, [authH, showSnakeLoader, toastH.toast_, settingsH.isAdvancedActive, openOpeningCashModal])

  // ── Receipt & Pay modal — UI state yang menjembatani cart+history, tetap di App.jsx
  const [payModal, setPayModalRaw] = useState(false);
  // Satu pintu buka modal bayar: shift TANPA TRANSAKSI ditolak di sini, dan
  // sekali lagi di main process (process-payment).
  const noTrxShift = isNoTrxShift(authH.activeShift);
  const setPayModal = useCallback((open) => {
    if (open && noTrxShift) { toastH.toast_("Jenis shift TANPA TRANSAKSI: pembayaran tidak bisa diproses", "err"); return; }
    setPayModalRaw(open);
  }, [noTrxShift, toastH.toast_]);
  const changeShiftJenis = useCallback(async (jenis) => {
    const shiftId = authH.activeShift?.id;
    if (!shiftId) return;
    if (jenis === "TANPA_TRANSAKSI") {
      const { total } = await api.loadTrxFiltered({ shiftId, page: 0, pageSize: 1 });
      if (total > 0) { toastH.toast_("Shift ini sudah punya transaksi, jenisnya tidak bisa diubah ke TANPA TRANSAKSI", "err"); return; }
    }
    const ok = await authH.updateShift(shiftId, { jenis });
    toastH.toast_(ok ? `Jenis shift: ${shiftJenisLabel(jenis)}` : "Jenis shift gagal diubah", ok ? "ok" : "err");
  }, [authH.activeShift, authH.updateShift, toastH.toast_]);
  const [receipt, setReceipt]   = useState(null);
  const [kodeTrx, setKodeTrx]   = useState(null); // transaksi yang sedang diubah Kode & Kategorinya

  const [dataPath, setDataPath] = useState("");
  const dataLoadedRef = useRef(false);

  const logoRef   = settingsH.logoRef;
  const searchRef = useRef();
  useBarcodeScanner({
    menu: menuH.menu,
    search: menuH.search,
    setSearch: menuH.setSearch,
    setView,
    addToCart: cartH.addToCart,
    toast_: toastH.toast_,
  });

  // ── Cek license dulu sebelum load data
  useEffect(() => { licenseH.checkLicenseOnLoad(); }, []);

  // ── Pasang update hanya atas permintaan pengguna. Ref dibaca ulang setelah
  // konfirmasi karena scanner barcode bisa mengisi keranjang saat dialog terbuka.
  const updateBlocked = updateBlockReason({ cartItems: cartH.items.length, paying: !!payModal });
  const updateBlockedRef = useRef(updateBlocked);
  updateBlockedRef.current = updateBlocked;
  const installUpdate = useCallback(async () => {
    if (!updateBlockedRef.current && !await askConfirm("Aplikasi akan ditutup, diperbarui, lalu dibuka lagi. Shift yang sedang berjalan tetap tersimpan.\n\nPasang pembaruan sekarang?")) return;
    if (updateBlockedRef.current) { toastH.toast_(updateBlockedRef.current, "err"); return; }
    const result = await window.kasirAPI?.installUpdateNow?.();
    if (!result?.ok) toastH.toast_(result?.error || "Pembaruan gagal dipasang", "err");
  }, [askConfirm, toastH.toast_]);

  // ── Load data (sekali, hanya setelah lisensi valid). Saat terkunci, IPC data
  // diblokir main process; memanggilnya hanya akan merusak state renderer.
  useEffect(() => {
    if (!licenseH.licenseStatus?.valid || dataLoadedRef.current) return;
    dataLoadedRef.current = true;
    (async () => {
      const [savedMenu, savedLogo, savedBills, savedCats, savedSettings, dp, savedShifts, savedUsers, savedCustomers, savedResep, savedBahanBaku, savedSupplier, savedLoyalty] = await Promise.all([
        api.loadMenu(), api.loadLogo(), api.loadBills(),
        api.loadCats(), api.loadSettings(), api.getDataPath(), api.loadShifts(), api.loadUsers(), api.loadCustomers(),
        api.loadResep(), api.loadBahanBaku(), api.loadSupplier(), api.loadLoyaltyTiers(),
      ]);
      // Riwayat TIDAK dimuat penuh saat startup: api.loadTrx() menarik seluruh
      // tabel ke memori renderer. loadInitial() tanpa data memakai
      // loadTrxFiltered halaman 0 (100 terbaru) + total dari server.
      historyH.loadInitial();
      menuH.loadInitial(savedMenu, savedCats, normalizeConfig(savedSettings?.categoryTags));
      // savedCats ikut dikirim supaya migrasi modifier drinks hanya berlaku
      // untuk kategori yang memang memakai tag "drinks".
      settingsH.loadInitial(savedLogo, savedSettings, savedCats);
      billsH.loadInitial(savedBills);
      authH.loadInitial(savedShifts, savedUsers);
      customersH.loadInitial(savedCustomers);
        advDataH.loadInitial(savedResep, savedBahanBaku, savedSupplier, savedLoyalty);
      setDataPath(dp);
    })();
  }, [licenseH.licenseStatus?.valid]);

  // ── Layar ≥1200px: keranjang jadi panel tetap dan tampil kecuali disembunyikan.
  // Di bawah itu tetap laci yang dibuka lewat drawerOpen.
  const cartDocked = useMediaQuery("(min-width: 1200px)");
  const [cartHidden, setCartHidden] = useState(false);
  const cartOpen = cartDocked ? !cartHidden : cartH.drawerOpen;
  const setCartOpen = useCallback((open) => {
    if (cartDocked) setCartHidden(!open);
    cartH.setDrawerOpen(open);
  }, [cartDocked, cartH.setDrawerOpen]);
  // Memuat open bill memanggil setDrawerOpen(true); tampilkan lagi panelnya.
  useEffect(() => { if (cartH.drawerOpen) setCartHidden(false); }, [cartH.drawerOpen]);

  // ── Hotkeys
  useEffect(() => {
    const handler = (e) => {
      const tagName = e.target.tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tagName)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      switch (e.key.toUpperCase()) {
        case "K": navigate("menu"); break;
        case "O": navigate("bills"); break;
        case "R": navigate("history"); break;
        case "L": navigate("laporan"); break;
        case "M": navigate("kelola"); break;
        case "F": navigate("fitur-lanjutan"); break;
        case "P": setCartOpen(!cartOpen); break;
        case "/": e.preventDefault(); navigate("menu"); setTimeout(() => searchRef.current?.focus(), 80); break;
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [navigate, cartOpen, setCartOpen]);

  // ── Wiring lintas-hook (pengganti fungsi lama yang dulu di satu scope)
  // Semua dibungkus useCallback supaya stabil sebagai props ke views/ yang
  // di-React.memo() — tanpa ini, fungsi-fungsi ini selalu jadi reference
  // baru tiap render App.jsx, dan memo di child jadi tidak efektif.

  // saveOpenBill butuh bills/billId/persistBills dari useBills (parameter, bukan import)
  const saveOpenBill = useCallback(async () => {
    const table = String(cartH.tableNumber || "").trim();
    const duplicate = settingsH.settings.receiptTableEnabled === true && table
      ? billsH.bills.find((bill) => String(bill.id) !== String(cartH.activeBill?.id)
        && (bill.status === "open" || !bill.status)
        && String(bill.tableNumber || "").trim().toLocaleLowerCase() === table.toLocaleLowerCase())
      : null;
    const options = {
      bills: billsH.bills, billId: billsH.billId,
      persistBills: billsH.persistBills, setBillId: billsH.setBillId,
      applyStockView: menuH.applyStockView,
      customer: customersH.selectedCustomer,
      paxEnabled: settingsH.settings.receiptPaxEnabled,
      tableEnabled: settingsH.settings.receiptTableEnabled,
    };

    if (duplicate) {
      const addToExisting = await askConfirm(`Nomor table ${table} sudah ada, apakah ingin menambahkan item ini pada nomor table tersebut?`);
      if (addToExisting) {
        const saved = await cartH.saveOpenBill({ ...options, mergeBillId: duplicate.id });
        if (saved) {
          customersH.setSelectedCustomerId(null);
          cartH.setDrawerOpen(true);
        }
        return saved;
      }

      if (!await askConfirm("Apakah ingin membuat openbill baru?")) return false;
      cartH.setActiveBill(null);
      cartH.setTableNumber("");
      cartH.setDrawerOpen(true);
      toastH.toast_("Nomor Table dikosongkan. Isi data keranjang lalu simpan Open Bill.", "ok");
      return false;
    }

    return cartH.saveOpenBill(options);
  }, [cartH.saveOpenBill, cartH.tableNumber, cartH.activeBill, cartH.setActiveBill, cartH.setTableNumber, cartH.setDrawerOpen, billsH.bills, billsH.billId, billsH.persistBills, billsH.setBillId, menuH.applyStockView, customersH.selectedCustomer, customersH.setSelectedCustomerId, settingsH.settings.receiptPaxEnabled, settingsH.settings.receiptTableEnabled, toastH.toast_, askConfirm]);

  // processPayment butuh potongan dari useHistory, useMenu, useAuth, useBills
  // FIX: Use cartH.activeBill?.id directly to avoid race condition with setTimeout
  const processPayment = useCallback(() => cartH.processPayment({
    generateTrxId: historyH.generateTrxId,
    activeShift: authH.activeShift,
    applyStockView: menuH.applyStockView, // Langkah 2: patch view dari { stock } IPC
    // clearCart() also clears the customer selection — a finished sale must not
    // leak the member of the previous customer into the next order.
    appendHistory: (trx) => {
      historyH.appendHistory(trx);
      if (window.kasirAPI && trx.type !== "NON_SALES" && isCashPaymentName(trx.metodeBayarLabel || trx.metodeBayar) && settingsH.settings.cashDrawer?.enabled && settingsH.settings.cashDrawer?.portConfirmed) {
        void api.openCashDrawer({
          printerName: settingsH.settings.printerName || "",
          pin: settingsH.settings.cashDrawer.pin,
          command: settingsH.settings.cashDrawer.command,
        }).then((result) => {
          if (!result?.ok) toastH.toast_(result?.error || "Gagal mengirim perintah buka laci", "err");
        }).catch((error) => toastH.toast_(error?.message || "Gagal mengirim perintah buka laci", "err"));
      }
      setReceipt(trx); setPayModal(false); cartH.setDrawerOpen(false); cartH.clearCart(); customersH.setSelectedCustomerId(null);
    },
    removeBillLocal: billsH.removeBillLocal,
    billIdToClose: cartH.activeBill?.id,     // Use activeBill directly instead of ref
    kdsSent: cartH.activeBill?.kdsSent,
    kdsPreviousItems: cartH.activeBill?.items || [],
    paymentMethods: settingsH.settings.paymentMethods || [], // NEW: payment methods for label resolution
    customer: customersH.selectedCustomer, // GAP 5: denormalized into trx for receipt
    paxEnabled: settingsH.settings.receiptPaxEnabled,
    tableEnabled: settingsH.settings.receiptTableEnabled,
  }), [
    cartH.processPayment, historyH.generateTrxId, authH.activeShift,
    menuH.applyStockView, historyH.appendHistory,
    cartH.setDrawerOpen, cartH.clearCart, billsH.removeBillLocal,
    settingsH.settings.paymentMethods, // NEW deps
    settingsH.settings.cashDrawer, settingsH.settings.printerName, toastH.toast_,
    settingsH.settings.receiptPaxEnabled, settingsH.settings.receiptTableEnabled,
    cartH.activeBill?.id, cartH.activeBill?.kdsSent, cartH.activeBill?.items,
    customersH.selectedCustomer, // GAP 5
    customersH.setSelectedCustomerId, // GAP 5
  ]);

  // confirmCloseShift butuh clearCart saja — clearBills DIHAPUS
  // Open bill TIDAK PERNAH dihapus otomatis saat tutup shift
  // (hanya dihapus jika sudah dibayar via processPayment -> removeBillLocal)
  const confirmCloseShift = useCallback(async (overwrite = false, beforeRestore = null) => {
    const shiftId = authH.activeShift?.attendanceShiftId;
    if (settingsH.isAdvancedActive("attendance") && shiftId) {
      const result = await api.deviceAttendanceExchange({ action: "shift-close", shiftId, overwrite });
      if (result?.data?.code === "CHECKOUTS_PENDING") {
        setCloseShiftWarning(result.data.pending || []);
        return false;
      }
      if (!result?.ok || !result.data?.ok) {
        toastH.toast_(result?.error || "Shift gagal ditutup di server presensi.", "err");
        return false;
      }
    }
    setCloseShiftWarning([]);
    return authH.confirmCloseShift({ clearCart: cartH.clearCart, beforeRestore });
  }, [authH.activeShift, authH.confirmCloseShift, cartH.clearCart, toastH.toast_, settingsH.isAdvancedActive]);

  // loadBillToCart (wrapped) — selain mengisi cart, juga memulihkan pelanggan
  // yang tersimpan di bill. useCart.loadBillToCart sengaja tetap "murni"
  // (hanya cart) karena customers dimiliki useCustomers, bukan useCart.
  // Memulihkan customer di sini menjaga satu sumber kebenaran (App.jsx).
  const loadBillToCart = useCallback((bill) => {
    cartH.loadBillToCart(bill);
    customersH.setSelectedCustomerId(bill?.customerId || null);
  }, [cartH.loadBillToCart, customersH.setSelectedCustomerId]);

  // Dipanggil dari tombol "Bayar" di Open Bill view — pola setTimeout
  // DIPERTAHANKAN PERSIS dari kode asli (lihat catatan di useCart.js bagian
  // atas perihal bug race condition yang belum di-root-cause).
  const loadBillAndPay = useCallback((bill) => {
    loadBillToCart(bill);
    navigate("menu");
    setTimeout(() => setPayModal(true), 300);
  }, [loadBillToCart, navigate, setPayModal]);

  // confirmDel dispatcher — menggantikan switch-case yang dulu inline di modal konfirmasi
  // PENTING: membaca confirmDel langsung dari closure. Wajib di deps, atau
  // dispatcher akan selalu mengeksekusi confirmDel dari render pertama (null).
const executeConfirmDel = useCallback((restoreStock = false) => {
    if (!confirmDel) return;
    if (!isAdmin(authH.currentUser) && ["all", "trx", "allBills", "bill", "allMenu", "item"].includes(confirmDel.type)) {
      toastH.toast_("Hanya admin yang dapat melakukan tindakan ini", "err");
      setConfirmDel(null);
      return;
    }
    // Langkah 2b: tipe trx/all menerima opsi restoreStock. applyStockView
    // dipakai untuk mem-patch tampilan stok setelah main mengembalikan peta.
    if (confirmDel.type === "all") historyH.clearAllTrx({ restoreStock, applyStockView: menuH.applyStockView });
    else if (confirmDel.type === "trx") historyH.deleteTrx(confirmDel.id, { restoreStock, applyStockView: menuH.applyStockView });
    else if (confirmDel.type === "allBills") billsH.clearAllBills();
    else if (confirmDel.type === "bill") {
      // For open bills, cancel and restore stock
      billsH.cancelBill(confirmDel.id, {
        applyStockView: menuH.applyStockView, // Langkah 2: stok via api.applyStock
      });
    }
    else if (confirmDel.type === "allMenu") menuH.clearAllMenu();   // ← new, must be explicit
    else menuH.deleteItem(confirmDel.id);
    setConfirmDel(null);
  }, [confirmDel, authH.currentUser, toastH.toast_, historyH.clearAllTrx, historyH.deleteTrx, billsH.clearAllBills, billsH.cancelBill, menuH.applyStockView, menuH.clearAllMenu, menuH.deleteItem]);
 
  const at = historyH.at;
  const doCSV = historyH.doCSV;

  const showLicenseScreen = licenseH.licenseStatus !== null && (!licenseH.licenseStatus.valid || licenseTransitioning);
  const showLoginScreen = licenseH.licenseStatus !== null && (!authH.activeShift || loginTransitioning);

  let content;

  if (licenseH.licenseStatus === null) {
    content = <AppSkeleton />;
  } else if (showLicenseScreen) {
    content = (
      <LicenseScreen
        licenseH={licenseH}
        showSnakeLoader={showSnakeLoader}
        snakeLoaderTrigger={snakeLoaderTrigger}
        setShowSnakeLoader={setShowSnakeLoader}
        setSnakeLoaderTrigger={setSnakeLoaderTrigger}
        setLicenseTransitioning={setLicenseTransitioning}
      />
    );
  } else if (showLoginScreen) {
    content = (
      <LoginScreen
        authH={authH}
        settingsH={settingsH}
        handleLogin={handleLogin}
        showPw={showPw}
        setShowPw={setShowPw}
        showSnakeLoader={showSnakeLoader}
        snakeLoaderTrigger={snakeLoaderTrigger}
      />
    );
  } else {
    content = (
    <div
     style={{
      height:"100vh",
      display:"flex",
      flexDirection:"column",
      fontFamily:"'Segoe UI',sans-serif",
      background:LT,
      color:TX,
      overflow:"hidden"
      }}>

      <RestockInbox advancedData={advDataH} menuH={menuH} canApprove={isAdmin(authH.currentUser)} toast_={toastH.toast_} />
      <Header
        settingsH={settingsH}
        authH={authH}
        billsH={billsH}
        historyH={historyH}
        view={view}
        navigate={navigate}
        logoRef={logoRef}
        changeShiftJenis={changeShiftJenis}
      />
      <UpdateBanner state={appUpdate.state} blockReason={updateBlocked} onInstall={installUpdate} />
      {isSandboxShift(authH.activeShift) && (
        <div role="status" style={{background:"#fff3d6",borderBottom:"1px solid #f0c36d",color:"#805b00",padding:"5px 16px",fontSize:12,fontWeight:700,textAlign:"center",flexShrink:0}}>
          SHIFT UJI COBA · Transaksi dan stok kembali seperti semula saat shift ditutup · Sync Cloud dihentikan
        </div>
      )}

      {/* ══ BODY ══════════════════════════════════════════════════════════════ */}
      <div style={{flex:1,display:"flex",overflow:"hidden",position:"relative"}}>

        <Suspense fallback={<AppSkeleton />}>

        {/* ══════ MENU VIEW ════════════════════════════════════════════════ */}
        {view==="menu" && (
          <ViewKasir
            allCats={menuH.allCats} kategori={menuH.kategori} setKategori={menuH.setKategori}
            search={menuH.search} setSearch={menuH.setSearch} displayMenu={menuH.displayMenu} cats={menuH.cats}
            cashDrawer={settingsH.settings.cashDrawer} printerName={settingsH.settings.printerName} currentUser={authH.currentUser}
            canManualOpenCashDrawer={!!window.kasirAPI && !window.kasirAndroid && isAdmin(authH.currentUser)} toast_={toastH.toast_}
            cart={cartH.cart} drawerOpen={cartOpen} setDrawerOpen={setCartOpen} docked={cartDocked}
            receiptAdditionalValues={cartH.receiptAdditionalValues} receiptAdditionals={cartH.receiptAdditionals} updateReceiptAdditionalValue={cartH.updateReceiptAdditionalValue}
            pax={cartH.pax} setPax={cartH.setPax} tableNumber={cartH.tableNumber} setTableNumber={cartH.setTableNumber}
            paxEnabled={settingsH.settings.receiptPaxEnabled === true} tableEnabled={settingsH.settings.receiptTableEnabled === true}
            nonSalesEnabled={settingsH.settings.nonSalesEnabled !== false}
            nonSalesMode={cartH.nonSalesMode} setNonSalesMode={cartH.setNonSalesMode}
            manualDiscountConfig={cartH.pricingConfig.manualCartDiscount}
            manualDiscountValue={cartH.manualDiscountValue}
            manualDiscountJenis={cartH.manualDiscountJenis}
            setManualDiscountJenis={cartH.setManualDiscountJenis}
            setManualDiscountValue={cartH.setManualDiscountValue}
            checkRequiredManualDiscount={cartH.checkRequiredManualDiscount}
            customerPicker={<CustomerPicker customers={customersH.customers} selectedCustomer={customersH.selectedCustomer} setSelectedCustomerId={customersH.setSelectedCustomerId} upsertCustomer={customersH.upsertCustomer} />}
            customerEnabled={settingsH.settings.customerEnabled !== false}
            loyaltyTier={
              (settingsH.settings.advancedFeatures?.loyalty && customersH.selectedCustomer)
                ? advDataH.tierForTotal(
                    normalizeLoyaltyTierBasis(settingsH.settings.loyaltyTierBasis) === LOYALTY_TIER_BASIS.LIFETIME
                      ? (customersH.customerTotals[customersH.selectedCustomer?.id] || 0)
                      : cartH.subtotal,
                    advDataH.loyaltyTiers,
                  )
                : null
            }
            items={cartH.items} subtotal={cartH.subtotal} service={cartH.service} discount={cartH.discount}
            pajak={cartH.pajak} total={cartH.total} activeBill={cartH.activeBill}
            addToCart={cartH.addToCart} decCart={cartH.decCart} delCart={cartH.delCart} clearCart={cartH.clearCart} setUnit={cartH.setUnit}
            saveOpenBill={saveOpenBill} printPreview={printPreview} printingPreview={printingPreview} setPayModal={setPayModal}
            searchRef={searchRef}
            checkRequiredAdditionals={cartH.checkRequiredAdditionals}
            categoryTags={settingsH.settings.categoryTags}
            stockErrors={cartH.stockErrors}
            stokResep={cartH.stokResep} bahanUntukItem={cartH.bahanUntukItem} blokirBahanHabis={settingsH.settings.bahanHabisMode === "blokir"}
            catatanModal={cartH.catatanModal} openCatatan={cartH.openCatatan} closeCatatan={cartH.closeCatatan} simpanCatatan={cartH.simpanCatatan}
          />
        )}


        {/* ══════ OPEN BILL VIEW ══════════════════════════════════════════ */}
        {view==="bills"&&(
          <ViewOpenBill
            bills={billsH.bills}
            loadBillToCart={loadBillToCart}
            setView={setView}
            loadBillAndPay={loadBillAndPay}
            setConfirmDel={setConfirmDel}
            settingsH={settingsH}
            pricingConfig={cartH.pricingConfig}
            customerEnabled={settingsH.settings.customerEnabled !== false}
          />
        )}


        {/* ══════ HISTORY VIEW ════════════════════════════════════════════ */}
        {view==="history"&&(
          <ViewRiwayat
            fFrom={historyH.fFrom} setFFrom={historyH.setFFrom}
            fTo={historyH.fTo} setFTo={historyH.setFTo}
            history={historyH.history}
            histByDay={historyH.histByDay}
            expandedDays={historyH.expandedDays} setExpandedDays={historyH.setExpandedDays}
            doCSV={historyH.doCSV} at={historyH.at}
            setConfirmDel={setConfirmDel}
            canDelete={isAdmin(authH.currentUser)}
            canVoid={isAdmin(authH.currentUser)}
            onEditKode={isAdmin(authH.currentUser) ? setKodeTrx : null}
            nonSalesEnabled={settingsH.settings.nonSalesEnabled !== false}
            setReceipt={setReceipt}
            // New: shift-based view
            viewMode={historyH.viewMode} setViewMode={historyH.setViewMode}
            shiftIdFilter={historyH.shiftIdFilter} setShiftIdFilter={historyH.setShiftIdFilter}
            histByShift={historyH.histByShift}
            shifts={authH.shifts}
            paymentMethods={settingsH.settings.paymentMethods}
            menuH={menuH}
            totalCount={historyH.totalCount} isLoading={historyH.isLoading}
            refresh={historyH.refresh} loadAllForExport={historyH.loadAllForExport}
            sortOrder={historyH.sortOrder} toggleSort={historyH.toggleSort}
            voidProps={{ isVoiding: voidH.isVoiding, voidTrx: voidH.voidTrx, openVoidModal: voidH.openVoidModal }}
            receiptAdditionals={settingsH.settings.receiptAdditionals || []} />
        )}

        {/* ══════ LAPORAN VIEW ════════════════════════════════════════════ */}
        {view==="laporan"&&(
          <ViewLaporan
            selectedShiftId={authH.selectedShiftId} setSelectedShiftId={authH.setSelectedShiftId}
            shifts={authH.shifts} activeShift={authH.activeShift}
            history={historyH.history}
            menu={menuH.menu}
            menuH={menuH}
            doCSV={doCSV} at={at}
            loadAllForReport={historyH.loadAllForReport}
            paymentMethods={settingsH.settings.paymentMethods}            expenseCategories={settingsH.settings.expenseCategories || []}
            totalExpenses={totalExpenses}
            onOpenExpenseModal={() => setExpenseModal(true)}
            onOpenCashModal={openOpeningCashModal} advancedFeatures={settingsH.settings.advancedFeatures} isAdvancedActive={settingsH.isAdvancedActive} receiptPaxEnabled={settingsH.settings.receiptPaxEnabled === true} warungName={settingsH.settings.warungName} warungAddress={settingsH.settings.warungAddress} warungPhone={settingsH.settings.warungPhone} currentUser={authH.currentUser} toast_={toastH.toast_}
              printerName={settingsH.settings.printerName} receiptPaperWidthMm={settingsH.settings.receiptPaperWidthMm} printHTML={settingsH.printHTML}
              advancedData={advDataH} stokResep={stokResep} categoryTags={settingsH.settings.categoryTags}
              receiptAdditionals={settingsH.settings.receiptAdditionals || []} />
        )}

        {/* ══════ KELOLA MENU VIEW ════════════════════════════════════════ */}
        {view==="kelola" && isAdmin(authH.currentUser) && (
          <ViewKelola
            menu={menuH.menu} cats={menuH.cats} allCats={menuH.allCats}
            setCatModal={menuH.setCatModal} openAdd={menuH.openAdd} openEdit={menuH.openEdit}
            applyStockView={menuH.applyStockView} stokResep={stokResep}
            setConfirmDel={setConfirmDel}
            search={menuH.search} setSearch={menuH.setSearch}
            lowStockThreshold={Number(settingsH.settings.lowStockThreshold) > 0 ? Number(settingsH.settings.lowStockThreshold) : undefined}
              advancedFeatures={settingsH.settings.advancedFeatures} isAdvancedActive={settingsH.isAdvancedActive}
              advancedData={advDataH}
              toast_={toastH.toast_}
              onImported={menuH.refreshFromStore}
            />
        )}

        {/* ══════ FITUR LANJUTAN VIEW ═════════════════════════════════════ */}
        {view==="fitur-lanjutan" && isAdmin(authH.currentUser) && settingsH.settings.advancedFeatures?.enabled && (
          <ViewFiturLanjutan
            menu={menuH.menu} cats={menuH.cats}
            advancedData={advDataH}
            settings={settingsH.settings}
            toast_={toastH.toast_}
            addUndo={toastH.addUndo}
            onImported={menuH.refreshFromStore}
          />
        )}
        </Suspense>
      </div>

      {/* FOOTER */}
      <footer style={{background:W,borderTop:`1px solid ${BD}`,padding:"3px 16px",...row,flexShrink:0}}>
        <span style={{fontSize:12,color:MT}}>Terima kasih berkunjung ke <span style={{color:MT,fontWeight:600}}>{settingsH.settings.warungName || "Warung"}</span></span>
        {dataPath&&<span style={{fontSize:12,color:"#5f5f5a",overflow:"hidden",textOverflow:"ellipsis",maxWidth:300}}>{dataPath}</span>}
        <span style={{fontSize:12,color:MT}}>v{APP_VERSION}</span>
      </footer>

      <ModalStack
        payModal={payModal}
        cartH={cartH}
        advancedData={advDataH} stokResep={stokResep}
        customer={customersH.selectedCustomer}
        processPayment={processPayment}
        setPayModal={setPayModal}
        settingsH={settingsH}
        voidH={voidH}
        authH={authH}
        receipt={receipt}
        printReceipt={printReceipt}
        setReceipt={setReceipt}
        kodeTrx={kodeTrx}
        setKodeTrx={setKodeTrx}
        menuH={menuH}
        historyH={historyH}
        confirmCloseShift={confirmCloseShift}
        closeShiftWarning={settingsH.isAdvancedActive("attendance") ? closeShiftWarning : []}
        openingCashModal={openingCashModal}
        openingCashInput={openingCashInput}
        setOpeningCashInput={setOpeningCashInput}
        openingCashCarryIn={openingCashCarryIn}
        pettyCashRemaining={pettyCashRemaining}
        isSavingExpense={isSavingExpense}
        handleSkipOpeningCash={handleSkipOpeningCash}
        handleSaveOpeningCash={handleSaveOpeningCash}
        expenseModal={expenseModal}
        setExpenseModal={setExpenseModal}
        expenseForm={expenseForm}
        setExpenseForm={setExpenseForm}
        expenseCategories={expenseCategories}
        expenseCategoryDraft={expenseCategoryDraft}
        setExpenseCategoryDraft={setExpenseCategoryDraft}
        handleSaveExpense={handleSaveExpense}
        confirmDel={confirmDel}
        setConfirmDel={setConfirmDel}
        executeConfirmDel={executeConfirmDel}
        toastH={toastH}
        updateProps={{ update: appUpdate, blockReason: updateBlocked, onInstall: installUpdate }}
      />
      <ConfirmationModal
        isOpen={!!confirmState}
        message={confirmState?.message}
        onConfirm={() => closeConfirm(true)}
        onCancel={() => closeConfirm(false)}
      />
    </div>
    );
  }

  return content;
}

export default function Kasir() {
  return <KasirWorkspace />;
}
