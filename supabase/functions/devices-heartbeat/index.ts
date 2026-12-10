<<<<<<< HEAD
import { handlePreflight, json, fail } from "../_shared/cors.ts";
=======
import { handlePreflight, json, fail, withCors } from "../_shared/cors.ts";
>>>>>>> Multi-Branch-Store
import { serviceClient } from "../_shared/supabase.ts";
import { verifySignedRequest } from "../_shared/verify.ts";

// POST /devices-heartbeat
// Body: { deviceId, at }
// Menandai device online. Ringan — tidak dipakai untuk polling pairing
// (itu tugas devices-status).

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

  const rawBody = await req.text();

<<<<<<< HEAD
  const verified = await verifySignedRequest(req, rawBody, {});
=======
  const verified = await verifySignedRequest(req, rawBody, { rateLimitPerMinute: 60 });
>>>>>>> Multi-Branch-Store
  if (!verified.ok) return fail(verified.error || "UNAUTHORIZED", verified.status || 401);

  const db = serviceClient();
  const { error } = await db
    .from("devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("device_id", verified.device!.device_id);
<<<<<<< HEAD
  if (error) return fail("DB_ERROR", 500, { detail: error.message });

  return json({ ok: true });
});
=======
  if (error) return fail("DB_ERROR", 500);

  return json({ ok: true });
}
>>>>>>> Multi-Branch-Store
