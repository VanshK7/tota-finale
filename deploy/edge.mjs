/* Public entry for the self-hosted build. Serves the Next app on PORT and
   forwards /api/* to an upstream that already holds the gate key, so this
   host never needs the key itself. */
const UPSTREAM = (process.env.TOTA_API_UPSTREAM ?? "https://tota-finale.vercel.app").replace(/\/$/, "");
const APP = `http://127.0.0.1:${process.env.APP_PORT ?? "3001"}`;
const PORT = Number(process.env.PORT ?? "3000");

Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const target = (url.pathname.startsWith("/api/") ? UPSTREAM : APP) + url.pathname + url.search;
    const headers = new Headers(req.headers);
    headers.delete("host");
    const peer = req.headers.get("x-forwarded-for");
    if (peer) headers.set("x-forwarded-for", peer);
    const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
    try {
      const r = await fetch(target, { method: req.method, headers, body, redirect: "manual" });
      const out = new Headers(r.headers);
      out.delete("content-encoding");
      out.delete("content-length");
      return new Response(r.body, { status: r.status, headers: out });
    } catch {
      return new Response(JSON.stringify({ error: "Toto could not be reached. One more try in a moment?" }), {
        status: 502,
        headers: { "content-type": "application/json" },
      });
    }
  },
});
console.log(`edge on ${PORT}, api -> ${UPSTREAM}`);
