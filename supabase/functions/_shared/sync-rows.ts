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
  const first = await placeRows(db, insertRows);
  if (!first) return { ok: false as const };
  // Nomor yang sama dipakai penjualan lain (dua perangkat satu cabang, atau
  // nomor dipakai ulang setelah hapus): simpan dengan nomor berakhiran, supaya
  // penjualannya tidak hilang dari omzet.
  const second = await placeRows(db, first.collisions.map(renumber));
  if (!second) return { ok: false as const };

  const accepted = first.accepted + second.accepted;
  const updated = first.updated + second.updated;
  // `revisions` memberi tahu POS bahwa server ini menerima perubahan.
  return { ok: true as const, accepted, duplicates: insertRows.length - accepted, updated, revisions: true };
}

// Waktu tanpa zona (dari SQLite) dibaca UTC, sama seperti Postgres.
function instant(value: string | null) {
  if (!value) return null;
  return Date.parse(/(Z|[+-]\d\d(:?\d\d)?)$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
}

const revisionOf = (payload: Record<string, unknown> | undefined) => Date.parse(String(payload?.["syncRev"] ?? "")) || 0;

// Waktu transaksi asli di payload: tidak pernah berubah oleh void, ubah
// kategori, hapus, atau restore, jadi dipakai sebagai identitas penjualan.
const soldAt = (payload: Record<string, unknown> | undefined) =>
  Date.parse(String(payload?.["timestamp"] ?? payload?.["createdAt"] ?? "")) || null;

// Akhiran dari waktu transaksi: kiriman ulang selalu jatuh ke baris yang sama.
function renumber(row: SyncRow): SyncRow {
  const trx_id = `${row.trx_id}~${soldAt(row.payload)!.toString(36).slice(-6)}`;
  return { ...row, trx_id, payload: { ...row.payload, id: trx_id } };
}

interface Stored {
  trx_id: string;
  occurred_at: string | null;
  payload: Record<string, unknown>;
}

// Menyimpan baris baru dan menerapkan revisi. Revisi menimpa baris lama hanya
// jika: (1) POS menandainya dengan syncRev, (2) syncRev-nya lebih baru, dan
// (3) memang penjualan yang sama. POS versi lama tidak mengirim syncRev.
// Hapus di POS (`deletedInPos`) tidak pernah membuat baris baru.
// Balikan: null kalau database gagal; `collisions` = baris yang nomornya sudah
// dipakai penjualan lain.
async function placeRows(db: Db, rows: SyncRow[]) {
  const collisions: SyncRow[] = [];
  let accepted = 0;
  let updated = 0;
  if (rows.length === 0) return { accepted, updated, collisions };

  const fresh = rows.filter((r) => r.payload?.["deletedInPos"] !== true);
  if (fresh.length > 0) {
    // ignoreDuplicates → konflik (store_id, trx_id) dilewati tanpa error.
    const { data, error } = await db
      .from("synced_transactions")
      .upsert(fresh, { onConflict: "store_id,trx_id", ignoreDuplicates: true })
      .select("trx_id");
    if (error) return null;
    accepted = data?.length ?? 0;
  }

  // Dipecah supaya filter `in` tidak membuat URL terlalu panjang.
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { data, error } = await db
      .from("synced_transactions")
      .select("trx_id, occurred_at, payload")
      .eq("store_id", chunk[0].store_id)
      .in("trx_id", chunk.map((r) => r.trx_id));
    if (error) return null;

    const stored = new Map<string, Stored>((data ?? []).map((r: Stored) => [r.trx_id, r]));
    const newer = new Map<string, SyncRow>();
    for (const r of chunk) {
      const old = stored.get(r.trx_id);
      if (!old) continue;
      const [was, now] = [soldAt(old.payload), soldAt(r.payload)];
      const known = was !== null && now !== null;
      if (known && was !== now) {
        collisions.push(r);
        continue;
      }
      // Tanpa waktu di payload (data sangat lama), cocokkan occurred_at.
      if (!known && instant(old.occurred_at) !== instant(r.occurred_at)) continue;
      if (revisionOf(r.payload) > revisionOf(newer.get(r.trx_id)?.payload ?? old.payload)) newer.set(r.trx_id, r);
    }
    if (newer.size === 0) continue;

    // Kolom synced_at tidak ikut dikirim, jadi waktu sync pertama tetap.
    const result = await db.from("synced_transactions").upsert([...newer.values()], { onConflict: "store_id,trx_id" });
    if (result.error) return null;
    updated += newer.size;
  }
  return { accepted, updated, collisions };
}
