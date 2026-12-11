// Egen CORS-proxy för Nyhetsläsaren, att köra gratis på Cloudflare Workers.
// Hämtar ett RSS-flöde eller API åt appen när den körs utan server.
// Anrop: https://<din-worker>.workers.dev/?url=<adress>

// Bara sidor från dessa adresser får använda proxyn.
const ALLOWED_ORIGINS = [
  "https://markisolering.github.io",
  "http://localhost:3000",
];

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    const allowed = ALLOWED_ORIGINS.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": allowed ? origin : ALLOWED_ORIGINS[0],
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "*",
      "Vary": "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!allowed) return new Response("Inte tillåten", { status: 403, headers: cors });

    const target = new URL(request.url).searchParams.get("url") || "";
    if (!/^https?:\/\//i.test(target)) {
      return new Response("Ange ?url=https://...", { status: 400, headers: cors });
    }

    // Skicka vidare eventuella API-headers (t.ex. X-Api-Key) men inte webbläsarens egna.
    const headers = new Headers({
      "User-Agent": "Mozilla/5.0 (compatible; Nyhetslasare/0.1)",
      "Accept": request.headers.get("Accept") || "application/rss+xml, application/xml, application/json, */*",
    });
    for (const [k, v] of request.headers) {
      if (/^(x-|authorization$)/i.test(k)) headers.set(k, v);
    }

    try {
      const upstream = await fetch(target, { headers, redirect: "follow", cf: { cacheTtl: 120 } });
      const body = await upstream.arrayBuffer();
      return new Response(body, {
        status: upstream.status,
        headers: {
          ...cors,
          "Content-Type": upstream.headers.get("Content-Type") || "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=120",
        },
      });
    } catch (err) {
      return new Response("Kunde inte hämta: " + err.message, { status: 502, headers: cors });
    }
  },
};
