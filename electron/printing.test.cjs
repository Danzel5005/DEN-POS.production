import { describe, expect, it } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { createCashDrawerCommand } = require("./printing.cjs");

describe("createCashDrawerCommand", () => {
  it.each([
    [0, "escp", [0x1b, 0x70, 0, 0x13, 0xfa]],
    [1, "escp", [0x1b, 0x70, 1, 0x13, 0xfa]],
    [0, "dle", [0x10, 0x14, 0x01, 0, 0x03]],
    [1, "dle", [0x10, 0x14, 0x01, 1, 0x03]],
  ])("builds %s pin command %s", (pin, command, expected) => {
    expect([...createCashDrawerCommand(pin, command)]).toEqual(expected);
  });

  it("rejects unsupported pins and command modes", () => {
    expect(() => createCashDrawerCommand(2, "escp")).toThrow(RangeError);
    expect(() => createCashDrawerCommand(0, "star")).toThrow(RangeError);
  });
});

// Jalur ESC/POS resi memakai printer tiruan yang mencatat setiap baris.
describe("print-receipt-escpos: Gaya Resi, Header, Footer", () => {
  let log;
  let strike;
  let settings;
  class FakePrinter {
    constructor() {
      for (const name of ["alignCenter", "alignLeft", "setTextDoubleHeight", "setTextNormal", "resetLineSpacing", "bold", "drawLine", "cut"]) this[name] = () => { if (name === "drawLine" || name === "cut") log.push(`<${name}>`); };
    }
    append(bytes) { strike = [...bytes]; }
    println(text) { log.push(text); }
    leftRight(a, b) { log.push(`${a}|${b}`); }
    async isPrinterConnected() { return true; }
    async execute() {}
  }
  const print = async (extra = {}, trxPatch = {}) => {
    log = [];
    const id = require.resolve("node-thermal-printer");
    const servicePath = require.resolve("./printing.cjs");
    const saved = [require.cache[id], require.cache[servicePath]];
    require.cache[id] = { id, filename: id, loaded: true, exports: { printer: FakePrinter, types: { EPSON: "epson" } } };
    delete require.cache[servicePath];
    const handlers = {};
    try {
      require("./printing.cjs").createPrintingService({ ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, rJSON: (file) => (file === "settings" ? settings : []), files: { settings: "settings" } });
    } finally { [require.cache[id], require.cache[servicePath]] = saved; if (!saved[0]) delete require.cache[id]; }
    const trx = { id: "T1", hari: "Senin", tgl: "01", bln: "Juni", thn: "2026", jam: "10", mnt: "00", dtk: "00", items: [{ nama: "Teh", kategori: "es", harga: 5000, qty: 2 }], subtotal: 10000, total: 10000, metodeBayar: "cash", metodeBayarLabel: "Tunai", bayar: 10000, ...trxPatch };
    expect(await handlers["print-receipt-escpos"](null, { trx, printerName: "XP", paperWidthMm: 58, warungName: "Warung", cats: [{ key: "es", label: "Es" }], ...extra })).toEqual({ ok: true });
    return log;
  };
  const RESTO = ["Warung", "Senin, 01 Juni 2026 - 10:00:00", "<drawLine>", "NO TRX|T1", "KASIR|Kasir", "METODE|Tunai", "<drawLine>", "2x Es Teh|Rp 10.000", "   Rp 5.000", "<drawLine>", "SubTotal|Rp 10.000", "TOTAL|Rp 10.000", "Bayar|Rp 10.000", "LUNAS", "<drawLine>", "Barang yang sudah dibeli tidak bisa", "dikembalikan", "Terimakasih", "<cut>"];
  const tagTotals = [{ label: "Minuman", qty: 2 }];

  it("resto tanpa Header/Footer identik dengan sebelumnya", async () => {
    expect(await print()).toEqual(RESTO);
    expect(await print({ receiptStyle: "resto", tagTotals })).toEqual(RESTO);
    expect(await print({ receiptStyle: "warung", tagTotals: [] })).toEqual(RESTO);
  });

  it("mencetak tebal secara default, normal hanya di 100%", async () => {
    await print();
    expect(strike).toEqual([0x1b, 0x47, 1]);
    settings = { printBoldness: 100 };
    await print();
    expect(strike).toEqual([0x1b, 0x47, 0]);
    settings = null;
  });

  it("mencetak catatan item di bawah nama item", async () => {
    const lines = await print({}, { items: [{ nama: "Nasi Goreng", kategori: "es", harga: 5000, qty: 1, catatan: "tanpa Telor" }] });
    expect(lines[lines.findIndex((l) => l.includes("Nasi Goreng")) + 2]).toBe("   (tanpa Telor)");
  });

  it("warung hanya menambah blok TAGGED di footer", async () => {
    const lines = await print({ receiptStyle: "warung", tagTotals });
    expect(lines.filter((l) => !["TAGGED", "TOTAL (Minuman) :|2"].includes(l))).toEqual([...RESTO.slice(0, 15), "<drawLine>", ...RESTO.slice(15)]);
    expect(lines.slice(15, 17)).toEqual(["TAGGED", "TOTAL (Minuman) :|2"]);
  });

  it("Header dan Footer kustom ikut tercetak dan dibungkus sesuai lebar kertas", async () => {
    const lines = await print({ receiptHeaderText: "Cabang Sukamaju\n\nTelp 0812", receiptFooterText: "Terima kasih banyak sudah berkunjung ke warung kami" });
    expect(lines.slice(0, 3)).toEqual(["Warung", "Cabang Sukamaju", "Telp 0812"]);
    expect(lines.slice(-3)).toEqual(["Terima kasih banyak sudah", "berkunjung ke warung kami", "<cut>"]);
    expect(lines).not.toContain("dikembalikan");
  });

  it("transaksi berkode bertulis TANPA PEMBAYARAN, bukan LUNAS", async () => {
    const lines = await print({}, { type: "NON_SALES", total: 0, bayar: 0 });
    expect(lines).toContain("TANPA PEMBAYARAN");
    expect(lines).not.toContain("LUNAS");
  });
});
