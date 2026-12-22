import { describe, expect, it } from "vitest";
import { buildPreviewHTML, buildReceiptHTML } from "./receipt.js";
import { buildSampleTrx } from "./receiptSample.js";

const cats = [
  { key: "nasi", label: "Aneka Nasi", tags: ["makanan"] },
  { key: "es", label: "Es", tags: ["minuman"] },
  { key: "extra", label: "Additional" },
];
const categoryTags = { registry: [{ key: "makanan", label: "Makanan" }, { key: "minuman", label: "Minuman" }] };
const items = [
  { nama: "Nasi Goreng", kategori: "nasi", harga: 20000, qty: 2 },
  { nama: "Teh", kategori: "es", harga: 5000, qty: 1, unitLabel: "Gelas" },
  { nama: "Sambal", kategori: "extra", harga: 2000, qty: 3 },
  { nama: "Kerupuk", harga: 1000, qty: 1 },
];
const trx = {
  id: "T1", hari: "Senin", tgl: "01", bln: "Juni", thn: "2026", jam: "10", mnt: "00", dtk: "00", items,
  subtotal: 52000, discount: 2000, pajak: 5300, service: 3000, total: 58300, metodeBayar: "qris-bca", metodeBayarLabel: "QRIS BCA",
  bayar: 58300, customerNama: "Budi", tableNumber: "4", pax: 2, operator: "Sari",
};
const build = (style, patch = {}, { qris = {}, footer = "" } = {}) => buildReceiptHTML({ ...trx, ...patch }, null, [], qris, "Warung", cats, "", "", [], 80, true, "Header", footer, style && { receiptStyle: style, categoryTags });
const sharedLines = (html) => html.split("\n").filter((l) => /class="(kv|store|receipt-note|qris)/.test(l.trim().slice(0, 40)) || /class="kv/.test(l));

describe("Gaya Resi", () => {
  it("catatan item tampil di resi dan invoice, dan aman dari HTML", () => {
    const catatan = [{ ...items[0], catatan: "tanpa Telor <b>" }];
    const baris = "<span>(tanpa Telor &lt;b&gt;)</span>";
    expect(build("warung", { items: catatan })).toContain(baris);
    expect(buildPreviewHTML({}, catatan, null, [], "Warung", cats)).toContain(baris);
    expect(build("resto")).not.toContain("(tanpa");
  });

  it("resto = bawaan bila gaya tidak diisi", () => {
    expect(build("resto")).toBe(build(undefined));
    expect(build("resto")).toContain("SUBTOTAL ITEMS :</span><span>7</span>");
    expect(build("resto")).toContain("2x Nasi Goreng");
    expect(build("resto")).not.toContain("TAGGED");
  });

  it("warung: kategori di baris item dan total per tag; tanpa tag tidak ditampilkan", () => {
    const html = build("warung");
    expect(html).toContain("<span>2 Aneka Nasi Nasi Goreng</span>");
    expect(html).toContain("<span>1 Es Teh Gelas</span>");
    expect(html).toContain("<span>1x Kerupuk</span>");
    expect(html).toContain("TOTAL (Makanan) :</span><span>2</span>");
    expect(html).toContain("TOTAL (Minuman) :</span><span>1</span>");
    expect(html).not.toMatch(/TOTAL \((Additional|Lainnya)\)|SUBTOTAL ITEMS/);
  });

  it("warung tanpa item bertag: blok TAGGED hilang", () => {
    expect(build("warung", { items: [items[2]] })).not.toMatch(/TAGGED|SUBTOTAL ITEMS/);
  });

  it("catatan QRIS hanya di warung dan hanya bila gambarnya ada", () => {
    const qris = { "qris-bca": "data:image/png;base64,AA==" };
    expect(build("warung", {}, { qris })).toContain("SILAKAN SCAN QRIS DI BAWAH");
    expect(build("resto", {}, { qris })).not.toContain("SILAKAN SCAN");
    expect(build("warung")).toContain('payment-note">____<');
    expect(build("warung", { metodeBayar: "cash", bayar: 60000 }, { qris })).toContain("Kembalian Rp. 1.700");
  });

  it("gambar QRIS tidak pernah lebih lebar dari kertas", () => {
    const css = (mm) => buildReceiptHTML(trx, null, [], {}, "Warung", cats, "", "", [], mm).match(/\.qris-img\{[^}]*\}/)[0];
    expect(css(58)).toContain("max-width:min(60mm,100%,48mm)");
    expect(css(80)).toContain("max-width:min(60mm,100%,70mm)");
  });

  it("Diskon, Pajak, Service, Pelanggan, Table, Pax, header, footer sama di kedua gaya", () => {
    const [resto, warung] = ["resto", "warung"].map((style) => sharedLines(build(style, {}, { footer: "Sampai jumpa" })));
    expect(resto.length).toBeGreaterThan(10);
    expect(warung).toEqual(resto);
  });

  it("transaksi lama memakai total ?? subtotal; Kode & Kategori bertulis TANPA PEMBAYARAN", () => {
    expect(build("warung", { total: undefined })).toContain("TOTAL</span><span class=\"v\">Rp 52.000");
    expect(build("resto", { type: "NON_SALES", total: 0 })).toContain('payment-note">TANPA PEMBAYARAN<');
  });

  it("preview tagihan ikut gaya", () => {
    const preview = (style) => buildPreviewHTML({}, items, null, [], "Warung", cats, "", "", 80, {}, 0, "cash", "", "", { receiptStyle: style, categoryTags });
    expect(preview("warung")).toContain("2 Aneka Nasi Nasi Goreng");
    expect(preview("warung")).toContain("TOTAL (Makanan)");
    expect(preview("resto")).toContain("SUBTOTAL ITEMS");
  });

  it("Preview Resi memakai menu dan tarif sendiri, tetap jalan tanpa menu", () => {
    const sample = buildSampleTrx({ pajak: { enabled: true, value: 10 }, service: { enabled: false, value: 5 }, receiptTableEnabled: true, paymentMethods: [{ key: "cash", label: "Tunai" }] },
      [{ id: "a", nama: "A", harga: 1000, kategori: "x" }, { id: "b", nama: "B", harga: 1000, kategori: "x" }, { id: "c", nama: "C", harga: 500, kategori: "y" }]);
    expect(sample.items.map((i) => i.nama)).toEqual(["A", "C"]);
    expect(sample).toMatchObject({ subtotal: 2500, pajak: 250, service: 0, total: 2750, tableNumber: "4" });
    expect(sample).not.toHaveProperty("pax");
    expect(buildReceiptHTML(buildSampleTrx(), null, [], {})).toContain("Nasi Goreng");
  });
});
