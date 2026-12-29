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
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    const apiKey =
      req.headers.get("apikey") ??
      Deno.env.get("SUPABASE_ANON_KEY") ??
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("WELCOME_FROM_EMAIL");

    if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
      return jsonResponse({ error: "Authentication required" }, 401);
    }

    if (!apiKey || !resendKey || !fromEmail) {
      console.error("send-welcome-email: configuration missing", {
        apiKeyPresent: Boolean(apiKey),
        resendKeyPresent: Boolean(resendKey),
        fromEmailPresent: Boolean(fromEmail),
      });
      return jsonResponse({ error: "Welcome email service is not fully configured." }, 500);
    }

    // Validate the caller's access token with Supabase Auth without creating
    // another Supabase client inside the Edge Function.
    const projectUrl = new URL(req.url).origin;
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
      return jsonResponse({ error: "Valid signed-in account required" }, 401);
    }

    const user = await authResponse.json();
    if (typeof user?.email !== "string" || !user.email) {
      return jsonResponse({ error: "The signed-in account has no email address." }, 400);
    }

    const body = await req.json().catch(() => ({}));
    const rawName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const name = escapeHtml(rawName || "there");
    const siteUrl = "https://petroscuriousmind.name.ng";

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
      return jsonResponse({
        error: "Email provider rejected the message",
        details: result,
      }, 502);
    }

    console.log("send-welcome-email: message accepted by Resend");
    return jsonResponse({ success: true, id: result.id });
  } catch (error) {
    console.error("send-welcome-email: unexpected failure", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Welcome email could not be sent. Please try again later." }, 500, origin);
  }
});
