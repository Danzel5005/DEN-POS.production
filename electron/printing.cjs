const fs = require("fs");
const path = require("path");
const ThermalPrinter = require("node-thermal-printer").printer;
const PrinterTypes = require("node-thermal-printer").types;
const { getCategoryLabel } = require("./category-label.cjs");
const { renderEscPos, renderHtml } = require("./close-day-renderer.cjs");
// modifier-format.js is ESM (shared with the browser receipt), so it cannot be
// require()d from this CJS main process. Loaded on first print; a failure throws
// into the handler's catch instead of silently printing receipts without modifiers.
let formatSnapshotLine = null;
let formatItemNote = null;
let receiptBasePrice = null;

function createCashDrawerCommand(pin = 0, command = "escp") {
  if (pin !== 0 && pin !== 1) throw new RangeError("Pin cash drawer harus 0 atau 1");
  if (command === "escp") return Buffer.from([0x1b, 0x70, pin, 0x13, 0xfa]);
  if (command === "dle") return Buffer.from([0x10, 0x14, 0x01, pin, 0x03]);
  throw new RangeError("Mode perintah cash drawer tidak valid");
}

const printDirectRaw = (driver, printerName, data) => new Promise((resolve, reject) => driver.printDirect({ data, printer: printerName, type: "RAW", docname: false, success: resolve, error: reject }));

async function executeEscPosInChunks(printer, printerName) {
  const buffer = printer.getBuffer(); const driver = printer.Interface?.driver;
  if (!buffer || !buffer.length) throw new Error("Buffer ESC/POS kosong");
  if (!driver?.printDirect) throw new Error("Driver printer RAW tidak tersedia");
  // Driver Windows RAW mengirim seluruh buffer dalam satu printDirect (satu spawn PowerShell).
  const step = Number(driver.chunkSize) > 0 ? driver.chunkSize : 512;
  for (let offset = 0; offset < buffer.length; offset += step) { await printDirectRaw(driver, printerName, buffer.subarray(offset, Math.min(offset + step, buffer.length))); if (offset + step < buffer.length) await new Promise((resolve) => setTimeout(resolve, 25)); }
}

function createPrintingService({ app, ipcMain, BrowserWindow, dialog, dataDir, ensureDir, rJSON, files, nodePrinterDriver }) {
  const PAGE_WIDTH_MM = 210;
  const PAGE_HEIGHT_MM = 297;
  const DEFAULT_PAPER_WIDTH_MM = 80;
  const MIN_PAPER_WIDTH_MM = 30;
  const MAX_PAPER_WIDTH_MM = 210;
  const normalizePaperWidthMm = (value) => {
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return DEFAULT_PAPER_WIDTH_MM;
    return Math.min(MAX_PAPER_WIDTH_MM, Math.max(MIN_PAPER_WIDTH_MM, number));
  };
  const printBoldness = () => {
    const percent = Number(rJSON(files.settings)?.printBoldness);
    return percent >= 100 && percent <= 200 ? percent : 150;
  };
  // Double-strike (ESC G) terpisah dari bold (ESC E), jadi bold(false) di tengah struk tidak mematikannya.
  const applyBoldness = (printer) => printer.append(Buffer.from([0x1b, 0x47, printBoldness() > 100 ? 1 : 0]));
  // Kepala thermal hanya bisa hitam atau kosong: abu-abu menjadi titik-titik dan tampak buram.
  const boldnessCSS = () => `* { color: #000 !important; border-color: #000 !important; -webkit-text-stroke: ${(printBoldness() - 100) * 0.0008}em #000 !important; } .receipt { background: #fff !important; }`;
  const injectReceiptPrintCSS = (rawHtml = "", paperWidthMm = DEFAULT_PAPER_WIDTH_MM, forceA4 = false) => {
    const width = normalizePaperWidthMm(paperWidthMm);
    const pageSize = forceA4 ? `${PAGE_WIDTH_MM}mm ${PAGE_HEIGHT_MM}mm` : `${width}mm auto`;
    const css = `<style id="receipt-override">@media print { header, .header-container { page-break-after: avoid !important; break-after: avoid !important; } @page { size: ${pageSize}; margin: 0; } html, body { width: ${width}mm !important; max-width: ${width}mm !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; background: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } * { box-sizing: border-box !important; word-break: break-word !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; } .item, .totals, .payment-note, .footer-note { page-break-inside: avoid !important; break-inside: avoid !important; } .section, .receipt-body { page-break-inside: auto !important; break-inside: auto !important; } .receipt > .section.header { padding-bottom: 0 !important; } .receipt > .section.body { padding-top: 0 !important; } .receipt > .section.body > .item:first-child { margin-top: 0 !important; } header, .receipt-body { display: block !important; float: none !important; position: static !important; margin: 0; padding: 0; } ${forceA4 ? "" : boldnessCSS()} }</style>`;
    if (/<\/body>/i.test(rawHtml)) return rawHtml.replace(/<\/body>/i, `${css}</body>`);
    if (/<\/html>/i.test(rawHtml)) return rawHtml.replace(/<\/html>/i, `${css}</html>`);
    return rawHtml + css;
  };

  ipcMain.handle("get-printers", async () => {
    const wins = BrowserWindow.getAllWindows();
    if (!wins.length) return [];
    try { return await wins[0].webContents.getPrintersAsync(); } catch { return []; }
  });
  ipcMain.handle("print-receipt", async (_e, { html, printerName, paperWidthMm }) => {
    ensureDir();
    const paperW = normalizePaperWidthMm(paperWidthMm);
    const forceA4 = /pdf/i.test(printerName || "");
    const selectedName = printerName || "";

    // Cek printer jika bukan PDF virtual printer
    if (!forceA4 && selectedName) {
      try {
        const wins = BrowserWindow.getAllWindows();
        if (wins.length) {
          const printers = await wins[0].webContents.getPrintersAsync();
          const found = printers.some(p => p.name === selectedName || p.displayName === selectedName);
          if (!found) {
            return { ok: false, error: `Printer tidak ditemukan 404: "${selectedName}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.` };
          }
        }
      } catch {
        // Jika gagal cek printer, lanjutkan saja (print akan gagal nanti dengan error asli)
      }
    }

    const win = new BrowserWindow({ width: Math.ceil((PAGE_WIDTH_MM / 25.4) * 96), height: Math.ceil((PAGE_HEIGHT_MM / 25.4) * 96), show: false, webPreferences: { nodeIntegration: false, contextIsolation: true } });
    const printFile = path.join(dataDir, "receipt-print.html");
    fs.writeFileSync(printFile, injectReceiptPrintCSS(html, paperW, forceA4), "utf-8");
    win.loadFile(printFile);

    return new Promise((resolve) => {
      win.webContents.once("did-finish-load", () => setTimeout(async () => {
        if (forceA4) {
          try {
            const pdfBuffer = await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, scale: 1, margins: { top: 0, bottom: 0, left: 0, right: (PAGE_WIDTH_MM - paperW) / 25.4 } });
            const { filePath, canceled } = await dialog.showSaveDialog(win, { title: "Simpan Struk sebagai PDF", defaultPath: path.join(app.getPath("desktop"), "receipt.pdf"), filters: [{ name: "PDF Files", extensions: ["pdf"] }] });
            win.close();
            if (canceled || !filePath) return resolve({ ok: false, error: "Dibatalkan" });
            fs.writeFileSync(filePath, pdfBuffer);
            return resolve({ ok: true, filePath });
          } catch (err) { win.close(); return resolve({ ok: false, error: err.message }); }
        }
        const dpi = await nodePrinterDriver?.getMaxDpi?.(selectedName);
        win.webContents.print({ silent: true, printBackground: true, deviceName: selectedName, margins: { marginType: "none" }, pageSize: { width: paperW * 1000, height: 1000 * 1000 }, scaleFactor: 100, ...(dpi ? { dpi: { horizontal: dpi, vertical: dpi } } : {}) }, (success, errType) => {
          setTimeout(() => win.close(), 500);
          // Jika print gagal karena printer tidak ditemukan, beri error yang jelas
          if (!success && errType && (errType.includes("Invalid printer") || errType.includes("Print job failed") || errType.includes("printer not found") || errType.toLowerCase().includes("printer"))) {
            resolve({ ok: false, error: `Printer tidak ditemukan 404: "${selectedName}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.` });
          } else {
            resolve({ ok: success, error: errType || null });
          }
        });
      }, 250));
      win.webContents.once("did-fail-load", (_event, _code, description) => { setTimeout(() => win.close(), 500); resolve({ ok: false, error: description || "Gagal memuat halaman cetak resi" }); });
    });
  });

  const charsPerLineForWidth = (width) => width <= 58 ? 32 : width >= 80 ? 42 : Math.round(32 + ((width - 58) / 22) * 10);
  const fmtRp = (number) => `Rp ${Number(number || 0).toLocaleString("id-ID")}`;
  const fmtAverageRp = (number) => fmtRp(Math.floor(Number(number) || 0));
  const cashPaymentNote = (paid, total) => {
    const difference = Number(paid || 0) - Number(total || 0);
    if (difference > 0) return `Kembalian Rp. ${Math.abs(difference).toLocaleString("id-ID")}`;
    if (difference < 0) return `Kurang Bayar Rp. ${Math.abs(difference).toLocaleString("id-ID")}`;
    return "";
  };
  const kvLine = (printer, label, value) => printer.leftRight(label, value);
  const wrapText = (text, width) => {
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [""];
    const lines = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length <= width) {
        line = candidate;
      } else {
        if (line) lines.push(line);
        if (word.length <= width) line = word;
        else {
          for (let i = 0; i < word.length; i += width) lines.push(word.slice(i, i + width));
          line = "";
        }
      }
    }
    if (line) lines.push(line);
    return lines;
  };
  const buildEscPosOmsetReport = (printer, summary, shiftLabel, printedDay, printedDate, cashier, cols) => {
    const printWrapped = (text) => wrapText(text, cols).forEach((line) => printer.println(line));
    const kvReportLine = (label, value) => {
      if (String(label).length + String(value).length + 1 <= cols) {
        kvLine(printer, label, value);
      } else {
        printWrapped(label);
        printWrapped(value);
      }
    };
    printer.alignCenter();
    printer.bold(true);
    printer.setTextDoubleHeight();
    printer.println("LAPORAN OMSET");
    printer.setTextNormal();
    printer.resetLineSpacing();
    printer.bold(false);
    printer.alignLeft();
    kvReportLine("Hari", printedDay);
    kvReportLine("Tanggal", printedDate);
    kvReportLine("Kasir", cashier);
    printWrapped(shiftLabel);
    printer.drawLine();
    printer.bold(true);
    printer.println("Metode Pembayaran");
    printer.bold(false);
    const methods = Array.isArray(summary?.methods) ? summary.methods : [];
    if (!methods.length) {
      kvLine(printer, "-", fmtRp(0));
    } else {
      for (const method of methods) {
        const amount = fmtRp(method.amount);
        const labelWidth = cols - amount.length - 2;
        if (labelWidth > 0) {
          const labelLines = wrapText(method.label || method.key || "-", labelWidth);
          labelLines.slice(0, -1).forEach((line) => printer.println(line));
          kvLine(printer, labelLines[labelLines.length - 1] || "-", amount);
        } else {
          printWrapped(method.label || method.key || "-");
          printWrapped(amount);
        }
      }
    }
    printer.drawLine();
    kvReportLine("Hasil Bersih", fmtRp(summary?.netSubtotal));
    kvReportLine("Total Biaya Service", fmtRp(summary?.service));
    kvReportLine("Total Biaya Pajak", fmtRp(summary?.pajak));
    printer.bold(true);
    kvReportLine("Total", fmtRp(summary?.total));
    printer.bold(false);
    printer.drawLine();
    kvReportLine("Total transaksi", String(Number(summary?.trxCount || 0)));
    kvReportLine("Total Pax", String(Number(summary?.pax || 0)));
    kvReportLine("Rata-Rata/Pax", fmtAverageRp(summary?.avgPerPax));
    kvReportLine("Rata-Rata/Transaksi", fmtAverageRp(summary?.avgPerTrx));
    printer.drawLine();
    printer.alignCenter();
    printWrapped(`Hari cetak : ${printedDay}`);
    printWrapped(`Tanggal cetak : ${printedDate}`);
    printWrapped(`Kasir mencetak : ${cashier}`);
    printer.cut();
  };
  const buildEscPosReceipt = (printer, trx, warungName, warungAddress, warungPhone, operatorName, cats = [], customerEnabled = true, receiptAdditionals = [], { headerText = "", footerText = "", receiptStyle = "resto", tagTotals = [], cols = 42 } = {}) => {
    // Teks Header/Footer kustom: baris kosong dibuang, baris panjang dibungkus.
    const printNote = (text) => String(text || "").split("\n").filter((line) => line.trim()).forEach((line) => wrapText(line, cols).forEach((part) => printer.println(part)));
    const storeName = warungName || trx.warungName || "Warung";
    printer.alignCenter(); printer.bold(true); printer.setTextDoubleHeight(); printer.println(storeName); printer.setTextNormal(); printer.resetLineSpacing(); printer.bold(false);
    printNote(headerText);
    if (warungAddress || trx.warungAddress) printer.println(warungAddress || trx.warungAddress);
    if (warungPhone || trx.warungPhone) printer.println(`Telp: ${warungPhone || trx.warungPhone}`);
    printer.println(`${trx.hari}, ${trx.tgl} ${trx.bln} ${trx.thn} - ${trx.jam}:${trx.mnt}:${trx.dtk}`); printer.alignLeft(); printer.drawLine();
    kvLine(printer, "NO TRX", trx.id); kvLine(printer, "KASIR", operatorName || trx.operator || "Kasir");
    if (customerEnabled && (trx.customerNama || "").trim()) {
      const phone = (trx.customerTelepon || "").trim();
      kvLine(printer, "PELANGGAN", `${trx.customerNama}${phone ? ` (${phone})` : ""}`);
    }
    kvLine(printer, "METODE", trx.metodeBayarLabel || trx.metodeBayar || ""); printer.drawLine();
    (receiptAdditionals || []).filter(field => field.category === "receipt" && field.visible !== false).forEach(field => {
      const value = trx?.[field.key];
      if (value !== undefined && value !== null && String(value) !== "") printer.println(`${field.label}: ${value}`);
    });
    trx.items.forEach((item) => {
      // Langkah 3: unitLabel menandai satuan baris (mis. "2x Dus Teh").
      const unitTag = item.unitLabel ? ` ${item.unitLabel}` : "";
      kvLine(printer, `${item.qty}x ${getCategoryLabel(item.kategori, cats)} ${item.nama}${unitTag}`, fmtRp(item.harga * item.qty));
      printer.println(`   ${fmtRp(receiptBasePrice(item))}`);
      // Modifier hanya dicetak untuk transaksi yang punya snapshot. Transaksi
      // lama (tanpa snapshot) tetap menghasilkan struk identik seperti dulu —
      // jalur ESC/POS memang belum pernah mencetak additionals.
      const modifierLine = item.modifierSnapshot ? formatSnapshotLine(item.modifierSnapshot) : "";
      if (modifierLine) printer.println(`   ${modifierLine}`);
      const note = formatItemNote(item);
      if (note) printer.println(`   ${note}`);
    });
    printer.drawLine(); kvLine(printer, "SubTotal", fmtRp(trx.subtotal)); printer.bold(true); kvLine(printer, "TOTAL", fmtRp(trx.total ?? trx.subtotal)); printer.bold(false);
    if (trx.metodeBayar === "cash") { kvLine(printer, "Bayar", fmtRp(trx.bayar)); printer.println(trx.type === "NON_SALES" ? "TANPA PEMBAYARAN" : cashPaymentNote(trx.bayar, trx.total) || "LUNAS"); }
    printer.drawLine();
    // Gaya Warung: padanan teks dari footer TAGGED di resi HTML.
    if (receiptStyle === "warung" && tagTotals.length) {
      printer.println("TAGGED");
      tagTotals.forEach(({ label, qty }) => kvLine(printer, `TOTAL (${label}) :`, String(qty)));
      printer.drawLine();
    }
    printer.alignCenter();
    if (String(footerText || "").trim()) printNote(footerText);
    else { printer.println("Barang yang sudah dibeli tidak bisa"); printer.println("dikembalikan"); printer.println("Terimakasih"); }
    printer.cut();
  };
  
ipcMain.handle("export-report-pdf", async (_e, { html, defaultName }) => {
    ensureDir();
    const reportFile = path.join(dataDir, "report-print.html");
    fs.writeFileSync(reportFile, html || "", "utf-8");
    const win = new BrowserWindow({
      show: false,
      width: PAGE_WIDTH_MM * 3.78,
      height: PAGE_HEIGHT_MM * 3.78,
      webPreferences: { offscreen: true, javascript: false },
    });
    win.loadFile(reportFile);
    return new Promise((resolve) => {
      win.webContents.once("did-finish-load", () => {
        setTimeout(async () => {
          try {
            const pdfBuffer = await win.webContents.printToPDF({
              printBackground: true,
              preferCSSPageSize: true,
              pageSize: "A4",
              scale: 1,
              margins: { top: 0, bottom: 0, left: 0, right: 0 },
            });
            const safeName = (defaultName || "laporan").replace(/[\\/:*?"<>|]/g, "-");
            const defPath = path.join(app.getPath("desktop"), safeName.endsWith(".pdf") ? safeName : safeName + ".pdf");
            const { canceled, filePath } = await dialog.showSaveDialog(win, {
              title: "Simpan Laporan sebagai PDF",
              defaultPath: defPath,
              filters: [{ name: "PDF Files", extensions: ["pdf"] }],
            });
            win.close();
            if (canceled || !filePath) return resolve({ ok: false, error: "Dibatalkan" });
            fs.writeFileSync(filePath, pdfBuffer);
            return resolve({ ok: true, filePath });
          } catch (err) {
            win.close();
            return resolve({ ok: false, error: err.message });
          }
        }, 250);
      });
      win.webContents.once("did-fail-load", (_event, _code, description) => {
        setTimeout(() => win.close(), 500);
        resolve({ ok: false, error: description || "Gagal memuat halaman laporan" });
      });
    });
  });
ipcMain.handle("print-receipt-escpos", async (_e, { trx, printerName, paperWidthMm, warungName, warungAddress, warungPhone, operatorName, cats = [], customerEnabled = true, receiptAdditionals = [], receiptHeaderText = "", receiptFooterText = "", receiptStyle = "resto", tagTotals = [] }) => {
    const selectedName = printerName || "auto";
    try {
      const paperW = normalizePaperWidthMm(paperWidthMm);
      if (!selectedName || /pdf/i.test(selectedName)) return { ok: false, error: "Printer yang dipilih bukan printer thermal. Pilih printer thermal fisik atau gunakan printer sistem/PDF." };
      const printer = new ThermalPrinter({ type: PrinterTypes.EPSON, interface: selectedName === "auto" ? "printer:auto" : `printer:${selectedName}`, ...(nodePrinterDriver ? { driver: nodePrinterDriver } : {}), width: charsPerLineForWidth(paperW), removeSpecialCharacters: false, options: { timeout: 5000 } });
      if (!await printer.isPrinterConnected()) return { ok: false, error: `Printer tidak ditemukan 404: "${selectedName}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.` };
      if (!formatSnapshotLine) ({ formatSnapshotLine, formatItemNote, receiptBasePrice } = await import("./modifier-format.js"));
      applyBoldness(printer);
      buildEscPosReceipt(printer, trx, warungName, warungAddress, warungPhone, operatorName, [...cats, ...(rJSON(files.cats) || [])], customerEnabled, receiptAdditionals, { headerText: receiptHeaderText, footerText: receiptFooterText, receiptStyle, tagTotals, cols: charsPerLineForWidth(paperW) });
      await printer.execute();
      console.log("[ESC/POS] Print successful to:", selectedName);
      return { ok: true };
    } catch (err) { const message = err?.message || String(err); console.error("[ESC/POS] Print failed for:", selectedName, message); const looksHardware = /not found|not connected|timeout|offline|printer|device/i.test(message); return { ok: false, error: looksHardware ? `Printer tidak ditemukan 404: "${selectedName}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.` : message }; }
  });

  ipcMain.handle("open-cash-drawer", async (_e, request) => {
    if (!request || typeof request !== "object" || Array.isArray(request)) {
      return { ok: false, error: "Konfigurasi perintah buka laci tidak valid" };
    }
    const { printerName, pin = 0, command = "escp" } = request;
    if (printerName !== undefined && printerName !== null && typeof printerName !== "string") {
      return { ok: false, error: "Nama printer tidak valid" };
    }
    const selectedName = typeof printerName === "string" && printerName.trim() ? printerName.trim() : "auto";
    try {
      if (/pdf/i.test(selectedName)) return { ok: false, error: "Printer PDF tidak mendukung buka cash drawer." };
      const raw = createCashDrawerCommand(pin, command);
      const printer = new ThermalPrinter({
        type: PrinterTypes.EPSON,
        interface: selectedName === "auto" ? "printer:auto" : `printer:${selectedName}`,
        ...(nodePrinterDriver ? { driver: nodePrinterDriver } : {}),
        options: { timeout: 5000 },
      });
      const notFound = () => ({ ok: false, error: `Printer tidak ditemukan 404: "${selectedName}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.` });
      try {
        if (!await printer.isPrinterConnected()) return notFound();
      } catch (err) {
        const message = err?.message || String(err);
        if (err === false || /not found|not connected|offline|printer|device/i.test(message)) return notFound();
        throw err;
      }
      await printer.raw(raw);
      return { ok: true };
    } catch (err) {
      const message = err?.message || String(err);
      console.error("[Cash drawer] Open failed for:", selectedName, message);
      return { ok: false, error: message };
    }
  });

  // Laporan Tutup Hari (POS) — jalur ESC/POS. Renderer bersama
  // (close-day-renderer.cjs) menulis langsung ke printer; SENGAJA tidak
  // memakai executeEscPosInChunks (penyebab potong kertas dini).
  ipcMain.handle("print-close-day-escpos", async (_e, { reportData, printerName, paperWidthMm }) => {
    const selectedName = printerName || "auto";
    try {
      const paperW = normalizePaperWidthMm(paperWidthMm);
      if (!reportData || typeof reportData !== "object") return { ok: false, error: "Data laporan tidak valid" };
      if (!selectedName || /pdf/i.test(selectedName)) return { ok: false, error: "Printer yang dipilih bukan printer thermal. Pilih printer thermal fisik atau gunakan printer sistem/PDF." };
      const printer = new ThermalPrinter({ type: PrinterTypes.EPSON, interface: selectedName === "auto" ? "printer:auto" : `printer:${selectedName}`, ...(nodePrinterDriver ? { driver: nodePrinterDriver } : {}), width: charsPerLineForWidth(paperW), removeSpecialCharacters: false, options: { timeout: 5000 } });
      if (!await printer.isPrinterConnected()) return { ok: false, error: `Printer tidak ditemukan 404: "${selectedName}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.` };
      applyBoldness(printer);
      renderEscPos(reportData, printer, paperW);
      await printer.execute();
      console.log("[ESC/POS] Close day report print successful to:", selectedName);
      return { ok: true };
    } catch (err) {
      const message = err?.message || String(err);
      console.error("[ESC/POS] Close day report print failed for:", selectedName, message);
      const looksHardware = /not found|not connected|timeout|offline|printer|device/i.test(message);
      return { ok: false, error: looksHardware ? `Printer tidak ditemukan 404: "${selectedName}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.` : message };
    }
  });

  // Laporan Tutup Hari — HTML dari renderer yang sama (satu layout). Renderer
  // tidak boleh import .cjs, jadi HTML dibuat di main lalu dicetak lewat
  // jalur HTML yang sudah ada (print-receipt).
  ipcMain.handle("report-close-day:render-html", (_e, { reportData, paperWidthMm, format }) => {
    if (!reportData || typeof reportData !== "object") return { ok: false, error: "Data laporan tidak valid" };
    return { ok: true, html: renderHtml(reportData, normalizePaperWidthMm(paperWidthMm), format) };
  });

  ipcMain.handle("print-report-escpos", async (_e, { summary, shiftLabel, printedDay, printedDate, cashier, printerName, paperWidthMm }) => {
    const selectedName = printerName || "auto";
    try {
      const paperW = normalizePaperWidthMm(paperWidthMm);
      if (!selectedName || /pdf/i.test(selectedName)) return { ok: false, error: "Printer yang dipilih bukan printer thermal. Pilih printer thermal fisik atau gunakan printer sistem/PDF." };
      const printer = new ThermalPrinter({ type: PrinterTypes.EPSON, interface: selectedName === "auto" ? "printer:auto" : `printer:${selectedName}`, ...(nodePrinterDriver ? { driver: nodePrinterDriver } : {}), width: charsPerLineForWidth(paperW), removeSpecialCharacters: false, options: { timeout: 5000 } });
      if (!await printer.isPrinterConnected()) return { ok: false, error: `Printer tidak ditemukan 404: "${selectedName}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.` };
      applyBoldness(printer);
      buildEscPosOmsetReport(printer, summary, shiftLabel || "Semua Shift", printedDay || "", printedDate || "", cashier || "", charsPerLineForWidth(paperW));
      await printer.execute();
      console.log("[ESC/POS] Omset report print successful to:", selectedName);
      return { ok: true };
    } catch (err) {
      const message = err?.message || String(err);
      console.error("[ESC/POS] Omset report print failed for:", selectedName, message);
      const looksHardware = /not found|not connected|timeout|offline|printer|device/i.test(message);
      return { ok: false, error: looksHardware ? `Printer tidak ditemukan 404: "${selectedName}" tidak terhubung. Pastikan printer terhubung dan driver terinstall.` : message };
    }
  });
}

module.exports = { createPrintingService, createCashDrawerCommand, executeEscPosInChunks };
