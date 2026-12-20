const ID_PATTERN = /^[a-f0-9]{32}$/;

export async function onRequestGet({ params, env }) {
  const id = String(params.id || "");
  if (!ID_PATTERN.test(id)) {
    return new Response("Книга не найдена.", { status: 404 });
  }
  if (!env.BOOKS) {
    return new Response("Хранилище пока не настроено.", { status: 503 });
  }

  const html = await env.BOOKS.get(id);
  if (html === null) {
    return new Response("Ссылка недействительна или срок публикации истёк.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "sandbox allow-scripts; default-src 'self' data: blob: https:; img-src data: blob: https:; media-src data: blob: https:; style-src 'unsafe-inline' https:; script-src 'unsafe-inline' https:; font-src data: https:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    }
  });
}
