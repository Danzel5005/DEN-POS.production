<<<<<<< HEAD
// CORS untuk Edge Functions. POS (Electron) tidak butuh CORS, tapi web-app
// dan pengujian lewat browser butuh ini.
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-device-id, x-device-timestamp, x-device-nonce, x-device-signature",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function handlePreflight(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
=======
// CORS untuk Edge Function.
//
// POS (Electron) TIDAK mengirim header Origin, jadi tidak butuh CORS sama
// sekali. Yang butuh CORS hanya pemanggilan dari browser (submit-attendance
// dari web app Cloudflare).
//
// Karena itu daftar origin dibatasi (fail-closed): origin di luar daftar tidak
// menerima header Access-Control-Allow-Origin sehingga browser menolaknya.
// Set secret `ALLOWED_ORIGINS` (dipisah koma) saat deploy produksi, mis.
//   supabase secrets set ALLOWED_ORIGINS="https://den-pos-monitoring.<sub>.workers.dev"
// Default hanya localhost agar `vite dev` tetap jalan.

const DEFAULT_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];

export function allowedOrigins(): string[] {
  const raw = Deno.env.get("ALLOWED_ORIGINS");
  const list = (raw ? raw.split(",") : DEFAULT_ORIGINS)
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return list.length ? list : DEFAULT_ORIGINS;
}

/** Header CORS hanya untuk origin yang terdaftar. */
export function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-device-id, x-device-timestamp, x-device-nonce, x-device-signature",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  };
  if (origin && allowedOrigins().includes(origin.replace(/\/+$/, ""))) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

export function handlePreflight(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
>>>>>>> Multi-Branch-Store
  }
  return null;
}

<<<<<<< HEAD
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
=======
/** Tempel header CORS origin-aware pada response handler. */
export function withCors(req: Request, res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [key, value] of Object.entries(corsHeaders(req.headers.get("Origin")))) {
    headers.set(key, value);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
>>>>>>> Multi-Branch-Store
  });
}

export function fail(error: string, status = 400, extra: Record<string, unknown> = {}): Response {
  return json({ error, ...extra }, status);
}
