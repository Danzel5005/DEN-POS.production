import { useEffect, useRef } from "react";
import { calcPrice, isFreeTrx } from "../utilities/calculations.js";
import { fmt } from "../utilities/receipt.js";
import { G, OR, W, BD, TX, MT, LT, row, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../constants/design.js";
import { Tag } from "./Tag.jsx";
import { priceOpenBillItem } from "../utilities/modifierPricing.js";

// BillDetailModal — detail tagihan dengan aksi lengkap.
// Tampilan mengikuti PayModal (dialog tengah): header / body scroll / footer.
export default function BillDetailModal({
  bill,
  receiptAdditionals = [],
  pricingConfig = {},
  customerEnabled = true,
  onClose,
  onAddOrder,
  onPay,
  onDelete,
}) {
  const overlayRef = useRef(null);
  const contentRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (overlayRef.current && !contentRef.current?.contains(e.target)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [onClose]);

  const billItems = (bill.items || []).map(priceOpenBillItem);
  const sub = billItems.reduce((sum, item) => sum + (item.harga || 0) * (item.qty || 0), 0);
  // Must mirror ViewOpenBill: pass bill.items + pricingConfig, otherwise the
  // modal would show different discount/tax/service/total than the bill card.
  const { pajak: p, service: s, discount: disc, total: tot } = calcPrice(sub, { ...pricingConfig, items: billItems, manualDiscount: { type: bill.manualDiscountType || pricingConfig.manualCartDiscount?.type, value: bill.manualDiscountValue } });
<<<<<<< HEAD
=======
  // Bill belum punya field isFree; statusnya diturunkan dari angka yang sama
  // dengan yang dipakai proses pembayaran.
  const isFree = isFreeTrx({ subtotal: sub, discount: disc, total: tot });
>>>>>>> Multi-Branch-Store
  const itemCount = bill.items?.reduce((sum, i) => sum + (i.qty || 0), 0) || 0;
  const created = new Date(bill.createdAt);
  const timeStr = created.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  const dateStr = created.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });

  const formatReceiptAdditionals = () => {
    if (!bill || !receiptAdditionals?.length) return [];
    return receiptAdditionals
      .filter(f => f.category === "receipt" && f.visible !== false)
      .map(field => {
        const val = bill[field.key];
        // Keep the row even when empty so the cashier can SEE that the field
        // exists (and was not filled) — hiding it made the modal look like
        // the receipt additionals were lost.
        const isEmpty = val === undefined || val === null || val === "";
        return { label: field.label, value: isEmpty ? "—" : val, isEmpty };
      })
      .filter(Boolean);
  };

  const receiptFields = formatReceiptAdditionals();

  // Customer/member snapshot denormalized on the bill (see useCart.saveOpenBill).
  const customerNama = (bill?.customerNama || "").trim();
  const customerTelepon = (bill?.customerTelepon || "").trim();
  const tableLabel = bill.tableNumber || bill.tableNum;

  return (
    <div
      ref={overlayRef}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 400 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-detail-title"
    >
      <div
        ref={contentRef}
        style={{ background: W, borderRadius: RADIUS.lg, width: 400, maxWidth: "95vw", maxHeight: "80vh", boxShadow: "0 20px 60px rgba(0,0,0,0.3)", display: "flex", flexDirection: "column", padding: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
<<<<<<< HEAD
        <div style={{
          padding: `0 ${SPACING.lg} ${SPACING.md}`,
          borderBottom: `1px solid ${BD}`,
          ...row,
          justifyContent: "space-between",
          alignItems: "flex-start"
        }}>
          <div style={{ flex: 1 }}>
            <div style={{ ...row, alignItems: "center", gap: SPACING.sm, marginBottom: SPACING.xs }}>
              <Tag label="BELUM DIBAYAR" bg="#fff4e0" tc="#b87a00" size="sm" />
              {(bill.tableNumber || bill.tableNum) && (
                <span style={{
                  fontSize: TYPOGRAPHY.body.fontSize,
                  fontWeight: 700,
                  color: G,
                  background: "#f0fdf4",
                  padding: `${SPACING.xs} ${SPACING.sm}`,
                  borderRadius: RADIUS.md,
                  border: "1px solid #a8d5b8"
                }}>
                  Meja {bill.tableNumber || bill.tableNum}
                </span>
              )}
            </div>
            <div style={{ fontSize: TYPOGRAPHY.caption.fontSize, color: MT }}>
              {dateStr} • {timeStr}
              {Number(bill.pax) > 0 && <> • 👥 {bill.pax} Pax</>}
              {customerEnabled && customerNama && <> • 👤 {customerNama}</>}
=======
        <div style={{ padding: "20px", flex: "0 0 auto" }}>
          <div style={{ ...row, alignItems: "flex-start", gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div id="bill-detail-title" style={{ fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700, color: G }}>
                Detail Tagihan
              </div>
              <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: MT, marginTop: 2 }}>
                Bill #{bill.id} · {dateStr} • {timeStr} · {itemCount} item
                {Number(bill.pax) > 0 && <> · 👥 {bill.pax} Pax</>}
                {customerEnabled && customerNama && <> · 👤 {customerNama}</>}
              </div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center", marginTop: 6 }}>
                <Tag label="BELUM DIBAYAR" bg="#fff4e0" tc="#b87a00" />
                {isFree && <Tag label="GRATIS" bg="#eef2ff" tc="#3730a3" />}
                {tableLabel && <Tag label={`Meja ${tableLabel}`} bg="#e8f5ee" tc={G} />}
              </div>
>>>>>>> Multi-Branch-Store
            </div>
            <button
              onClick={onClose}
              aria-label="Tutup"
              style={{ padding: 4, background: "transparent", border: "none", borderRadius: RADIUS.md, cursor: "pointer", color: MT, fontSize: 20, lineHeight: 1, width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body (scrollable) */}
        <div style={{ padding: "0 20px 20px 20px", overflowY: "auto", flex: "1 1 auto" }}>
          {(customerEnabled || receiptFields.length > 0) && (
            <div style={{ background: COLOR_PALETTE.infoLight, borderRadius: RADIUS.md, padding: "8px 11px", marginBottom: 11, fontSize: TYPOGRAPHY.label.fontSize, color: TX }}>
              {customerEnabled && (
                <div>Nama Pelanggan: <b>{customerNama || "-"}</b>{customerTelepon ? ` · ${customerTelepon}` : ""}</div>
              )}
              {/* Field resi kosong tetap tampil "—" supaya kasir tahu field itu ada. */}
              {receiptFields.map((field, idx) => (
                <div key={idx}>{field.label}: <b>{field.value}</b></div>
              ))}
            </div>
          )}

<<<<<<< HEAD
          <div style={{ display: "grid", gap: SPACING.sm }}>
            {billItems.map((item, idx) => (
              <div
                key={item.id || idx}
                style={{
                  background: LT,
                  borderRadius: RADIUS.md,
                  padding: SPACING.sm,
                  ...row,
                  justifyContent: "space-between",
                  alignItems: "center"
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: TYPOGRAPHY.small.fontSize,
                    fontWeight: 600,
                    color: G,
                    marginBottom: 2
                  }}>
                    {item.nama}
=======
          {/* Ringkasan order */}
          <div style={{ background: LT, borderRadius: RADIUS.md, padding: "9px 11px", marginBottom: 11 }}>
            {billItems.map((item, idx) => (
              <div key={item.id || idx} style={{ marginBottom: 2 }}>
                <div style={{ ...row, fontSize: TYPOGRAPHY.label.fontSize }}>
                  <span>{item.qty}x {item.nama}</span>
                  <span>{fmt(item.harga * item.qty)}</span>
                </div>
                {item.catatan && (
                  <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: MT, fontStyle: "italic" }}>
                    {item.catatan}
>>>>>>> Multi-Branch-Store
                  </div>
                )}
              </div>
            ))}
            <div style={{ borderTop: `1px solid ${BD}`, marginTop: 7, paddingTop: 7 }}>
              <div style={{ ...row, fontSize: TYPOGRAPHY.label.fontSize, color: MT }}><span>Subtotal</span><span>{fmt(sub)}</span></div>
              {disc > 0 && <div style={{ ...row, fontSize: TYPOGRAPHY.label.fontSize, color: G }}><span>Diskon</span><span>-{fmt(disc)}</span></div>}
              {p > 0 && <div style={{ ...row, fontSize: TYPOGRAPHY.label.fontSize, color: MT }}><span>Pajak</span><span>{fmt(p)}</span></div>}
              {s > 0 && <div style={{ ...row, fontSize: TYPOGRAPHY.label.fontSize, color: MT }}><span>Service</span><span>{fmt(s)}</span></div>}
              <div style={{ ...row, fontSize: 15, fontWeight: 700, marginTop: 5 }}>
                <span>Total</span><span style={{ color: OR }}>{fmt(tot)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding: "14px 20px", borderTop: `1px solid ${BD}`, flex: "0 0 auto" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button
              onClick={() => { onAddOrder(); onClose(); }}
              style={{ padding: 10, border: `1px solid ${BD}`, borderRadius: RADIUS.md, background: W, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 600 }}
            >
              + Tambah Pesanan
            </button>
            <button
              onClick={() => { onPay(); onClose(); }}
              style={{ padding: 10, border: "none", borderRadius: RADIUS.md, background: OR, color: W, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 700 }}
            >
              Bayar {fmt(tot)}
            </button>
          </div>
          <button
            onClick={() => { onDelete(); onClose(); }}
            style={{ width: "100%", marginTop: 8, padding: "7px 10px", background: COLOR_PALETTE.dangerLight, color: COLOR_PALETTE.danger, border: "none", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.label.fontSize, fontWeight: 600 }}
          >
            Hapus Tagihan
          </button>
        </div>
      </div>
    </div>
  );
}