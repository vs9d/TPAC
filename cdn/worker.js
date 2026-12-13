/**
 * TPAC image CDN (Cloudflare Worker, free plan).
 * Serves the public files of the TPAC Supabase storage (product photos, banners, designs, videos) from
 * Cloudflare's cache, so each file leaves Supabase once instead of on every visit.
 *   https://<worker>/storage/v1/object/public/<bucket>/<path>  →  same path on the Supabase project
 * Only public storage files, only GET/HEAD: it is not an open proxy.
 */
const ORIGIN = "https://uyhaxjyncxjpxjbovtmh.supabase.co";
const PREFIX = "/storage/v1/object/public/";
const EDGE_TTL = 60 * 60 * 24 * 7; // a week in Cloudflare's cache
const BROWSER_TTL = 60 * 60 * 24; // a day in the visitor's browser

const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, HEAD, OPTIONS", "access-control-allow-headers": "range" };

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: cors });
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/health") return new Response("TPAC images OK", { headers: cors });
    if (!url.pathname.startsWith(PREFIX) || url.pathname.includes("..")) return new Response("Not found", { status: 404, headers: cors });

    // one cache entry per file, whatever the visitor sent (no cookies, no range)
    const key = new Request(`${url.origin}${url.pathname}${url.search}`, { method: "GET" });
    const cache = caches.default;
    let res = await cache.match(key);
    if (!res) {
      const origin = await fetch(`${ORIGIN}${url.pathname}${url.search}`, { headers: { accept: request.headers.get("accept") ?? "*/*" } });
      if (!origin.ok) return new Response(origin.status === 404 ? "Not found" : "Upstream error", { status: origin.status === 404 ? 404 : 502, headers: { ...cors, "cache-control": "no-store" } });
      const headers = new Headers(cors);
      for (const h of ["content-type", "content-length", "etag", "last-modified"]) { const v = origin.headers.get(h); if (v) headers.set(h, v); }
      headers.set("cache-control", `public, max-age=${BROWSER_TTL}, s-maxage=${EDGE_TTL}`);
      headers.set("accept-ranges", "bytes");
      res = new Response(origin.body, { status: 200, headers });
      ctx.waitUntil(cache.put(key, res.clone()));
    }

    // videos ask for byte ranges: answer them from the cached copy
    const range = request.headers.get("range");
    const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m && (m[1] || m[2])) {
      const buf = await res.arrayBuffer();
      const size = buf.byteLength;
      let start = m[1] ? Number(m[1]) : size - Number(m[2]);
      let end = m[1] && m[2] ? Number(m[2]) : size - 1;
      start = Math.max(0, start); end = Math.min(end, size - 1);
      if (start > end) return new Response(null, { status: 416, headers: { ...cors, "content-range": `bytes */${size}` } });
      const headers = new Headers(res.headers);
      headers.set("content-range", `bytes ${start}-${end}/${size}`);
      headers.set("content-length", String(end - start + 1));
      return new Response(request.method === "HEAD" ? null : buf.slice(start, end + 1), { status: 206, headers });
    }
    return request.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
  },
};
