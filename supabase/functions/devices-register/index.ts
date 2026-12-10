<<<<<<< HEAD
import { corsHeaders, handlePreflight, json, fail } from "../_shared/cors.ts";
=======
import { handlePreflight, fail, json, withCors } from "../_shared/cors.ts";
>>>>>>> Multi-Branch-Store
import { serviceClient } from "../_shared/supabase.ts";
import { sha256Hex, verifySignedRequest } from "../_shared/verify.ts";

// POST /devices-register
// Body: { deviceId, deviceName, platform?, appVersion?, secretProof? }
//
// Alur:
//   1. Verifikasi tanda tangan. Device baru belum ada di DB → `allowUnregistered`
//      + `keyOverride` = signing key yang diklaim di body.
//   2. Upsert device (status pending bila baru). Simpan credential_hash.
//   3. Buat pairing code (acak, disimpan sebagai hash), berlaku 10 menit.
//   4. Kembalikan pairing_code, expires_at, qr_payload.
//
// Idempoten: memanggil ulang akan membuat pairing code BARU (kode lama tetap
// valid sampai kedaluwarsa) dan menyegarkan nama device + last credential.

const PAIRING_TTL_MINUTES = 10;
// Alfabet tanpa karakter ambigu (0/O, 1/I/L).
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 8;

function generatePairingCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return out;
}

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
<<<<<<< HEAD
=======
  const res = await handle(req);
  return withCors(req, res);
});

async function handle(req: Request): Promise<Response> {
>>>>>>> Multi-Branch-Store
  if (req.method !== "POST") return fail("METHOD_NOT_ALLOWED", 405);

  // WAJIB: raw body (bukan req.json()) agar signature cocok.
  const rawBody = await req.text();

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody || "{}");
  } catch {
    return fail("INVALID_JSON", 400);
  }

  const deviceId = String(body.deviceId || "").trim();
  if (!/^dev_[0-9a-f]{16}$/.test(deviceId)) return fail("INVALID_DEVICE_ID", 400);

  // Kandidat signing key: POS mengirim sha256(device_secret) sebagai proof.
  const claimedKey = String(body.secretProof || body.credentialHash || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(claimedKey)) return fail("INVALID_SECRET_PROOF", 400);

<<<<<<< HEAD
=======
  const db = serviceClient();

  // Perangkat yang SUDAH terdaftar diverifikasi terhadap credential di DB,
  // bukan terhadap key kiriman body — tanpa ini siapa pun bisa mendaftarkan
  // ulang device milik orang lain dan mengganti credential-nya.
  const { data: existing, error: lookupError } = await db
    .from("devices")
    .select("device_id, status, credential_hash, store_id")
    .eq("device_id", deviceId)
    .maybeSingle();
  if (lookupError) return fail("DB_ERROR", 500);

  let isReRegistration = false;
  if (existing) {
    if (existing.credential_hash !== claimedKey) {
      // Kredensial berbeda: hanya boleh bila device sudah di-revoke DAN belum
      // terikat cabang (registrasi ulang setelah rotate di POS).
      if (existing.store_id || existing.status !== "revoked") {
        return fail("DEVICE_CREDENTIAL_MISMATCH", 403);
      }
    }
    isReRegistration = true;
  }

>>>>>>> Multi-Branch-Store
  // Verifikasi tanda tangan memakai kandidat key (device mungkin belum terdaftar).
  const verified = await verifySignedRequest(req, rawBody, {
    allowUnregistered: true,
    keyOverride: claimedKey,
<<<<<<< HEAD
  });
  if (!verified.ok) return fail(verified.error || "UNAUTHORIZED", verified.status || 401);

  const db = serviceClient();

  // Device yang sudah ada: kalau statusnya revoked, jangan diam-diam aktifkan.
  const { data: existing } = await db
    .from("devices")
    .select("device_id, status, credential_hash")
    .eq("device_id", deviceId)
    .maybeSingle();

  if (existing?.status === "revoked" && existing.credential_hash !== claimedKey) {
    // Kredensial berbeda dari yang di-revoke → tolak (harus admin yang buka).
    return fail("DEVICE_REVOKED", 403);
  }

  const nowIso = new Date().toISOString();
  const upsertRow = {
=======
    rateLimitPerMinute: 20,
  });
  if (!verified.ok) return fail(verified.error || "UNAUTHORIZED", verified.status || 401);

  const nowIso = new Date().toISOString();
  const upsertRow: Record<string, unknown> = {
>>>>>>> Multi-Branch-Store
    device_id: deviceId,
    device_name: String(body.deviceName || "Perangkat POS").slice(0, 120),
    credential_hash: claimedKey,
    last_seen_at: nowIso,
  };
<<<<<<< HEAD
=======
  // Jangan paksa cabang kembali ke NULL: pairing manual milik admin cabang.
  if (!existing) upsertRow.store_id = null;
>>>>>>> Multi-Branch-Store

  const { error: upsertErr } = await db
    .from("devices")
    .upsert(upsertRow, { onConflict: "device_id" });
<<<<<<< HEAD
  if (upsertErr) return fail("DB_UPSERT_FAILED", 500, { detail: upsertErr.message });

  // Buat pairing code baru.
=======
  if (upsertErr) return fail("DB_UPSERT_FAILED", 500);

  // Buat pairing code baru. Kode lama yang belum dipakai dibatalkan agar
  // hanya satu kode aktif per perangkat (permukaan serangan lebih kecil).
>>>>>>> Multi-Branch-Store
  const code = generatePairingCode();
  const codeHash = await sha256Hex(code);
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MINUTES * 60 * 1000).toISOString();

<<<<<<< HEAD
=======
  const { error: retireErr } = await db
    .from("pairing_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("device_id", deviceId)
    .is("used_at", null);
  if (retireErr) return fail("DB_CODE_FAILED", 500);

>>>>>>> Multi-Branch-Store
  const { error: codeErr } = await db.from("pairing_codes").insert({
    device_id: deviceId,
    code_hash: codeHash,
    expires_at: expiresAt,
  });
<<<<<<< HEAD
  if (codeErr) return fail("DB_CODE_FAILED", 500, { detail: codeErr.message });
=======
  if (codeErr) return fail("DB_CODE_FAILED", 500);

  console.log("[devices-register] code issued", { deviceId, isReRegistration });
>>>>>>> Multi-Branch-Store

  return json({
    ok: true,
    deviceId,
    pairing_code: code,
    expires_at: expiresAt,
    qr_payload: `denpos://pair?code=${code}`,
  });
<<<<<<< HEAD
});
=======
}
>>>>>>> Multi-Branch-Store
