import { memo, useState, useCallback, useEffect } from "react";
import { csvByDay, trxRow, receiptExtraFields, trxHeaderWith } from "../utilities/csvbuild.js";
import { isFreeTrx } from "../utilities/calculations.js";
import { fmt } from "../utilities/receipt.js";
import { salesSummary } from "../utilities/utils.js";
import { formatItemNote } from "../../electron/modifier-format.js";
import { METODE_LABELS } from "../constants/payments.js";
import { G, OR, W, LT, BD, TX, MT, METODE_COLORS, inp, row } from "../constants/design.js";
import { Tag } from "../components/Tag.jsx";
import { compareShiftsActiveFirst, sortShiftsActiveFirst } from "../utilities/shiftState.js";
import DatePicker from "../components/controls/DatePicker.jsx";

// Human-readable labels for void reasons (kept in sync with useHistoryVoid.js).
const VOID_REASON_LABELS = {
  cancel: "Pembatalan pelanggan",
  refund: "Pengembalian",
  error: "Kesalahan input",
  promotion: "Promo gratis",
  other: "Lainnya",
};
const GROUP_PAGE = 30; // jumlah grup hari/shift per tampilan
const voidReasonLabel = (key) => (key ? VOID_REASON_LABELS[key] || key : "");

// ViewRiwayat — riwayat transaksi dengan filter tanggal, collapse-by-day,
// view per shift, pagination, dan CSV download.
function ViewRiwayat({
  fFrom, setFFrom, fTo, setFTo,           // historyH
  history, histByDay,                     // historyH (current page data)
  expandedDays, setExpandedDays,           // historyH
  doCSV, at,                               // historyH
  setConfirmDel,                           // App.jsx local
  canDelete = false,
  paxEnabled = false,
  canVoid = false,                         // App.jsx - admin-only void permission
  setReceipt,                              // App.jsx local
  onEditKode = null,                       // App.jsx - ubah Kode & Kategori (admin)
  onLihatBahan = null,                     // App.jsx - bahan baku terpakai (admin, fitur Resep & Bahan Baku)
  nonSalesEnabled = true,                  // settingsH - fitur Kode & Kategori
  // New: shift-based view
  viewMode, setViewMode,                   // historyH
  shiftIdFilter, setShiftIdFilter,         // historyH
  histByShift,                             // historyH
  shifts,                                  // authH
  paymentMethods = [],                     // settingsH - for custom payment method labels
  menuH = null,                            // menuH - for category labels
  // Pagination
  totalCount, isLoading, refresh, loadAllForExport, sortOrder, toggleSort,
  voidProps = {},                          // App.jsx - void transaction controls
  receiptAdditionals = [],                 // settingsH - kolom field resi di CSV
}) {
  const { isVoiding = false, voidTrx = null, openVoidModal = null } = voidProps;
  const [groupLimit, setGroupLimit] = useState(GROUP_PAGE);
  // Ganti filter/urutan/mode → mulai lagi dari 30 grup pertama.
  useEffect(() => { setGroupLimit(GROUP_PAGE); }, [fFrom, fTo, sortOrder, viewMode, shiftIdFilter]);
  const [expandedShifts, setExpandedShifts] = useState(null);

  // ── Build shift labels lookup from shifts array
  const shiftLabels = {};
  shifts.forEach(s => {
    shiftLabels[s.id] = `Shift ${s.shiftNum} — ${s.hari} ${s.tgl} ${s.bln} ${s.thn} · ${s.operator}`;
  });
  const shiftsById = new Map(shifts.map((shift) => [shift.id, shift]));

  // ── Get sorted shift keys
  const shiftKeys = Object.keys(histByShift).sort((a, b) => {
    // "Tanpa Shift" always last
    if (a === "Tanpa Shift") return 1;
    if (b === "Tanpa Shift") return -1;
    // Keep the active shift above closed shifts, then newest to oldest.
    const sa = shiftsById.get(a) || histByShift[a].shift;
    const sb = shiftsById.get(b) || histByShift[b].shift;
    return compareShiftsActiveFirst(sa, sb);
  });

  const dayEntries = Object.entries(histByDay);
  const displayedShiftKeys = shiftKeys.slice(0, groupLimit);
  const groupTotal = viewMode === "day" ? dayEntries.length : shiftKeys.length;
  const groupUnit = viewMode === "day" ? "hari" : "shift";

  // ── Check if a shift group is expanded
  const isShiftExpanded = (shiftKey, idx) => {
    if (expandedShifts && Object.prototype.hasOwnProperty.call(expandedShifts, shiftKey)) {
      return expandedShifts[shiftKey];
    }
    return idx === 0; // default: first one expanded
  };

  const toggleShift = (shiftKey) => {
    setExpandedShifts(prev => {
      const current = prev && Object.prototype.hasOwnProperty.call(prev, shiftKey)
        ? prev[shiftKey]
        : false; // default collapsed when user clicks first time
      return { ...(prev||{}), [shiftKey]: !current };
    });
  };

  // ── Helper to render a transaction row
  const renderTrx = (t) => {
    const isVoid = t.status === "voided" || t.voided === true;
    const isNonSales = t.type === "NON_SALES";
    const isFree = !isVoid && !isNonSales && isFreeTrx(t);
    const reasonLabel = voidReasonLabel(t.voidReason);
    const metodeLabel = t.metodeBayarLabel ?? paymentMethods.find(m => m.key === t.metodeBayar)?.label ?? METODE_LABELS[t.metodeBayar] ?? String(t.metodeBayar || "-").replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    return (
      <div key={t.id} onClick={() => setReceipt(t)}
        role="button" tabIndex={0} aria-label={`Lihat struk transaksi ${t.id}`}
        onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setReceipt(t); } }}
        className="history-transaction"
        style={{ background:isVoid ? "#fafafa" : W, border:`1px solid ${isVoid ? "#e0d0d0" : BD}`, borderRadius:8, padding:"9px 12px", marginBottom:5, cursor:"pointer", transition:"border 0.15s" }}
        onMouseEnter={e => e.currentTarget.style.borderColor=isVoid ? "#d8b8b8" : "#a8d5b8"}
        onMouseLeave={e => e.currentTarget.style.borderColor=isVoid ? "#e0d0d0" : BD}
      >
        <div style={{ ...row, marginBottom:5 }}>
          <div style={{ display:"flex", gap:5, flexWrap:"wrap", alignItems:"center" }}>
            <Tag label={`TRX #${t.id}`} bg={isVoid ? "#f0e8e8" : "#e8f5ee"} tc={isVoid ? "#a61b1b" : G}/>
            <Tag label={metodeLabel}
              bg={(METODE_COLORS[t.metodeBayar] || {bg:"#f0f0f0"}).bg}
              tc={(METODE_COLORS[t.metodeBayar] || {tc:MT}).tc}/>
            {isVoid && <Tag label={`VOID${reasonLabel ? ` · ${reasonLabel}` : ""}`} bg="#fdecec" tc="#a61b1b"/>}
            {isNonSales && <Tag label={`KODE · ${t.nonSales?.kode || "-"}`} bg="#fff7e6" tc="#805b00"/>}
            {isFree && <Tag label="GRATIS" bg="#eef2ff" tc="#3730a3"/>}
          </div>
          <div style={{ display:"flex", gap:7, alignItems:"center" }}>
            <span style={{ fontSize:12, color:MT }}>{t.jam}:{t.mnt}:{t.dtk}</span>
            {!isVoid && onLihatBahan && (
              <button title="Lihat bahan baku yang dipakai transaksi ini" aria-label={`Lihat bahan baku transaksi ${t.id}`}
                onClick={e => { e.stopPropagation(); onLihatBahan(t); }}
                style={{ background:"none", border:"none", cursor:"pointer", color:G, fontSize:12, fontWeight:700, padding:"0 6px", minHeight:32 }}>
                LBB
              </button>
            )}
            {!isVoid && onEditKode && (nonSalesEnabled || isNonSales) && (
              <button title="Ubah Kode & Kategori transaksi ini"
                onClick={e => { e.stopPropagation(); onEditKode(t); }}
                style={{ background:"none", border:"none", cursor:"pointer", color:G, fontSize:12, fontWeight:700, padding:"0 6px", minHeight:32 }}>
                Ubah Kode
              </button>
            )}
            {!isVoid && canVoid && voidTrx && (
              <button title="Void transaksi ini"
                onClick={e => { e.stopPropagation(); openVoidModal?.(t.id); }}
                style={{ background:"none", border:"none", cursor:"pointer", color:"#a61b1b", fontSize:12, fontWeight:700, padding:"0 6px", minHeight:32 }}>
                Void
              </button>
            )}
            {canDelete && <button aria-label={`Hapus transaksi ${t.id}`} title="Hapus transaksi" onClick={e => { e.stopPropagation(); setConfirmDel({type:"trx", id:t.id}); }}
              style={{ background:"none", border:"none", cursor:"pointer", color:MT, fontSize:16, width:32, height:32, marginLeft:8 }}>
              &times;
            </button>}
          </div>
        </div>
        <div style={{ fontSize:12, color:MT, marginBottom:4 }}>
          {t.items.length ? t.items.map(i => [`${i.qty}x ${i.nama}`, formatItemNote(i)].filter(Boolean).join(" ")).join(" · ") : <span style={{ fontStyle:"italic" }}>Rincian item tidak tersedia</span>}
        </div>
        <div style={{ display:"flex", gap:10, fontSize:12, flexWrap:"wrap" }}>
          <span>Sub: <b>{fmt(t.subtotal)}</b></span>
          <span style={{ color:isVoid ? MT : G, fontWeight:700, textDecoration:isVoid ? "line-through" : "none" }}>Total: {fmt(t.total)}</span>
          {t.metodeBayar === "cash" && !isVoid && <span style={{ color:G }}>Kembalian: {fmt(t.kembalian)}</span>}
        </div>
        {isVoid && (
          <div style={{ fontSize:12, color:"#a61b1b", marginTop:4, fontStyle:"italic" }}>
            Dibatalkan{t.voidedAt ? ` · ${new Date(t.voidedAt).toLocaleString("id-ID")}` : ""}{t.voidedBy ? ` oleh ${t.voidedBy}` : ""}{t.voidNote ? ` · "${t.voidNote}"` : ""}{t.void?.approvedBy ? ` · Disetujui ${t.void.approvedBy}` : ""}
          </div>
        )}
        {/* Show shift info if in day mode but trx has shift data */}
        {viewMode === "day" && t.shiftNum && (
          <div style={{ fontSize:12, color:MT, marginTop:4, fontStyle:"italic" }}>
            Shift {t.shiftNum}
          </div>
        )}
      </div>
    );
  };

  // ── Handle CSV export with all data (not just current page)
  const handleCSVExport = useCallback(async () => {
    const allTrx = await loadAllForExport();
    if (!allTrx.length) return;
    const extra = receiptExtraFields(receiptAdditionals);
    const saved = await doCSV("Transaksi", csvByDay(allTrx, trxHeaderWith(extra), (t, at) => trxRow(t, at, menuH?.cats || [], paymentMethods, null, extra), at(), extra));
    if (saved) {
      setFFrom("");
      setFTo("");
    }
  }, [loadAllForExport, doCSV, menuH, paymentMethods, receiptAdditionals]);

  return (
    <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" }}>
      {/* ── Filter bar ── */}
      <div className="page-toolbar history-toolbar" style={{ padding:"8px 16px", background:W, borderBottom:`1px solid ${BD}`, display:"flex", gap:8, alignItems:"center", flexWrap:"wrap", flexShrink:0 }}>
        <div style={{ fontWeight:700, fontSize:12, color:G }}>Riwayat Transaksi</div>

        {/* Toggle view mode */}
        <div style={{ display:"flex", gap:4, marginLeft:8 }}>
          <button onClick={() => { setViewMode("day"); setShiftIdFilter(null); }}
            style={{ padding:"4px 9px", border:`1px solid ${viewMode === "day" ? G : BD}`, borderRadius:8,
              background:viewMode === "day" ? "#e8f5ee" : W, color:viewMode === "day" ? G : TX,
              cursor:"pointer", fontFamily:"inherit", fontSize:12, fontWeight:600 }}>
            Hari
          </button>
          <button onClick={() => { setViewMode("shift"); setShiftIdFilter(null); }}
            style={{ padding:"4px 9px", border:`1px solid ${viewMode === "shift" ? G : BD}`, borderRadius:8,
              background:viewMode === "shift" ? "#e8f5ee" : W, color:viewMode === "shift" ? G : TX,
              cursor:"pointer", fontFamily:"inherit", fontSize:12, fontWeight:600 }}>
            Shift
          </button>
        </div>

        <div style={{ display:"flex", gap:6, alignItems:"center", marginLeft:"auto", flexWrap:"wrap" }}>
          <DatePicker id="history-from" name="historyFrom" value={fFrom} onChange={e => setFFrom(e.target.value)}
            style={{ ...inp, width:"auto", padding:"4px 7px", fontSize:12 }}/>
          <span style={{ fontSize:12, color:MT }}>s/d</span>
          <DatePicker id="history-to" name="historyTo" value={fTo} onChange={e => setFTo(e.target.value)}
            style={{ ...inp, width:"auto", padding:"4px 7px", fontSize:12 }}/>
          {(fFrom || fTo) &&
            <button onClick={() => { setFFrom(""); setFTo(""); }}
              style={{ fontSize:12, color:"#c62828", background:"none", border:"none", cursor:"pointer" }}>Reset</button>}
          
          {/* Sort toggle */}
          <button onClick={toggleSort}
            style={{ padding:"4px 9px", background:W, border:`1px solid ${BD}`, borderRadius:8,
              color:TX, cursor:"pointer", fontFamily:"inherit", fontSize:12, fontWeight:600 }}>
            {sortOrder === "desc" ? "⬇ Terbaru" : "⬆ Terlama"}
          </button>
          
          <button onClick={handleCSVExport}
            disabled={!totalCount}
            style={{ padding:"4px 9px", background:totalCount ? "#e8f5ee" : LT,
              color:totalCount ? G : MT, border:`1px solid ${totalCount ? "#b8ddc8" : BD}`,
              borderRadius:8, cursor:totalCount ? "pointer" : "not-allowed",
              fontFamily:"inherit", fontSize:12, fontWeight:600 }}>Unduh CSV</button>
          {canDelete && <button onClick={() => totalCount && setConfirmDel({type:"all"})}
            disabled={!totalCount}
            style={{ marginLeft:24, padding:"4px 9px", background:totalCount ? "#fef0f0" : LT,
              color:totalCount ? "#c62828" : MT, border:`1px solid ${totalCount ? "#f5a8a8" : BD}`,
              borderRadius:8, cursor:totalCount ? "pointer" : "not-allowed",
              fontFamily:"inherit", fontSize:12, fontWeight:600 }}>Hapus Semua</button>}
        </div>
        <div className="history-summary" style={{ width:"100%", fontSize:12, color:MT }}>
          {totalCount} transaksi total · Menampilkan {Math.min(groupLimit, groupTotal)} dari {groupTotal} {groupUnit} · Total: <b style={{ color:G }}>{fmt(salesSummary(history).total)}</b>
          {paxEnabled && ` · ${salesSummary(history).pax} pax`}
        </div>
      </div>

      {/* ── Shift selector (when viewMode === "shift") ── */}
      {viewMode === "shift" && (
        <div style={{ padding:"7px 16px", background:LT, borderBottom:`1px solid ${BD}`, display:"flex", gap:6, flexWrap:"wrap", alignItems:"center" }}>
          <span style={{ fontSize:12, color:MT, fontWeight:600 }}>Filter Shift:</span>
          <button onClick={() => setShiftIdFilter(null)}
            style={{ padding:"3px 8px", border:`1px solid ${!shiftIdFilter ? G : BD}`, borderRadius:8,
              background:!shiftIdFilter ? "#e8f5ee" : W, color:!shiftIdFilter ? G : TX,
              cursor:"pointer", fontFamily:"inherit", fontSize:12, fontWeight:600 }}>
            Semua
          </button>
          {sortShiftsActiveFirst(shifts).map(s => (
            <button key={s.id} onClick={() => setShiftIdFilter(s.id)}
              style={{ padding:"3px 8px", border:`1px solid ${shiftIdFilter === s.id ? G : BD}`, borderRadius:8,
                background:shiftIdFilter === s.id ? "#e8f5ee" : W, color:shiftIdFilter === s.id ? G : TX,
                cursor:"pointer", fontFamily:"inherit", fontSize:12, fontWeight:600 }}>
              Shift {s.shiftNum} {s.startJam} {s.status === "open" && <span>(Aktif)</span>}
            </button>
          ))}
        </div>
      )}

      {/* ── Transaction list ── */}
      <div style={{ flex:1, overflowY:"auto", padding:"10px 16px" }}>
        {viewMode === "day" && (
          // ── VIEW BY DAY ──
          !Object.keys(histByDay).length && !isLoading
            ? <div style={{ textAlign:"center", color:MT, marginTop:70, fontSize:13 }}>Tidak ada transaksi</div>
            : dayEntries.slice(0, groupLimit).map(([dayLabel, dayTrx], dayIdx) => {
                const { total: dayTotal, pax: dayPax } = salesSummary(dayTrx);
                const isExpanded = expandedDays && Object.prototype.hasOwnProperty.call(expandedDays, dayLabel)
                  ? expandedDays[dayLabel]
                  : dayIdx === 0;
                const toggleDay = () => setExpandedDays(prev => ({ ...(prev||{}), [dayLabel]: !isExpanded }));
                return (
                  <div key={dayLabel} style={{ marginBottom:16 }}>
                    <div onClick={toggleDay} role="button" tabIndex={0} aria-expanded={isExpanded} onKeyDown={e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggleDay())}
                      style={{ ...row, padding:"5px 10px", background:G, borderRadius:8, marginBottom:6, cursor:"pointer" }}>
                      <span style={{ color:W, fontWeight:700, fontSize:12 }}>
                        {isExpanded ? "▾" : "▸"} {dayLabel}
                      </span>
                      <span style={{ color:"rgba(255,255,255,0.8)", fontSize:12 }}>
                        {dayTrx.length} trx · {paxEnabled && `${dayPax} pax · `}<b style={{ color:"#a8ffcc" }}>{fmt(dayTotal)}</b>
                      </span>
                    </div>
                    {isExpanded && dayTrx.map(renderTrx)}
                  </div>
                );
              })
        )}

        {viewMode === "shift" && (
          // ── VIEW BY SHIFT ──
          !shiftKeys.length && !isLoading
            ? <div style={{ textAlign:"center", color:MT, marginTop:70, fontSize:13 }}>Tidak ada transaksi</div>
            : displayedShiftKeys.map((shiftKey, idx) => {
                const group = histByShift[shiftKey];
                const isUncategorized = shiftKey === "Tanpa Shift";
                const shift = shiftsById.get(shiftKey) || group.shift;
                const { total: shiftTotal, pax: shiftPax } = salesSummary(group.trxs);
                const label = isUncategorized
                  ? "Tanpa Shift"
                  : shiftLabels[shiftKey] || `Shift ${shift?.shiftNum || "?"}`;
                const exp = isShiftExpanded(shiftKey, idx);
                return (
                  <div key={shiftKey} style={{ marginBottom:16 }}>
                    <div onClick={() => toggleShift(shiftKey)} role="button" tabIndex={0} aria-expanded={exp} onKeyDown={e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggleShift(shiftKey))}
                      style={{ ...row, padding:"5px 10px", background:isUncategorized ? "#5f5f5a" : "#2a5a8a", borderRadius:8, marginBottom:6, cursor:"pointer" }}>
                      <span style={{ color:W, fontWeight:700, fontSize:12 }}>
                        {exp ? "▾" : "▸"} {label} {shift?.status === "open" && <span>(Aktif)</span>}
                      </span>
                      <span style={{ color:"rgba(255,255,255,0.8)", fontSize:12 }}>
                        {group.trxs.length} trx · {paxEnabled && `${shiftPax} pax · `}<b style={{ color:"#a8ffcc" }}>{fmt(shiftTotal)}</b>
                      </span>
                    </div>
                    {exp && group.trxs.map(renderTrx)}
                  </div>
                );
              })
        )}

        {/* Loading indicator */}
        {isLoading && (
          <div style={{ textAlign:"center", padding:"20px", color:MT }}>
            <div style={{ display:"inline-block", width:20, height:20, border:"2px solid", borderColor:`${G} transparent`, borderRadius:"50%", animation:"spin 1s linear infinite" }} />
            <style>{"@keyframes spin{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}"}</style>
            <span style={{ display:"block", marginTop:8, fontSize:12 }}>Memuat...</span>
          </div>
        )}

        {/* Tombol muncul di akhir daftar; user harus scroll ke bawah untuk melihatnya */}
        {groupTotal > groupLimit && (
          <div style={{ textAlign:"center", marginTop:4, marginBottom:8 }}>
            <button onClick={() => setGroupLimit(n => n + GROUP_PAGE)}
              style={{ padding:"6px 16px", background:W, border:`1px solid ${BD}`, borderRadius:8,
                color:G, cursor:"pointer", fontFamily:"inherit", fontSize:12, fontWeight:600 }}>
              &#9660; Tampilkan lebih ({groupTotal - groupLimit} {groupUnit} lainnya)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(ViewRiwayat);
