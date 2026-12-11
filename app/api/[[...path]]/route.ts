import { NextRequest, NextResponse } from "next/server";

/* Same-origin proxy to the Modal backend. The gate key lives only here,
   server-side, as an env var - never in the client bundle. Free-credit
   protection: per-IP per-minute and per-day request caps (per serverless
   instance, best-effort), with a friendly message when hit. */
const BACKEND = "https://vanshkharidia7--tota-finale-web.us-east.modal.run/api/";
const KEY = process.env.TOTA_GATE_TOKEN || "";
if (!KEY)
  console.error(
    "[toto] TOTA_GATE_TOKEN is not set. Every /api call will answer 503 and the " +
      "app will look like the backend is down. Set it in .env.local for local runs, " +
      "or test on a preview deployment, which inherits the project env.",
  );
/* One turn costs four to five calls (listen, listen2, two chat, one TTS), so a
   per-minute ceiling of 30 was really seven turns a minute for a whole address.
   On venue wifi every judge shares one NAT address, which is exactly the shape
   that trips it. These ceilings still stop abuse, and they no longer shape
   normal use: 240 a minute is about fifty turns, 5000 a day is about a thousand.
   Override with TOTA_RATE_PER_MIN / TOTA_RATE_PER_DAY if a real event needs more. */
const MIN_LIMIT = Number(process.env.TOTA_RATE_PER_MIN || 240);
const DAY_LIMIT = Number(process.env.TOTA_RATE_PER_DAY || 5000);

export const dynamic = "force-dynamic";

type Win = { n: number; reset: number };
const perMin = new Map<string, Win>();
const perDay = new Map<string, Win>();

function limited(map: Map<string, Win>, key: string, limit: number, windowMs: number, now: number): boolean {
  let w = map.get(key);
  if (!w || now > w.reset) { w = { n: 0, reset: now + windowMs }; map.set(key, w); }
  w.n++;
  if (map.size > 5000) { for (const [k, v] of map) if (now > v.reset) map.delete(k); }
  return w.n > limit;
}

async function proxy(req: NextRequest, { params }: { params: { path?: string[] } }) {
  const p = (params.path || []).join("/");
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  if (limited(perMin, ip, MIN_LIMIT, 60_000, now))
    return NextResponse.json({ error: "Easy, easy - too many taps in a minute. Give Toto a few seconds and try again." }, { status: 429 });
  if (limited(perDay, ip, DAY_LIMIT, 86_400_000, now))
    return NextResponse.json({ error: "Toto is resting now - too many visitors today. Please come back tomorrow." }, { status: 429 });
  if (!KEY) return NextResponse.json({ error: "The demo is not configured yet. Please try again later." }, { status: 503 });

  let body: ArrayBuffer | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") body = await req.arrayBuffer();
  const headers: Record<string, string> = { "x-tota": KEY };
  const ct = req.headers.get("content-type");
  if (ct) headers["content-type"] = ct;
  /* The caller's own address, computed here and assigned, never appended and never
     taken from the inbound request, so a caller cannot rotate the value to buy a
     fresh daily budget. The backend counts its daily cap on this header only. */
  headers["x-tota-client-ip"] = ip;
  let r: Response;
  try {
    r = await fetch(BACKEND + p, { method: req.method, headers, body, cache: "no-store" });
  } catch {
    return NextResponse.json({ error: "Toto could not be reached. One more try in a moment?" }, { status: 502 });
  }
  const buf = await r.arrayBuffer();
  return new NextResponse(buf, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/json" } });
}

export { proxy as GET, proxy as POST };
