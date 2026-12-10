import { useState, memo } from "react";
import { calcPrice } from "../utilities/calculations.js";
import { fmt } from "../utilities/receipt.js";
import { G, OR, W, BD, MT, row, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../constants/design.js";
import { Tag } from "../components/Tag.jsx";
import BillDetailModal from "../components/BillDetailModal.jsx";
import { priceOpenBillItem } from "../utilities/modifierPricing.js";

// ViewOpenBill — daftar tagihan terbuka. Gaya toolbar & kartu mengikuti
// halaman lain (ViewKelola / ViewRiwayat).
function ViewOpenBill({
  bills,
  loadBillToCart,
  setView,
  loadBillAndPay,
  setConfirmDel,
  settingsH,
  pricingConfig,
  customerEnabled = true,
}) {
  const openBills = bills.filter(b => b.status === "open");
  const [selectedBill, setSelectedBill] = useState(null);
  const [showDetail, setShowDetail] = useState(false);

  const formatDuration = (createdAt) => {
    const dur = Math.round((Date.now() - new Date(createdAt)) / 60000);
    return dur < 60 ? `${dur} mnt lalu` : `${Math.floor(dur / 60)} jam lalu`;
  };

  const formatItems = (items) => {
    if (!items?.length) return "—";
    return items.slice(0, 3).map(i => `${i.qty}x ${i.nama}`).join(", ") + (items.length > 3 ? ` +${items.length - 3} lagi` : "");
  };

  const handleOpenDetail = (bill) => {
    setSelectedBill(bill);
    setShowDetail(true);
  };

  const handleCloseDetail = () => {
    setShowDetail(false);
    setSelectedBill(null);
  };

  const handleAddOrder = (bill) => {
    loadBillToCart(bill);
    setView("menu");
  };

  const handlePay = (bill) => {
    loadBillAndPay(bill);
  };

  const handleDelete = (bill) => {
    setConfirmDel({ type: "bill", id: bill.id });
  };

  const handleDeleteAll = () => {
    setConfirmDel({ type: "allBills" });
  };

  return (
<<<<<<< HEAD
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", background: W }}>
      {/* Header */}
      <div className="page-toolbar" style={{
        padding: `${SPACING.md} ${SPACING.lg}`,
        background: W,
        borderBottom: `1px solid ${BD}`,
        flexShrink: 0,
        ...row,
        justifyContent: "space-between"
      }}>
=======
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Toolbar */}
      <div className="page-toolbar" style={{ padding: "9px 16px", background: W, borderBottom: `1px solid ${BD}`, flexShrink: 0, ...row }}>
>>>>>>> Multi-Branch-Store
        <div>
          <div style={{ fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 700, color: G }}>Tagihan Berjalan</div>
          <div style={{ fontSize: TYPOGRAPHY.label.fontSize, color: MT, marginTop: 2 }}>
            {openBills.length} tagihan belum dibayar
          </div>
        </div>
        {openBills.length > 0 && (
          <button
            onClick={handleDeleteAll}
<<<<<<< HEAD
            style={{
              padding: `${SPACING.xs} ${SPACING.md}`,
              background: COLOR_PALETTE.dangerLight,
              color: COLOR_PALETTE.danger,
              border: "none",
              borderRadius: RADIUS.sm,
              cursor: "pointer",
              fontFamily: "inherit",
              fontSize: TYPOGRAPHY.caption.fontSize,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 14
            }}
=======
            style={{ padding: "6px 12px", background: COLOR_PALETTE.dangerLight, color: COLOR_PALETTE.danger, border: "none", borderRadius: RADIUS.sm, cursor: "pointer", fontFamily: "inherit", fontSize: TYPOGRAPHY.caption.fontSize, fontWeight: 700 }}
>>>>>>> Multi-Branch-Store
          >
            Hapus Semua
          </button>
        )}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
        {openBills.length === 0 ? (
          <div style={{ textAlign: "center", color: MT, marginTop: 60, padding: 24 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>🧾</div>
            <div style={{ fontSize: TYPOGRAPHY.body.fontSize, fontWeight: 500, marginBottom: 4 }}>
              Tidak ada tagihan terbuka
            </div>
            <div style={{ fontSize: TYPOGRAPHY.caption.fontSize, color: MT }}>
              Tagihan baru akan muncul di sini saat pelanggan membuat pesanan
            </div>
          </div>
        ) : (
<<<<<<< HEAD
          <div style={{ display: "grid", gap: SPACING.md }}>
            {openBills.map((bill, index) => {
              const billItems = (bill.items || []).map(priceOpenBillItem);
              const sub = billItems.reduce((sum, item) => sum + (item.harga || 0) * (item.qty || 0), 0);
              const { pajak: p, service: s, total: tot } = calcPrice(sub, { ...pricingConfig, items: billItems, manualDiscount: { type: bill.manualDiscountType || pricingConfig.manualCartDiscount?.type, value: bill.manualDiscountValue } });
=======
          <div style={{ display: "grid", gap: 6 }}>
            {openBills.map((bill) => {
              const billItems = (bill.items || []).map(priceOpenBillItem);
              const sub = billItems.reduce((sum, item) => sum + (item.harga || 0) * (item.qty || 0), 0);
              const { total: tot } = calcPrice(sub, { ...pricingConfig, items: billItems, manualDiscount: { type: bill.manualDiscountType || pricingConfig.manualCartDiscount?.type, value: bill.manualDiscountValue } });
>>>>>>> Multi-Branch-Store
              const itemCount = bill.items?.reduce((sum, i) => sum + (i.qty || 0), 0) || 0;
              // Bill baru menyimpan tableNumber; bill lama hanya tableNum.
              const tableLabel = bill.tableNumber || bill.tableNum;
              const hasTable = !!String(tableLabel || "").trim();

              return (
                <div
                  key={bill.id}
                  style={{ background: W, border: `1px solid ${hasTable ? "#f0a040" : BD}`, borderRadius: 8, padding: "9px 12px", cursor: "pointer", position: "relative", overflow: "hidden", transition: "border 0.15s" }}
                  onClick={() => handleOpenDetail(bill)}
                  onDoubleClick={() => handlePay(bill)}
                  onMouseEnter={e => e.currentTarget.style.borderColor = "#a8d5b8"}
                  onMouseLeave={e => e.currentTarget.style.borderColor = hasTable ? "#f0a040" : BD}
                >
                  {/* Strip status kiri */}
                  <div style={{ position: "absolute", top: 0, left: 0, width: 4, height: "100%", background: hasTable ? OR : G }} />

<<<<<<< HEAD
                  {/* Main content */}
                  <div style={{ ...row, justifyContent: "space-between", alignItems: "flex-start", marginBottom: SPACING.sm }}>
                    <div style={{ display: "flex", alignItems: "center", gap: SPACING.sm, flex: 1, minWidth: 0 }}>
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
                          Meja {(bill.tableNumber || bill.tableNum).toString().trim()}
                        </span>
                      )}
                      {customerEnabled && bill.customerNama && (
                        <span style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: G,
                          background: "#f0fdf4",
                          padding: `${SPACING.xs} ${SPACING.sm}`,
                          borderRadius: RADIUS.md,
                          border: "1px solid #a8d5b8"
                        }}>
                         {String(bill.customerNama).trim()}
                        </span>
=======
                  <div style={{ ...row, marginBottom: 4, gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", flex: 1, minWidth: 0 }}>
                      <Tag label={`Bill #${bill.id}`} bg="#fff4e0" tc="#b87a00" />
                      {hasTable && <Tag label={`Meja ${String(tableLabel).trim()}`} bg="#e8f5ee" tc={G} />}
                      {customerEnabled && bill.customerNama && (
                        <Tag label={String(bill.customerNama).trim()} bg="#e8f5ee" tc={G} />
>>>>>>> Multi-Branch-Store
                      )}
                    </div>
                    <span style={{ fontSize: 10, color: MT, whiteSpace: "nowrap" }}>{formatDuration(bill.createdAt)}</span>
                  </div>

                  <div style={{ fontSize: 10, color: MT, marginBottom: 4, lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {formatItems(bill.items)} {itemCount > 0 && <span>({itemCount} item)</span>}
                  </div>

<<<<<<< HEAD
                  {/* Totals & Actions */}
                  <div style={{ ...row, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: SPACING.sm }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minWidth: 120 }}>
                      <span style={{ fontSize: TYPOGRAPHY.caption.fontSize, color: MT }}>Subtotal</span>
                      <span style={{ fontSize: 16, fontWeight: 700, color: G }}>
                        {fmt(sub)}
                      </span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1, minWidth: 120, textAlign: "right" }}>
                      <span style={{ fontSize: TYPOGRAPHY.caption.fontSize, color: MT }}>Total</span>
                      <span style={{ fontSize: 20, fontWeight: 800, color: OR }}>
                        {fmt(tot)}
                      </span>
                    </div>

                    {/* Quick actions on hover/focus */}
                    <div style={{
                      display: "flex",
                      gap: SPACING.xs,
                      opacity: 0,
                      transition: "opacity 0.15s ease",
                      flexShrink: 0
                    }}
                    // Note: We'll use CSS :hover on parent to show actions
                    >
=======
                  <div style={{ ...row, gap: 8, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", gap: 10, fontSize: 10, flexWrap: "wrap", flex: 1, minWidth: 120 }}>
                      <span>Sub: <b>{fmt(sub)}</b></span>
                      <span style={{ color: OR, fontWeight: 700 }}>Total: {fmt(tot)}</span>
                    </div>
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
>>>>>>> Multi-Branch-Store
                      <button
                        onClick={(e) => { e.stopPropagation(); handleAddOrder(bill); }}
                        title="Tambah Pesanan"
                        style={{ padding: "3px 8px", background: COLOR_PALETTE.primaryLight, color: G, border: "1px solid #a8d5b8", borderRadius: RADIUS.sm, cursor: "pointer", fontFamily: "inherit", fontSize: 10, fontWeight: 600, whiteSpace: "nowrap" }}
                      >
                        + Pesanan
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handlePay(bill); }}
                        title="Bayar"
                        style={{ padding: "3px 8px", background: OR, color: W, border: "none", borderRadius: RADIUS.sm, cursor: "pointer", fontFamily: "inherit", fontSize: 10, fontWeight: 700, whiteSpace: "nowrap" }}
                      >
                        Bayar
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDelete(bill); }}
                        title="Hapus"
                        style={{ padding: "3px 8px", background: COLOR_PALETTE.dangerLight, color: COLOR_PALETTE.danger, border: "none", borderRadius: RADIUS.sm, cursor: "pointer", fontFamily: "inherit", fontSize: 10, fontWeight: 600, whiteSpace: "nowrap" }}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bill Detail Modal */}
      {showDetail && selectedBill && (
        <BillDetailModal
          bill={selectedBill}
          receiptAdditionals={settingsH.settings.receiptAdditionals || []}
          pricingConfig={pricingConfig}
          customerEnabled={customerEnabled}
          onClose={handleCloseDetail}
          onAddOrder={() => handleAddOrder(selectedBill)}
          onPay={() => handlePay(selectedBill)}
          onDelete={() => handleDelete(selectedBill)}
        />
      )}
    </div>
  );
}

<<<<<<< HEAD
export default memo(ViewOpenBill);

=======
export default memo(ViewOpenBill);
>>>>>>> Multi-Branch-Store
