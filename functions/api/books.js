const MAX_BYTES = 4 * 1024 * 1024;
const TTL_SECONDS = 30 * 24 * 60 * 60;
const ALLOWED_ORIGINS = new Set([
  "https://mamchkin-papchkin-books.pages.dev",
  "https://ruslanbabanov888-dev.github.io"
]);

function corsHeaders(origin) {
  const headers = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400"
  };
  if (ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(data, status, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}

export async function onRequestOptions({ request }) {
  const origin = request.headers.get("Origin") || "";
  return new Response(null, {
    status: 204,
    headers: corsHeaders(origin)
  });
}

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin") || "";
  const headers = corsHeaders(origin);

  if (!ALLOWED_ORIGINS.has(origin)) {
    return json({ error: "Origin is not allowed." }, 403, headers);
  }
  if (!env.BOOKS || !env.TURNSTILE_SECRET) {
    return json({ error: "Storage or upload protection is not configured." }, 503, headers);
  }

  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > MAX_BYTES + 16000) {
    return json({ error: "The book is too large. Maximum size is 4 MiB." }, 413, headers);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Invalid request." }, 400, headers);
  }

  const html = payload && typeof payload.html === "string" ? payload.html : "";
  const turnstileToken = payload && typeof payload.turnstileToken === "string" ? payload.turnstileToken : "";
  const size = new TextEncoder().encode(html).byteLength;

  if (!html || size > MAX_BYTES || !/^<!doctype html/i.test(html.trim())) {
    return json({ error: "A valid HTML book up to 4 MiB is required." }, 400, headers);
  }
  if (!turnstileToken || turnstileToken.length > 4096) {
    return json({ error: "Please complete the anti-bot check." }, 400, headers);
  }

  const form = new URLSearchParams();
  form.set("secret", env.TURNSTILE_SECRET);
  form.set("response", turnstileToken);
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) form.set("remoteip", ip);

  let verification;
  try {
    const verifyResponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form
    });
    verification = await verifyResponse.json();
  } catch {
    return json({ error: "Could not verify the anti-bot check. Please try again." }, 502, headers);
  }
  if (!verification.success) {
    return json({ error: "Anti-bot verification failed. Please try again." }, 403, headers);
  }

  const id = crypto.randomUUID().replace(/-/g, "");
  try {
    await env.BOOKS.put(id, html, {
      expirationTtl: TTL_SECONDS,
      metadata: { createdAt: new Date().toISOString(), size }
    });
  } catch {
    return json({ error: "The book could not be saved. Please try again later." }, 503, headers);
  }

  return json({
    ok: true,
    id,
    url: new URL("/b/" + id, request.url).toString(),
    expiresInDays: 30
  }, 201, headers);
}
