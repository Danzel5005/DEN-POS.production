// receiptSample.js — transaksi contoh untuk Preview Resi di Pengaturan.
// Memakai menu, metode bayar, dan tarif warung sendiri; tidak pernah disimpan.
import { calcPrice } from "./calculations.js";

const FALLBACK_ITEMS = [
  { id: "contoh-1", nama: "Nasi Goreng", harga: 20000 },
  { id: "contoh-2", nama: "Es Teh", harga: 5000 },
];

// Tiga menu dari kategori yang berbeda, supaya total per tag ikut terlihat.
function sampleItems(menu = []) {
  const picked = [];
  for (const item of menu) {
    if (picked.length === 3) break;
    if (Number(item?.harga) > 0 && !picked.some((p) => p.kategori === item.kategori)) picked.push(item);
  }
  return (picked.length ? picked : FALLBACK_ITEMS)
    .map(({ id, nama, harga, kategori }, index) => ({ id, nama, harga: Number(harga), kategori, qty: index ? 1 : 2 }));
}

function buildSampleTrx(settings = {}, menu = [], now = new Date()) {
  const items = sampleItems(menu);
  const subtotal = items.reduce((sum, item) => sum + item.harga * item.qty, 0);
  const { pajak, service, total } = calcPrice(subtotal, { items, pajak: settings.pajak, service: settings.service });
  // Metode dengan gambar QRIS didahulukan supaya letak gambarnya ikut terlihat.
  const methods = settings.paymentMethods || [];
  const method = methods.find((m) => settings.qrisImages?.[m.key]) || methods[0] || { key: "cash", label: "Cash" };
  const pad = (value) => String(value).padStart(2, "0");
  const extra = Object.fromEntries((settings.receiptAdditionals || []).map((field) => [field.key, field.type === "number" ? "1" : "Contoh"]));
  return {
    ...extra,
    id: "TRX-CONTOH",
    hari: now.toLocaleDateString("id-ID", { weekday: "long" }), tgl: pad(now.getDate()),
    bln: now.toLocaleDateString("id-ID", { month: "long" }), thn: String(now.getFullYear()),
    jam: pad(now.getHours()), mnt: pad(now.getMinutes()), dtk: pad(now.getSeconds()),
    items, subtotal, pajak, service, discount: 0, total,
    metodeBayar: method.key, metodeBayarLabel: method.label, bayar: total, kembalian: 0,
    operator: "Kasir", customerNama: "Budi",
    ...(settings.receiptTableEnabled ? { tableNumber: "4" } : {}),
    ...(settings.receiptPaxEnabled ? { pax: 2 } : {}),
  };
}

export { buildSampleTrx };
