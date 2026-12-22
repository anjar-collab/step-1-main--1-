import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export type AuthResult =
  | { ok: true; userId: string; supabase: SupabaseClient }
  | { ok: false; response: Response };

/** Verifies the caller's Supabase bearer token for API routes. */
export async function authenticateRequest(request: Request): Promise<AuthResult> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) {
    return { ok: false, response: jsonResponse({ error: "Anda harus masuk terlebih dahulu." }, 401) };
  }

  const supabaseUrl = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
  const supabaseKey =
    process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!supabaseUrl || !supabaseKey) {
    return { ok: false, response: jsonResponse({ error: "Backend belum dikonfigurasi." }, 500) };
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: `Bearer ${token}`, apikey: supabaseKey } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return { ok: false, response: jsonResponse({ error: "Sesi tidak valid. Silakan masuk lagi." }, 401) };
  }

  return { ok: true, userId: data.user.id, supabase };
}