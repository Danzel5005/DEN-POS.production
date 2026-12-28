import { describe, it, expect } from "vitest";
import {
  csvByDay,
  trxRow,
  trxSummaryRow,
  TRX_HEADER,
  TRX_SUMMARY_HEADER,
  LAP_HEADER,
  LAP_HEADER_GRATIS,
  csvLaporan,
  csvSalesRate,
  csvPerMenu,
  csvMetodeBayar,
  csvStok,
  csvRestock,
  receiptExtraFields,
  trxHeaderWith,
} from "./csvbuild.js";
import { calcPrice } from "./calculations.js";
import { normalizeConfig } from "./categoryTags.js";
import { resolveShiftTarget, nextShiftNum } from "./shiftState.js";

describe("csvbuild.js - CSV Generator Utilities", () => {
  const timeDownload = "2025-01-15 10:00:00";

  const sampleTrx1 = {
    id: "TRX-001",
    timestamp: "2025-01-15T10:00:00.000Z",
    hari: "Rabu",
    tgl: "15",
    bln: "Januari",
    thn: "2025",
    jam: "10",
    mnt: "00",
    dtk: "00",
    meja: "01",
    pax: 2,
    metodeBayar: "cash",
    subtotal: 50000,
    total: 58300,
    bayar: 100000,
    kembalian: 41700,
    items: [
      { nama: "Kopi Black", harga: 20000, qty: 1, modal: 8000 },
      { nama: "Roti Bakar", harga: 30000, qty: 1, modal: 12000 },
    ],
  };

  const sampleTrx2 = {
    id: "TRX-002",
    timestamp: "2025-01-15T11:30:00.000Z",
    hari: "Rabu",
    tgl: "15",
    bln: "Januari",
    thn: "2025",
    jam: "11",
    mnt: "30",
    dtk: "00",
    meja: "02",
    pax: 1,
    metodeBayar: "qris-bca",
    subtotal: 20000,
    total: 23320,
    bayar: 23320,
    kembalian: 0,
    items: [{ nama: "Kopi Black", harga: 20000, qty: 1, modal: 8000 }],
  };

  const sampleTrxDay2 = {
    id: "TRX-003",
    timestamp: "2025-01-16T09:00:00.000Z",
    hari: "Kamis",
    tgl: "16",
    bln: "Januari",
    thn: "2025",
    jam: "09",
    mnt: "00",
    dtk: "00",
    meja: "03",
    pax: 3,
    metodeBayar: "transfer-bca",
    subtotal: 100000,
    total: 116600,
    bayar: 116600,
    kembalian: 0,
    items: [{ nama: "Matcha Latte", harga: 50000, qty: 2, modal: 20000 }],
  };

  const mockMenuList = [
    { nama: "Kopi Black", kategori: "Minuman", harga: 20000, modal: 8000 },
    { nama: "Roti Bakar", kategori: "Makanan", harga: 30000, modal: 12000 },
    { nama: "Matcha Latte", kategori: "Minuman", harga: 50000, modal: 20000 },
    { nama: "Teh Manis", kategori: "Minuman", harga: 10000, modal: 3000 },
  ];

  describe("trxRow and csvByDay", () => {
    it("should generate CSV rows for transaction items via trxRow", () => {
      const rows = trxRow(sampleTrx1, timeDownload, [], []);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toContain("TRX-001");
      expect(rows[0]).toContain('"Kopi Black"');
      expect(rows[0]).toContain(timeDownload);
    });

    it("includes subtotal, service, and tax amounts in transaction export", () => {
      const trx = { ...sampleTrx1, discount: 2000, service: 2400, pajak: 5040 };
      const values = trxRow(trx, timeDownload, [], [])[0].split(",");
      const headers = TRX_HEADER.split(",");

      expect(values[headers.indexOf("Hasil Bersih (Subtotal)")]).toBe("48000");
      expect(headers).not.toContain("Diskon Trx");
      expect(values[headers.indexOf("Total Biaya Service")]).toBe("2400");
      expect(values[headers.indexOf("Total Biaya Pajak")]).toBe("5040");
      expect(values[headers.indexOf("Total Trx")]).toBe(String(trx.total));
    });

    it("uses modifier-adjusted recipe HPP in report CSVs", () => {
      const item = {
        id: "coffee", nama: "Kopi Black", kategori: "Minuman", qty: 1, harga: 18000,
        modifierSnapshot: { groups: [{ optionRecipeEffects: [{ bahanId: "shot", mode: "add", qty: 1 }], subOptions: [] }] },
      };
      const trx = { ...sampleTrx1, items: [item] };
      const hppForItem = () => ({ hpp: 2500 });
      const values = trxRow(trx, timeDownload, [], [], hppForItem)[0].split(",");
      const headers = TRX_HEADER.split(",");
      expect(values[headers.indexOf("Modal")]).toBe("2500");
      expect(csvSalesRate([trx], mockMenuList, timeDownload, hppForItem)).toContain(",2500,");
      expect(csvPerMenu([trx], mockMenuList, timeDownload, [], null, hppForItem)).toContain(",2500,");
    });

    it("should handle trxRow with missing modal, pax, bayar, or kembalian gracefully", () => {
      const minimalTrx = {
        id: "TRX-MIN",
        timestamp: "2025-01-15T12:00:00.000Z",
        hari: "Rabu",
        tgl: "15",
        bln: "Januari",
        thn: "2025",
        jam: "12",
        mnt: "00",
        dtk: "00",
        meja: "01",
        subtotal: 20000,
        items: [{ nama: "Kopi Plain", harga: 20000, qty: 1 }],
      };
      const rows = trxRow(minimalTrx, timeDownload, [], []);
      expect(rows[0]).toContain("Tunai"); // fallback metode
      expect(rows[0]).toContain(",0,"); // default pax/modal
    });

    it("should group transactions by date and sort chronologically in csvByDay", () => {
      const trxs = [sampleTrxDay2, sampleTrx2, sampleTrx1];
      const result = csvByDay(trxs, TRX_HEADER, (t, at) => trxRow(t, at, [], []), timeDownload);

      expect(result).toContain("===== Rabu, 15 Januari 2025 =====");
      expect(result).toContain("===== Kamis, 16 Januari 2025 =====");
      // Ensures Rabu section appears before Kamis section due to chronological sorting
      const rabuIndex = result.indexOf("===== Rabu, 15 Januari 2025 =====");
      const kamisIndex = result.indexOf("===== Kamis, 16 Januari 2025 =====");
      expect(rabuIndex).toBeLessThan(kamisIndex);
    });

    it("should return empty string if transactions array is empty in csvByDay", () => {
      const result = csvByDay([], TRX_HEADER, (t, at) => trxRow(t, at, [], []), timeDownload);
      expect(result).toBe("");
    });

    it("appends one summary row per transaction ID at the bottom of the file", () => {
      const trxs = [sampleTrxDay2, sampleTrx2, sampleTrx1];
      const csv = csvByDay(trxs, TRX_HEADER, (t, at) => trxRow(t, at, [], []), timeDownload);
      const lines = csv.split("\n");
      const summaryTitleIndex = lines.indexOf("===== RINCIAN PER TRANSAKSI =====");

      expect(summaryTitleIndex).toBeGreaterThan(lines.indexOf("===== Kamis, 16 Januari 2025 ====="));
      expect(lines[summaryTitleIndex + 1]).toBe(TRX_SUMMARY_HEADER);

      const summaryRows = lines.slice(summaryTitleIndex + 2).filter(Boolean);
      expect(summaryRows).toHaveLength(3);
      expect(summaryRows.map((row) => row.split(",")[0])).toEqual(["TRX-001", "TRX-002", "TRX-003"]);
    });

    it("summary row carries the transaction totals and the void reason", () => {
      const trx = { ...sampleTrx1, discount: 2000, service: 2400, pajak: 5040 };
      const headers = TRX_SUMMARY_HEADER.split(",");
      const values = trxSummaryRow(trx, timeDownload).split(",");

      expect(headers).toHaveLength(values.length);
      expect(values[headers.indexOf("Subtotal Trx")]).toBe("50000");
      expect(values[headers.indexOf("Hasil Bersih (Subtotal)")]).toBe("48000");
      expect(values[headers.indexOf("Total Biaya Service")]).toBe("2400");
      expect(values[headers.indexOf("Total Biaya Pajak")]).toBe("5040");
      expect(values[headers.indexOf("Total Trx")]).toBe(String(trx.total));
      expect(values[headers.indexOf("Status")]).toBe("LUNAS");

      const voided = trxSummaryRow({ ...trx, status: "voided", voidReason: "error" }, timeDownload).split(",");
      expect(voided[headers.indexOf("Status")]).toBe("VOID");
      // csvCell membungkus nilai agar aman bila alasan berisi koma/tanda kutip.
      expect(voided[headers.indexOf("Alasan Void")]).toBe('"error"');
    });

    it("keeps columns intact when the void reason contains commas", () => {
      const trx = { ...sampleTrx1, status: "voided", voidReason: 'Salah input, "retur"' };

      const itemRow = trxRow(trx, timeDownload, [], [])[0];
      expect(itemRow).toContain('"Salah input, ""retur"""');
      expect(itemRow.endsWith(`,"Salah input, ""retur""",${timeDownload}`)).toBe(true);

      // Waktu Unduh tetap di kolom terakhir setelah alasan berkoma.
      expect(trxSummaryRow(trx, timeDownload).endsWith(`,"Salah input, ""retur""",${timeDownload}`)).toBe(true);
    });
  });

  describe("field resi tambahan pada CSV transaksi", () => {
    const receiptAdditionals = [
      { key: "catatan", label: "Catatan", category: "receipt" },
      { key: "nomor_meja", label: "Nomor Meja", category: "receipt", visible: false },
      { key: "nama_pelanggan", label: "Pelanggan", category: "footer" },
      { key: "shift_note", label: "Shift Note", category: "receipt" },
    ];
    const extra = receiptExtraFields(receiptAdditionals);

    it("keeps TRX_HEADER and the old output byte-for-byte without extra fields", () => {
      expect(receiptExtraFields()).toEqual([]);
      expect(trxHeaderWith([])).toBe(TRX_HEADER);
      const trx = { ...sampleTrx1, catatan: "pedas" };
      expect(trxRow(trx, timeDownload, [], [])).toEqual(trxRow(trx, timeDownload, [], [], null, []));
      expect(csvByDay([sampleTrx1], TRX_HEADER, (t, at) => trxRow(t, at, [], []), timeDownload))
        .toBe(csvByDay([sampleTrx1], TRX_HEADER, (t, at) => trxRow(t, at, [], []), timeDownload, []));
      const csv = csvByDay([sampleTrx1], TRX_HEADER, (t, at) => trxRow(t, at, [], []), timeDownload);
      expect(csv).not.toContain("Catatan");
    });

    it("only keeps visible receipt-category fields, in settings order", () => {
      expect(extra.map((field) => field.key)).toEqual(["catatan", "shift_note"]);
      expect(trxHeaderWith(extra)).toContain("Catatan");
      expect(trxHeaderWith(extra)).not.toContain("Nomor Meja");
      expect(trxHeaderWith(extra)).not.toContain("Pelanggan");
    });

    it("inserts the field labels right before Waktu Unduh", () => {
      const cells = trxHeaderWith(extra).split(",");
      expect(cells.slice(-3)).toEqual(['"Catatan"', '"Shift Note"', "Waktu Unduh"]);
      expect(cells.slice(0, -3)).toEqual(TRX_HEADER.split(",").slice(0, -1));
    });

    it("repeats the field value on every item row of the same transaction", () => {
      const trx = { ...sampleTrx1, catatan: "pedas", shift_note: "shift 1" };
      const rows = trxRow(trx, timeDownload, [], [], null, extra);
      expect(rows).toHaveLength(2);
      rows.forEach((row) => {
        const cells = row.split(",");
        expect(cells.slice(-3)).toEqual(['"pedas"', '"shift 1"', timeDownload]);
        expect(cells).toHaveLength(trxHeaderWith(extra).split(",").length);
      });
    });

    it("escapes commas/quotes and prefixes formula-like values", () => {
      const trx = { ...sampleTrx1, catatan: 'pedas, "extra"', shift_note: "=1+1" };
      const row = trxRow(trx, timeDownload, [], [], null, extra)[0];
      expect(row).toContain('"pedas, ""extra"""');
      expect(row).toContain(`"'=1+1"`);
    });

    it("leaves empty cells for transactions without the field value", () => {
      const rows = trxRow(sampleTrx1, timeDownload, [], [], null, extra);
      const cells = rows[0].split(",");
      expect(cells.slice(-3)).toEqual(['""', '""', timeDownload]);
      const headerCells = trxHeaderWith(extra).split(",");
      rows.forEach((row) => expect(row.split(",")).toHaveLength(headerCells.length));
    });

    it("adds the same field columns to the RINCIAN PER TRANSAKSI summary", () => {
      const trx = { ...sampleTrx1, catatan: "pedas", shift_note: "shift 1" };
      const csv = csvByDay([trx], trxHeaderWith(extra), (t, at) => trxRow(t, at, [], [], null, extra), timeDownload, extra);
      const lines = csv.split("\n");
      const summaryHeader = lines[lines.indexOf("===== RINCIAN PER TRANSAKSI =====") + 1];
      expect(summaryHeader.split(",").slice(-3)).toEqual(['"Catatan"', '"Shift Note"', "Waktu Unduh"]);
      const summaryRow = lines[lines.indexOf(summaryHeader) + 1];
      expect(summaryRow.endsWith(`,"pedas","shift 1",${timeDownload}`)).toBe(true);

      const plain = csvByDay([trx], TRX_HEADER, (t, at) => trxRow(t, at, [], []), timeDownload);
      const plainLines = plain.split("\n");
      expect(plainLines[plainLines.indexOf("===== RINCIAN PER TRANSAKSI =====") + 1]).toBe(TRX_SUMMARY_HEADER);
      expect(trxSummaryRow(trx, timeDownload)).toBe(trxSummaryRow(trx, timeDownload, []));
    });
  });

  describe("csvLaporan", () => {
    it("should generate daily report summary CSV including total row and LABA status", () => {
      const csv = csvLaporan([sampleTrx1, sampleTrx2], timeDownload);
      expect(csv).toContain(LAP_HEADER);
      expect(csv).toContain("Rabu");
      expect(csv).toContain("15 Januari 2025");
      expect(csv).toContain("LABA");
      expect(csv).toContain("TOTAL");
    });

    it("should report 'Modal belum diinput' if total modal is 0", () => {
      const noModalTrx = {
        ...sampleTrx1,
        items: [{ nama: "Water", harga: 5000, qty: 1, modal: 0 }],
      };
      const csv = csvLaporan([noModalTrx], timeDownload);
      expect(csv).toContain("Modal belum diinput");
    });

    it("should report 'RUGI' when total cost exceeds total gross income", () => {
      const lossTrx = {
        id: "TRX-LOSS",
        timestamp: "2025-01-15T10:00:00.000Z",
        hari: "Rabu",
        tgl: "15",
        bln: "Januari",
        thn: "2025",
        jam: "10",
        mnt: "00",
        dtk: "00",
        meja: "01",
        pax: 2,
        metodeBayar: "cash",
        subtotal: 10000,
        items: [{ nama: "Expensive Item", harga: 10000, qty: 1, modal: 50000 }],
      };
      // Calculate total with service and tax
      const { total } = calcPrice(lossTrx.subtotal);
      lossTrx.total = total;
      const csv = csvLaporan([lossTrx], timeDownload);
      expect(csv).toContain("RUGI");
    });

    it("should include starting cash and expenses in the financial summary export", () => {
      const csv = csvLaporan([sampleTrx1, sampleTrx2], timeDownload, {
        openingCash: 150000,
        totalExpenses: 25000,
      });
      expect(csv).toContain("Petty Cash Awal");
      expect(csv).toContain("Total Pengeluaran");
      expect(csv).toContain("150000");
      expect(csv).toContain("25000");
    });

    it("does not add sales revenue to the Petty Cash ending balance", () => {
      const csv = csvLaporan([sampleTrx1], timeDownload, {
        openingCash: 1000,
        totalExpenses: 100,
      });
      const totalRow = csv.split("\n").find((row) => row.startsWith("TOTAL,"));
      const endingBalanceColumn = LAP_HEADER.split(",").indexOf("Sisa Petty Cash (Rp)");

      expect(Number(totalRow.split(",")[endingBalanceColumn])).toBe(900);
    });

    it("should handle zero pax without divide-by-zero error", () => {
      const zeroPaxTrx = { ...sampleTrx1, pax: 0 };
      const csv = csvLaporan([zeroPaxTrx], timeDownload);
      expect(csv).not.toContain("NaN");
    });
  });

  describe("shift state resolution", () => {
    it("should prefer the persisted open shift over a stale activeShift when saving opening cash", () => {
      const staleActiveShift = { id: "shift_old", status: "closed", openingCash: 0 };
      const persistedShifts = [
        { id: "shift_old", status: "closed", openingCash: 0 },
        { id: "shift_new", status: "open", openingCash: 0 },
      ];

      const result = resolveShiftTarget({
        shifts: persistedShifts,
        activeShift: staleActiveShift,
        selectedShiftId: null,
      });

      expect(result.id).toBe("shift_new");
      expect(result.status).toBe("open");
    });
  });

  describe("shift numbering (running, not per day)", () => {
    it("should start at 1 when there is no shift yet", () => {
      expect(nextShiftNum([])).toBe(1);
    });

    it("should continue across days instead of restarting at 1", () => {
      const shifts = [
        { id: "s1", shiftNum: 1, dateKey: "18-9-2026", status: "closed" },
        { id: "s2", shiftNum: 2, dateKey: "18-9-2026", status: "closed" },
      ];
      // Shift pertama pada hari berikutnya harus jadi 3, bukan 1.
      expect(nextShiftNum(shifts)).toBe(3);
    });

    it("should use the highest existing number so it never decreases", () => {
      const shifts = [
        { id: "s1", shiftNum: 1 },
        { id: "s5", shiftNum: 5 },
        { id: "s3", shiftNum: 3 },
      ];
      expect(nextShiftNum(shifts)).toBe(6);
    });

    it("should ignore shifts with missing or invalid numbers", () => {
      const shifts = [{ id: "s1" }, { id: "s2", shiftNum: null }, { id: "s3", shiftNum: "abc" }];
      expect(nextShiftNum(shifts)).toBe(1);
    });
  });

  describe("csvSalesRate", () => {
    it("should structure sales rate CSV into TOP 10, BOTTOM 10, and UNSOLD sections", () => {
      const csv = csvSalesRate([sampleTrx1, sampleTrx2], mockMenuList, timeDownload);
      expect(csv).toContain("TOP 10 MENU TERLAKU");
      expect(csv).toContain("TOP 10 MENU PALING SEDIKIT TERJUAL");
      expect(csv).toContain("MENU BELUM TERJUAL SAMA SEKALI");
      expect(csv).toContain('"Teh Manis"'); // unsold menu item
    });

    it("should process transactions with items not present in default menuList", () => {
      const unknownItemTrx = {
        ...sampleTrx1,
        items: [{ nama: "Custom Cake", harga: 40000, qty: 2, modal: 15000 }],
      };
      const csv = csvSalesRate([unknownItemTrx], mockMenuList, timeDownload);
      expect(csv).toContain('"Custom Cake"');
    });

    it("splits the ranking into one section per tag", () => {
      const config = normalizeConfig(null);
      const cats = [
        { key: "Minuman", label: "Minuman", tags: ["minuman"] },
        { key: "Makanan", label: "Makanan", tags: ["makanan"] },
      ];
      const csv = csvSalesRate([sampleTrx1, sampleTrx2], mockMenuList, timeDownload, null, cats, config);

      expect(csv).toContain("=== TAG: Makanan ===");
      expect(csv).toContain("=== TAG: Minuman ===");
      // Roti Bakar hanya boleh muncul di section Makanan.
      const makananSection = csv.split("=== TAG: Makanan ===")[1].split("=== TAG: Minuman ===")[0];
      expect(makananSection).toContain('"Roti Bakar"');
      expect(makananSection).not.toContain('"Kopi Black"');
    });

    it("never double-ranks a menu inside its tag section", () => {
      const config = normalizeConfig(null);
      const cats = [
        { key: "Minuman", label: "Minuman", tags: ["minuman"] },
        { key: "Makanan", label: "Makanan", tags: ["makanan"] },
      ];
      const csv = csvSalesRate([sampleTrx1, sampleTrx2], mockMenuList, timeDownload, null, cats, config);
      const minumanSection = csv.split("=== TAG: Minuman ===")[1];

      // "Kopi Black" terjual 2 → TOP 10 + BOTTOM 10 (data < 10 menu), bukan unsold.
      expect(minumanSection.split('"Kopi Black"')).toHaveLength(3);
    });
  });

  describe("csvPerMenu", () => {
    it("should output per-menu performance report with margin calculations", () => {
      const csv = csvPerMenu([sampleTrx1], mockMenuList, timeDownload, []);
      expect(csv).toContain("Nama Menu,Kategori,Harga Jual");
      expect(csv).toContain('"Kopi Black",Minuman,20000,8000,1,20000,8000,12000');
      expect(csv).toContain('"Teh Manis",Minuman,10000,3000,0,0,0,0,N/A,Belum Terjual');
    });

    it("includes total service and tax charges in the Sales Report CSV", () => {
      const csv = csvPerMenu([{ ...sampleTrx1, discount: 3000, service: 2400, pajak: 5040 }], mockMenuList, timeDownload, []);
      expect(csv).toContain("Hasil Bersih (Subtotal),47000");
      expect(csv).not.toContain("Total Diskon");
      expect(csv).toContain("Total Biaya Service,2400");
      expect(csv).toContain("Total Biaya Pajak,5040");
    });
  });

  describe("csvMetodeBayar", () => {
    it("should summarize payments by method and handle legacy normalized method keys", () => {
      const trxs = [sampleTrx1, sampleTrx2, sampleTrxDay2];
      const csv = csvMetodeBayar(trxs, timeDownload);

      expect(csv).toContain("=== DETAIL PER HARI ===");
      expect(csv).toContain("=== RINGKASAN TOTAL ===");
      expect(csv).toContain("Debit BCA"); // transfer-bca normalized
      expect(csv).toContain("QRIS BCA"); // qris-bca
      expect(csv).toContain("GRAND TOTAL");
    });

    it("should prefer transaction payment label over raw custom key when settings are stale", () => {
      const customTrx = {
        ...sampleTrx1,
        id: "TRX-CUSTOM-001",
        metodeBayar: "custom_1787620237595",
        metodeBayarLabel: "Saku Bank",
        total: 25000,
        subtotal: 25000,
        bayar: 25000,
        kembalian: 0,
      };

      const csv = csvMetodeBayar([customTrx], timeDownload, []);

      expect(csv).toContain("Saku Bank");
      expect(csv).not.toContain("custom_1787620237595");
    });

    it("should handle empty transaction list in csvMetodeBayar", () => {
      const csv = csvMetodeBayar([], timeDownload);
      expect(csv).toContain("GRAND TOTAL");
      expect(csv).toContain("Semua Metode,0,0");
    });
  });

  describe("csvStok", () => {
    it("appends bahan baku section only when bahanRows given", () => {
      const rows = [{ nama: "Gula", satuan: "kg", stok: 2, minStok: 5, hargaSatuan: 15000, dipakai: ["Kopi Black"] }];
      expect(csvStok(mockMenuList, [], timeDownload, rows)).toContain("STOK BAHAN BAKU (RESEP HPP)");
      expect(csvStok(mockMenuList, [], timeDownload)).not.toContain("BAHAN BAKU");
    });

    it("adds sold/free/total qty-out columns from transactions", () => {
      const csv = csvStok(mockMenuList, [], timeDownload, null, [sampleTrx1, sampleTrx2]);
      const header = csv.split("\n")[0].split(",");
      expect(header).toEqual([
        "Nama Menu", "Kategori", "Harga Jual", "Modal", "Stok Tersedia",
        "Stok Awal", "Total Restok", "Total Akumulasi Stok",
        "Qty Terjual", "Qty Gratis", "Total Qty Keluar",
        "Harga Terjual", "Harga Gratis", "Harga Total",
        "Status", "Waktu Unduh",
      ]);
      // Kopi Black terjual 2x (satu di tiap transaksi contoh).
      expect(csv).toContain('"Kopi Black",Minuman,20000,8000,0,-,-,-,2,0,2,');
      // Menu tanpa transaksi tetap tampil dengan qty 0.
      expect(csv).toContain('"Teh Manis",Minuman,10000,3000,0,-,-,-,0,0,0,');
    });

    it("counts free transactions as qty keluar but not as qty terjual", () => {
      const free = {
        id: "TRX-FREE", hari: "Rabu", tgl: "15", bln: "Januari", thn: "2025",
        jam: "10", mnt: "00", dtk: "00", metodeBayar: "cash",
        subtotal: 20000, discount: 20000, total: 0, bayar: 0, kembalian: 0,
        items: [{ nama: "Kopi Black", kategori: "Minuman", harga: 20000, qty: 1, modal: 8000 }],
      };
      const csv = csvStok(mockMenuList, [], timeDownload, null, [free]);
      expect(csv).toContain('"Kopi Black",Minuman,20000,8000,0,-,-,-,0,1,1,');
    });

    it("splits menu rows into tag sections when categoryTags given", () => {
      const config = normalizeConfig(null);
      const cats = [
        { key: "Minuman", label: "Minuman", tags: ["minuman"] },
        { key: "Makanan", label: "Makanan", tags: ["makanan"] },
      ];
      const csv = csvStok(mockMenuList, cats, timeDownload, null, [], config);
      expect(csv).toContain("=== TAG: Makanan ===");
      expect(csv).toContain("=== TAG: Minuman ===");
      const makananSection = csv.split("=== TAG: Makanan ===")[1].split("=== TAG: Minuman ===")[0];
      expect(makananSection).toContain('"Roti Bakar"');
      expect(makananSection).not.toContain('"Kopi Black"');
    });

    it("adds qty columns to bahan rows without leaking menu ids", () => {
      const rows = [{
        nama: "Gula", satuan: "kg", stok: 2, minStok: 5, hargaSatuan: 15000,
        dipakai: ["Kopi Black"], qty: 3, qtyGratis: 1,
      }];
      const csv = csvStok(mockMenuList, [], timeDownload, rows);
      expect(csv).toContain('"Gula",kg,-,2,-,-,5,15000,30000,2,1,3,30000,15000,45000,"Kopi Black",RENDAH');
    });

    it("fills Stok Awal and Total Restok for menu and bahan (bahan: Stok Awal before Stok Tersedia)", () => {
      const menuRows = [
        { id: "m1", nama: "Kopi", kategori: "Minuman", harga: 10000, modal: 5000, stok: 12 },
        { id: "m2", nama: "Air", kategori: "Minuman", harga: 5000, modal: 2000, stok: null },
      ];
      const bahan = [{ id: "b1", nama: "Gula", satuan: "kg", stok: 1.5, minStok: 1, hargaSatuan: 10000, dipakai: [] }];
      const csv = csvStok(menuRows, [], timeDownload, bahan, [], null, null, {
        menu: { m1: { stokAwal: 10, totalRestok: 5 }, m2: { stokAwal: null, totalRestok: null } },
        bahan: { b1: { stokAwal: 1, totalRestok: 0.5 } },
      });
      expect(csv).toContain('"Kopi",Minuman,10000,5000,15,10,5,15,0,0,0,');
      expect(csv).toContain('"Air",Minuman,5000,2000,Tidak Dibatasi,Tidak Dibatasi,Tidak Dibatasi,Tidak Dibatasi,0,0,0,');
      expect(csv).toContain("Nama Bahan,Satuan,Stok Awal,Stok Tersedia,Total Restok,Total Akumulasi Stok,Stok Minimum,");
      expect(csv).toContain('"Gula",kg,1,1.5,0.5,1.5,1,10000,15000,');
    });

    it("Stok Tersedia = Stok Awal + Total Restok - Total Qty Keluar, termasuk Non-Sales", () => {
      const menuRows = [{ id: "m1", nama: "Kopi", kategori: "Minuman", harga: 10000, modal: 5000, stok: 999 }];
      const bahan = [{ id: "b1", nama: "Gula", satuan: "kg", stok: 999, minStok: 12, hargaSatuan: 1000, dipakai: [], qty: 3 }];
      const trxs = [
        { id: "a", subtotal: 20000, total: 20000, items: [{ nama: "Kopi", qty: 2 }] },
        { id: "b", type: "NON_SALES", subtotal: 10000, total: 0, items: [{ nama: "Kopi", qty: 1 }] },
      ];
      const both = { stokAwal: 10, totalRestok: 5 };
      const csv = csvStok(menuRows, [], timeDownload, bahan, trxs, null, null, { menu: { m1: both }, bahan: { b1: both } });
      expect(csv).toContain('"Kopi",Minuman,10000,5000,12,10,5,15,2,1,3,');
      expect(csv).toContain('"Gula",kg,10,12,5,15,12,1000,12000,3,0,3,');
      expect(csv.trim().split("\n").at(-1)).toContain(",RENDAH,"); // status ikut Stok Tersedia
    });

    it("bahan ditimpa Excel: Stok Tersedia = stok sistem, qty keluar lama tetap tampil", () => {
      const bahan = [{ id: "b1", nama: "Beras", satuan: "gram", stok: 20000, minStok: 0, hargaSatuan: 1, dipakai: [], qty: 25530 }];
      const csv = csvStok([], [], timeDownload, bahan, [], null, null, { bahan: { b1: { stokAwal: 20000, totalRestok: 0, tersedia: 20000 } } });
      expect(csv).toContain('"Beras",gram,20000,20000,0,20000,0,1,20000,25530,0,25530,');
    });

    it("adds rupiah value columns computed from the same qty as the qty columns", () => {
      const csv = csvStok(mockMenuList, [], timeDownload, null, [sampleTrx1, sampleTrx2]);
      const headers = csv.split("\n")[0].split(",");
      const kopi = csv.split("\n").find((line) => line.startsWith('"Kopi Black"')).split(",");
      // 2 terjual x modal 8000; 0 gratis; 2 keluar.
      expect(kopi[headers.indexOf("Harga Terjual")]).toBe("16000");
      expect(kopi[headers.indexOf("Harga Gratis")]).toBe("0");
      expect(kopi[headers.indexOf("Harga Total")]).toBe("16000");
    });

    it("counts free qty into Harga Gratis and Harga Total, not Harga Terjual", () => {
      const free = {
        id: "TRX-FREE2", hari: "Rabu", tgl: "15", bln: "Januari", thn: "2025",
        jam: "10", mnt: "00", dtk: "00", metodeBayar: "cash",
        subtotal: 20000, discount: 20000, total: 0, bayar: 0, kembalian: 0,
        items: [{ nama: "Kopi Black", kategori: "Minuman", harga: 20000, qty: 1, modal: 8000 }],
      };
      const paid = {
        id: "TRX-PAID2", hari: "Rabu", tgl: "15", bln: "Januari", thn: "2025",
        jam: "11", mnt: "00", dtk: "00", metodeBayar: "cash",
        subtotal: 20000, total: 20000, bayar: 20000, kembalian: 0,
        items: [{ nama: "Kopi Black", kategori: "Minuman", harga: 20000, qty: 2, modal: 8000 }],
      };
      const csv = csvStok(mockMenuList, [], timeDownload, null, [free, paid]);
      const headers = csv.split("\n")[0].split(",");
      const kopi = csv.split("\n").find((line) => line.startsWith('"Kopi Black"')).split(",");
      expect(kopi[headers.indexOf("Qty Terjual")]).toBe("2");
      expect(kopi[headers.indexOf("Qty Gratis")]).toBe("1");
      expect(kopi[headers.indexOf("Harga Terjual")]).toBe("16000");
      expect(kopi[headers.indexOf("Harga Gratis")]).toBe("8000");
      expect(kopi[headers.indexOf("Harga Total")]).toBe("24000");
    });

    it("uses modalOf for the Modal column and value columns when given", () => {
      const trx = {
        id: "TRX-HPP", hari: "Rabu", tgl: "15", bln: "Januari", thn: "2025",
        jam: "10", mnt: "00", dtk: "00", metodeBayar: "cash",
        subtotal: 20000, total: 20000, bayar: 20000, kembalian: 0,
        items: [{ nama: "Kopi Black", kategori: "Minuman", harga: 20000, qty: 2, modal: 8000 }],
      };
      const modalOf = (m) => (m.nama === "Kopi Black" ? 2500 : Number(m.modal) || 0);
      const csv = csvStok(mockMenuList, [], timeDownload, null, [trx], null, modalOf);
      const headers = csv.split("\n")[0].split(",");
      const kopi = csv.split("\n").find((line) => line.startsWith('"Kopi Black"')).split(",");
      expect(kopi[headers.indexOf("Modal")]).toBe("2500");
      expect(kopi[headers.indexOf("Harga Terjual")]).toBe("5000");
      expect(kopi[headers.indexOf("Harga Total")]).toBe("5000");
      // Tanpa modalOf tetap memakai m.modal (backward compatible).
      const plain = csvStok(mockMenuList, [], timeDownload, null, [trx]);
      const plainKopi = plain.split("\n").find((line) => line.startsWith('"Kopi Black"')).split(",");
      expect(plainKopi[headers.indexOf("Modal")]).toBe("8000");
    });

    it("should generate stock report CSV with categories and status", () => {
      const mockCategories = [
        { key: "Minuman", label: "Minuman" },
        { key: "Makanan", label: "Makanan" }
      ];
      const csv = csvStok(mockMenuList.map((m) => ({ ...m, stok: 10 })), mockCategories, timeDownload);
      expect(csv).toContain("Nama Menu,Kategori,Harga Jual,Modal,Stok Tersedia,Stok Awal,Total Restok,Total Akumulasi Stok,Qty Terjual,Qty Gratis,Total Qty Keluar,Harga Terjual,Harga Gratis,Harga Total,Status,Waktu Unduh");
      expect(csv).toContain('"Kopi Black",Minuman');
      expect(csv).toContain("TERSEDIA");
    });

    it("should handle items without stock (null) showing 'Tidak Dibatasi'", () => {
      const menuWithNullStock = [
        { nama: "Air Mineral", kategori: "Minuman", harga: 5000, modal: 2000, stok: null }
      ];
      const csv = csvStok(menuWithNullStock, [], timeDownload);
      expect(csv).toContain("Tidak Dibatasi");
    });

    it("should show 'HABIS' status when stock is 0", () => {
      const menuEmptyStock = [
        { nama: "Kopi Habis", kategori: "Minuman", harga: 10000, modal: 5000, stok: 0 }
      ];
      const csv = csvStok(menuEmptyStock, [], timeDownload);
      expect(csv).toContain("HABIS");
    });

    it("should show 'RENDAH' status when stock <= 5", () => {
      const menuLowStock = [
        { nama: "Kopi Sedikit", kategori: "Minuman", harga: 10000, modal: 5000, stok: 3 }
      ];
      const csv = csvStok(menuLowStock, [], timeDownload);
      expect(csv).toContain("RENDAH");
    });

    it("should resolve category label from key using categories array", () => {
      const menuWithCatKey = [
        { nama: "Test Item", kategori: "Minuman", harga: 10000, modal: 5000, stok: 10 }
      ];
      const categories = [
        { key: "Minuman", label: "Minuman Premium" }
      ];
      const csv = csvStok(menuWithCatKey, categories, timeDownload);
      expect(csv).toContain("Minuman Premium");
    });
  });

  describe("transaksi diskon & gratis", () => {
    const at = "2025-01-15 10:00:00";
    const menuList = [
      { nama: "Kopi Black", kategori: "Minuman", harga: 20000, modal: 8000 },
      { nama: "Roti Bakar", kategori: "Makanan", harga: 30000, modal: 12000 },
      { nama: "Teh Manis", kategori: "Minuman", harga: 10000, modal: 3000 },
    ];
    const baseItems = [
      { nama: "Kopi Black", kategori: "Minuman", harga: 20000, qty: 1, modal: 8000 },
      { nama: "Roti Bakar", kategori: "Makanan", harga: 30000, qty: 1, modal: 12000 },
    ];
    const trxOf = (extra) => ({
      id: "TRX-T1", hari: "Rabu", tgl: "15", bln: "Januari", thn: "2025",
      jam: "10", mnt: "00", dtk: "00", metodeBayar: "cash",
      subtotal: 50000, bayar: 0, kembalian: 0, items: baseItems, ...extra,
    });
    const totalQtyOf = (csv) => csv.split("\n")
      .filter((line) => line.startsWith('"'))
      .reduce((sum, line) => sum + Number(line.split(",")[4]), 0);

    it("transaksi normal tidak berubah sedikit pun", () => {
      const trx = trxOf({ total: 50000, bayar: 50000, kembalian: 0 });

      expect(csvPerMenu([trx], menuList, "AT", [])).toBe([
        "Nama Menu,Kategori,Harga Jual,Modal,Total Qty,Pendapatan,Total Modal,Laba,Margin (%),Status,Waktu Unduh",
        '"Kopi Black",Minuman,20000,8000,1,20000,8000,12000,60.0,Terjual,AT',
        '"Roti Bakar",Makanan,30000,12000,1,30000,12000,18000,60.0,Terjual,AT',
        '"Teh Manis",Minuman,10000,3000,0,0,0,0,N/A,Belum Terjual,AT',
        "",
        "RINGKASAN TRANSAKSI",
        "Komponen,Total (Rp)",
        "Hasil Bersih (Subtotal),50000",
        "Total Biaya Service,0",
        "Total Biaya Pajak,0",
      ].join("\n"));

      expect(trxRow(trx, at, [], [])[0].split(",")[20]).toBe("LUNAS");
      expect(trxSummaryRow(trx, at).split(",")[8]).toBe("LUNAS");
      expect(csvMetodeBayar([trx], at)).not.toContain("Gratis (Diskon 100%)");
            // Header laporan untuk periode tanpa transaksi gratis tetap format lama.
            expect(csvLaporan([trx], at).split("\n")[0]).toBe(LAP_HEADER);
    });

    it("transaksi diskon parsial: pendapatan per menu ternet diskon dan jumlahnya cocok dengan hasil bersih", () => {
      const trx = trxOf({ total: 40000, discount: 10000, bayar: 40000, kembalian: 0 });
      const csv = csvPerMenu([trx], menuList, at, []);

      // 20.000 x 0,8 = 16.000 dan 30.000 x 0,8 = 24.000.
      expect(csv).toContain('"Kopi Black",Minuman,20000,8000,1,16000,8000,8000,50.0,Terjual');
      expect(csv).toContain('"Roti Bakar",Makanan,30000,12000,1,24000,12000,12000,50.0,Terjual');
      const perMenuRevenue = 16000 + 24000;
      expect(perMenuRevenue).toBe(Number(trx.subtotal) - Number(trx.discount));
      expect(trxRow(trx, at, [], [])[0].split(",")[20]).toBe("LUNAS");
      expect(csvSalesRate([trx], menuList, at)).toContain("1,16000,8000,8000");
    });

    it("transaksi gratis (diskon 100%, tanpa field isFree) tetap tercatat sebagai barang keluar tanpa pendapatan", () => {
      const trx = trxOf({ total: 0, discount: 50000, bayar: 0 });

      const perMenu = csvPerMenu([trx], menuList, at, []);
      expect(perMenu).toContain("Qty Gratis");
      expect(perMenu).toContain('"Kopi Black",Minuman,20000,8000,1,1,0,8000,-8000,N/A,Terjual');
      expect(perMenu).toContain('"Roti Bakar",Makanan,30000,12000,1,1,0,12000,-12000,N/A,Terjual');
      expect(totalQtyOf(perMenu)).toBe(2); // qty gratis tetap masuk Total Qty

      const rows = trxRow(trx, at, [], []);
      expect(rows[0].split(",")[20]).toBe("GRATIS");
      expect(trxSummaryRow(trx, at).split(",")[8]).toBe("GRATIS");

      const laporan = csvLaporan([trx], at);
            expect(laporan.split("\n")[0]).toBe(LAP_HEADER_GRATIS);
            const header = LAP_HEADER_GRATIS.split(",");
      const totalRow = laporan.split("\n").find((line) => line.startsWith("TOTAL,")).split(",");
      expect(totalRow[header.indexOf("Jumlah Trx Gratis")]).toBe("1");
      expect(totalRow[header.indexOf("Modal Barang Gratis (Rp)")]).toBe("20000");
      // Modal gratis sudah termasuk Total Modal, jadi tidak dobel.
      expect(totalRow[header.indexOf("Total Modal Item (Rp)")]).toBe("20000");

      const salesRate = csvSalesRate([trx], menuList, at);
      expect(salesRate).toContain('"Kopi Black",1,0,8000,-8000');
      expect(salesRate).toContain('"Roti Bakar",1,0,12000,-12000');

      const metode = csvMetodeBayar([trx], at);
      expect(metode).toContain("Gratis (Diskon 100%),1,0,");

      // Barang keluar sekarang satu file dengan Laporan Stok.
      const keluar = csvStok(menuList, [], at, null, [trx]);
      expect(keluar).toContain('"Kopi Black",Minuman,20000,8000,0,-,-,-,0,1,1,');
      expect(keluar).toContain('"Roti Bakar",Makanan,30000,12000,0,-,-,-,0,1,1,');
    });

    it("field isFree eksplisit dibaca apa adanya, termasuk status VOID yang menang", () => {
      const free = trxOf({ total: 0, discount: 50000, isFree: true });
      expect(trxRow(free, at, [], [])[0].split(",")[20]).toBe("GRATIS");
      const voided = { ...free, status: "voided" };
      expect(trxRow(voided, at, [], [])[0].split(",")[20]).toBe("VOID");
      // isFree false pada transaksi yang angkanya mirip gratis tetap dihormati.
      const notFree = trxOf({ total: 0, discount: 50000, isFree: false });
      expect(trxRow(notFree, at, [], [])[0].split(",")[20]).toBe("LUNAS");
    });
  });

  describe("csvRestock", () => {
    it("should emit the restock header even for an empty list", () => {
      const csv = csvRestock([], timeDownload);
      expect(csv).toContain("Nama Menu");
      expect(csv).toContain("Saran Restock");
      expect(csv.split("\n")).toHaveLength(1);
    });

    it("should mark out-of-stock rows as HABIS and low rows as STOK MENIPIS", () => {
      const rows = [
        { id: 1, nama: "Kopi Hitam", kategori: "kopi", stok: 0, level: "out", suggestQty: 15 },
        { id: 2, nama: "Teh Manis", kategori: "teh", stok: 3, level: "low", suggestQty: 12 },
      ];
      const csv = csvRestock(rows, timeDownload);
      const lines = csv.split("\n");
      expect(lines).toHaveLength(3);
      expect(lines[1]).toContain("HABIS");
      expect(lines[1]).toContain("15");
      expect(lines[2]).toContain("STOK MENIPIS");
      expect(lines[2]).toContain("12");
    });

    it("should quote names so commas do not break the CSV columns", () => {
      const rows = [
        { id: 1, nama: "Kopi, Susu", kategori: "kopi", stok: 1, level: "low", suggestQty: 14 },
      ];
      const csv = csvRestock(rows, timeDownload);
      expect(csv).toContain('"Kopi, Susu"');
    });

    it("should tolerate a missing category", () => {
      const rows = [{ id: 9, nama: "Air Mineral", stok: 0, level: "out", suggestQty: 15 }];
      const csv = csvRestock(rows, timeDownload);
      expect(csv).not.toContain("undefined");
    });
  });
});
