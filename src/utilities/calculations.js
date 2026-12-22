function asNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function appliesToItem(rule, item) {
  if (rule.scope === "global") return true;
  if (rule.scope === "category") return String(rule.target || "") === String(item.kategori || "");
  return String(rule.target || "") === String(item.id || "");
}

function calculateDiscountedSubtotal(items, discounts) {
  const prices = items.map(item => asNumber(item.harga) * asNumber(item.qty));
  for (const rule of discounts) {
    if (rule.enabled === false) continue;
    const indexes = items
      .map((item, index) => appliesToItem(rule, item) && asNumber(item.qty) >= asNumber(rule.minQty) ? index : -1)
      .filter(index => index >= 0);
    if (!rule.perChunk) {
      if (rule.type === "fixed") {
        const matchingTotal = indexes.reduce((sum, index) => sum + prices[index], 0);
        const reduction = Math.min(matchingTotal, Math.max(0, asNumber(rule.value)));
        if (matchingTotal > 0) {
          indexes.forEach(index => { prices[index] -= reduction * prices[index] / matchingTotal; });
        }
      } else {
        const rate = Math.min(Math.max(0, asNumber(rule.value)), 100) / 100;
        indexes.forEach(index => { prices[index] *= 1 - rate; });
      }
      continue;
    }
    items.forEach((item, index) => {
      const quantity = asNumber(item.qty);
      if (!appliesToItem(rule, item) || quantity < asNumber(rule.minQty)) return;
      const chunkQty = Math.max(1, asNumber(rule.chunkQty));
      const discountedQuantity = rule.perChunk
        ? Math.floor(quantity / chunkQty) * chunkQty
        : quantity;
      const eligibleRatio = quantity > 0 ? discountedQuantity / quantity : 0;
      const eligiblePrice = prices[index] * eligibleRatio;
      const value = Math.max(0, asNumber(rule.value));
      const reduction = rule.type === "fixed"
        ? Math.min(eligiblePrice, value * (rule.perChunk ? Math.floor(quantity / chunkQty) : 1))
        : eligiblePrice * Math.min(value, 100) / 100;
      prices[index] -= reduction;
    });
  }
  return prices.reduce((sum, price) => sum + price, 0);
}

// Transaksi gratis = subtotal ada isinya tapi total 0 karena diskon 100%.
// Data lama belum punya field isFree, jadi statusnya dihitung ulang dari angka.
function isFreeTrx(trx) {
  if (!trx) return false;
  if (typeof trx.isFree === "boolean") return trx.isFree;
  return asNumber(trx.total) === 0 && asNumber(trx.subtotal) > 0 && asNumber(trx.discount) > 0;
}

// Barang keluar tanpa pembayaran: transaksi gratis atau Non-Sales.
function isUnpaidTrx(trx) {
  return trx?.type === "NON_SALES" || isFreeTrx(trx);
}

// Pendapatan item ternet diskon transaksi. Diskon di calcPrice dibulatkan ke
// atas, jadi nilai ini bisa pecahan; pembulatan akhir dilakukan oleh
// trxNetRevenues() per transaksi. Tanpa diskon rasionya tepat 1.
function itemNetRevenue(item, trx) {
  const gross = asNumber(item?.harga) * asNumber(item?.qty);
  const subtotal = asNumber(trx?.subtotal);
  if (subtotal <= 0) return gross;
  const ratio = Math.max(0, subtotal - asNumber(trx?.discount)) / subtotal;
  return gross * ratio;
}

// Pendapatan per item satu transaksi, sudah dibulatkan ke rupiah. Selisih
// pembulatan (sisa < Rp 1 per transaksi karena diskon di-ceil) dibebankan ke
// item TERAKHIR supaya Σ pendapatan item = subtotal - diskon, sehingga angka
// per menu selalu cocok dengan Hasil Bersih transaksi.
function trxNetRevenues(trx) {
  const items = Array.isArray(trx?.items) ? trx.items : [];
  const subtotal = asNumber(trx?.subtotal);
  if (subtotal <= 0 || !items.length) {
    return items.map((item) => asNumber(item?.harga) * asNumber(item?.qty));
  }
  const target = Math.round(subtotal - asNumber(trx?.discount));
  const net = items.map((item) => Math.round(itemNetRevenue(item, trx)));
  const rest = target - net.reduce((sum, value) => sum + value, 0);
  if (rest !== 0) net[net.length - 1] += rest;
  return net;
}

function calcPrice(subtotal, options = {}) {
  const items = Array.isArray(options.items) ? options.items : null;
  const discounts = Array.isArray(options.discounts) ? options.discounts : [];
  const itemSubtotal = items
    ? items.reduce((sum, item) => sum + asNumber(item.harga) * asNumber(item.qty), 0)
    : asNumber(subtotal);
  const hasManualDiscount = options.manualDiscount?.value !== undefined
    && options.manualDiscount?.value !== null
    && String(options.manualDiscount.value).trim() !== "";
  const manualDiscountValue = Math.max(0, asNumber(options.manualDiscount?.value));
  const manualDiscountAmount = hasManualDiscount
    ? Math.min(Math.max(0, itemSubtotal), options.manualDiscount?.type === "percentage"
      ? itemSubtotal * Math.min(manualDiscountValue, 100) / 100
      : manualDiscountValue)
    : null;
  const discountedSubtotal = hasManualDiscount
    ? itemSubtotal - manualDiscountAmount
    : items
    ? calculateDiscountedSubtotal(items, discounts)
    : calculateDiscountedSubtotal([{ id: "", kategori: "", harga: itemSubtotal, qty: 1 }], discounts);
  const discount = hasManualDiscount ? manualDiscountAmount : Math.max(0, itemSubtotal - discountedSubtotal);

  let base = discountedSubtotal;
  const pajakRate = options.pajak?.enabled === false ? 0 : asNumber(options.pajak?.value);
  const serviceRate = options.service?.enabled === false ? 0 : asNumber(options.service?.value);
  const service = base * Math.max(0, serviceRate) / 100;
  base += service;
  const pajak = base * Math.max(0, pajakRate) / 100;
  base += pajak;

  return {
    pajak: pajak > 0 ? Math.ceil(pajak) : 0,
    service: service > 0 ? Math.ceil(service) : 0,
    discount: Math.ceil(discount),
    discountedSubtotal: Math.ceil(discountedSubtotal),
    total: Math.ceil(base),
  };
}


// Rincian potongan per jenis diskon tanpa mengubah rumus calcPrice:
// menjalankan calculateDiscountedSubtotal bertahap per aturan.
function discountBreakdown(items, discounts = [], manualDiscount = null) {
  const list = Array.isArray(discounts) ? discounts.filter((rule) => rule && rule.enabled !== false) : [];
  const hasManual = manualDiscount?.value !== undefined && manualDiscount?.value !== null && String(manualDiscount.value).trim() !== "";
  if (hasManual) {
    const itemSubtotal = (Array.isArray(items) ? items : []).reduce((sum, item) => sum + asNumber(item.harga) * asNumber(item.qty), 0);
    const raw = Math.max(0, asNumber(manualDiscount.value));
    const nilai = Math.min(itemSubtotal, manualDiscount.type === "percentage" ? itemSubtotal * Math.min(raw, 100) / 100 : raw);
    const jenis = manualDiscount.jenis === "MEMBER" || manualDiscount.jenis === "VOUCHER" ? manualDiscount.jenis : "LAINNYA";
    return nilai > 0 ? [{ jenis, nilai: Math.ceil(nilai) }] : [];
  }
  const safeItems = Array.isArray(items) ? items : [];
  const entries = [];
  let previous = calculateDiscountedSubtotal(safeItems, []);
  for (const rule of list) {
    const current = calculateDiscountedSubtotal(safeItems, [...entries.map((entry) => entry.rule), rule]);
    const delta = previous - current;
    entries.push({ rule, jenis: rule.jenis === "MEMBER" || rule.jenis === "VOUCHER" ? rule.jenis : "LAINNYA", nilai: delta });
    previous = current;
  }
  const grouped = new Map();
  for (const entry of entries) {
    if (entry.nilai <= 0) continue;
    const prev = grouped.get(entry.jenis) || 0;
    grouped.set(entry.jenis, prev + entry.nilai);
  }
  return [...grouped.entries()].map(([jenis, nilai]) => ({ jenis, nilai: Math.ceil(nilai) }));
}

export {calcPrice, isFreeTrx, isUnpaidTrx, itemNetRevenue, trxNetRevenues, discountBreakdown};