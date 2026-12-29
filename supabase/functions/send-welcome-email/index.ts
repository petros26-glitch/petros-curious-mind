const allowedOrigins = new Set([
  "https://petroscuriousmind.name.ng",
  "https://www.petroscuriousmind.name.ng",
  "https://petros-curious-mind-test.onrender.com",
]);

function corsHeaders(origin: string | null) {
  const allowedOrigin = origin && allowedOrigins.has(origin)
    ? origin
    : "https://petroscuriousmind.name.ng";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(body: Record<string, unknown>, status = 200, origin: string | null = null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}



function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] ?? char);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    if (!origin || !allowedOrigins.has(origin)) {
      return new Response("Origin not allowed.", { status: 403, headers: corsHeaders(null) });
    }
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, origin);
  }
  if (!origin || !allowedOrigins.has(origin)) {
    return jsonResponse({ error: "Origin not allowed." }, 403, origin);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    const apiKey =
      req.headers.get("apikey") ??
      Deno.env.get("SUPABASE_ANON_KEY") ??
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("WELCOME_FROM_EMAIL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
      return jsonResponse({ error: "Authentication required" }, 401, origin);
    }

    if (!apiKey || !resendKey || !fromEmail || !serviceRoleKey) {
      console.error("send-welcome-email: configuration missing", {
        apiKeyPresent: Boolean(apiKey),
        resendKeyPresent: Boolean(resendKey),
        fromEmailPresent: Boolean(fromEmail),
        rateLimitKeyPresent: Boolean(serviceRoleKey),
      });
      return jsonResponse({ error: "Welcome email service is not fully configured." }, 500, origin);
    }

    // Validate the caller's access token with Supabase Auth without creating
    // another Supabase client inside the Edge Function.
    const projectUrl = (Deno.env.get("SUPABASE_URL") || new URL(req.url).origin).replace(/\/$/, "");
    const authResponse = await fetch(`${projectUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: apiKey,
        Authorization: authHeader,
      },
    });

    if (!authResponse.ok) {
      console.error("send-welcome-email: Supabase Auth rejected the token", {
        status: authResponse.status,
      });
      return jsonResponse({ error: "Valid signed-in account required" }, 401, origin);
    }

    const user = await authResponse.json();
    if (typeof user?.email !== "string" || !user.email) {
      return jsonResponse({ error: "The signed-in account has no email address." }, 400, origin);
    }

    const contentLength = Number(req.headers.get("content-length") || 0);
    if (contentLength > 2000) return jsonResponse({ error: "Request is too large." }, 413, origin);
    const body = await req.json().catch(() => ({}));
    const rawName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    if (rawName.length > 80) return jsonResponse({ error: "Name is too long." }, 400, origin);
    const name = escapeHtml(rawName || "there");
    const siteUrl = "https://petroscuriousmind.name.ng";

    // Limit each account to two welcome-email attempts per hour. The key is
    // an HMAC of the user ID, so raw account identifiers are never stored.
    const encoder = new TextEncoder();
    const hmacKey = await crypto.subtle.importKey(
      "raw",
      encoder.encode(serviceRoleKey),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign("HMAC", hmacKey, encoder.encode("welcome:" + user.id));
    const keyHash = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const rateResponse = await fetch(projectUrl + "/rest/v1/rpc/consume_contact_rate_limit", {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: "Bearer " + serviceRoleKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_key_hash: keyHash, p_window_seconds: 3600, p_max_requests: 2 }),
    });
    const rateResult = await rateResponse.json().catch(() => null);
    if (!rateResponse.ok || !Array.isArray(rateResult) || typeof rateResult[0]?.allowed !== "boolean") {
      console.error("send-welcome-email: account rate limit could not be verified", { status: rateResponse.status });
      return jsonResponse({ error: "Welcome email service is temporarily unavailable." }, 503, origin);
    }
    if (!rateResult[0].allowed) {
      return jsonResponse({ error: "A welcome email was already requested recently. Please try again later." }, 429, origin);
    }

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [user.email],
        subject: "Welcome to Petros Curious Mind",
        html: `<!doctype html><html><body style="margin:0;background:#f7f1e5;color:#342d24;font-family:Georgia,serif;padding:32px"><div style="max-width:600px;margin:auto;background:#fbf7ee;padding:32px;border:1px solid #ded2bd;border-radius:12px"><p style="color:#68734b;letter-spacing:2px;text-transform:uppercase;font:12px Arial,sans-serif">Petros Curious Mind</p><h1 style="font-weight:normal">Welcome, ${name}.</h1><p>We're glad you're here. Step into a world of folklore, timeless tales and the stories passed from one generation to another.</p><p>Discover the story behind every story.</p><p><a href="${siteUrl}" style="display:inline-block;background:#68734b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px">Explore stories</a></p><p style="font-size:13px;color:#766b5c">The Petros Curious Mind team</p></div></body></html>`,
        text: `Welcome, ${rawName || "there"}.\n\nWe're glad you're here. Step into a world of folklore, timeless tales and the stories passed from one generation to another.\n\nDiscover the story behind every story.\n\nExplore stories: ${siteUrl}\n\nThe Petros Curious Mind team`,
      }),
    });

    const result = await emailResponse.json().catch(() => ({}));
    if (!emailResponse.ok) {
      console.error("send-welcome-email: Resend rejected the message", {
        status: emailResponse.status,
        error: result?.message ?? result?.name ?? "Provider error",
      });
      return jsonResponse({ error: "The welcome email could not be sent right now." }, 502, origin);
    }

    console.log("send-welcome-email: message accepted by Resend");
    return jsonResponse({ success: true, id: result.id }, 200, origin);
  } catch (error) {
    console.error("send-welcome-email: unexpected failure", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Welcome email could not be sent. Please try again later." }, 500, origin);
  }
});
