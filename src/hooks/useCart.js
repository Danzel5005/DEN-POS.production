import { useState, useCallback, useMemo, useRef } from "react";
import { calcPrice, isFreeTrx, discountBreakdown } from "../utilities/calculations.js";
import { api } from "../utilities/utils.js";
import { resolveLine, stockQty, cartKeyFor, unitOptions, stepQtyForUnit, computeStockErrors } from "../utilities/units.js";
import { buildKdsTickets } from "../utilities/kds.js";
import { mergeOpenBillItems } from "../utilities/openBills.js";
import { normalizeConfig, resolveCategoryTag, visibleModifierGroups, buildSnapshot } from "../utilities/categoryTags.js";
import { EMPTY_NON_SALES, isNonSalesCode } from "../constants/nonSales.js";
import { applyBahanDelta, bahanDeltasFromItems, effectiveRecipeQuantities, stokMenuResep } from "../../electron/bahan-logic.js";
import { baseLineForOpenBill, normalizeOpenBillItem, priceLineWithModifier } from "../utilities/modifierPricing.js";

// snapshotKey — identitas pilihan dari snapshot yang dibekukan. cartKey
// diturunkan dari sini supaya pilihan yang sama selalu satu baris keranjang
// (dipakai juga oleh tombol "+" pada baris cart).
function snapshotKey(snapshot) {
  return JSON.stringify(snapshot?.groups || []);
}

function cartLineKey(item, unitKey, additionals, modifierSnapshot) {
  const key = cartKeyFor(item.id, unitKey);
  const selectionKey = snapshotKey(modifierSnapshot);
  return (additionals || selectionKey
    ? `${key}_${additionals ? JSON.stringify(additionals) : ""}${selectionKey ? `#${selectionKey}` : ""}`
    : key) + catatanKey(item);
}

// Catatan & bahan yang dilewati ikut identitas baris: porsi biasa dan porsi
// "tanpa Telor" selalu dua baris terpisah. Item tanpa catatan: kunci lama.
function catatanKey(item) {
  return item?.catatan || item?.tanpaBahan?.length
    ? `~${JSON.stringify([item.catatan || "", item.tanpaBahan || []])}`
    : "";
}

function rapikanCatatan({ catatan = "", tanpaBahan = [] } = {}) {
  return {
    catatan: String(catatan).trim() || undefined,
    tanpaBahan: tanpaBahan.length ? [...tanpaBahan].map(String).sort() : undefined,
  };
}

// Harga modifier dihitung dari linePricing, bukan dari harga tampilan
// sebelumnya, sehingga tier, unit, dan reload bill tidak menumpuk adjustment.
function attachModifierSnapshot(items) {
  return items.map(priceLineWithModifier);
}

// lineBaseQty — qty baris keranjang SELALU disimpan dalam SATUAN DASAR.
// Jadi untuk baris yang sudah tersimpan, qty-nya langsung dipakai (JANGAN
// dikali factor lagi — itulah sumber bug "50 x 50 = 2500" saat ganti satuan).
// Fungsi ini beda dengan stockQty(item, qty, unitKey) di units.js yang
// mengonversi "jumlah dalam satuan tertentu" → satuan dasar.
function lineBaseQty(line) {
  const qty = Number(line?.qty);
  return Number.isFinite(qty) ? qty : 0;
}

// Koersi angka yang aman (NaN/undefined → 0).
function num_(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// Beri label satuan pada baris (dipakai struk HTML & ESC/POS). Satuan dasar
// tidak diberi label supaya struk lama tidak berubah.
function withUnitLabel(items) {
  return items.map(i => {
    if (!i.unit) return i;
    const u = unitOptions(i).find(o => String(o.key) === String(i.unit));
    return { ...i, unitLabel: u ? (u.label || u.key) : i.unit };
  });
}

// withEffectiveModal — stamp modal efektif (HPP resep) ke baris transaksi BARU.
// resolveModal null (fitur mati / data belum siap) = baris dikembalikan apa
// adanya, perilaku lama tanpa error.
export function withEffectiveModal(items, resolveModal) {
  if (typeof resolveModal !== "function") return items;
  return items.map((line) => {
    const modal = resolveModal(line);
    return modal == null ? line : { ...line, modal };
  });
}

// useCart — cart, activeBill (KEPUTUSAN EKSPLISIT USER: activeBill tetap di
// sini, BUKAN di useBills, karena dia selalu direset bersamaan dengan
// clearCart() — menyatukan mereka membuat relasi itu eksplisit di satu hook).
//
// Ini hook paling cross-cutting di seluruh app: processPayment butuh data
// dari shift (activeShift.id), bills (persistBills untuk hapus bill yang
// dibayar), menu (computeStockDeduction), history (append trx), dan
// printer (printHTML). SEMUA itu diterima sebagai parameter dari App.jsx,
// tidak ada import hook lain di sini.
//
// CATATAN BUG YANG BELUM DI-ROOT-CAUSE (Lag_Fix.md Tahap 2):
// loadBillToCart dipanggil dari tombol "Bayar" di view Open Bill, diikuti
// `setTimeout(()=>setPayModal(true), 300)` — pola asli ini DIPERTAHANKAN
// PERSIS di App.jsx (tidak diubah di sini), supaya kalau bug race condition
// activeBill masih muncul setelah migrasi, itu bukan disebabkan oleh
// perubahan pola di migrasi ini.
//
// PERHATIAN KHUSUS untuk useCallback di file ini: processPayment membaca
// `activeBill` langsung dari closure — variabel yang SAMA yang diduga
// terlibat dalam race condition Tahap 2. Dependency array di bawah
// diverifikasi dengan sangat hati-hati: salah satu deps hilang di sini
// bisa MENCIPTAKAN stale closure baru, bukan cuma gagal mencegah yang lama.
function useCart({ toast_, getNow, receiptAdditionals: initialReceiptAdditionals = [], menu = [], categories = [], applyBahanUsage = null, setBahanBaku = null, categoryTags = null, resolveModal = null, resep = null, bahanBaku = null }) {
  const [cart, setCart]         = useState({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [receiptAdditionalValues, setReceiptAdditionalValues] = useState({}); // { "nomor_meja": "5", "jumlah_pax": "2" }
  const [pax, setPax] = useState("");
  const [paxEnabled, setPaxEnabled] = useState(false);
  const [tableEnabled, setTableEnabled] = useState(false);
  const [tableNumber, setTableNumber] = useState("");
  const [metode, setMetode]     = useState("cash");
  const [paid, setPaid]         = useState("");
  const [manualDiscountValue, setManualDiscountValue] = useState("");
  const [manualDiscountType, setManualDiscountType] = useState("");
  const [manualDiscountJenis, setManualDiscountJenis] = useState("LAINNYA");
  const [paymentBatch, setPaymentBatch] = useState("");
  // Mode checkout Non-Sales: tanpa pembayaran; { active, kode, approvedBy, note }
  // Kode dipilih di keranjang. Saat fitur dimatikan di Pengaturan, pilihan yang
  // tersisa diabaikan sehingga transaksi selalu diproses sebagai Sales.
  const [nonSalesState, setNonSalesMode] = useState(EMPTY_NON_SALES);
  const [nonSalesEnabled, setNonSalesEnabled] = useState(true);
  const nonSalesMode = nonSalesEnabled ? nonSalesState : EMPTY_NON_SALES;
  const [activeBill, setActiveBill] = useState(null);
  const [additionalsModal, setAdditionalsModal] = useState({ open: false, item: null });
  const [pendingItem, setPendingItem] = useState(null);
  // Reactive state for receiptAdditionals - initialized from props, can be updated via setter
  const [receiptAdditionals, setReceiptAdditionals] = useState(initialReceiptAdditionals);
  const [pricingConfig, setPricingConfig] = useState({
    discounts: [],
    pajak: { enabled: false, value: 0 },
    service: { enabled: false, value: 0 },
  });
  const [kdsSettings, setKdsSettings] = useState({ enabled: false, stations: [], unmappedStationId: "" });
  // Konfigurasi tag + modifier. Boleh diperbarui belakangan (settings dimuat
  // async dari main process) tanpa mengubah pilihan yang sudah ada di cart,
  // karena snapshot sudah dibekukan saat item masuk.
  const [tagConfig, setTagConfig] = useState(categoryTags);

  // Stok otomatis menu ber-resep. `blokir`: bahan habis = tidak bisa dipesan.
  const [resepConfig, setResepConfig] = useState({ enabled: false, blokir: false });
  // Form catatan item: { item, cartKey } (baris keranjang) atau
  // { item, additionals, selection } (item yang baru ditekan, bahannya kurang).
  const [catatanModal, setCatatanModal] = useState(null);

  // Sisa bahan setelah isi keranjang. Bahan open bill yang sedang dibuka sudah
  // terpotong saat bill disimpan, jadi dikembalikan dulu.
  const { sisaBahan, stokResep } = useMemo(() => {
    if (!resepConfig.enabled) return { sisaBahan: new Map(), stokResep: {} };
    const tanpaBill = applyBahanDelta(bahanBaku, bahanDeltasFromItems(activeBill?.items, resep, 1)).list;
    const sisa = applyBahanDelta(tanpaBill, bahanDeltasFromItems(Object.values(cart), resep, -1)).list;
    return { sisaBahan: new Map(sisa.map((b) => [String(b.id), b])), stokResep: stokMenuResep(resep, sisa) };
  }, [resepConfig.enabled, bahanBaku, resep, cart, activeBill]);

  // Bahan resep satu item, yang kurang di atas. `butuh` = qty (satuan dasar)
  // yang mau dibuat; `sudah` = bagian yang sudah dihitung di keranjang.
  const bahanUntukItem = useCallback((item, butuh = 1, sudah = 0) => {
    if (!stokResep[String(item?.id)]) return [];
    return [...effectiveRecipeQuantities(resep[String(item.id)], item.modifierSnapshot)].map(([id, qty]) => {
      const bahan = sisaBahan.get(id);
      const dilewati = (item.tanpaBahan || []).includes(id);
      const tersedia = (Number(bahan?.stok) || 0) + (dilewati ? 0 : qty * sudah);
      return { id, nama: bahan?.nama || "bahan terhapus", dilewati, kurang: tersedia + 1e-6 < qty * butuh };
    }).sort((a, b) => b.kurang - a.kurang);
  }, [resep, sisaBahan, stokResep]);
  // Dibaca addToCart lewat ref supaya callback-nya tetap stabil.
  const resepRef = useRef(null);
  resepRef.current = { stokResep, bahanUntukItem, blokir: resepConfig.blokir };

  const queueKdsTickets = useCallback(async ({ items: ticketItems, prevItems, meta }) => {
    if (!kdsSettings.enabled) return { ok: false, queued: 0 };
    try {
      const deviceStatus = await api.deviceStatus();
      const tickets = buildKdsTickets({
        items: ticketItems,
        prevItems,
        categories,
        stations: kdsSettings.stations || [],
        meta: { ...meta, deviceId: deviceStatus?.identity?.deviceId || "pos", unmappedStationId: kdsSettings.unmappedStationId },
      });
      return tickets.length ? { ...(await api.kdsSend(tickets)), ticketCount: tickets.length } : { ok: true, queued: 0, ticketCount: 0 };
    } catch {
      return { ok: false, queued: 0 };
    }
  }, [categories, kdsSettings]);

  // items — baris keranjang dengan harga/modal EFEKTIF per satuan dasar.
  // Harga dihitung ulang setiap render dari qty & satuan aktif lewat
  // linePricing(), sehingga:
  //   - tier harga aktif begitu qty baris melewati minQty (Bug #4)
  //   - harga satuan tambahan memakai unit.harga/factor (Bug #4)
  // State `cart` TIDAK dimutasi; kita hanya memetakan untuk konsumsi UI &
  // kalkulasi supaya tidak ada harga basi (stale) yang tersimpan.
  const items = attachModifierSnapshot(Object.values(cart));
  const subtotal = items.reduce((s, i) => s + i.harga * i.qty, 0);
  const manualDiscountConfig = pricingConfig.manualCartDiscount || {};
  const effectiveManualDiscountType = manualDiscountType || manualDiscountConfig.type || "percentage";
  const manualDiscount = (manualDiscountConfig.enabled || (activeBill && String(manualDiscountValue).trim() !== ""))
    ? { type: effectiveManualDiscountType, value: manualDiscountValue }
    : undefined;
  const { pajak, service, discount, total } = calcPrice(subtotal, { ...pricingConfig, items, manualDiscount });
  const paidNum   = parseInt(paid.replace(/\D/g, "")) || 0;
  const kembalian = paidNum - total;

  // Check if all required receipt additionals are filled (moved before canPay to avoid TDZ)
  const checkRequiredAdditionals = useCallback((additionals) => {
    if (!additionals) return true;
    return additionals.every(field => {
      if (!field.required) return true;
      const value = receiptAdditionalValues[field.key];
      return value && String(value).trim() !== "";
    });
  }, [receiptAdditionalValues]);

  // stockErrors — daftar baris keranjang yang melebihi stok tersedia (Bug #2).
  // Stok tersedia = stok menu saat ini + qty yang SUDAH dipotong oleh open
  // bill aktif (karena baris bill dimuat kembali ke keranjang, stoknya sudah
  // berkurang — kalau tidak ditambahkan kembali, bill valid malah dianggap
  // kelebihan stok). `stok === null` berarti tak terbatas.
  // Logikanya murni di units.js (computeStockErrors) supaya bisa dites.
  // Menu ber-resep dikeluarkan: yang membatasinya bahan, bukan stok manual.
  const menuStokManual = menu.filter((m) => !stokResep[String(m.id)]);
  // Mode Blokir: bahan yang dipakai keranjang melebihi sisa. Bahan yang sudah
  // terpotong oleh open bill aktif tidak boleh menghalangi pembayarannya.
  const bahanErrors = [];
  if (resepConfig.enabled && resepConfig.blokir) {
    const berResep = (list) => (list || []).filter((i) => stokResep[String(i.id)]);
    const held = bahanDeltasFromItems(berResep(activeBill?.items), resep, 1);
    for (const [id, needed] of Object.entries(bahanDeltasFromItems(berResep(items), resep, 1))) {
      const sisa = Number(sisaBahan.get(id)?.stok) || 0;
      if (sisa >= 0 || needed <= (held[id] || 0) + 1e-6) continue;
      const round = (n) => Math.round(n * 1000) / 1000;
      bahanErrors.push({ id: `bahan:${id}`, nama: sisaBahan.get(id).nama, needed: round(needed), available: round(Math.max(0, sisa + needed)) });
    }
  }
  const stockErrors = [...computeStockErrors({
    menu: menuStokManual,
    cartItems: items,
    heldItems: activeBill?.items || [],
    baseQtyOf: lineBaseQty,
  }), ...bahanErrors];

  // Use checkRequiredAdditionals to validate all required receipt additionals (not just tableNum)
  const checkRequiredManualDiscount = useCallback(() => !manualDiscountConfig.enabled || !manualDiscountConfig.required || String(manualDiscountValue).trim() !== "", [manualDiscountConfig.enabled, manualDiscountConfig.required, manualDiscountValue]);
  const nonSalesValid = !nonSalesMode.active || (String(nonSalesMode.approvedBy || "").trim() !== "" && String(nonSalesMode.note || "").trim() !== "");
  const canPay = items.length > 0 && stockErrors.length === 0 && checkRequiredAdditionals(receiptAdditionals) && checkRequiredManualDiscount() && (!paxEnabled || Number(pax) > 0) && (nonSalesMode.active ? nonSalesValid : (metode !== "cash" || paidNum > 0 || total === 0));
  const getCanPay = useCallback((additionals) => items.length > 0 && stockErrors.length === 0 && checkRequiredAdditionals(additionals) && checkRequiredManualDiscount() && (!paxEnabled || Number(pax) > 0) && (nonSalesMode.active ? nonSalesValid : (metode !== "cash" || paidNum > 0 || total === 0)), [items, stockErrors, checkRequiredAdditionals, checkRequiredManualDiscount, metode, paidNum, total, paxEnabled, pax, nonSalesMode.active, nonSalesValid]);

  // PENTING: pakai functional update setCart(c=>...), TIDAK baca `cart`
  // langsung dari closure — pattern paling stabil. Tapi memanggil toast_,
  // jadi tetap perlu [toast_] di deps (toast_ sendiri stabil/[]).
  // Mengembalikan false kalau item belum masuk keranjang. `catatan` =
  // { catatan, tanpaBahan } dari form; null = item baru ditekan.
  const addToCart = useCallback((source, additionals = null, selection = null, catatan = null) => {
  const item = catatan ? { ...source, ...rapikanCatatan(catatan) } : source;
  const stokOtomatis = !!resepRef.current.stokResep[String(item.id)];
  // Check if stock is depleted
  if (!stokOtomatis && item.stok === 0) { toast_(`Stok "${item.nama}" habis`, "err"); return false; }

  // Langkah 3: satuan dasar → cartKey = id (kompatibel data lama);
  // satuan lain → id@unitKey. `additionals` digabung setelahnya supaya
  // varian additionals + satuan tidak bertabrakan.
  const unitKey = item.unit || "";
  // Modifier: pilihan dibekukan jadi snapshot SEKARANG (label + harga), lalu
  // ikut menentukan cartKey.
  const itemCat = categories.find((c) => String(c.key) === String(item.kategori));
  const tag = resolveCategoryTag(itemCat, tagConfig);
  const hasGroups = visibleModifierGroups(tagConfig, tag.key).length > 0;
  // Tombol "+" pada baris keranjang memakai ulang snapshot baris itu; kalau ada
  // selection baru (dari popup), snapshot dibangun ulang dari selection.
  const modifierSnapshot = selection
    ? (hasGroups ? buildSnapshot({ config: tagConfig, tag, selection }) : null)
    : (item.modifierSnapshot || null);
  // cartKey SELALU diturunkan dari snapshot yang dibekukan, bukan dari bentuk
  // selection mentah. Kalau tidak, pilihan yang sama bisa menghasilkan dua key
  // berbeda (mis. saat menekan "+" pada baris keranjang) dan pecah jadi dua baris.
  const baseKey = !selection && item.cartKey && modifierSnapshot
    ? item.cartKey
    : cartLineKey(item, unitKey, additionals, modifierSnapshot);

  // Satu baris keranjang menyimpan qty dalam SATUAN DASAR supaya
  // `harga * qty` (kalkulasi/struk/laporan) tetap konsisten. Untuk satuan
  // lain, 1 "klik" = factor satuan dasar.
  const perUnitBaseQty = stockQty({ ...item, units: item.units }, 1, unitKey);

  if (stokOtomatis) {
    const kurang = resepRef.current.bahanUntukItem({ ...item, modifierSnapshot }, perUnitBaseQty).filter((b) => b.kurang && !b.dilewati);
    if (kurang.length && resepRef.current.blokir) {
      toast_(`"${item.nama}" tidak bisa dipesan. Bahan habis: ${kurang.map((b) => b.nama).join(", ")}`, "err");
      return false;
    }
    // Tombol "+" (baris sudah punya cartKey) tidak membuka form lagi;
    // peringatannya sudah tampil di baris itu.
    if (kurang.length && !catatan && !item.cartKey) {
      setCatatanModal({ item: { ...item, modifierSnapshot: modifierSnapshot || undefined }, additionals, selection });
      return false;
    }
  }

  // Calculate current total quantity of this item in cart (across all additionals variations)
  // We need to read current cart state, so we use a functional update with a check
  setCart(c => {
    // Sum up all BASE quantities for this item ID across additionals & satuan
    const currentTotalQty = Object.values(c)
      .filter(cartItem => cartItem.id === item.id)
      .reduce((sum, cartItem) => sum + lineBaseQty(cartItem), 0);

    // Check if adding one more would exceed stock (stok selalu satuan dasar)
    if (!stokOtomatis && item.stok !== null && currentTotalQty + perUnitBaseQty > item.stok) {
      toast_(`Stok "${item.nama}" tidak mencukupi (tersisa ${item.stok - currentTotalQty})`, "err");
      return c; // Return unchanged cart
    }

    const snapshotIdentity = snapshotKey(modifierSnapshot);
    const additionalsIdentity = JSON.stringify(additionals || null);
    const existingKey = Object.keys(c).find((key) => {
      const current = c[key];
      return String(current.id) === String(item.id)
        && String(current.unit || "") === String(unitKey)
        && snapshotKey(current.modifierSnapshot) === snapshotIdentity
        && catatanKey(current) === catatanKey(item)
        && JSON.stringify(current.additionals || null) === additionalsIdentity;
    });
    const targetKey = existingKey || baseKey;
    return {
      ...c,
      [targetKey]: {
        ...item,
        id: item.id, // Keep original id for stock tracking
        cartKey: targetKey, // Store unique cart key
        unit: unitKey, // "" = satuan dasar
        qty: (c[targetKey]?.qty || 0) + perUnitBaseQty,
        additionals: additionals || undefined,
        modifierSnapshot: modifierSnapshot || undefined,
      }
    };
  });
  return true;
}, [toast_, categories, tagConfig]);

  const openCatatan = useCallback((cartKey) => {
    const item = cart[cartKey];
    if (item) setCatatanModal({ item, cartKey });
  }, [cart]);
  const closeCatatan = useCallback(() => setCatatanModal(null), []);

  // Simpan form catatan. `porsi` = jumlah satuan tampilan yang diberi catatan;
  // sisanya tetap di baris lama.
  const simpanCatatan = useCallback((input, porsi = Infinity) => {
    setCatatanModal(null);
    if (!catatanModal) return;
    const { item, additionals, selection, cartKey } = catatanModal;
    if (!cartKey) { addToCart(item, additionals, selection, input); return; }
    setCart((c) => {
      const line = c[cartKey];
      const next = { ...line, ...rapikanCatatan(input) };
      if (!line || catatanKey(next) === catatanKey(line)) return c;
      const qty = Math.min(line.qty, Math.max(1, porsi) * stepQtyForUnit(line));
      const nextKey = cartLineKey(next, line.unit || "", line.additionals, line.modifierSnapshot);
      const n = {};
      for (const [key, value] of Object.entries(c)) {
        if (key === nextKey) { n[key] = { ...value, qty: value.qty + qty }; continue; }
        if (key !== cartKey) { n[key] = value; continue; }
        if (line.qty > qty) n[key] = { ...line, qty: line.qty - qty };
        if (!c[nextKey]) n[nextKey] = { ...next, cartKey: nextKey, qty };
      }
      return n;
    });
  }, [catatanModal, addToCart]);

  // Langkah 3: ganti satuan sebuah baris keranjang tanpa kehilangan qty.
  // Qty lama dikonversi ke satuan dasar lalu dibagi factor satuan baru.
  // Kalau hasilnya bukan bilangan bulat (mis. 2 dus → pack tidak pas),
  // pembulatan ke atas supaya stok tidak pernah kurang dipotong.
  const setUnit = useCallback((cartKey, unitKey) => {
    setCart(c => {
      const line = c[cartKey];
      if (!line) return c;
      const oldKey = line.unit || "";
      if (String(oldKey) === String(unitKey || "")) return c;

      // qty baris sudah dalam SATUAN DASAR → pakai apa adanya (bukan stockQty,
      // yang akan mengalikannya dengan factor lagi).
      const baseQty = lineBaseQty(line);
      const opts = unitOptions(line);
      const target = opts.find(o => String(o.key) === String(unitKey || "")) || opts[0];
      const factor = target.factor || 1;
      const newQty = Math.max(factor, Math.ceil(baseQty / factor) * factor);

      const nextKey = cartLineKey(line, unitKey || "", line.additionals, line.modifierSnapshot);
      if (c[nextKey]) return c; // jangan gabung paksa, biarkan baris terpisah

      const n = { ...c };
      delete n[cartKey];
      n[nextKey] = { ...line, unit: unitKey || "", cartKey: nextKey, qty: newQty };
      return n;
    });
  }, []);

  // deps kosong aman: functional update penuh, tidak baca state luar sama sekali.
  // Note: id parameter is now cartKey which may include additionals in the format "itemId_{...}"
  const decCart = useCallback((cartKey) => setCart(c => { 
    const n = { ...c }; 
    const line = n[cartKey];
    if (!line) return c;
    // Satu "klik" minus = kurangi SATU SATUAN TAMPILAN (factor), bukan 1
    // satuan dasar — qty baris disimpan dalam satuan dasar (Bug #1).
    const step = stepQtyForUnit(line); // default 1 untuk satuan dasar
    const nextQty = num_(line.qty) - step;
    if (nextQty <= 0) delete n[cartKey];
    else n[cartKey] = { ...line, qty: nextQty };
    return n; 
  }), []);
  const delCart = useCallback((cartKey) => setCart(c => { 
    const n = { ...c }; 
    delete n[cartKey]; 
    return n; 
  }), []);

  // deps kosong aman: semua setter dengan nilai konstan, tidak baca state.
  const clearCart = useCallback(() => {
    setCart({}); setPaid(""); setManualDiscountValue(""); setManualDiscountType(""); setManualDiscountJenis("LAINNYA"); setPaymentBatch(""); setNonSalesMode(EMPTY_NON_SALES); setMetode("cash"); setActiveBill(null); setReceiptAdditionalValues({}); setPax(""); setTableNumber(""); setAdditionalsModal({ open: false, item: null }); setCatatanModal(null); setDrawerOpen(false);
  }, []);

  // Update a single receipt additional field value
  const updateReceiptAdditionalValue = useCallback((fieldKey, value) => {
    setReceiptAdditionalValues(prev => ({ ...prev, [fieldKey]: value }));
  }, []);

  // Dynamic canPay - includes receipt additionals validation
  // saveOpenBill & loadBillToCart tinggal di sini (bukan useBills) karena
  // mereka menulis langsung ke state cart/activeBill yang dimiliki hook ini.
  // `bills`/`billId`/`persistBills`/`setBillId` adalah ARGUMEN PANGGILAN
  // (dipass tiap kali dipanggil dari App.jsx), bukan closure dependency —
  // jadi TIDAK masuk deps array, sesuai aturan exhaustive-deps untuk
  // parameter fungsi.
  //
  // PENTING: items, tableNum, activeBill, pax dibaca LANGSUNG dari closure.
  // Tanpa activeBill di deps, saveOpenBill akan selalu mengira tidak ada
  // activeBill (selalu masuk cabang "buat baru" bukan "update") — bug baru
  // yang jauh lebih parah dari yang sedang kita selidiki.
  const saveOpenBill = useCallback(async ({ 
    bills, billId, persistBills, setBillId,
    applyStockView,  // NEW (Langkah 2): stok dihitung di main process
    customer = null, paxEnabled = false, tableEnabled = false,
    mergeBillId = null, tableNumberOverride,
  }) => {
    if (!items.length || !checkRequiredAdditionals(receiptAdditionals) || !checkRequiredManualDiscount() || (paxEnabled && Number(pax) <= 0)) { toast_("Isi field wajib dan pesanan dulu", "err"); return false; }
    const mergeTarget = mergeBillId == null ? null : bills.find((bill) => String(bill.id) === String(mergeBillId));
    if (mergeBillId != null && !mergeTarget) {
      toast_("Open Bill dengan nomor meja tersebut tidak ditemukan. Muat ulang daftar bill lalu coba lagi.", "err");
      return false;
    }
    const sourceBill = mergeTarget && activeBill && String(mergeTarget.id) !== String(activeBill.id)
      ? activeBill
      : null;
    const billBaseItems = Object.values(cart).map(baseLineForOpenBill);
    const itemsToSave = mergeTarget ? mergeOpenBillItems(mergeTarget.items || [], billBaseItems) : billBaseItems;
    const errors = mergeTarget
      ? [...computeStockErrors({ menu: menuStokManual, cartItems: itemsToSave, heldItems: [...(mergeTarget.items || []), ...(sourceBill?.items || [])], baseQtyOf: lineBaseQty }), ...bahanErrors]
      : stockErrors;
    if (errors.length > 0) {
      const e = errors[0];
      toast_(`Stok "${e.nama}" tidak mencukupi: butuh ${e.needed}, tersedia ${e.available}`, "err");
      return false;
    }
    const t = getNow();
    
    // Customer is DENORMALIZED (name/phone copied, not just id) into the bill
    // so the open-bill detail stays readable even if the customer record is
    // later renamed or removed. Mirrors processPayment's trx snapshot.
    const customerData = {
      customerId: customer?.id || null,
      customerNama: customer?.name || "",
      customerTelepon: customer?.phone || "",
    };
    const partyData = {
      ...(paxEnabled ? { pax: Math.max(1, Math.floor(Number(pax) || 1)) } : {}),
      ...(tableEnabled ? { tableNumber: String(tableNumberOverride ?? tableNumber ?? "").trim() } : {}),
      nonSalesKode: nonSalesMode.active ? nonSalesMode.kode : "",
    };

    // Build receipt additional values for the bill
    const receiptAdditionalData = {};
    if (receiptAdditionals) {
      receiptAdditionals
        .filter(f => f.category === "receipt" && f.visible !== false)
        .forEach(field => {
          receiptAdditionalData[field.key] = receiptAdditionalValues[field.key] || "";
        });
    }
    
    let updatedBills;
    let stockDelta = null;
    const billToUpdate = mergeTarget || activeBill;
    if (billToUpdate) {
      // Calculate stock delta: new items - old items.
      // qty baris (bill lama & keranjang) SUDAH dalam SATUAN DASAR → pakai
      // apa adanya lewat lineBaseQty(). JANGAN stockQty() — itu akan
      // mengalikannya dengan factor lagi (sumber bug "50 x 50 = 2500").
      const heldItems = sourceBill ? sourceBill.items || [] : billToUpdate.items || [];
      const changedItems = sourceBill || mergeTarget ? items : itemsToSave;
      const oldItemsById = heldItems.reduce((acc, item) => {
        const existing = acc[item.id] || { qty: 0 };
        acc[item.id] = { ...existing, qty: existing.qty + lineBaseQty(item) };
        return acc;
      }, {});
      const newItemsById = changedItems.reduce((acc, item) => {
        const existing = acc[item.id] || { qty: 0 };
        acc[item.id] = { ...existing, qty: existing.qty + lineBaseQty(item) };
        return acc;
      }, {});
      
      // Compute delta (new - old) — dikirim ke main process, bukan dihitung di renderer
      const allItemIds = new Set([...Object.keys(oldItemsById), ...Object.keys(newItemsById)]);
      stockDelta = {};
      for (const id of allItemIds) {
        const oldQty = oldItemsById[id]?.qty || 0;
        const newQty = newItemsById[id]?.qty || 0;
        const diff = newQty - oldQty;
        if (diff !== 0) {
          stockDelta[id] = diff;
        }
      }

      // Bahan baku: kembalikan pemakaian bill lama lalu potong sesuai keranjang
      // terkini. Dua langkah agar perubahan komposisi item tetap akurat.
      if (applyBahanUsage) {
        if (sourceBill) {
          applyBahanUsage(sourceBill.items || [], 1);
          applyBahanUsage(items, -1);
        } else if (mergeTarget) {
          applyBahanUsage(items, -1);
        } else {
          applyBahanUsage(billToUpdate.items || [], 1);
          applyBahanUsage(itemsToSave, -1);
        }
      }
      
      updatedBills = bills.filter((bill) => !sourceBill || String(bill.id) !== String(sourceBill.id)).map(b =>
        String(b.id) === String(billToUpdate.id)
          ? {
            ...b,
            items: withUnitLabel(itemsToSave),
            updatedAt: t.timestamp,
            ...(mergeTarget ? {} : { manualDiscountValue, manualDiscountType: effectiveManualDiscountType, manualDiscountJenis, ...customerData, ...partyData, ...receiptAdditionalData }),
          }
          : b
      );
      toast_(mergeTarget ? `Item ditambahkan ke Open Bill Table ${mergeTarget.tableNumber}` : 'Open Bill diperbarui', "ok");
    } else {
      // New bill - all items are new stock deduction (dalam satuan dasar)
      stockDelta = items.reduce((acc, item) => {
        acc[item.id] = (acc[item.id] || 0) - lineBaseQty(item);
        return acc;
      }, {});

      // Bahan baku: potong sesuai resep untuk seluruh item bill baru.
      if (applyBahanUsage) applyBahanUsage(items, -1);
      
      const bill = { id: billId, items: withUnitLabel(items), createdAt: t.timestamp, updatedAt: t.timestamp, status: "open", manualDiscountValue, manualDiscountType: effectiveManualDiscountType, manualDiscountJenis, ...customerData, ...partyData, ...receiptAdditionalData };
      updatedBills = [...bills, bill];
      setBillId(n => n + 1);
      toast_('Open Bill dibuat', "ok");
    }
    
    // Deduct stock when saving open bill (only delta for updates).
    // Stok dihitung di main process (Langkah 2) dan persist ke SQLite/JSON;
    // view di-patch dari hasil { stock } supaya UI tetap akurat.
    if (stockDelta && Object.keys(stockDelta).length > 0) {
      const res = await api.applyStock(stockDelta, { type: "openbill", ref: billToUpdate?.id || billId });
      if (res?.ok && res.stock && applyStockView) applyStockView(res.stock);
    }
    
    await persistBills(updatedBills);
    if (sourceBill?.kdsSent) void api.kdsCancel(String(sourceBill.id));
    try {
      const priorBill = billToUpdate && (bills.find((bill) => String(bill.id) === String(billToUpdate.id)) || billToUpdate);
      const billRef = billToUpdate?.id || billId;
      const kdsResult = await queueKdsTickets({
        items: itemsToSave,
        prevItems: priorBill?.kdsSent ? priorBill.items || [] : undefined,
        meta: {
          sourceRef: String(billRef),
          sourceLabel: `Bill #${billRef}`,
          clientTicketId: `${billRef}:${t.timestamp}`,
          createdAt: t.timestamp,
          tableLabel: partyData.tableNumber ? `Meja ${partyData.tableNumber}` : "",
          extras: receiptAdditionals.filter((field) => field.category === "receipt" && receiptAdditionalData[field.key]).map((field) => ({ label: field.label, value: receiptAdditionalData[field.key] })),
        },
      });
      if (kdsResult.ok && kdsResult.ticketCount > 0) {
        updatedBills = updatedBills.map((bill) => String(bill.id) === String(billRef) ? { ...bill, kdsSent: true } : bill);
        await persistBills(updatedBills);
      }
    } catch { /* KDS must never block saving an open bill. */ }
    clearCart();
    setDrawerOpen(false);
    return true;
  }, [cart, items, receiptAdditionalValues, receiptAdditionals, activeBill, toast_, getNow, clearCart, stockErrors, applyBahanUsage, pax, tableNumber, manualDiscountValue, effectiveManualDiscountType, checkRequiredManualDiscount, queueKdsTickets, menu, nonSalesMode.active, nonSalesMode.kode]);

  // deps: needs receiptAdditionals to read current receipt additionals config
  const loadBillToCart = useCallback((bill) => {
    const c = {};
    // Langkah 3: pakai cartKey kalau ada, supaya varian satuan/additionals
    // tidak saling menimpa (bug ini sudah ada untuk additionals).
    bill.items.forEach(i => {
      const item = normalizeOpenBillItem(i);
      c[item.cartKey || item.id] = { ...item };
    });
    setCart(c);
    setPax(bill.pax == null ? "" : String(bill.pax));
    setTableNumber(bill.tableNumber || "");
    setManualDiscountValue(bill.manualDiscountValue == null ? "" : String(bill.manualDiscountValue));
    setManualDiscountType(bill.manualDiscountType || "");
    setManualDiscountJenis(bill.manualDiscountJenis || "LAINNYA");
    setNonSalesMode(isNonSalesCode(bill.nonSalesKode) ? { ...EMPTY_NON_SALES, active: true, kode: bill.nonSalesKode } : EMPTY_NON_SALES);
    // Load receipt additional values from bill
    if (receiptAdditionals) {
      receiptAdditionals
        .filter(f => f.category === "receipt" && f.visible !== false)
        .forEach(field => {
          if (bill[field.key] !== undefined) {
            setReceiptAdditionalValues(prev => ({ ...prev, [field.key]: bill[field.key] }));
          }
        });
    }
    setActiveBill(bill);
    setDrawerOpen(true);
  }, [receiptAdditionals]);

  // processPayment — paling cross-cutting. Semua dependency lintas-domain
  // (generateTrxId, activeShift, computeStockDeduction, dst) adalah ARGUMEN
  // PANGGILAN, bukan closure dependency — TIDAK masuk deps array.
  //
  // PENTING — baca dengan teliti: items, subtotal, metode,
// paidNum, kembalian, cart SEMUA dibaca langsung dari closure.
// activeBill DIHAPUS dari deps — billIdToClose sekarang dikirim sebagai
// parameter eksplisit dari App.jsx (via cartH.activeBill) untuk menghindari
// race condition pada setTimeout di loadBillAndPay.
const processPayment = useCallback(async ({
  generateTrxId, activeShift,
  applyStockView,  // NEW (Langkah 2): patch view dari { stock } hasil IPC
  appendHistory,
  removeBillLocal,
  onSuccess,
  billIdToClose,
  paymentMethods = [],
  customer = null, // Selected customer/member snapshot (denormalized into trx)
  paxEnabled = false,
  tableEnabled = false,
  kdsSent = false,
  kdsPreviousItems = [],
}) => {
    if (stockErrors.length > 0) {
      const e = stockErrors[0];
      toast_(`Stok "${e.nama}" tidak mencukupi: butuh ${e.needed}, tersedia ${e.available}`, "err");
      return null;
    }
  if (!checkRequiredManualDiscount()) { toast_("Isi diskon manual terlebih dahulu", "err"); return null; }
  const t = getNow();
  const isNonSales = nonSalesMode.active === true;
  const calc = calcPrice(subtotal, { ...pricingConfig, items, manualDiscount });
  // Non-Sales bukan pendapatan: tanpa PB1/service, total = harga menu (0).
  const p = isNonSales ? 0 : calc.pajak;
  const s = isNonSales ? 0 : calc.service;
  const d = isNonSales ? 0 : calc.discount;
  const tot = isNonSales ? 0 : calc.total;
  const rawTax = pricingConfig.pajak || { enabled: false, value: 0 };
  const rawService = pricingConfig.service || { enabled: false, value: 0 };
  const taxSnapshot = {
    pb1Rate: isNonSales ? 0 : (rawTax.enabled === false ? 0 : Number(rawTax.value) || 0),
    serviceRate: isNonSales ? 0 : (rawService.enabled === false ? 0 : Number(rawService.value) || 0),
  };
  const discountList = isNonSales ? [] : discountBreakdown(items, pricingConfig.discounts || [], manualDiscount)
    .map((entry) => ({ ...entry, jenis: entry.jenis || "LAINNYA" }));
  
  // Build receipt additional values for the transaction
  const receiptAdditionalData = {};
  if (receiptAdditionals) {
    receiptAdditionals
      .filter(f => f.category === "receipt" && f.visible !== false)
      .forEach(field => {
        receiptAdditionalData[field.key] = receiptAdditionalValues[field.key] || "";
      });
  }
  
  // Resolve payment method label for the transaction (never show key)
  const savedSettingsLabel = (() => {
    try {
      const savedSettings = JSON.parse(localStorage.getItem("ykk_settings") || "{}");
      const storedMethod = (savedSettings?.paymentMethods || []).find(m => String(m.key || "").trim() === String(metode || "").trim());
      return storedMethod?.label || "";
    } catch (_) {
      return "";
    }
  })();

  const metodeLabel = paymentMethods.find(m => String(m.key || "").trim() === String(metode || "").trim())?.label
    ?? savedSettingsLabel
    ?? globalThis.METODE_LABELS?.[metode]
    ?? metode.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  
  const trxId = generateTrxId();
  // Modal efektif (HPP resep) hanya di-stamp ke transaksi BARU (objek trx ini),
  // bukan ke open bill/keranjang, dan transaksi lama tidak dimigrasi.
  const trxItems = withEffectiveModal(withUnitLabel(items), resolveModal);
  const batch = String(paymentBatch || "").trim() || null;
  const payments = isNonSales
    ? []
    : [{ metode, label: metodeLabel, batch: metode === "cash" ? null : batch, nilai: tot }];
  const trx = {
    id: trxId, ...t, items: trxItems,
    subtotal, pajak: p, service: s, discount: d, total: tot,
    type: isNonSales ? "NON_SALES" : "SALES",
    taxSnapshot,
    discounts: discountList,
    payments,
    ...(isNonSales ? { nonSales: {
      kode: isNonSalesCode(nonSalesMode.kode) ? nonSalesMode.kode : "LNY",
      approvedBy: String(nonSalesMode.approvedBy || "").trim(),
      note: String(nonSalesMode.note || "").trim(),
    } } : {}),
    kdsSourceRef: String(billIdToClose || trxId),
    kdsTicketSent: kdsSettings.enabled || kdsSent,
    manualDiscountValue,
    manualDiscountType: effectiveManualDiscountType,
    manualDiscountJenis,
    // Penanda eksplisit transaksi gratis (diskon 100%): subtotal tetap tercatat
    // barang keluar, total 0, dan tidak dihitung sebagai pendapatan.
        ...(isFreeTrx({ total: tot, subtotal, discount: d }) ? { isFree: true } : {}),
    metodeBayar: metode,
    metodeBayarLabel: metodeLabel, // NEW: store label in transaction
    bayar: isNonSales ? 0 : (metode === "cash" ? paidNum : tot),
    kembalian: isNonSales ? 0 : (metode === "cash" ? kembalian : 0),
    shiftId: activeShift?.id || null, shiftNum: activeShift?.shiftNum || null,
    operator: activeShift?.operator || "Kasir", // [2] nama pengguna yang login
    // Customer is DENORMALIZED (name/phone copied, not just id) so that the
    // receipt of an old transaction stays readable even after the customer
    // record is renamed or deleted.
    customerId: customer?.id || null,
    customerNama: customer?.name || "",
    customerTelepon: customer?.phone || "",
    ...(paxEnabled ? { pax: Math.max(1, Math.floor(Number(pax) || 1)) } : {}),
    ...(tableEnabled ? { tableNumber: String(tableNumber || "").trim() } : {}),
    ...receiptAdditionalData, // Include receipt additional fields
  };
  // Stok TIDAK dihitung di renderer (Langkah 2). Main process yang
  // menghitung & menulis delta di dalam SATU transaksi SQLite bersama
  // INSERT transaksi. Open bill: stok sudah dikurangi saat bill dibuat,
  // main process melewatkan deduksi ulang karena activeBillId dikirim.
  const result = await api.processPayment({ trx, activeBillId: billIdToClose });

  if (!result.ok) { toast_(`Gagal menyimpan transaksi${result.error ? `: ${result.error}` : ""}`, "err"); return null; }
  const savedTrx = result.trx || trx;

  if (kdsSettings.enabled) {
    await queueKdsTickets({
      items,
      prevItems: billIdToClose && kdsSent ? kdsPreviousItems : undefined,
      meta: {
        sourceRef: String(billIdToClose || savedTrx.id),
        sourceLabel: billIdToClose ? `Bill #${billIdToClose}` : `Transaksi #${savedTrx.id}`,
        clientTicketId: `${billIdToClose || savedTrx.id}:${t.timestamp}`,
        createdAt: t.timestamp,
        tableLabel: savedTrx.tableNumber ? `Meja ${savedTrx.tableNumber}` : "",
        extras: receiptAdditionals.filter((field) => field.category === "receipt" && receiptAdditionalData[field.key]).map((field) => ({ label: field.label, value: receiptAdditionalData[field.key] })),
        createdByLabel: savedTrx.operator,
      },
    });
  }

  if (result.stock && applyStockView) applyStockView(result.stock); // patch view setelah IPC sukses
  // Bahan baku: penjualan langsung sudah dipotong main process DI DALAM
  // transaksi SQLite yang sama (Fase 7b), jadi renderer TIDAK memotong lagi —
  // cukup memakai daftar bahan yang dikembalikan supaya UI akurat.
  if (Array.isArray(result.ingredients) && setBahanBaku) setBahanBaku(result.ingredients);
  appendHistory(savedTrx);          // setHistory(h=>[trx,...h])
  // Remove the paid bill from open bills using explicit billIdToClose
  removeBillLocal(billIdToClose);
  clearCart();
  if (onSuccess) onSuccess(savedTrx);
  return savedTrx;
}, [items, subtotal, pricingConfig, manualDiscount, manualDiscountValue, effectiveManualDiscountType, manualDiscountJenis, checkRequiredManualDiscount, metode, paidNum, kembalian, paymentBatch, nonSalesMode, cart, toast_, getNow, clearCart, stockErrors, setBahanBaku, pax, tableNumber, receiptAdditionals, kdsSettings.enabled, queueKdsTickets, resolveModal]);

  return {
    cart, drawerOpen, receiptAdditionalValues, receiptAdditionals, metode, paid, activeBill, pax, setPax, setPaxEnabled, setTableEnabled, tableNumber, setTableNumber, manualDiscountValue, setManualDiscountValue, manualDiscountJenis, setManualDiscountJenis, paymentBatch, setPaymentBatch, nonSalesMode, setNonSalesMode, setNonSalesEnabled, kdsSettings, setKdsSettings,
    items, subtotal, pajak, service, discount, total, pricingConfig, manualDiscount, paidNum, kembalian, canPay,
    stockErrors,
    setDrawerOpen, updateReceiptAdditionalValue, setMetode, setPaid,
    setActiveBill,
    addToCart, decCart, delCart, clearCart,
    setUnit, resolveLine,
    stokResep, bahanUntukItem, setResepConfig,
    catatanModal, openCatatan, closeCatatan, simpanCatatan,
    saveOpenBill, loadBillToCart, processPayment, checkRequiredAdditionals, checkRequiredManualDiscount, getCanPay,
    setReceiptAdditionals,
    setPricingConfig,
    setTagConfig,
  };
}

export { useCart, attachModifierSnapshot };