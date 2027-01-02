import { memo, useMemo, useState, useCallback } from "react";
import { fmt } from "../utilities/receipt.js";
import { G, W, BD, MT, row, RADIUS, TYPOGRAPHY, COLOR_PALETTE } from "../constants/design.js";
import Icon from "../components/Icon.jsx";
import StockBadge from "../components/StockBadge.jsx";
import StockAlertPanel from "../components/StockAlertPanel.jsx";
import { isAdvancedFeatureOn } from "../constants/advancedFeatures.js";
import StockInModal from "../components/modals/StockInModal.jsx";
import StokMasukBanyakModal from "../components/modals/StokMasukBanyakModal.jsx";
import OpnameModal from "../components/modals/OpnameModal.jsx";
import { csvRestock } from "../utilities/csvbuild.js";
import { modalInfo } from "../utilities/resepHpp.js";
import { api } from "../utilities/utils.js";
import { DEFAULT_LOW_STOCK_THRESHOLD } from "../utilities/stock.js";
import ImportExcelPanel from "../components/advanced/ImportExcelPanel.jsx";
import MoreMenu from "../components/MoreMenu.jsx";

// ViewKelola — kelola menu, kategori (CRUD).
function ViewKelola({
  menu, cats, allCats,                  // menuH
  setCatModal, openAdd, openEdit,       // menuH
  applyStockView,                       // menuH — sinkron stok ke state
  setConfirmDel,                        // App.jsx local
  search, setSearch,                    // search from menuH
  lowStockThreshold = DEFAULT_LOW_STOCK_THRESHOLD,
advancedFeatures,
advancedData = null,
stokResep = {},                       // stok otomatis menu ber-resep
toast_ = null,                        // optional feedback hook
onImported,
}) {
  const [stockInItem, setStockInItem] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [opnameOpen, setOpnameOpen] = useState(false);
  const [stokBanyakOpen, setStokBanyakOpen] = useState(false);

  // Sinkronkan stok baru hasil stok-masuk / opname ke state menu React.
  const syncStock = useCallback((res) => {
    if (res?.stock && applyStockView) applyStockView(res.stock);
  }, [applyStockView]);

  // Menu ber-resep tidak punya stok manual: tidak ikut Stok Masuk, Opname, dan
  // daftar restock. Yang diisi adalah bahan bakunya.
  const menuManual = useMemo(() => menu.filter((m) => !stokResep[String(m.id)]), [menu, stokResep]);

  // Group items by their actual category (kategori field), not just categories in cats array
  // This ensures ALL items show even if their category is missing from cats
  const groupedItems = useMemo(() => {
    const groups = {};
    const searchLower = search.toLowerCase();
    menu.forEach(item => {
      // Filter by search term
      if (!item.nama.toLowerCase().includes(searchLower)) return;
      
      const catKey = item.kategori || "unknown";
      if (!groups[catKey]) groups[catKey] = [];
      groups[catKey].push(item);
    });
    return groups;
  }, [menu, search]);

  // Get category labels from cats array, fallback to key if not found
  const getCatLabel = (key) => {
    const cat = cats.find(c => c.key === key);
    return cat ? cat.label : key;
  };

  // Sort category keys for consistent ordering (default cats first, then alphabetical)
  const catKeys = useMemo(() => {
    const defaultOrder = ["kopi", "teh", "non-kopi", "sandwich", "indomie", "snack", "main-course"];
    const keys = Object.keys(groupedItems);
    return keys.sort((a, b) => {
      const ai = defaultOrder.indexOf(a);
      const bi = defaultOrder.indexOf(b);
      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [groupedItems]);

  // Export the low-stock restock list as CSV (Windows-friendly, BOM added by saveCSV).
  const showResepHpp = isAdvancedFeatureOn({ advancedFeatures }, "resepHpp");
  // Modal efektif per item: HPP resep bila fitur aktif & resep valid.
  const modalInfoOf = (item) => (showResepHpp && advancedData
    ? modalInfo(item, { enabled: true, resep: advancedData.resep || {}, bahanList: advancedData.bahanBaku || [] })
    : null);
  const modalLineOf = (item) => {
    const info = modalInfoOf(item);
    if (info?.fromResep) {
      return <span>Modal: {fmt(info.modal)} <span style={{ color: MT }}>(HPP otomatis)</span></span>;
    }
    return (
      <>
        <span>Modal: {item.modal ? fmt(item.modal) : <span style={{ color: "#8a5a00" }}>Belum diisi</span>}</span>
        {info?.missing?.length > 0 && (
          <span style={{ display: "block", color: "#8a5a00" }}>Resep tidak lengkap, memakai modal manual</span>
        )}
      </>
    );
  };

 // Stok masuk banyak item sekaligus (satu simpan). Delta diterapkan main
 // process per baris, jadi aman saat kasir sedang melayani transaksi.
 const simpanStokBanyak = useCallback(async (rows, note) => {
   const res = await api.stockInBatch({ rows, note });
   if (res?.ok === false) return res;
   if (res?.stock && applyStockView) applyStockView(res.stock);
   toast_?.(`Stok masuk ${rows.length} item tersimpan`, "ok");
   const skipped = Array.isArray(res?.skipped) ? res.skipped : [];
   if (skipped.length) toast_?.(`${skipped.length} baris dilewati (item tak ada / stok tak terbatas)`, "err");
   return res;
 }, [applyStockView, toast_]);

 const exportRestock = (restockRows) => {
    if (!restockRows || restockRows.length === 0) return;
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
    const now = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const filename = `Daftar_Restock_${stamp}.csv`;
    api.saveCSV({ filename, content: csvRestock(restockRows, now) })
      .then((res) => {
        if (!toast_) return;
        const path = res?.path || res?.filePath;
        if (res?.ok) toast_(path ? `Daftar Restock disimpan: ${path}` : "Daftar Restock disimpan", "ok", path ? 8000 : 3000);
        else if (res !== undefined) toast_(res?.error || "Unduhan CSV dibatalkan", "err");
      })
      .catch(() => { if (toast_) toast_("Gagal menyimpan CSV", "err"); });
  };

  return (
    <div style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden"}}>
      <div className="page-toolbar" style={{padding:"9px 16px",background:W,borderBottom:`1px solid ${BD}`,...row,flexShrink:0}}>
        <div>
          <div style={{fontSize:TYPOGRAPHY.body.fontSize,fontWeight:700,color:G}}>Kelola Menu & Kategori</div>
          <div style={{fontSize:TYPOGRAPHY.label.fontSize,color:MT}}>{menu.length} item · {cats.length} kategori</div>
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center"}}>
          {/* Search bar */}
          <div style={{display:"flex",alignItems:"center",gap:8,background:COLOR_PALETTE.grayLight,border:`1px solid ${BD}`,borderRadius:RADIUS.md,padding:"6px 10px",minWidth:200}}>
            <span style={{color:MT,display:"flex"}}><Icon name="search"/></span>
            <input 
              id="kelola-search" name="kelolaSearch"
              value={search} 
              onChange={e=>setSearch(e.target.value)} 
              placeholder="Cari menu..." 
              style={{border:"none",background:"transparent",fontSize:12,fontFamily:"inherit",width:"100%"}}
            />
            {search&&<button onClick={()=>setSearch("")} style={{border:"none",background:"none",cursor:"pointer",color:MT,fontSize:12}}>&#10005;</button>}
          </div>
          <button onClick={openAdd} style={{background:G,color:W,border:"none",borderRadius:RADIUS.md,padding:"6px 12px",cursor:"pointer",fontFamily:"inherit",fontSize:TYPOGRAPHY.small.fontSize,fontWeight:700}}>+ Tambah Menu</button>
          <MoreMenu label="Stok & kategori">
          <button onClick={()=>setCatModal(true)} style={{background:COLOR_PALETTE.infoLight,color:COLOR_PALETTE.info,border:"none",borderRadius:RADIUS.md,padding:"6px 12px",cursor:"pointer",fontFamily:"inherit",fontSize:TYPOGRAPHY.small.fontSize,fontWeight:700}}>Kelola Kategori</button>
          {menuManual.filter(m=>m.stok!==null&&m.stok!==undefined).length>0 && (
            <button onClick={()=>setStokBanyakOpen(true)} style={{background:"#e8f5ee",color:G,border:"none",borderRadius:RADIUS.md,padding:"6px 12px",cursor:"pointer",fontFamily:"inherit",fontSize:TYPOGRAPHY.small.fontSize,fontWeight:700}}>Stok Masuk Banyak</button>
          )}
          </MoreMenu>
          <details className="more-menu">
            <summary className="btn btn-ghost">Lainnya</summary>
            <div>
              <button type="button" className="btn btn-ghost" onClick={(e)=>{ e.currentTarget.closest("details").open=false; setImportOpen(o=>!o); }}>Impor menu dari Excel</button>
              {menu.length>0 && <button type="button" className="btn btn-ghost" style={{color:COLOR_PALETTE.danger}} onClick={(e)=>{ e.currentTarget.closest("details").open=false; setConfirmDel({type:"allMenu"}); }}>Hapus Semua Menu</button>}
            </div>
          </details>
        </div>
      </div>
<div style={{flex:1,overflowY:"auto",padding:"10px 16px"}}>
      {importOpen && <div style={{marginBottom:12}}>
        <ImportExcelPanel menu={menu} cats={cats} advancedData={advancedData} ingredientsEnabled={showResepHpp} toast_={toast_} onImported={onImported} />
      </div>}
      {menu.length > 0 && (
        <div style={{padding:"10px 16px 0",flexShrink:0}}>
          <StockAlertPanel
            menu={menuManual}
            cats={cats}
            threshold={lowStockThreshold}
            onOpenItem={openEdit}
            onExportCSV={exportRestock}
            onStockIn={(item) => setStockInItem(item)}
            onOpname={() => setOpnameOpen(true)}
          />
        </div>
      )}
        {catKeys.map(catKey => {
          const items_ = groupedItems[catKey];
          return(
            <div key={catKey} style={{marginBottom:16}}>
              <div style={{fontSize:TYPOGRAPHY.small.fontSize,fontWeight:700,color:G,padding:"3px 8px",background:COLOR_PALETTE.primaryLight,borderRadius:RADIUS.sm,marginBottom:6}}>{getCatLabel(catKey)} ({items_.length})</div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(185px,1fr))",gap:8}}>
                {items_.map(item=>{
                  const auto = stokResep[String(item.id)];
                  return <div key={item.id} style={{background:W,border:`1px solid ${BD}`,borderRadius:RADIUS.md,overflow:"hidden",boxShadow:"0 1px 3px rgba(0,0,0,0.04)"}}>
                    <div style={{padding:"6px 9px"}}>
                      <div style={{...row,marginBottom:1}}><span style={{fontSize:TYPOGRAPHY.small.fontSize,fontWeight:700}}>{item.nama}</span><StockBadge stok={auto ? auto.stok : item.stok} threshold={lowStockThreshold}/></div>
                      {auto?.kurang.length>0&&<div style={{fontSize:TYPOGRAPHY.label.fontSize,color:COLOR_PALETTE.danger,marginBottom:2}}>Bahan habis: {auto.kurang.join(", ")}</div>}
                      {item.desc&&<div style={{fontSize:TYPOGRAPHY.label.fontSize,color:MT,marginBottom:2}}>{item.desc}</div>}
                      <div style={{fontSize:TYPOGRAPHY.small.fontSize,fontWeight:700,color:G}}>{fmt(item.harga)}</div>
                      <div style={{fontSize:TYPOGRAPHY.label.fontSize,color:MT}}>{modalLineOf(item)}</div>
{showResepHpp&&advancedData&&advancedData.hppFor(item.id)!=null&&(()=>{const h=advancedData.hppFor(item.id);const m=advancedData.marginFor(item.id,item.harga);return(<div style={{fontSize:TYPOGRAPHY.label.fontSize,color:MT}}>HPP: {fmt(h)}{m&&<span style={{color:m.profit>=0?G:"#d32f2f"}}> &middot; margin {(Number(m.marginPct) * 100).toFixed(0)}%</span>}</div>);})()}
                      <div style={{display:"flex",gap:5,marginTop:6}}>
                        <button onClick={()=>openEdit(item)} style={{flex:1,background:COLOR_PALETTE.infoLight,color:COLOR_PALETTE.info,border:"none",borderRadius:RADIUS.sm,minHeight:36,cursor:"pointer",fontFamily:"inherit",fontSize:TYPOGRAPHY.label.fontSize,fontWeight:600}}>Edit</button>
                        {!auto && item.stok !== null && item.stok !== undefined && (
                          <button onClick={()=>setStockInItem(item)} style={{flex:1,background:"#e8f5ee",color:G,border:"none",borderRadius:RADIUS.sm,minHeight:36,whiteSpace:"nowrap",cursor:"pointer",fontFamily:"inherit",fontSize:TYPOGRAPHY.label.fontSize,fontWeight:600}}>Stok Masuk</button>
                        )}
                        <button onClick={()=>setConfirmDel({type:"item",id:item.id})} aria-label={`Hapus ${item.nama}`} style={{background:"none",color:MT,border:"none",borderRadius:RADIUS.sm,padding:"0 6px",minHeight:36,cursor:"pointer",fontFamily:"inherit",fontSize:TYPOGRAPHY.label.fontSize,fontWeight:600}}>Hapus</button>
                      </div>
                    </div>
                  </div>;
                })}
              </div>
            </div>
          );
        })}
      </div>
      {stockInItem && (
        <StockInModal item={stockInItem} toast_={toast_} onClose={()=>setStockInItem(null)} onDone={syncStock} />
      )}
      {opnameOpen && (
        <OpnameModal menu={menuManual} toast_={toast_} onClose={()=>setOpnameOpen(false)} onDone={syncStock} />
      )}
      {stokBanyakOpen && (
        <StokMasukBanyakModal
          menu={menuManual}
          toast_={toast_}
          onClose={()=>setStokBanyakOpen(false)}
          onDone={async (rows, note) => {
            const res = await simpanStokBanyak(rows, note);
            if (res?.ok !== false) setStokBanyakOpen(false);
            return res;
          }}
        />
      )}
    </div>
  );
}

export default memo(ViewKelola);