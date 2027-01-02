import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://petroscuriousmind.name.ng",
  "https://www.petroscuriousmind.name.ng",
  "https://petros-curious-mind-test.onrender.com",
]);

function corsHeaders(origin: string | null) {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Cache-Control": "no-store",
  };
  if (origin && allowedOrigins.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(body: Record<string, unknown>, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const headers = corsHeaders(origin);
  if (req.method === "OPTIONS") {
    if (!origin || !allowedOrigins.has(origin)) return new Response("Origin not allowed.", { status: 403, headers });
    return new Response("ok", { status: 204, headers });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, headers);
  if (origin && !allowedOrigins.has(origin)) return json({ error: "Origin not allowed." }, 403, headers);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    let anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!anonKey) {
      const publishableKeys = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
      if (publishableKeys) {
        try {
          const parsed = JSON.parse(publishableKeys);
          anonKey = typeof parsed.default === "string" ? parsed.default : null;
        } catch { anonKey = undefined; }
      }
    }
    let serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!serviceKey) {
      const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
      if (secretKeys) {
        try {
          const parsed = JSON.parse(secretKeys);
          serviceKey = typeof parsed.default === "string" ? parsed.default : null;
        } catch { serviceKey = undefined; }
      }
    }
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return json({ error: "Account deletion is not configured on the server." }, 500, headers);
    }

    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) {
      return json({ error: "Please sign in to your account before deleting it." }, 401, headers);
    }
    const token = authorization.slice(7).trim();
    if (!token) return json({ error: "Please sign in to your account before deleting it." }, 401, headers);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser(token);
    if (userError || !user?.email) {
      return json({ error: "Your session could not be verified. Please sign in and try again." }, 401, headers);
    }

    let body: { password?: unknown };
    try { body = await req.json(); } catch {
      return json({ error: "Enter your current password to confirm account deletion." }, 400, headers);
    }
    if (typeof body.password !== "string" || body.password.length < 1 || body.password.length > 1024) {
      return json({ error: "Enter your current password to confirm account deletion." }, 400, headers);
    }

    // Verify the password server-side without changing the user's browser session.
    const passwordClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: verified, error: passwordError } = await passwordClient.auth.signInWithPassword({
      email: user.email,
      password: body.password,
    });
    if (passwordError || verified.user?.id !== user.id) {
      return json({ error: "Your current password is incorrect. Your account has not been changed." }, 401, headers);
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: roles, error: rolesError } = await adminClient
      .from("user_roles").select("role").eq("user_id", user.id);
    if (rolesError) throw new Error("We could not verify your account permissions. Please try again later.");

    if ((roles || []).some((item) => item.role === "admin")) {
      const { data: admins, error: adminsError } = await adminClient
        .from("user_roles").select("user_id").eq("role", "admin");
      if (adminsError) throw new Error("We could not verify administrator access. Please try again later.");
      if ((admins || []).length <= 1) {
        return json({
          error: "This is the only administrator account. Add another administrator before deleting this account, so the website can still be managed."
        }, 409, headers);
      }
    }

    // Delete the Auth user once. Verified foreign keys clean up personal records atomically:
    // comments, likes, profile, saved stories and roles cascade; authored stories and audit links are preserved with owner fields set to null.
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);
    if (deleteError) {
      console.error("Account deletion failed:", deleteError.message);
      return json({ error: "We could not complete account deletion. Your account may still exist; please contact support before retrying." }, 409, headers);
    }

    return json({ success: true, message: "Your account and personal records have been permanently deleted." }, 200, headers);
  } catch (error) {
    console.error("Account deletion error:", error instanceof Error ? error.message : "Unknown error");
    return json({ error: error instanceof Error ? error.message : "Unexpected account deletion error." }, 500, headers);
  }
});
