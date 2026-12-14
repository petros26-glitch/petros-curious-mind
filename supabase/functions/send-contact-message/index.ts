import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const allowedOrigins = new Set([
  "https://petroscuriousmind.name.ng",
  "https://www.petroscuriousmind.name.ng",
  "https://petros-curious-mind-test.onrender.com",
]);

const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

async function getRateLimitKey(ip: string): Promise<string> {
  if (!serviceRoleKey) throw new Error("Contact rate-limit service is not configured.");
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(serviceRoleKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(ip));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function consumeContactRateLimit(ip: string): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Contact rate-limit service is not configured.");
  const keyHash = await getRateLimitKey(ip);
  const response = await fetch(supabaseUrl + "/rest/v1/rpc/consume_contact_rate_limit", {
    method: "POST",
    headers: { apikey: serviceRoleKey, Authorization: "Bearer " + serviceRoleKey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_key_hash: keyHash, p_window_seconds: 600, p_max_requests: 3 }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(payload) || typeof payload[0]?.allowed !== "boolean") {
    throw new Error("Persistent contact rate limiting could not be verified.");
  }
  return { allowed: payload[0].allowed, retryAfterSeconds: Number(payload[0].retry_after_seconds) || 0 };
}

const makeHeaders = (origin: string | null) => {
  const headers = new Headers({
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  });
  if (origin && allowedOrigins.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
};
const json = (body: unknown, status: number, headers: Headers) => {
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch] ?? ch));

async function readJsonBodyLimited(req: Request, maxBytes: number): Promise<any> {
  const declaredLength = req.headers.get("content-length");
  if (declaredLength) {
    const parsedLength = Number(declaredLength);
    if (!Number.isFinite(parsedLength) || parsedLength < 0) throw new Error("INVALID_CONTENT_LENGTH");
    if (parsedLength > maxBytes) throw new Error("BODY_TOO_LARGE");
  }

  const reader = req.body?.getReader();
  if (!reader) throw new Error("INVALID_JSON");
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      throw new Error("BODY_TOO_LARGE");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("INVALID_JSON");
  }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const headers = makeHeaders(origin);
  if (req.method === "OPTIONS") {
    if (!origin || !allowedOrigins.has(origin)) return new Response("Origin not allowed.", { status: 403, headers });
    return new Response("ok", { headers });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, headers);
  if (!origin || !allowedOrigins.has(origin)) return json({ error: "Origin not allowed." }, 403, headers);

  try {
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("WELCOME_FROM_EMAIL");
    if (!resendKey || !fromEmail) {
      console.error("Contact email is missing Resend configuration.");
      return json({ error: "The message service is temporarily unavailable. Please try again later." }, 503, headers);
    }

    let body: any;
    try {
      body = await readJsonBodyLimited(req, 16000);
    } catch (error) {
      if (error instanceof Error && error.message === "BODY_TOO_LARGE") {
        return json({ error: "Message is too large." }, 413, headers);
      }
      return json({ error: "Please send a valid message." }, 400, headers);
    }
    const name = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const honeypot = typeof body.company === "string" ? body.company.trim() : "";
    if (honeypot) return json({ success: true }, 200, headers);
    if (name.length < 2 || name.length > 80) return json({ error: "Enter a name between 2 and 80 characters." }, 400, headers);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter a valid email address." }, 400, headers);
    if (subject.length < 2 || subject.length > 120 || /[\r\n]/.test(subject)) return json({ error: "Enter a valid subject between 2 and 120 characters." }, 400, headers);
    if (message.length < 10 || message.length > 5000) return json({ error: "Your message must be between 10 and 5,000 characters." }, 400, headers);

    const clientIp = req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip");
    if (!clientIp) {
      console.error("Contact message rejected because the trusted proxy did not provide a client IP.");
      return json({ error: "The message service is temporarily unavailable. Please try again later." }, 503, headers);
    }

    let rateLimit: { allowed: boolean; retryAfterSeconds: number };
    try {
      rateLimit = await consumeContactRateLimit(clientIp);
    } catch (error) {
      console.error("Persistent contact rate limiting failed:", error);
      return json({ error: "The message service is temporarily unavailable. Please try again later." }, 503, headers);
    }
    if (!rateLimit.allowed) {
      headers.set("Retry-After", String(Math.max(1, rateLimit.retryAfterSeconds)));
      return json({ error: "Please wait a few minutes before sending another message." }, 429, headers);
    }

    const safeName = escapeHtml(name);
    const safeEmail = escapeHtml(email);
    const safeSubject = escapeHtml(subject);
    const safeMessage = escapeHtml(message).replace(/\r?\n/g, "<br>");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + resendKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromEmail,
        to: ["petroscuriousmind1@gmail.com"],
        reply_to: email,
        subject: "Website message: " + subject,
        html: '<!doctype html><html><body style="font-family:Arial,sans-serif;color:#342d24;background:#f7f1e5;padding:24px"><div style="max-width:620px;margin:auto;background:#fbf7ee;border:1px solid #ded2bd;border-radius:12px;padding:28px"><p style="color:#68734b;font-weight:bold;letter-spacing:1px">PETROS CURIOUS MIND · NEW MESSAGE</p><h2>' + safeSubject + '</h2><p><strong>From:</strong> ' + safeName + '</p><p><strong>Email:</strong> ' + safeEmail + '</p><hr style="border:0;border-top:1px solid #ded2bd;margin:22px 0"><p style="line-height:1.7">' + safeMessage + '</p></div></body></html>',
        text: "New website message\n\nFrom: " + name + "\nEmail: " + email + "\nSubject: " + subject + "\n\n" + message,
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("Resend rejected contact message:", result);
      return json({ error: "Your message could not be delivered right now. Please try again later." }, 502, headers);
    }
    return json({ success: true }, 200, headers);
  } catch (error) {
    console.error("Contact function error:", error);
    return json({ error: "Something went wrong. Please try again." }, 500, headers);
  }
});