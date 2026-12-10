import { describe, it, expect, vi, beforeEach } from "vitest";
import { calcPrice } from "../utilities/calculations.js";
import { fmt } from "../utilities/receipt.js";

// Lingkungan test repo = node (tanpa jsdom), jadi hook React di-shim: useRef
// cukup objek { current } dan useEffect dijalankan manual supaya listener
// Escape / klik-luar bisa ditembak langsung. Komponen dipanggil sebagai fungsi
// biasa → dapat pohon elemen; tombol dicari lewat teksnya.
const shim = vi.hoisted(() => ({ effects: [], refs: [] }));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useRef: (initial) => {
      const ref = { current: initial };
      shim.refs.push(ref);
      return ref;
    },
    useEffect: (fn) => { shim.effects.push(fn); },
  };
});

const { default: BillDetailModal } = await import("./BillDetailModal.jsx");

const listeners = {};
beforeEach(() => {
  shim.effects.length = 0;
  shim.refs.length = 0;
  Object.keys(listeners).forEach((key) => delete listeners[key]);
  globalThis.window = { addEventListener: (type, fn) => { listeners[type] = fn; }, removeEventListener: () => {} };
  globalThis.document = { addEventListener: (type, fn) => { listeners[`doc:${type}`] = fn; }, removeEventListener: () => {} };
});

function textOf(node) {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return textOf(node?.props?.children);
}

function findButtons(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) { node.forEach((child) => findButtons(child, out)); return out; }
  if (node.type === "button") out.push(node.props);
  findButtons(node?.props?.children, out);
  return out;
}

// Tag adalah komponen terpisah; label-nya ada di props, bukan children teks.
function findLabels(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) { node.forEach((child) => findLabels(child, out)); return out; }
  if (node.props?.label) out.push(String(node.props.label));
  findLabels(node?.props?.children, out);
  return out;
}

const bill = {
  id: 7,
  status: "open",
  createdAt: "2026-06-01T10:00:00.000Z",
  tableNumber: "05",
  customerNama: "Budi",
  customerTelepon: "0812",
  catatan: "",
  items: [
    { id: "kopi", nama: "Kopi", harga: 10000, qty: 2, kategori: "minuman" },
    { id: "roti", nama: "Roti", harga: 10000, qty: 1, kategori: "makanan" },
  ],
};

const receiptAdditionals = [
  { key: "catatan", label: "Catatan", category: "receipt" },
  { key: "nomor_meja", label: "Meja", category: "receipt", visible: false },
];

function render(overrides = {}) {
  const props = {
    bill,
    receiptAdditionals,
    pricingConfig: {},
    customerEnabled: true,
    onClose: vi.fn(),
    onAddOrder: vi.fn(),
    onPay: vi.fn(),
    onDelete: vi.fn(),
    ...overrides,
  };
  const tree = BillDetailModal(props);
  // overlayRef = refs[0], contentRef = refs[1] (urutan pemanggilan di komponen).
  shim.refs[0].current = { id: "overlay" };
  shim.refs[1].current = { contains: () => false };
  return { tree, props, buttons: findButtons(tree) };
}

const expectedTotal = calcPrice(
  bill.items.reduce((sum, item) => sum + item.harga * item.qty, 0),
  { items: bill.items, manualDiscount: { type: undefined, value: undefined } },
).total;

const runEffects = () => shim.effects.forEach((fn) => fn());

describe("BillDetailModal", () => {
  it("menampilkan total yang sama dengan kalkulasi ViewOpenBill", () => {
    const { tree } = render();
    const text = textOf(tree);
    expect(text).toContain(`Bayar ${fmt(expectedTotal)}`);
    expect(text).toContain("Detail Tagihan");
    expect(text).toContain("Bill #7");
    expect(findLabels(tree)).toContain("Meja 05");
    expect(findLabels(tree)).toContain("BELUM DIBAYAR");
  });

  it("field resi kosong tampil '—' dan field tersembunyi tidak ikut", () => {
    const text = textOf(render().tree);
    expect(text).toContain("Catatan: —");
    expect(text).not.toContain("Meja: ");
  });

  it("klik Bayar memanggil onPay lalu onClose", () => {
    const { buttons, props } = render();
    const btn = buttons.find((b) => textOf({ props: b }).startsWith("Bayar"));
    expect(btn).toBeTruthy();
    btn.onClick();
    expect(props.onPay).toHaveBeenCalledTimes(1);
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onPay.mock.invocationCallOrder[0]).toBeLessThan(props.onClose.mock.invocationCallOrder[0]);
  });

  it("klik '+ Tambah Pesanan' memanggil onAddOrder lalu onClose", () => {
    const { buttons, props } = render();
    buttons.find((b) => textOf({ props: b }).includes("+ Tambah Pesanan")).onClick();
    expect(props.onAddOrder).toHaveBeenCalledTimes(1);
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onAddOrder.mock.invocationCallOrder[0]).toBeLessThan(props.onClose.mock.invocationCallOrder[0]);
  });

  it("klik 'Hapus Tagihan' memanggil onDelete lalu onClose", () => {
    const { buttons, props } = render();
    buttons.find((b) => textOf({ props: b }).includes("Hapus Tagihan")).onClick();
    expect(props.onDelete).toHaveBeenCalledTimes(1);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape menutup, dan klik di luar konten menutup tapi di dalam tidak", () => {
    const { props } = render();
    runEffects();
    listeners.keydown({ key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(1);

    listeners["doc:mousedown"]({ target: {} });
    expect(props.onClose).toHaveBeenCalledTimes(2);

    shim.refs[1].current = { contains: () => true };
    listeners["doc:mousedown"]({ target: {} });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("menyembunyikan info pelanggan saat customerEnabled false", () => {
    expect(textOf(render({ customerEnabled: false }).tree)).not.toContain("Nama Pelanggan");
  });
});
