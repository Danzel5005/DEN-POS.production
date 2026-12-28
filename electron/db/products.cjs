// Domain module — dipindah apa adanya dari electron/db.cjs (Fase 8).
// Dependensi bersama masuk lewat `ctx` yang dirakit ./index.cjs.
const fs = require("fs");

function create(ctx) {
  // ── Menu: pindah dari menu.json ke tabel `products`.
  // `data` menyimpan seluruh field JSON item, `menu_id`/`kategori`/`stok`
  // diangkat jadi kolom supaya bisa di-query & di-update tanpa parsing JSON.
  // menu.json TIDAK dihapus supaya bisa rollback & dipakai backup lama.
  function rowToMenu(row) {
    if (!row) return null;
    const extra = row.data ? JSON.parse(row.data) : {};
    return { ...extra, id: row.menu_id ?? extra.id, kategori: row.kategori ?? extra.kategori, stok: row.stok === null || row.stok === undefined ? (extra.stok ?? null) : row.stok };
  }

  // Simpan satu item. PENTING: baris yang sudah ada TIDAK menimpa `stok`
  // (stok hanya berubah lewat applyStockDelta / menu-replace), supaya upsert
  // dari form edit tidak menghapus penjualan yang berjalan bersamaan.
  function upsertMenuRow(item, { overwriteStock = false } = {}) {
    if (!item || item.id === undefined || item.id === null) return false;
    const menuId = String(item.id);
    const kategori = item.kategori ?? null;
    // `stok` non-finite diperlakukan sebagai tak terbatas (null).
    const stok = (item.stok === null || item.stok === undefined || item.stok === "" || !Number.isFinite(Number(item.stok))) ? null : Number(item.stok);
    const data = JSON.stringify(item);
    const existing = ctx.db.prepare("SELECT menu_id, data FROM products WHERE menu_id = ?").get(menuId);
    if (!existing) {
      // Item baru: stok awal dicatat sebagai movement "initial" (Laporan Stok).
      ctx.db.transaction(() => {
        ctx.db.prepare("INSERT INTO products (id, menu_id, kategori, stok, data) VALUES (?, ?, ?, ?, ?)").run(menuId, menuId, kategori, stok, data);
        if (stok !== null) {
          ctx.db.prepare("INSERT INTO stock_movements (product_id, nama, type, delta, stok_after) VALUES (?, ?, ?, ?, ?)")
            .run(menuId, String(item.nama || menuId), "initial", stok, stok);
        }
      })();
      return true;
    }
    if (overwriteStock) {
      ctx.db.prepare("UPDATE products SET kategori = ?, stok = ?, data = ? WHERE menu_id = ?").run(kategori, stok, data, menuId);
    } else {
      ctx.db.prepare("UPDATE products SET kategori = ?, data = ? WHERE menu_id = ?").run(kategori, data, menuId);
    }
    return true;
  }

  function loadMenuList() {
    if (!ctx.db) return ctx.rJSON(ctx.files.menu) || [];
    try { return ctx.db.prepare("SELECT menu_id, kategori, stok, data FROM products ORDER BY created_at ASC").all().map(rowToMenu).filter(Boolean); }
    catch (err) { console.error("[menu-load] Error:", err.message); return []; }
  }



  // Ganti SELURUH tabel products (dipakai clear, undo, restore backup).
  function replaceMenuList(list) {
    const stmt = ctx.db.prepare("INSERT INTO products (id, menu_id, kategori, stok, data) VALUES (?, ?, ?, ?, ?)");
    ctx.replaceAll("products", list, (item) => {
      if (!item || item.id === undefined || item.id === null) return;
      const menuId = String(item.id);
      const stok = (item.stok === null || item.stok === undefined || item.stok === "" || !Number.isFinite(Number(item.stok))) ? null : Number(item.stok);
      stmt.run(menuId, menuId, item.kategori ?? null, stok, JSON.stringify(item));
    });
  }

  // Upsert BANYAK item dalam SATU transaksi. Dipakai import Excel supaya
  // ratusan baris tidak jadi ratusan transaksi SQLite terpisah (lambat &
  // tidak atomic). Reuse upsertMenuRow supaya aturan "baris existing tidak
  // menimpa stok" otomatis ikut berlaku untuk semua baris import.
  // Return: { applied, skipped } — jumlah baris yang di-upsert / dilewati.
  function bulkUpsertMenu(items) {
    const list = Array.isArray(items) ? items : [];
    let applied = 0;
    let skipped = 0;
    const run = ctx.db.transaction((rows) => {
      for (const item of rows) {
        if (!item || item.id === undefined || item.id === null) { skipped += 1; continue; }
        if (upsertMenuRow(item)) applied += 1; else skipped += 1;
      }
    });
    run(list);
    return { applied, skipped };
  }

  function migrateMenuToProducts() {
    if (!ctx.db) return { migrated: 0 };
    try {
      const existing = ctx.db.prepare("SELECT COUNT(*) as total FROM products").get();
      if (existing && existing.total > 0) return { migrated: 0, skipped: true };
      if (!fs.existsSync(ctx.files.menu)) return { migrated: 0 };
      const list = ctx.rJSON(ctx.files.menu) || [];
      if (!list.length) return { migrated: 0 };
      replaceMenuList(list);
      if (!fs.existsSync(ctx.files.jsonBackups)) fs.mkdirSync(ctx.files.jsonBackups, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      fs.copyFileSync(ctx.files.menu, `${ctx.files.jsonBackups}/menu_${stamp}.json`);
      console.log(`[Migration] Menu migrated to SQLite products table (${list.length} items).`);
      return { migrated: list.length };
    } catch (err) {
      console.error("[Migration] Error migrating menu to products:", err.message);
      return { migrated: 0, error: err.message };
    }
  }

  // Satu pintu untuk stok (Langkah 2). Menerima delta (bukan overwrite),
  // di-clamp ke 0. Mengembalikan peta `{id: stok}` untuk id yang berubah.
  // Diletakkan di scope createDatabaseService supaya bisa dipakai oleh
  // handler (process-payment, trx-void, apply-stock) DAN diekspor.
  function applyStockDelta(deltas, meta = {}) {
    const map = deltas && typeof deltas === "object" ? deltas : {};
    const stock = {};
    if (!ctx.db) return stock;
    // Menu ber-resep: stoknya dihitung dari bahan baku, jadi angka manualnya
    // dibiarkan utuh dan dipakai lagi kalau fitur resep dimatikan.
    const otomatis = ctx.recipeMenuIds();
    const ids = Object.keys(map).filter((id) => !otomatis.has(String(id)));
    if (!ids.length) return stock;
    const getRow = ctx.db.prepare("SELECT menu_id, stok, data FROM products WHERE menu_id = ?");
    const setRow = ctx.db.prepare("UPDATE products SET stok = ? WHERE menu_id = ?");
    // Langkah 6: setiap perubahan stok dicatat ke stock_movements di dalam
    // fungsi ini, jadi log tak mungkin lepas dari stok.
    const logRow = ctx.db.prepare(
      "INSERT INTO stock_movements (product_id, nama, type, delta, stok_after, ref, actor, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    );
    const logType = meta.type || "adjust";
    const logRef = meta.ref != null ? String(meta.ref) : null;
    const logActor = meta.actor != null ? String(meta.actor) : null;
    const logNote = meta.note != null ? String(meta.note) : null;
    const run = ctx.db.transaction(() => {
      for (const id of ids) {
        const row = getRow.get(String(id));
        if (!row) continue; // item tak ada / sudah dihapus
        if (row.stok === null || row.stok === undefined) continue; // stok tak terbatas
        const delta = Number(map[id]) || 0;
        if (delta === 0) continue;
        const next = Math.max(0, Number(row.stok) + delta);
        const applied = next - Number(row.stok);
        setRow.run(next, String(id));
        let nama = id;
        try { nama = JSON.parse(row.data || "{}").nama || id; } catch { /* ignore */ }
        logRow.run(String(id), nama, logType, applied, next, logRef, logActor, logNote);
        stock[id] = next;
      }
    });
    run();
    return stock;
  }


  function applyRemoteMenuRestock(event = {}) {
    if (!ctx.db) return { ok: false, error: "database belum siap" };
    const eventId = String(event.id || event.eventId || "");
    const itemId = String(event.item_id || event.itemId || "");
    const qty = Number(event.qty);
    if (!eventId || !itemId || !Number.isFinite(qty) || qty <= 0 || qty > 1000000) {
      return { ok: false, error: "Data restock tidak valid", rejected: true };
    }
    const existing = ctx.db.prepare("SELECT status FROM remote_restock_events WHERE event_id = ?").get(eventId);
    if (existing) {
      const row = ctx.db.prepare("SELECT stok FROM products WHERE menu_id = ?").get(itemId);
      return { ok: existing.status === "applied", duplicate: true, stockAfter: row?.stok, rejected: existing.status === "rejected" };
    }

    const row = ctx.db.prepare("SELECT stok FROM products WHERE menu_id = ?").get(itemId);
    const otomatis = ctx.recipeMenuIds().has(itemId);
    if (!row || otomatis || row.stok === null || row.stok === undefined) {
      ctx.db.prepare("INSERT INTO remote_restock_events (event_id, item_type, item_id, item_name, qty, status) VALUES (?, 'menu', ?, ?, ?, 'rejected')")
        .run(eventId, itemId, String(event.item_name || event.itemName || itemId), qty);
      return { ok: false, error: !row ? "Item menu tidak ditemukan" : otomatis ? "Stok menu ini otomatis dari resep. Restock bahan bakunya." : "Item tidak memakai stok terukur", rejected: true };
    }

    try {
      const run = ctx.db.transaction(() => {
        ctx.db.prepare("INSERT INTO remote_restock_events (event_id, item_type, item_id, item_name, qty, status) VALUES (?, 'menu', ?, ?, ?, 'applied')")
          .run(eventId, itemId, String(event.item_name || event.itemName || itemId), qty);
        const stock = applyStockDelta({ [itemId]: qty }, { type: "web-restock", ref: eventId, actor: "web", note: event.note || null });
        return stock[itemId];
      });
      return { ok: true, stockAfter: run() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }


  // Agregat Stok Awal & Total Restok per item. itemType: "menu" | "bahan".
  // range { from, to } (ISO, `to` eksklusif) HANYA membatasi Total Restok;
  // Stok Awal selalu stok saat item dibuat.
  // Return { [id]: { stokAwal, totalRestok } }; stok null (tak terbatas) -> null.
  //  - base = movement "initial" TERAKHIR (id yang dihapus lalu dibuat ulang
  //    tidak mewarisi riwayat lama), atau movement paling awal bila item lama.
  //  - "excel" (Timpa dari sheet BahanBaku) = titik awal baru: Stok Awal = angka
  //    Excel. Penjualan sebelumnya tetap tampil di Qty Keluar, jadi Stok Tersedia
  //    tidak bisa diturunkan darinya; `tersedia` membawa stok sistem.
  //  - "set-awal" (impor Excel sebelum v1.6.1) mengoreksi Stok Awal.
  //  - Restok = "in", "web-restock", dan selisih dari form edit: "adjust"
  //    (menu, serta bahan versi lama) & "edit" (bahan). Opname bukan restok.
  //  - Item lama tanpa "initial" diberi `legacy: { sejak, ref }`: Stok Awal-nya
  //    diturunkan dari stok tepat sebelum log dimulai, jadi pemanggil harus
  //    menambahkan penjualan sebelum `sejak` (null = belum ada log sama sekali).
  function stockSummary(itemType, { from = null, to = null } = {}) {
    const round = (n) => Math.round(Number(n) * 1e6) / 1e6; // buang noise float (kg/liter)
    const rows = ctx.db.prepare(`
      SELECT base.product_id AS id, f.type AS baseType, f.created_at AS sejak, f.ref AS ref,
             CASE WHEN f.type = 'initial' THEN f.delta WHEN f.type = 'excel' THEN f.stok_after ELSE f.stok_after - f.delta END
               + SUM(CASE WHEN m.type = 'set-awal' THEN m.delta ELSE 0 END) AS stokAwal,
             SUM(CASE WHEN m.type IN ('in', 'web-restock', 'edit', 'adjust')
                       AND (? IS NULL OR datetime(m.created_at) >= datetime(?))
                       AND (? IS NULL OR datetime(m.created_at) < datetime(?))
                      THEN m.delta ELSE 0 END) AS totalRestok
      FROM (SELECT product_id, COALESCE(MAX(CASE WHEN type IN ('initial', 'excel') THEN id END), MIN(id)) AS base_id
            FROM stock_movements WHERE item_type = ? GROUP BY product_id) base
      JOIN stock_movements f ON f.id = base.base_id
      JOIN stock_movements m ON m.product_id = base.product_id AND m.item_type = ? AND m.id >= base.base_id
      GROUP BY base.product_id`).all(from, from, to, to, itemType, itemType);
    const byId = new Map(rows.map((row) => [String(row.id), row]));
    const items = itemType === "bahan"
      ? ctx.db.prepare("SELECT id, stok FROM ingredients").all()
      : ctx.db.prepare("SELECT menu_id AS id, stok FROM products").all();
    const out = {};
    for (const { id, stok } of items) {
      const agg = byId.get(String(id));
      if (stok === null) { out[id] = { stokAwal: null, totalRestok: null }; continue; }
      out[id] = { stokAwal: round(agg ? agg.stokAwal : stok), totalRestok: round(agg ? agg.totalRestok : 0) };
      if (agg?.baseType === "excel") out[id].tersedia = round(stok);
      else if (agg?.baseType !== "initial") {
        // created_at SQLite = UTC tanpa penanda zona.
        out[id].legacy = { sejak: agg ? `${String(agg.sejak).replace(" ", "T")}Z` : null, ref: agg?.ref ?? null };
      }
    }
    return out;
  }

  // ── Stok: helper bersama.
  // Mengembalikan stok untuk item pada transaksi yang di-void. Dipakai oleh
  // kedua cabang trx-void. `menu` opsional: kalau pemanggil sudah memegang
  // array menu (mis. cabang JSON yang baru membacanya), kirim supaya tidak
  // membaca file dua kali. Item dengan `stok === null` (tak terbatas) dan item
  // yang sudah dihapus dari menu DILEWATI. Baris satuan memakai baseQty.
  function restoreStockFromTrx(trx, menu) {
    const list = Array.isArray(menu) ? menu : (ctx.rJSON(ctx.files.menu) || []);
    const items = Array.isArray(trx?.items) ? trx.items : [];
    if (!items.length || !list.length) return { menu: list, restored: 0 };
    let restored = 0;
    const next = list.map((m) => ({ ...m }));
    const nextById = new Map(next.map((m) => [String(m.id), m]));
    for (const it of items) {
      const target = nextById.get(String(it?.id));
      if (!target) continue; // item sudah dihapus dari menu
      if (target.stok === null || target.stok === undefined) continue; // stok tak terbatas
      const qty = Number(it?.baseQty ?? it?.qty) || 0;
      if (qty === 0) continue;
      target.stok = Number(target.stok) + qty;
      restored += qty;
    }
    return { menu: next, restored };
  }

  function register(ipcMain) {
    // ── Menu IPC (Langkah 2). Menu kini di tabel `products`; menu.json tetap
    // ditulis sebagai cermin supaya backup lama & fallback browser tetap jalan.
    ipcMain.handle("menu-load", () => {
      if (!ctx.db) return ctx.rJSON(ctx.files.menu) || [];
      return loadMenuList();
    });
    ipcMain.handle("menu-upsert", (_e, item) => {
      if (!ctx.db) {
        const list = ctx.rJSON(ctx.files.menu) || [];
        const idx = list.findIndex((m) => String(m.id) === String(item?.id));
        if (idx >= 0) list[idx] = { ...item, stok: list[idx].stok }; else list.push(item);
        ctx.atomicWrite(ctx.files.menu, list);
        return { ok: true };
      }
      try { upsertMenuRow(item); return { ok: true, menu: loadMenuList() }; }
      catch (err) { console.error("[menu-upsert] Error:", err.message); return { ok: false, error: err.message }; }
    });
    ipcMain.handle("menu-delete", (_e, id) => {
      if (!ctx.db) { ctx.atomicWrite(ctx.files.menu, (ctx.rJSON(ctx.files.menu) || []).filter((m) => String(m.id) !== String(id))); return { ok: true }; }
      try { ctx.db.prepare("DELETE FROM products WHERE menu_id = ?").run(String(id)); return { ok: true, menu: loadMenuList() }; }
      catch (err) { console.error("[menu-delete] Error:", err.message); return { ok: false, error: err.message }; }
    });
    ipcMain.handle("menu-replace", (_e, list) => {
      if (!ctx.db) { ctx.atomicWrite(ctx.files.menu, list || []); return { ok: true }; }
      try { replaceMenuList(list); return { ok: true, menu: loadMenuList() }; }
      catch (err) { console.error("[menu-replace] Error:", err.message); return { ok: false, error: err.message }; }
    });
    // Import Excel: upsert banyak baris dalam satu transaksi. Fallback JSON
    // (tanpa SQLite) meniru aturan upsertMenuRow: baris existing tidak menimpa
    // stok, baris baru set stok apa adanya.
    ipcMain.handle("menu-bulk-upsert", (_e, items) => {
      const list = Array.isArray(items) ? items : [];
      if (!ctx.db) {
        try {
          const menu = ctx.rJSON(ctx.files.menu) || [];
          const byId = new Map(menu.map((m) => [String(m.id), m]));
          let applied = 0;
          let skipped = 0;
          for (const item of list) {
            if (!item || item.id === undefined || item.id === null) { skipped += 1; continue; }
            const key = String(item.id);
            const existing = byId.get(key);
            if (existing) byId.set(key, { ...item, stok: existing.stok });
            else byId.set(key, item);
            applied += 1;
          }
          ctx.atomicWrite(ctx.files.menu, [...byId.values()]);
          return { ok: true, applied, skipped };
        } catch (err) { console.error("[menu-bulk-upsert] Error:", err.message); return { ok: false, error: err.message }; }
      }
      try {
        const { applied, skipped } = bulkUpsertMenu(list);
        return { ok: true, applied, skipped, menu: loadMenuList() };
      } catch (err) { console.error("[menu-bulk-upsert] Error:", err.message); return { ok: false, error: err.message }; }
    });
    // Renderer memakai ini untuk hold/cancel open bill (temuan 1: stok bill
    // dulu hanya di state React, hilang saat restart).
    ipcMain.handle("apply-stock", (_e, deltas, meta) => {
      try { const stock = applyStockDelta(deltas, meta || {}); return { ok: true, stock }; }
      catch (err) { console.error("[apply-stock] Error:", err.message); return { ok: false, error: err.message }; }
    });

    // ── Langkah 6: stok masuk, opname, riwayat mutasi, set stok.
    // `stock-in` menambah stok (type "in") dan opsional memperbarui harga modal
    // (harga beli terakhir). Tanpa `modalBaru`, modal lama dipertahankan.
    ipcMain.handle("stock-in", (_e, { id, qty, modalBaru, note, actor } = {}) => {
      const addQty = Number(qty) || 0;
      if (!id || addQty <= 0) return { ok: false, error: "qty tidak valid" };
      if (!ctx.db) return { ok: false, error: "database belum siap" };
      try {
        let stock = {};
        const run = ctx.db.transaction(() => {
          stock = applyStockDelta({ [String(id)]: addQty }, { type: "in", ref: null, actor, note });
          if (!Object.keys(stock).length) return;
          const row = ctx.db.prepare("SELECT data FROM products WHERE menu_id = ?").get(String(id));
          if (!row) return;
          const data = JSON.parse(row.data || "{}");
          if (modalBaru !== undefined && modalBaru !== null && modalBaru !== "") {
            const m = parseInt(modalBaru);
            if (!Number.isNaN(m) && m >= 0) { data.modal = m; ctx.db.prepare("UPDATE products SET data = ? WHERE menu_id = ?").run(JSON.stringify(data), String(id)); }
          }
        });
        run();
        if (!Object.keys(stock).length) return { ok: false, error: "item tak ada atau stok tak terbatas" };
        return { ok: true, stock, menu: loadMenuList() };
      } catch (err) { console.error("[stock-in] Error:", err.message); return { ok: false, error: err.message }; }
    });

    // `stock-in-batch` — stok masuk BANYAK menu sekaligus (satu simpan).
    // Dihitung sebagai delta di dalam satu transaksi, jadi aman dipakai saat
    // kasir sedang melayani: tiap baris menambah stok TERKINI, bukan menimpanya.
    // Baris yang gagal (item tak ada / stok tak terbatas / qty invalid) dilaporkan
    // di `skipped` dan tidak mengubah apa pun untuk baris itu.
    ipcMain.handle("stock-in-batch", (_e, { rows, note, actor } = {}) => {
      if (!ctx.db) return { ok: false, error: "database belum siap" };
      const list = Array.isArray(rows) ? rows : [];
      if (!list.length) return { ok: false, error: "Tidak ada baris untuk disimpan" };
      try {
        const stock = {};
        const skipped = [];
        const run = ctx.db.transaction(() => {
          for (const r of list) {
            const addQty = Number(r?.qty) || 0;
            if (r?.id === undefined || r?.id === null || addQty <= 0) { skipped.push({ id: r?.id ?? null, reason: "qty tidak valid" }); continue; }
            const applied = applyStockDelta({ [String(r.id)]: addQty }, { type: "in", ref: null, actor, note });
            if (!Object.keys(applied).length) { skipped.push({ id: r.id, reason: "item tak ada atau stok tak terbatas" }); continue; }
            Object.assign(stock, applied);
            const modalBaru = r?.modalBaru;
            if (modalBaru !== undefined && modalBaru !== null && modalBaru !== "") {
              const m = parseInt(modalBaru);
              if (!Number.isNaN(m) && m >= 0) {
                const row = ctx.db.prepare("SELECT data FROM products WHERE menu_id = ?").get(String(r.id));
                if (row) {
                  const data = JSON.parse(row.data || "{}");
                  data.modal = m;
                  ctx.db.prepare("UPDATE products SET data = ? WHERE menu_id = ?").run(JSON.stringify(data), String(r.id));
                }
              }
            }
          }
        });
        run();
        if (!Object.keys(stock).length) return { ok: false, error: "Tidak ada baris yang bisa diproses", skipped };
        return { ok: true, stock, skipped, menu: loadMenuList() };
      } catch (err) { console.error("[stock-in-batch] Error:", err.message); return { ok: false, error: err.message }; }
    });

    // `stock-opname` menyetel stok fisik hasil hitung (type "opname"). Delta
    // dihitung dari stok sistem saat itu; kalau beda, dicatat sebagai mutasi.
    ipcMain.handle("stock-opname", (_e, rows, meta = {}) => {
      if (!ctx.db) return { ok: false, error: "database belum siap" };
      const list = Array.isArray(rows) ? rows : [];
      try {
        const stock = {};
        const getRow = ctx.db.prepare("SELECT menu_id, stok, data FROM products WHERE menu_id = ?");
        const setRow = ctx.db.prepare("UPDATE products SET stok = ? WHERE menu_id = ?");
        const logRow = ctx.db.prepare(
          "INSERT INTO stock_movements (product_id, nama, type, delta, stok_after, ref, actor, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        );
        const run = ctx.db.transaction(() => {
          for (const r of list) {
            if (!r || r.id === undefined || r.id === null) continue;
            const row = getRow.get(String(r.id));
            if (!row) continue;
            if (row.stok === null || row.stok === undefined) continue;
            const counted = Number(r.counted);
            if (Number.isNaN(counted) || counted < 0) continue;
            const delta = counted - Number(row.stok);
            setRow.run(counted, String(r.id));
            if (delta !== 0) {
              let nama = r.id;
              try { nama = JSON.parse(row.data || "{}").nama || r.id; } catch { /* ignore */ }
              logRow.run(String(r.id), nama, "opname", delta, counted, meta.ref != null ? String(meta.ref) : null, meta.actor != null ? String(meta.actor) : null, meta.note != null ? String(meta.note) : null);
            }
            stock[r.id] = counted;
          }
        });
        run();
        return { ok: true, stock, menu: loadMenuList() };
      } catch (err) { console.error("[stock-opname] Error:", err.message); return { ok: false, error: err.message }; }
    });

    // `stock-summary` — agregat Stok Awal & Total Restok untuk Laporan Stok.
    // range opsional { from, to } (ISO) membatasi Total Restok.
    ipcMain.handle("stock-summary", (_e, itemType, range) => {
      if (itemType !== "menu" && itemType !== "bahan") return { ok: false, error: "Jenis item tidak valid" };
      const from = range?.from || null;
      const to = range?.to || null;
      if ([from, to].some((v) => v !== null && Number.isNaN(Date.parse(v)))) return { ok: false, error: "Rentang tanggal tidak valid" };
      if (!ctx.db) return { ok: false, error: "database belum siap" };
      try { return { ok: true, items: stockSummary(itemType, { from, to }) }; }
      catch (err) { console.error("[stock-summary] Error:", err.message); return { ok: false, error: err.message }; }
    });

    // `stock-movements` — riwayat mutasi MENU. Filter opsional: productId, limit.
    // item_type disaring & dibuang supaya bentuk hasil sama seperti sebelum
    // mutasi bahan baku berbagi tabel ini.
    ipcMain.handle("stock-movements", (_e, { productId = null, limit = 200 } = {}) => {
      if (!ctx.db) return [];
      try {
        const lim = Math.max(1, Math.min(2000, Number(limit) || 200));
        const strip = ({ item_type: _type, ...row }) => row;
        if (productId != null) {
          return ctx.db.prepare("SELECT * FROM stock_movements WHERE item_type = 'menu' AND product_id = ? ORDER BY created_at DESC, id DESC LIMIT ?").all(String(productId), lim).map(strip);
        }
        return ctx.db.prepare("SELECT * FROM stock_movements WHERE item_type = 'menu' ORDER BY created_at DESC, id DESC LIMIT ?").all(lim).map(strip);
      } catch (err) { console.error("[stock-movements] Error:", err.message); return []; }
    });

    // `stock-set` menyetel stok langsung tanpa log — HANYA untuk peralihan
    // null (tak terbatas) ↔ angka, sesuai Langkah 6.
    ipcMain.handle("stock-set", (_e, { id, stok } = {}) => {
      if (!ctx.db) return { ok: false, error: "database belum siap" };
      if (id === undefined || id === null) return { ok: false, error: "id wajib" };
      try {
        const value = stok === null || stok === "" ? null : Number(stok);
        if (value !== null && (Number.isNaN(value) || value < 0)) return { ok: false, error: "stok tidak valid" };
        const info = ctx.db.prepare("UPDATE products SET stok = ? WHERE menu_id = ?").run(value, String(id));
        if (!info.changes) return { ok: false, error: "item tak ada" };
        return { ok: true, stock: { [String(id)]: value }, menu: loadMenuList() };
      } catch (err) { console.error("[stock-set] Error:", err.message); return { ok: false, error: err.message }; }
    });


  }

  return { rowToMenu, upsertMenuRow, loadMenuList, replaceMenuList, bulkUpsertMenu, migrateMenuToProducts, applyStockDelta, applyRemoteMenuRestock, restoreStockFromTrx, stockSummary, register };
}

module.exports = { create };
