// Penyimpanan baris sync-upload. Dipisah dari index.ts supaya bisa dites di
// Vitest (tanpa API Deno).

export interface SyncRow {
  store_id: string;
  device_id: string;
  trx_id: string;
  batch_id: string | null;
  payload: Record<string, unknown>;
  occurred_at: string | null;
}

// deno-lint-ignore no-explicit-any
type Db = any;

export async function storeSyncRows(db: Db, insertRows: SyncRow[]) {
  // ignoreDuplicates → konflik (store_id, trx_id) dilewati tanpa error.
  const { data, error } = await db
    .from("synced_transactions")
    .upsert(insertRows, { onConflict: "store_id,trx_id", ignoreDuplicates: true })
    .select("trx_id");

  if (error) return { ok: false as const };

  const accepted = data?.length ?? 0;
  const inserted = new Set((data ?? []).map((r: { trx_id: string }) => r.trx_id));
  const updated = await applyRevisions(db, insertRows.filter((r) => !inserted.has(r.trx_id)));
  if (updated === null) return { ok: false as const };

  // `revisions` memberi tahu POS bahwa server ini menerima perubahan.
  return { ok: true as const, accepted, duplicates: insertRows.length - accepted, updated, revisions: true };
}

// Waktu tanpa zona (dari SQLite) dibaca UTC, sama seperti Postgres.
function instant(value: string | null) {
  if (!value) return null;
  return Date.parse(/(Z|[+-]\d\d(:?\d\d)?)$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
}

const revisionOf = (payload: Record<string, unknown> | undefined) => Date.parse(String(payload?.["syncRev"] ?? "")) || 0;

// Timpa baris lama hanya jika: (1) POS menandainya sebagai revisi, (2) revisinya
// lebih baru dari yang tersimpan, dan (3) waktu transaksinya sama, yaitu memang
// penjualan yang sama (nomor transaksi bisa kembar antar perangkat).
// POS versi lama tidak pernah mengirim syncRev, jadi perilakunya tidak berubah.
// Balikan: jumlah baris yang diperbarui, atau null kalau database gagal.
async function applyRevisions(db: Db, rows: SyncRow[]): Promise<number | null> {
  const revised = rows.filter((r) => revisionOf(r.payload) > 0);
  let updated = 0;
  // Dipecah supaya filter `in` tidak membuat URL terlalu panjang.
  for (let i = 0; i < revised.length; i += 100) {
    const chunk = revised.slice(i, i + 100);
    const { data, error } = await db
      .from("synced_transactions")
      .select("trx_id, occurred_at, payload")
      .eq("store_id", chunk[0].store_id)
      .in("trx_id", chunk.map((r) => r.trx_id));
    if (error) return null;

    const stored = new Map<string, { occurred_at: string | null; payload: Record<string, unknown> }>(
      (data ?? []).map((r: { trx_id: string; occurred_at: string | null; payload: Record<string, unknown> }) => [r.trx_id, r]),
    );
    const newer = chunk.filter((r) => {
      const old = stored.get(r.trx_id);
      return !!old && instant(old.occurred_at) === instant(r.occurred_at) && revisionOf(r.payload) > revisionOf(old.payload);
    });
    if (newer.length === 0) continue;

    // Kolom synced_at tidak ikut dikirim, jadi waktu sync pertama tetap.
    const result = await db.from("synced_transactions").upsert(newer, { onConflict: "store_id,trx_id" });
    if (result.error) return null;
    updated += newer.length;
  }
  return updated;
}
