// Shift PERBAIKAN-UJI COBA: titik kembali untuk transaksi & stok.
// begin() menyalin data saat shift dimulai, end() mengembalikannya saat shift
// ditutup. Menu, harga, pengaturan, dan pengguna SENGAJA tidak dikembalikan.
// Salinan disimpan di kasir.db, jadi tetap ada bila aplikasi mati di tengah shift.

// Tabel yang dikembalikan utuh.
const FULL_TABLES = ["transactions", "shifts", "trx_deleted", "trx_sync_deleted"];

function create(ctx) {
  const tableExists = (name) => !!ctx.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);

  function sandboxState() {
    if (!ctx.db) return null;
    try {
      if (!tableExists("sbx_state")) return null;
      return ctx.db.prepare("SELECT max_movement, bills FROM sbx_state").get() || null;
    } catch (err) { console.error("[sandbox] state error:", err.message); return null; }
  }
  const sandboxActive = () => !!sandboxState();

  function dropSnapshot() {
    for (const name of [...FULL_TABLES, "products", "ingredients", "state"]) ctx.db.exec(`DROP TABLE IF EXISTS sbx_${name}`);
  }

  function sandboxBegin() {
    if (!ctx.db) return { ok: false, error: "Database tidak tersedia, mode uji coba tidak bisa dimulai" };
    try {
      // Sisa titik kembali tanpa shift (mati tepat saat login): kembalikan dulu.
      if (sandboxActive()) {
        const ended = sandboxEnd();
        if (!ended.ok) return ended;
      }
      ctx.db.transaction(() => {
        dropSnapshot();
        for (const name of FULL_TABLES) ctx.db.exec(`CREATE TABLE sbx_${name} AS SELECT * FROM ${name}`);
        ctx.db.exec("CREATE TABLE sbx_products AS SELECT menu_id AS id, stok FROM products");
        ctx.db.exec("CREATE TABLE sbx_ingredients AS SELECT id, stok, updated_at FROM ingredients");
        ctx.db.exec("CREATE TABLE sbx_state (max_movement INTEGER NOT NULL, bills TEXT NOT NULL)");
        const max = ctx.db.prepare("SELECT COALESCE(MAX(id), 0) AS id FROM stock_movements").get().id;
        ctx.db.prepare("INSERT INTO sbx_state (max_movement, bills) VALUES (?, ?)").run(max, JSON.stringify(ctx.rJSON(ctx.files.bills) || []));
      })();
      return { ok: true };
    } catch (err) {
      console.error("[sandbox] begin error:", err.message);
      return { ok: false, error: err.message };
    }
  }

  // Stok kembali ke salinan; item yang baru dibuat selama uji coba kembali ke
  // stok awal saat item itu dibuat.
  function restoreStock(table, idCol, itemType) {
    ctx.db.exec(`UPDATE ${table} SET stok = (SELECT s.stok FROM sbx_${table} s WHERE s.id = ${table}.${idCol})
      WHERE ${idCol} IN (SELECT id FROM sbx_${table})`);
    ctx.db.exec(`UPDATE ${table} SET stok = COALESCE((SELECT m.delta FROM stock_movements m
        WHERE m.product_id = ${table}.${idCol} AND m.item_type = '${itemType}' AND m.type = 'initial' ORDER BY m.id DESC LIMIT 1), stok)
      WHERE ${idCol} NOT IN (SELECT id FROM sbx_${table}) AND stok IS NOT NULL`);
    // Salinan stok di JSON ikut disamakan (dipakai saat kolom stok NULL).
    ctx.db.exec(`UPDATE ${table} SET data = json_set(data, '$.stok', stok)`);
  }

  function sandboxEnd() {
    if (!ctx.db) return { ok: false, error: "Database tidak tersedia" };
    const state = sandboxState();
    if (!state) return { ok: true, restored: false };
    try {
      ctx.db.transaction(() => {
        for (const name of FULL_TABLES) {
          const cols = ctx.db.prepare(`PRAGMA table_info(sbx_${name})`).all().map((c) => c.name).join(", ");
          // Titik kembali buatan versi lama tidak punya tabel yang lebih baru.
          if (!cols) continue;
          ctx.db.exec(`DELETE FROM ${name}`);
          ctx.db.exec(`INSERT INTO ${name} (${cols}) SELECT ${cols} FROM sbx_${name}`);
        }
        ctx.db.prepare("DELETE FROM stock_movements WHERE id > ? AND type <> 'initial'").run(state.max_movement);
        restoreStock("products", "menu_id", "menu");
        restoreStock("ingredients", "id", "bahan");
        ctx.db.exec("UPDATE ingredients SET updated_at = (SELECT s.updated_at FROM sbx_ingredients s WHERE s.id = ingredients.id) WHERE id IN (SELECT id FROM sbx_ingredients)");
        dropSnapshot();
        // Ditulis sebelum commit: gagal di sini membatalkan semuanya, dan end()
        // aman diulang.
        ctx.atomicWrite(ctx.files.bills, JSON.parse(state.bills));
      })();
      ctx.atomicWrite(ctx.files.menu, ctx.loadMenuList()); // cermin untuk backup lama
      return { ok: true, restored: true };
    } catch (err) {
      console.error("[sandbox] end error:", err.message);
      return { ok: false, error: err.message };
    }
  }

  // Dipanggil saat startup: titik kembali tanpa shift uji coba yang terbuka
  // berarti aplikasi mati di antara begin() dan pembuatan shift.
  function sandboxRecover() {
    if (!sandboxActive()) return;
    const open = (ctx.loadShifts() || []).some((s) => s?.status === "open" && s.jenis === "PERBAIKAN_UJI_COBA");
    if (!open) sandboxEnd();
  }

  function register(ipcMain) {
    ipcMain.handle("sandbox-begin", () => sandboxBegin());
    ipcMain.handle("sandbox-end", () => sandboxEnd());
  }

  return { sandboxActive, sandboxBegin, sandboxEnd, sandboxRecover, register };
}

module.exports = { create };
