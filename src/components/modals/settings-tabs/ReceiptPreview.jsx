import { useMemo, useRef, useState } from "react";
import { BD, LT, MT, G, RADIUS, TYPOGRAPHY } from "../../../constants/design.js";
import { buildReceiptHTML } from "../../../utilities/receipt.js";
import { buildSampleTrx } from "../../../utilities/receiptSample.js";

const VIEW_WIDTH = 236; // lebar kartu dikurangi padding dan scrollbar

// ReceiptPreview — resi contoh dari fungsi cetak yang sama (buildReceiptHTML),
// memakai teks Header/Footer yang sedang diketik. Tidak mencetak apa pun.
export function ReceiptPreview({ settingsH, menu = [], cats = [] }) {
  const { settings, logo, receiptHeaderInput, receiptFooterInput } = settingsH;
  const [height, setHeight] = useState(400);
  const boxRef = useRef(null);
  const shownFooter = useRef(receiptFooterInput);
  const handleLoad = (event) => {
    setHeight(event.target.contentDocument?.querySelector(".receipt")?.getBoundingClientRect().bottom + 12 || 400);
    // Footer yang sedang diketik ada di ujung bawah resi: gulir ke sana.
    if (shownFooter.current === receiptFooterInput) return;
    shownFooter.current = receiptFooterInput;
    requestAnimationFrame(() => { if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight; });
  };
  const paperMm = Number(settings.receiptPaperWidthMm) || 80;
  const paperPx = Math.ceil((paperMm / 25.4) * 96);
  const scale = Math.min(1, VIEW_WIDTH / paperPx);
  const html = useMemo(() => buildReceiptHTML(
    buildSampleTrx(settings, menu), logo, settings.receiptAdditionals, settings.qrisImages, settings.warungName, cats,
    settings.warungAddress, settings.warungPhone, settings.paymentMethods, paperMm, settings.customerEnabled !== false,
    receiptHeaderInput, receiptFooterInput, { receiptStyle: settings.receiptStyle, categoryTags: settings.categoryTags },
  ), [settings, menu, cats, logo, paperMm, receiptHeaderInput, receiptFooterInput]);

  return (
    <div style={{ border: `1px solid ${BD}`, borderRadius: RADIUS.md, background: LT, padding: 10 }}>
      <div style={{ fontSize: TYPOGRAPHY.small.fontSize, fontWeight: 700, color: G, marginBottom: 8 }}>Pratinjau Struk</div>
      <div ref={boxRef} style={{ maxHeight: "min(400px, calc(100dvh - 260px))", overflowY: "auto", overflowX: "hidden", border: `1px solid ${BD}` }}>
        <div style={{ width: paperPx * scale, height: height * scale, margin: "0 auto", overflow: "hidden" }}>
        {/* allow-same-origin tanpa allow-scripts: hanya untuk mengukur tinggi isi */}
        <iframe title="Pratinjau Struk" sandbox="allow-same-origin" srcDoc={html} scrolling="no"
          onLoad={handleLoad}
          style={{ width: paperPx, height, border: 0, display: "block", transform: `scale(${scale})`, transformOrigin: "0 0" }} />
        </div>
      </div>
      <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: MT, marginTop: 8, lineHeight: 1.5 }}>
        Isi pesanan hanya contoh. Tekan Simpan agar Header dan Footer dipakai saat cetak. Printer thermal tidak mencetak logo, gambar QRIS, dan baris Diskon, Pajak, Service.
      </div>
    </div>
  );
}
