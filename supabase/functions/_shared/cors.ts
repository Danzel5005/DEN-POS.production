// CORS untuk Edge Function.
//
// POS (Electron) TIDAK mengirim header Origin, jadi tidak butuh CORS sama
// sekali. Web app Cloudflare memakai RPC database, bukan Edge Function, jadi
// saat ini tidak ada pemanggil dari browser.
//
// Karena itu daftar origin dibatasi (fail-closed): origin di luar daftar tidak
// menerima header Access-Control-Allow-Origin sehingga browser menolaknya.
// Bila kelak ada, set secret `ALLOWED_ORIGINS` (dipisah koma), mis.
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
  }
  return null;
}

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
  });
}

export function fail(error: string, status = 400, extra: Record<string, unknown> = {}): Response {
  return json({ error, ...extra }, status);
}
