// Validasi baris stok dari POS. Murni, supaya bisa diuji tanpa Deno.

const MAX_USED_IN = 2000;

export interface StockRow {
  id?: string;
  type?: string;
  name?: string;
  unit?: string;
  stock?: number | null;
  minStock?: number;
  updatedAt?: string;
  usedIn?: unknown;
}

/** ID menu pemakai bahan; null bila POS lama tidak mengirimnya. */
function toUsedIn(row: StockRow): string[] | null {
  if (row.type !== "ingredient" || !Array.isArray(row.usedIn)) return null;
  return row.usedIn.slice(0, MAX_USED_IN).map((id) => String(id).slice(0, 200));
}

/** Baris untuk tabel stock_items, atau null bila tidak valid. */
export function toStockItem(row: StockRow, storeId: string, ingredientsEnabled: boolean, now: string) {
  const stock = row.stock === null ? null : Number(row.stock);
  const minStock = Number(row.minStock ?? 0);
  if (!row.id || !row.name || !["ingredient", "menu"].includes(row.type || "") ||
    (stock !== null && (!Number.isFinite(stock) || stock < 0)) || !Number.isFinite(minStock) || minStock < 0) return null;
  if (row.type === "ingredient" && !ingredientsEnabled) return null;
  return {
    store_id: storeId,
    item_type: row.type,
    item_id: String(row.id).slice(0, 200),
    name: String(row.name).slice(0, 200),
    unit: row.unit ? String(row.unit).slice(0, 40) : null,
    current_stock: stock,
    min_stock: minStock,
    pos_updated_at: row.updatedAt || now,
    used_in: toUsedIn(row),
  };
}
