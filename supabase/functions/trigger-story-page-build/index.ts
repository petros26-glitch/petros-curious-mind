import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://petroscuriousmind.name.ng",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin"
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    if (req.headers.get("origin") !== "https://petroscuriousmind.name.ng") {
      return new Response(null, { status: 403, headers: corsHeaders });
    }
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (req.headers.get("origin") !== "https://petroscuriousmind.name.ng") {
    return json({ error: "Origin not allowed" }, 403);
  }

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return json({ error: "Sign-in required" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const githubToken = Deno.env.get("GITHUB_ACTIONS_TOKEN");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !githubToken) {
    return json({ error: "Publishing automation is not fully configured. Check its server-side secrets." }, 500);
  }

  try {
    const userResponse = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: anonKey, Authorization: authorization }
    });
    if (!userResponse.ok) return json({ error: "Your sign-in session is invalid or expired." }, 401);
    const user = await userResponse.json();
    if (!user?.id) return json({ error: "Unable to verify your account." }, 401);

    const roleUrl = new URL(supabaseUrl + "/rest/v1/user_roles");
    roleUrl.searchParams.set("select", "id");
    roleUrl.searchParams.set("user_id", "eq." + user.id);
    roleUrl.searchParams.set("role", "eq.admin");
    roleUrl.searchParams.set("limit", "1");
    const roleResponse = await fetch(roleUrl, {
      headers: { apikey: serviceRoleKey, Authorization: "Bearer " + serviceRoleKey }
    });
    if (!roleResponse.ok) return json({ error: "Administrator permission could not be verified." }, 500);
    const roles = await roleResponse.json();
    if (!Array.isArray(roles) || roles.length === 0) return json({ error: "Administrator access required." }, 403);

    const dispatch = await fetch("https://api.github.com/repos/petros26-glitch/petros-curious-mind/actions/workflows/refresh-sitemap.yml/dispatches", {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + githubToken,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ ref: "main" })
    });
    if (dispatch.status !== 204) {
      const detail = await dispatch.text();
      console.error("GitHub workflow dispatch failed:", dispatch.status, detail);
      return json({ error: "GitHub did not accept the page-generation request.", githubStatus: dispatch.status }, 502);
    }
    return json({ success: true, message: "Static story page generation has started." }, 202);
  } catch (error) {
    console.error("Publishing automation error:", error);
    return json({ error: "Unable to start static story page generation." }, 500);
  }
});