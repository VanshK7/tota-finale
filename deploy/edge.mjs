/* Public entry for the self-hosted build. Serves the Next app on PORT and
   forwards /api/*. With TOTA_GATE_TOKEN set, it goes straight to the Modal
   backend with no rate limit. Without it, it goes to an upstream that holds
   the key, whose per-IP limit sees every visitor here as one address. */
import { createCareHandlerFromEnv } from "./care.ts";

const GATE = process.env.TOTA_GATE_TOKEN ?? "";
const MODAL = "https://vanshkharidia7--tota-finale-web.us-east.modal.run";
const UPSTREAM = GATE ? MODAL : (process.env.TOTA_API_UPSTREAM ?? "https://tota-finale.vercel.app").replace(/\/$/, "");
const APP = `http://127.0.0.1:${process.env.APP_PORT ?? "3001"}`;
const PORT = Number(process.env.PORT ?? "3000");
const APP_PORT = process.env.APP_PORT ?? "3001";
const MAX_BODY = 12 * 1024 * 1024;
const HOP = ["x-tota", "connection", "keep-alive", "transfer-encoding", "te", "trailer", "upgrade", "proxy-authorization", "proxy-authenticate", "content-length", "cookie", "authorization"];

/* One process tree: the Next server runs under this one, and if it ever dies the whole
   container exits so Docker restarts it, instead of serving 502 forever. */
if (process.env.SPAWN_NEXT === "1") {
  const next = Bun.spawn(["bun", "--bun", "run", "start", "-p", APP_PORT], { stdout: "inherit", stderr: "inherit" });
  next.exited.then((code) => { console.error(`next exited with ${code}, stopping`); process.exit(1); });
  for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { next.kill(); process.exit(0); });
}

const care = createCareHandlerFromEnv(process.env);

Bun.serve({
  port: PORT,
  async fetch(req) {
    const careReply = await care(req);
    if (careReply) return careReply;
    const url = new URL(req.url);
    const target = (url.pathname.startsWith("/api/") ? UPSTREAM : APP) + url.pathname + url.search;
    const headers = new Headers(req.headers);
    headers.delete("host");
    if (url.pathname.startsWith("/api/")) {
      for (const h of HOP) headers.delete(h);
      if (GATE) headers.set("x-tota", GATE);
    }
    const peer = req.headers.get("x-forwarded-for");
    if (peer) headers.set("x-forwarded-for", peer);
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return new Response(JSON.stringify({ error: "That recording is too long." }), { status: 413, headers: { "content-type": "application/json" } });
    const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer();
    try {
      const r = await fetch(target, { method: req.method, headers, body, redirect: "manual", signal: AbortSignal.timeout(40000) });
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
console.log(`edge on ${PORT}, api -> ${UPSTREAM}${GATE ? " (direct, no rate limit)" : ""}`);
