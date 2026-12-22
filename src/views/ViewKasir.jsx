import { memo, useMemo, useState } from "react";
import { fmt } from "../utilities/receipt.js";
import { G, OR, W, LT, BD, TX, MT, inp, row } from "../constants/design.js";
import StockBadge from "../components/StockBadge.jsx";
import AdditionalsModal from "../components/modals/AdditionalsModal.jsx";
import CatatanModal from "../components/modals/CatatanModal.jsx";
import { unitOptions, stepQtyForUnit } from "../utilities/units.js";
import { resolveCategoryTag, visibleModifierGroups } from "../utilities/categoryTags.js";
import { formatSnapshotLine, formatItemNote } from "../../electron/modifier-format.js";
import { api } from "../utilities/utils.js";
import { NON_SALES_CODES, EMPTY_NON_SALES } from "../constants/nonSales.js";

// ViewKasir — sidebar kategori, search, grid menu, FAB, dan cart drawer.
// Props per-field (bukan {menuH, cartH} utuh) supaya React.memo efektif.
function ViewKasir({
  // dari menuH
  allCats, kategori, setKategori, search, setSearch, displayMenu, cats,
  // dari cartH
  cart, drawerOpen, setDrawerOpen,
  receiptAdditionalValues, receiptAdditionals, updateReceiptAdditionalValue,
  pax, setPax, tableNumber, setTableNumber, paxEnabled = false, tableEnabled = false,
  nonSalesEnabled = false, nonSalesMode = EMPTY_NON_SALES, setNonSalesMode = () => {},
  manualDiscountConfig = {}, manualDiscountValue = "", setManualDiscountValue = () => {}, manualDiscountJenis = "LAINNYA", setManualDiscountJenis = () => {}, checkRequiredManualDiscount = () => true,
  customerPicker = null,
  customerEnabled = true,
  loyaltyTier = null,
  items, subtotal, service, pajak, discount, total, activeBill,
  addToCart, decCart, delCart, clearCart, setUnit,
  // App.jsx wrapper functions (sudah di-useCallback di App.jsx)
  saveOpenBill, printPreview, printingPreview, setPayModal,
  // validation
  checkRequiredAdditionals,
  stockErrors = [],
  // stok otomatis menu ber-resep + form catatan item
  stokResep = {}, bahanUntukItem = () => [], blokirBahanHabis = false,
  catatanModal = null, openCatatan = () => {}, closeCatatan = () => {}, simpanCatatan = () => {},
  // ref
  searchRef,
  categoryTags = null,
  cashDrawer = null,
  printerName = "",
  currentUser = null,
  canManualOpenCashDrawer = false,
  toast_,
}) {
  const [additionalsModal, setAdditionalsModal] = useState({ open: false, item: null });
  const [openingCashDrawer, setOpeningCashDrawer] = useState(false);

  // Item punya popup modifier hanya kalau tag kategorinya punya grup terlihat.
  // Di-memo per daftar kategori/config supaya tidak dihitung tiap render grid.
  const catsByKey = useMemo(() => {
    const map = new Map();
    (cats || []).forEach((c) => map.set(String(c.key), c));
    return map;
  }, [cats]);
  const hasModifierGroups = (item) => {
    const tag = resolveCategoryTag(catsByKey.get(String(item?.kategori)), categoryTags);
    return visibleModifierGroups(categoryTags, tag.key).length > 0;
  };
  const isDrinkItem = hasModifierGroups;

  // Handle item click - tampilkan popup modifier kalau tag punya grup,
  // selain itu langsung masuk keranjang.
  const handleItemClick = (item) => {
    if (hasModifierGroups(item)) {
      setAdditionalsModal({ open: true, item });
    } else {
      addToCart(item);
    }
  };

  // Handle additionals confirm — selection (bukan additionals lama) yang
  // dibekukan jadi snapshot oleh useCart.
  const handleAdditionalsConfirm = (selection) => {
    if (additionalsModal.item) {
      addToCart(additionalsModal.item, null, selection);
    }
  };

  // Tombol "+" memakai ulang snapshot yang sudah ada, jadi cartKey-nya sama.
  const handleRepeat = (item) => {
    const line = cart[item.cartKey] || item;
    addToCart(line, line.additionals || null);
  };

  // Teks modifier baris keranjang: snapshot kalau ada, fallback legacy.
  const formatAdditionals = (item) => {
    if (!item) return "";
    if (item.modifierSnapshot) return formatSnapshotLine(item.modifierSnapshot);
    const additionals = item.additionals;
    if (!additionals) return "";
    const parts = [];
    if (additionals.cupsize) parts.push(additionals.cupsize);
    if (additionals.sugar) parts.push(additionals.sugar);
    if (additionals.temperature) {
      if (additionals.temperature === "ice" && additionals.ice_level) {
        parts.push(`${additionals.temperature} (${additionals.ice_level})`);
      } else {
        parts.push(additionals.temperature);
      }
    }
    return parts.join(" • ");
  };

  const canOpenDrawer = canManualOpenCashDrawer && cashDrawer?.enabled === true && cashDrawer?.portConfirmed === true;
  const openCashDrawerManually = async () => {
    if (!canOpenDrawer || openingCashDrawer) return;
    setOpeningCashDrawer(true);
    let result;
    try {
      try {
        result = await api.openCashDrawer({ printerName: printerName || "", pin: cashDrawer.pin, command: cashDrawer.command });
      } catch (error) {
        result = { ok: false, error: error?.message || "Gagal mengirim perintah buka laci" };
      }
      let logResult;
      try {
        logResult = await api.appendActivityLog({
          actor: currentUser?.username || currentUser?.name || "Kasir",
          action: "cash_drawer_manual_open",
          detail: {
            printerName: printerName || "",
            pin: cashDrawer.pin,
            command: cashDrawer.command,
            success: result?.ok === true,
            error: result?.ok ? null : result?.error || "Gagal mengirim perintah buka laci",
          },
        });
      } catch {
        logResult = { ok: false };
      }
      const message = result?.ok
        ? "Perintah buka laci terkirim."
        : result?.error || "Gagal mengirim perintah buka laci";
      toast_?.(logResult?.ok ? message : `${message} Log aktivitas gagal dicatat.`, result?.ok ? "ok" : "err");
    } finally {
      setOpeningCashDrawer(false);
    }
  };

  return (
    <>
      <style>{"@keyframes preview-shimmer{from{transform:translateX(-100%)}to{transform:translateX(100%)}}"}</style>
      {/* Sidebar kategori */}
      <aside className="kasir-categories" style={{width:146,background:G,display:"flex",flexDirection:"column",flexShrink:0,overflowY:"auto"}}>
        {allCats.map(k=>(
          <button key={k.key} onClick={()=>setKategori(k.key)} style={{display:"flex",alignItems:"center",padding:"10px 13px",border:"none",cursor:"pointer",fontFamily:"inherit",fontSize:11,fontWeight:600,textAlign:"left",background:kategori===k.key?"rgba(255,255,255,0.18)":"transparent",color:W,borderLeft:kategori===k.key?"3px solid #fff":"3px solid transparent",transition:"all 0.15s"}}>
            {k.label}
          </button>
        ))}
      </aside>

      <main style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden"}}>
        {/* Search */}
        <div style={{padding:"8px 12px",background:W,borderBottom:`1px solid ${BD}`,flexShrink:0}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <div style={{display:"flex",alignItems:"center",gap:8,background:LT,border:`1px solid ${BD}`,borderRadius:7,padding:"6px 10px",flex:1,minWidth:0}}>
              <span style={{color:MT,fontSize:13}}>&#128269;</span>
              <input id="kasir-search" name="kasirSearch" ref={searchRef} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari menu / Menu ID... (tekan / untuk fokus)" style={{border:"none",background:"transparent",outline:"none",fontSize:12,fontFamily:"inherit",width:"100%"}}/>
              {search&&<button onClick={()=>setSearch("")} style={{border:"none",background:"none",cursor:"pointer",color:MT,fontSize:12}}>&#10005;</button>}
            </div>
            {canOpenDrawer && <button type="button" disabled={openingCashDrawer} onClick={openCashDrawerManually} style={{flexShrink:0,padding:"8px 10px",border:0,borderRadius:6,background:openingCashDrawer?BD:G,color:W,cursor:openingCashDrawer?"wait":"pointer",fontFamily:"inherit",fontSize:11,fontWeight:700}}>{openingCashDrawer?"Mengirim…":"Buka Laci"}</button>}
          </div>
        </div>

        {/* Grid menu */}
        <div style={{flex:1,overflowY:"auto",padding:"10px 12px"}}>
          {displayMenu.length===0?<div style={{textAlign:"center",color:MT,marginTop:60,fontSize:13}}>Tidak ada menu ditemukan</div>
          :<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(175px,1fr))",gap:10}}>
            {displayMenu.map(item=>{
              const itemCartEntries = Object.entries(cart).filter(([key]) => key.startsWith(`${item.id}_`) || key === item.id);
              const qty = itemCartEntries.reduce((sum, [, val]) => sum + (val?.qty || 0), 0);
              const auto = stokResep[String(item.id)];
              // Mode Peringatan: bahan habis tetap bisa ditekan (form muncul).
              const habis = auto ? blokirBahanHabis && auto.stok === 0 : item.stok === 0;
              return(
                <div key={item.id} onClick={()=>!habis&&handleItemClick(item)} style={{background:W,border:`1px solid ${qty>0?"#a8d5b8":BD}`,borderRadius:9,overflow:"hidden",boxShadow:qty>0?"0 0 0 2px #a8d5b8":"0 1px 3px rgba(0,0,0,0.05)",cursor:habis?"not-allowed":"pointer",opacity:habis?0.55:1,transition:"all 0.12s"}}>
                  <div style={{padding:"7px 9px 9px"}}>
                    <div style={{...row,gap:4,marginBottom:2}}><span style={{fontSize:11,fontWeight:700,lineHeight:1.3}}>{item.nama}</span><StockBadge stok={auto ? auto.stok : item.stok}/></div>
                    {auto?.kurang.length>0&&<div style={{fontSize:9,fontWeight:600,color:"#c0392b",marginBottom:4}}>Bahan habis: {auto.kurang.join(", ")}</div>}
                    {item.desc&&<div style={{fontSize:9,color:MT,marginBottom:4}}>{item.desc}</div>}
                    <div style={{...row,marginTop:4}}>
                      <span style={{fontSize:12,fontWeight:700}}>{fmt(item.harga)}</span>
                      <div onClick={e=>{e.stopPropagation();if(!habis)handleItemClick(item);}} style={{width:24,height:24,background:habis?"#ccc":G,borderRadius:5,display:"flex",alignItems:"center",justifyContent:"center",color:W,fontSize:15,fontWeight:700,cursor:habis?"not-allowed":"pointer"}}>{qty>0?qty:"+"}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>}
        </div>
      </main>

      {/* FAB */}
      <button onClick={()=>setDrawerOpen(o=>!o)} title="Hotkey: P" style={{position:"absolute",bottom:20,right:20,zIndex:100,width:52,height:52,borderRadius:"50%",background:drawerOpen?"#333":OR,color:W,border:"none",cursor:"pointer",fontSize:20,boxShadow:"0 4px 14px rgba(0,0,0,0.25)",display:"flex",alignItems:"center",justifyContent:"center",transition:"all 0.2s"}}>
        {drawerOpen?"✕":"🛒"}
        {!drawerOpen&&items.length>0&&<span style={{position:"absolute",top:3,right:3,background:"#e84040",color:W,borderRadius:"50%",width:17,height:17,fontSize:9,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center"}}>{items.length}</span>}
      </button>

      {drawerOpen&&<div onClick={()=>setDrawerOpen(false)} style={{position:"absolute",inset:0,zIndex:90,background:"rgba(0,0,0,0.3)"}}/>}

      {/* ─ Cart Drawer ─ */}
      <div className="cart-drawer" style={{position:"absolute",top:0,right:0,bottom:0,zIndex:95,width:340,background:W,borderLeft:`1px solid ${BD}`,display:"flex",flexDirection:"column",transform:drawerOpen?"translateX(0)":"translateX(100%)",transition:"transform 0.3s cubic-bezier(.4,0,.2,1)",boxShadow:drawerOpen?"-5px 0 20px rgba(0,0,0,0.1)":"none"}}>
        <div style={{background:G,padding:"10px 13px",...row}}>
          <div>
            <span style={{color:W,fontWeight:700,fontSize:13}}>Pesanan</span>
            {activeBill&&<span style={{marginLeft:8,fontSize:10,color:"rgba(255,255,255,0.7)"}}>Open Bill #
              {activeBill.id}</span>}
          </div>
          <div style={{display:"flex",gap:6}}>
            {items.length>0&&<button onClick={clearCart} style={{background:"rgba(255,255,255,0.15)",border:"1px solid rgba(255,255,255,0.3)",color:W,borderRadius:4,padding:"2px 7px",cursor:"pointer",fontFamily:"inherit",fontSize:10}}>Reset</button>}
            <button onClick={()=>setDrawerOpen(false)} style={{background:"rgba(255,255,255,0.15)",border:"1px solid rgba(255,255,255,0.3)",color:W,borderRadius:4,width:22,height:22,cursor:"pointer",fontSize:12,display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
          </div>
        </div>

        {printingPreview && (
          <div style={{padding:"8px 12px",borderBottom:`1px solid ${BD}`,background:"#f7fbf8"}}>
            <div style={{fontSize:10,color:G,fontWeight:700,marginBottom:6}}>Mempersiapkan Print Preview…</div>
            <div style={{height:7,borderRadius:999,background:"#e7efe8",overflow:"hidden",position:"relative"}}>
              <div style={{position:"absolute",inset:0,background:"linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.75) 50%, transparent 100%)",animation:"preview-shimmer 1.1s linear infinite"}} />
            </div>
          </div>
        )}

        {/* Order details stay in the cart drawer so they are saved with open bills. */}
        {drawerOpen && <div className="cart-details" style={{padding:"8px 12px",borderBottom:`1px solid ${BD}`,background:"#f9faf9"}}>
          {customerEnabled && customerPicker}
          {(paxEnabled || tableEnabled) && <div style={{display:"grid",gridTemplateColumns:paxEnabled&&tableEnabled?"1fr 1fr":"1fr",gap:7,marginBottom:7}}>
            {tableEnabled && <label style={{fontSize:10,color:MT,fontWeight:600}}>Table<input aria-label="Table" type="text" value={tableNumber} onChange={e=>setTableNumber(e.target.value)} placeholder="Nomor meja" style={{...inp,fontSize:12,marginTop:3}} /></label>}
            {paxEnabled && <label style={{fontSize:10,color:MT,fontWeight:600}}>Pax<input aria-label="Pax" type="number" min="1" step="1" value={pax} onChange={e=>setPax(e.target.value)} placeholder="Jumlah orang" style={{...inp,fontSize:12,marginTop:3}} /></label>}
          </div>}
          {receiptAdditionals && receiptAdditionals
            .filter(f => f.category === "receipt" && f.visible !== false)
            .map((field) => (
              <div key={field.key} style={{ marginBottom: 7 }}>
                <div style={{fontSize:10,color:MT,fontWeight:600,marginBottom:3}}>
                  {field.label} {field.required && <span style={{color:"#e84040"}}>*</span>}
                </div>
                {field.type === "number" ? (
                  <input type="number" id={`receipt-add-${field.key}`} name={`receiptAdditional_${field.key}`} min="1" 
                    value={receiptAdditionalValues[field.key] || ""} 
                    onChange={e => updateReceiptAdditionalValue(field.key, e.target.value)}
                    placeholder={field.placeholder || `Masukkan ${field.label.toLowerCase()}...`}
                    style={{...inp,fontSize:12}}
                  />
                ) : (
                  <input type="text" id={`receipt-add-${field.key}`} name={`receiptAdditional_${field.key}`}
                    value={receiptAdditionalValues[field.key] || ""} 
                    onChange={e => updateReceiptAdditionalValue(field.key, e.target.value)}
                    placeholder={field.placeholder || `Masukkan ${field.label.toLowerCase()}...`}
                    style={{...inp,fontSize:12}}
                  />
                )}
              </div>
            ))}
          {nonSalesEnabled && <label style={{display:"block",fontSize:10,color:MT,fontWeight:600,marginTop:8}}>
            Kode &amp; Kategori
            <select id="cart-non-sales-kode" name="nonSalesKode" value={nonSalesMode.active ? nonSalesMode.kode : ""} onChange={event=>{ const kode = event.target.value; setNonSalesMode(prev=>kode ? {...prev,active:true,kode} : EMPTY_NON_SALES); }} style={{...inp,fontSize:12,marginTop:3,width:"100%"}}>
              <option value="">Normal</option>
              {NON_SALES_CODES.map(({kode,label})=><option key={kode} value={kode}>{kode} — {label}</option>)}
            </select>
            {nonSalesMode.active && <div style={{fontSize:10,color:"#805b00",marginTop:4}}>Tanpa pembayaran, PB1, dan service charge.</div>}
          </label>}
          {manualDiscountConfig.enabled && <label style={{display:"block",fontSize:10,color:MT,fontWeight:600,marginTop:8}}>
            Diskon Manual{manualDiscountConfig.required && <span style={{color:"#e84040"}}> *</span>}
            <div style={{display:"flex",alignItems:"center",gap:6,marginTop:3}}>
              <input aria-label="Diskon manual" type="number" min="0" max={manualDiscountConfig.type === "percentage" ? 100 : undefined} step="any" value={manualDiscountValue} onChange={event=>setManualDiscountValue(event.target.value)} placeholder="Isi diskon" style={{...inp,fontSize:12}} />
              <span>{manualDiscountConfig.type === "fixed" ? "Rp" : "%"}</span>
            </div>
            <select aria-label="Jenis diskon" value={manualDiscountJenis || "LAINNYA"} onChange={event=>setManualDiscountJenis(event.target.value)} style={{...inp,fontSize:11,marginTop:4,width:"100%"}}>
              <option value="LAINNYA">Lainnya</option>
              <option value="MEMBER">Member</option>
              <option value="VOUCHER">Voucher</option>
            </select>
          </label>}
        </div>}

        {/* Header kolom */}
        {items.length>0&&<div style={{display:"grid",gridTemplateColumns:"1fr 60px 46px 60px 20px",gap:3,padding:"5px 12px",borderBottom:`1px solid ${BD}`,background:LT}}>
          {["Item","Harga","Qty","Sub",""].map((h,i)=><div key={i} style={{fontSize:9,color:MT,fontWeight:700,textAlign:i>0?"center":undefined}}>{h}</div>)}
        </div>}

        {/* Items */}
        <div className="cart-items" style={{flex:1,overflowY:"auto"}}>
          {items.length===0?<div style={{textAlign:"center",color:MT,marginTop:50,fontSize:12}}><div style={{fontSize:32,marginBottom:6}}>&#128722;</div>Belum ada pesanan</div>
          :items.map((item,idx)=>{
            const cartKey = item.cartKey || item.id;
            const additionalStr = formatAdditionals(item);
            const hasModifiers = !!additionalStr;
            const uOpts = unitOptions(item);
            const hasUnits = uOpts.length > 1;
            const note = formatItemNote(item);
            const bahanKurang = bahanUntukItem(item, item.qty, item.qty).filter(b=>b.kurang&&!b.dilewati);
            const activeUnit = uOpts.find(o=>String(o.key)===String(item.unit||"")) || uOpts[0];
            return(
              <div key={`${cartKey}_${idx}`} style={{padding:"7px 12px",borderBottom:`1px solid ${LT}`,background:hasModifiers?"#f9faf9":W}}>
                <div style={{display:"grid",gridTemplateColumns:"1fr 60px 46px 60px 20px",gap:3,alignItems:"center",marginBottom:hasModifiers?4:0}}>
                  <div style={{display:"flex",alignItems:"center",gap:6}}>
                    <div style={{width:26,height:26,background:"#e8f5ee",borderRadius:4,flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center"}}><span style={{fontSize:7,color:"#5a8a6a",fontWeight:600}}>YKK</span></div>
                    <span style={{fontSize:10,fontWeight:600,lineHeight:1.3}}>{item.nama}</span>
                  </div>
                  <div style={{fontSize:10,color:MT,textAlign:"center"}}>{fmt(item.harga)}</div>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:2}}>
                    <button onClick={()=>decCart(cartKey)} style={{width:16,height:16,borderRadius:3,border:`1px solid ${BD}`,background:LT,cursor:"pointer",fontSize:10,display:"flex",alignItems:"center",justifyContent:"center"}}>-</button>
                    <span style={{fontSize:10,fontWeight:700,minWidth:13,textAlign:"center"}}>{item.qty}</span>
                    <button onClick={()=>handleRepeat(item)} style={{width:16,height:16,borderRadius:3,border:`1px solid ${BD}`,background:LT,cursor:"pointer",fontSize:10,display:"flex",alignItems:"center",justifyContent:"center"}}>+</button>
                  </div>
                  <div style={{fontSize:10,fontWeight:600,textAlign:"center"}}>{fmt(item.harga*item.qty)}</div>
                  <button onClick={()=>delCart(cartKey)} style={{background:"none",border:"none",cursor:"pointer",color:"#ccc",fontSize:11}}>&times;</button>
                </div>
                {additionalStr && (
                  <div style={{fontSize:8,color:"#888",marginLeft:32,marginTop:2,fontStyle:"italic"}}>
                    {additionalStr}
                  </div>
                )}
                <div style={{display:"flex",alignItems:"center",gap:6,marginLeft:32,marginTop:2,fontSize:9}}>
                  {note&&<span style={{fontWeight:600,color:TX,overflowWrap:"anywhere"}}>{note}</span>}
                  <button type="button" onClick={()=>openCatatan(cartKey)} aria-label={`${note?"Ubah":"Tambah"} catatan ${item.nama}`} style={{background:"none",border:"none",padding:0,cursor:"pointer",color:G,fontFamily:"inherit",fontSize:9,fontWeight:600,textDecoration:"underline",flexShrink:0}}>{note?"Ubah":"+ Catatan"}</button>
                </div>
                {bahanKurang.length>0&&(
                  <div style={{fontSize:9,color:"#c0392b",marginLeft:32,marginTop:2}}>Bahan kurang: {bahanKurang.map(b=>b.nama).join(", ")}</div>
                )}
                {hasUnits && (
                  <div style={{display:"flex",gap:3,alignItems:"center",marginLeft:32,marginTop:3,flexWrap:"wrap"}}>
                    {uOpts.map(o=>{
                      const on = String(o.key)===String(item.unit||"");
                      return(
                        <button key={o.key||"base"} onClick={()=>setUnit&&setUnit(cartKey,o.key)} title={o.factor>1?`1 ${o.label||o.key} = ${o.factor}`:""}
                          style={{fontSize:8,padding:"1px 6px",borderRadius:8,cursor:"pointer",fontFamily:"inherit",
                            border:`1px solid ${on?G:BD}`,background:on?"#e8f5ee":W,color:on?G:MT,fontWeight:on?700:500}}>
                          {o.label||o.key||"dasar"}
                        </button>
                      );
                    })}
                    {activeUnit&&activeUnit.factor>1&&(
                      <span style={{fontSize:8,color:MT,fontStyle:"italic"}}>
                        {Math.ceil((item.qty||0)/activeUnit.factor)} {activeUnit.label||activeUnit.key}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Summary */}
        {items.length>0&&(
          <div style={{padding:"10px 13px",borderTop:`1px solid ${BD}`}}>
            <div style={{...row,fontSize:11,color:MT,marginBottom:3}}><span>Subtotal</span><span style={{fontWeight:600,color:TX}}>{fmt(subtotal)}</span></div>
            {loyaltyTier && (
              <div style={{...row,fontSize:11,color:G,marginBottom:3}}>
                <span>
                  <span style={{display:"inline-block",background:"#eaf6ee",border:"1px solid #a8d5b8",borderRadius:4,padding:"0 5px",fontWeight:700,fontSize:10,color:G}}>{loyaltyTier.label}</span>
                  {loyaltyTier.discountPct > 0 ? ` · diskon ${loyaltyTier.discountPct}%` : " · tanpa diskon"}
                </span>
              </div>
            )}
            {!nonSalesMode.active && discount > 0 && <div style={{...row,fontSize:11,color:G,marginBottom:3}}><span>Diskon</span><span style={{fontWeight:600}}>-{fmt(discount)}</span></div>}
            {!nonSalesMode.active && pajak > 0 && <div style={{...row,fontSize:11,color:MT,marginBottom:3}}><span>Pajak</span><span style={{fontWeight:600,color:TX}}>{fmt(pajak)}</span></div>}
            {!nonSalesMode.active && service > 0 && <div style={{...row,fontSize:11,color:MT,marginBottom:3}}><span>Service</span><span style={{fontWeight:600,color:TX}}>{fmt(service)}</span></div>}
            <div style={{...row,borderTop:`1px solid ${BD}`,paddingTop:7,marginBottom:9}}>
              <span style={{fontSize:14,fontWeight:700}}>Total</span>
              <span style={{fontSize:15,fontWeight:700,color:OR}}>{fmt(nonSalesMode.active ? 0 : total)}</span>
            </div>
            {stockErrors.length>0&&(
              <div style={{background:"#fdecec",border:"1px solid #f3b8b8",borderRadius:6,padding:"6px 8px",marginBottom:8}}>
                <div style={{fontSize:10,fontWeight:700,color:"#c0392b",marginBottom:2}}>Stok tidak mencukupi</div>
                {stockErrors.map(e=>(
                  <div key={e.id} style={{fontSize:9,color:"#c0392b",lineHeight:1.4}}>
                    {e.nama}: butuh {e.needed}, tersedia {e.available}
                  </div>
                ))}
              </div>
            )}
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:7}}>
              <button onClick={saveOpenBill}
              disabled={!checkRequiredAdditionals(receiptAdditionals) || !checkRequiredManualDiscount() || stockErrors.length>0}
              style={{padding:"8px 0",
              border:`2px solid ${checkRequiredAdditionals(receiptAdditionals)&&checkRequiredManualDiscount()&&stockErrors.length===0?"#a8d5b8":BD}`,
              borderRadius:7,
              background:checkRequiredAdditionals(receiptAdditionals)&&checkRequiredManualDiscount()&&stockErrors.length===0?"#e8f5ee":LT,
              color:checkRequiredAdditionals(receiptAdditionals)&&checkRequiredManualDiscount()&&stockErrors.length===0?G:MT,
              cursor:checkRequiredAdditionals(receiptAdditionals)&&checkRequiredManualDiscount()&&stockErrors.length===0?"pointer":"not-allowed",
              fontFamily:"inherit",fontSize:10,fontWeight:700}}>
                {activeBill?"Perbarui Open Bill":"Simpan Open Bill"}
              </button>

              <button onClick={printPreview} disabled={!items.length || !checkRequiredAdditionals(receiptAdditionals) || printingPreview || (paxEnabled&&!(Number(pax)>0))}
                style={{flex:1,
                padding:10,
                border:`1px solid ${G}`,
                borderRadius:7,
background: items.length && checkRequiredAdditionals(receiptAdditionals) && !printingPreview ? "#e8f5ee" : LT,
color: items.length && checkRequiredAdditionals(receiptAdditionals) && !printingPreview ? G : MT,
cursor: items.length && checkRequiredAdditionals(receiptAdditionals) && !printingPreview ? "pointer" : "not-allowed",
fontFamily:"inherit", fontSize:10, fontWeight:700}}>
{printingPreview ? "Mencetak..." : "Cetak Invoice"}
</button>
              <button onClick={
                ()=>checkRequiredAdditionals(receiptAdditionals)&&checkRequiredManualDiscount()&&stockErrors.length===0&&(!paxEnabled||Number(pax)>0)&&setPayModal(true)
              }
               disabled={!checkRequiredAdditionals(receiptAdditionals) || !checkRequiredManualDiscount() || stockErrors.length>0 || (paxEnabled&&!(Number(pax)>0))}
                style={{
                  padding:"8px 0",
                  border:"none",
                  borderRadius:7,
                  background:checkRequiredAdditionals(receiptAdditionals)&&checkRequiredManualDiscount()&&stockErrors.length===0&&(!paxEnabled||Number(pax)>0)?OR:"#f0c89a",
                  color:W,
                  cursor:checkRequiredAdditionals(receiptAdditionals)&&checkRequiredManualDiscount()&&stockErrors.length===0&&(!paxEnabled||Number(pax)>0)?"pointer":"not-allowed",
                  fontFamily:"inherit",
                  fontSize:10,
                  fontWeight:700}}>
                {nonSalesMode.active ? "Proses Tanpa Bayar" : "Bayar Sekarang"}
              </button>
            </div>
            {stockErrors.length>0&&<div style={{fontSize:9,color:"#e84040",
              textAlign:"center",marginTop:4}}>
                Kurangi jumlah item agar tidak melebihi stok</div>}
            {!checkRequiredAdditionals(receiptAdditionals)&&<div style={{fontSize:9,color:"#e84040",
              textAlign:"center",marginTop:4}}>
                Isi field wajib terlebih dahulu</div>}
            {!checkRequiredManualDiscount()&&<div style={{fontSize:9,color:"#e84040",textAlign:"center",marginTop:4}}>Isi diskon manual terlebih dahulu</div>}
          </div>
        )}
      </div>

      {catatanModal && (()=>{
        const { item, cartKey } = catatanModal;
        const step = stepQtyForUnit(item);
        return <CatatanModal
          item={item}
          isNew={!cartKey}
          bahan={cartKey ? bahanUntukItem(item, item.qty, item.qty) : bahanUntukItem(item, step)}
          porsiMaks={cartKey ? Math.ceil(item.qty / step) : 1}
          onSave={simpanCatatan}
          onClose={closeCatatan}
        />;
      })()}

      {/* Additionals Modal */}
      <AdditionalsModal
        key={additionalsModal.item?.id || "none"}
        item={additionalsModal.item}
        isOpen={additionalsModal.open}
        onClose={() => setAdditionalsModal({ open: false, item: null })}
        onConfirm={handleAdditionalsConfirm}
        cats={cats}
        categoryTags={categoryTags}
      />
    </>
  );
}

export default memo(ViewKasir);
