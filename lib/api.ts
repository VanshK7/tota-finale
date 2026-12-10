"use client";

export class NoKeyError extends Error {
  constructor() { super("no-access-key"); }
}
export class CapError extends Error {
  constructor(msg: string) { super(msg); }
}
export class BreakerOpenError extends Error {
  constructor() { super("breaker-open"); }
}
export class StageTimeout extends Error {
  constructor(stage: string, ms: number) { super(stage + " timed out after " + ms + " ms"); }
}

/* ---- P0 item 4: deadline, one retry, breaker, per-stage timing ------------
   On stage the only thing worse than a slow turn is a hung one. Every call gets a
   deadline, one retry for 5xx and 429 only (never for 4xx, a quota or a billing
   error, where a retry cannot restore access and burns the remaining seconds),
   and a breaker that stops hammering an endpoint that is already failing: three
   consecutive failures open it for 30 seconds and every call routes straight to
   the next rung of the ladder. One structured line per call is the only
   diagnostic available on the day. */
const BREAK = { fails: 0, openUntil: 0, threshold: 3, cooldownMs: 30000 };
export const breaker = () => ({ fails: BREAK.fails, open: Date.now() < BREAK.openUntil });
const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const logLine = (stage: string, ms: number, extra: string) =>
  console.log("[toto] " + stage + " ms=" + Math.round(ms) + (extra ? " " + extra : ""));

function fetchWithDeadline(url: string, o: RequestInit, ms: number, stage: string): Promise<Response> {
  if (typeof AbortController === "undefined") return fetch(url, o);
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  return fetch(url, { ...o, signal: ac.signal }).catch((e) => {
    if ((e as Error).name === "AbortError") throw new StageTimeout(stage, ms);
    throw e;
  }).finally(() => clearTimeout(t));
}

/* One retry, only where a retry can plausibly help. */
const retryable = (e: unknown) =>
  !(e instanceof CapError) && !(e instanceof NoKeyError) && !(e instanceof BreakerOpenError);
/* All calls go through the same-origin proxy (app/api), which holds the gate
   key server-side. No key in the client bundle; plain links just work. */
export const api = async (p: string, o: RequestInit = {}) => {
  const r = await fetch("/api/" + p, o);
  if (r.status === 429) {
    let msg = "Toto is resting now - too many visitors. Please come back a little later.";
    try { const j = await r.json(); if (j && j.error) msg = String(j.error); } catch { /* ignore */ }
    throw new CapError(msg);
  }
  if (r.status === 401 || r.status === 403) throw new NoKeyError();
  return r;
};

export const post = async (p: string, body: unknown, opts: { deadlineMs?: number } = {}) => {
  const deadline = opts.deadlineMs ?? (p === "chat" ? 8000 : 6000);
  if (Date.now() < BREAK.openUntil) {
    logLine(p, 0, "breaker=open skipped");
    throw new BreakerOpenError();
  }
  const t0 = nowMs();
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetchWithDeadline("/api/" + p, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      }, deadline, p);
      if (r.status === 429 || r.status === 401 || r.status === 403 || r.status >= 500) {
        const e = r.status === 429 ? new CapError("Toto is resting now - too many visitors. Please come back a little later.")
          : new Error(p + " " + r.status);
        if (attempt === 1 && (r.status === 429 || r.status >= 500)) {
          const ra = Number(r.headers.get("retry-after"));
          const wait = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 1500) : 300 + Math.random() * 300;
          logLine(p, nowMs() - t0, "status=" + r.status + " retry_in=" + Math.round(wait) + "ms");
          await new Promise((res) => setTimeout(res, wait));
          continue;
        }
        throw e;
      }
      if (!r.ok) throw new Error(p + " " + r.status);
      const j = await r.json();
      BREAK.fails = 0;
      logLine(p, nowMs() - t0, "attempt=" + attempt + " ok");
      return j;
    } catch (e) {
      if (attempt === 1 && retryable(e) && !(e instanceof StageTimeout)) {
        logLine(p, nowMs() - t0, "attempt=1 failed=" + (e as Error).message.slice(0, 60) + " retrying");
        await new Promise((res) => setTimeout(res, 300));
        continue;
      }
      if (retryable(e)) {
        BREAK.fails++;
        if (BREAK.fails >= BREAK.threshold) BREAK.openUntil = Date.now() + BREAK.cooldownMs;
      }
      logLine(p, nowMs() - t0, "failed=" + (e as Error).message.slice(0, 80) + " breaker_fails=" + BREAK.fails);
      throw e;
    }
  }
  throw new Error(p + " exhausted");
};

export async function listen(rec: { blob: Blob }, lang = "unknown") {
  const fd = new FormData();
  fd.append("audio", rec.blob, "a." + (rec.blob.type.includes("mp4") ? "m4a" : "webm"));
  fd.append("lang", lang);
  const r = await api("listen", { method: "POST", body: fd });
  if (!r.ok) throw new Error("listen " + r.status);
  return r.json();
}

/* The second reading of the same clip, asked for after the turn has already
   moved on. Given what the first engine heard, it says whether a second engine
   agrees. It never holds a reply, and it is allowed to fail: no card is the
   normal outcome when the second engine is unavailable. */
export async function listen2(rec: { blob: Blob }, first: string, lang = "hi") {
  const fd = new FormData();
  fd.append("audio", rec.blob, "a." + (rec.blob.type.includes("mp4") ? "m4a" : "webm"));
  fd.append("first", first);
  /* The app's own language pick, sent explicitly. A second engine left to
     auto-detect turns Hinglish into English and the "disagreement" is then a
     translation, not a mishearing. */
  fd.append("lang", lang);
  const r = await api("listen2", { method: "POST", body: fd });
  if (!r.ok) throw new Error("listen2 " + r.status);
  return r.json();
}
