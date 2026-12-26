import { handlePreflight, json, fail, withCors } from "../_shared/cors.ts";
import { serviceClient } from "../_shared/supabase.ts";
import { verifySignedRequest } from "../_shared/verify.ts";
import { storeSyncRows } from "../_shared/sync-rows.ts";

// POST /sync-upload
// Body: { deviceId, batchId, kind, sentAt, rows: [{ id, occurredAt, payload }] }
//
// Menyimpan transaksi secara idempoten: unique (store_id, trx_id), sehingga
// retry tidak menggandakan data. Duplikat diabaikan, kecuali revisi yang lebih
// baru (void, Kode & Kategori, pelunasan, hapus) dan nomor kembar milik
// penjualan lain: lihat ../_shared/sync-rows.ts.
//
// Balikan: { ok, accepted, duplicates, total, updated, revisions }

interface Row {
  id?: string | number;
  occurredAt?: string;
  payload?: unknown;
}

const MAX_ROWS = 2000;

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  const res = await handle(req);
  return withCors(req, res);
});

async function handle(req: Request): Promise<Response> {
  if (req.method !== "POST") return fail("METHOD_NOT_ALLOWED", 405);

  // WAJIB raw body — signature dihitung atas string ini.
  const rawBody = await req.text();

  let body: { batchId?: string; kind?: string; rows?: Row[] };
  try {
    body = JSON.parse(rawBody || "{}");
  } catch {
    return fail("INVALID_JSON", 400);
  }

  // Hitungan dipakai bersama semua endpoint; polling pairing saja ±18/menit.
  const verified = await verifySignedRequest(req, rawBody, { rateLimitPerMinute: 60 });
  if (!verified.ok) return fail(verified.error || "UNAUTHORIZED", verified.status || 401);

  const device = verified.device!;
  // store_id SELALU dari hasil verifikasi device, bukan dari body request.
  if (!device.store_id) return fail("DEVICE_NOT_PAIRED", 403);

  const rows = Array.isArray(body.rows) ? body.rows.slice(0, MAX_ROWS) : [];
  if (rows.length === 0) return json({ ok: true, accepted: 0, duplicates: 0, total: 0, revisions: true });

  const batchId = typeof body.batchId === "string" ? body.batchId : null;

  // Susun baris untuk insert. `payload` = objek transaksi utuh dari POS.
  const insertRows = rows.map((r) => ({
    store_id: device.store_id,
    device_id: device.device_id,
    trx_id: String(r.id ?? r.payload?.["id"] ?? ""),
    batch_id: batchId,
    payload: (r.payload ?? r) as Record<string, unknown>,
    occurred_at: r.occurredAt || null,
  })).filter((r) => r.trx_id);

  if (insertRows.length === 0) return json({ ok: true, accepted: 0, duplicates: 0, total: 0 });

  const db = serviceClient();

  const stored = await storeSyncRows(db, insertRows);
  if (!stored.ok) return fail("DB_UPSERT_FAILED", 500);
  const { accepted, duplicates, updated } = stored;

  await db.from("devices").update({ last_seen_at: new Date().toISOString() }).eq("device_id", device.device_id);

  return json({ ok: true, accepted, duplicates, updated, revisions: true, total: insertRows.length });
}
