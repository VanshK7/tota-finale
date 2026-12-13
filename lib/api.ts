"use client";

export class NoKeyError extends Error {
  constructor() { super("no-access-key"); }
}
export class CapError extends Error {
  constructor(msg: string) { super(msg); }
}
/* All calls go through the same-origin proxy (app/api), which holds the gate
   key server-side. No key in the client bundle; plain links just work. */
export const api = async (p: string, o: RequestInit = {}) => {
  const r = await fetch("/api/" + p, o);
  if (r.status === 429) {
    let msg = "Toto is resting now - too many visitors. Please come back a little later.";
    try { const j = await r.json(); if (j && j.error) msg = String(j.error); } catch { /* ignore */ }
    throw new CapError(msg);
  }
  // 503 is the proxy saying the server has no gate token: same "voice is resting" path.
  if (r.status === 401 || r.status === 403 || r.status === 503) throw new NoKeyError();
  return r;
};

export const post = async (p: string, body: unknown, signal?: AbortSignal) => {
  const r = await api(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: signal ?? AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(p + " " + r.status);
  return r.json();
};

export async function listen(rec: { blob: Blob }, lang = "unknown") {
  const fd = new FormData();
  fd.append("audio", rec.blob, "a." + (rec.blob.type.includes("mp4") ? "m4a" : "webm"));
  fd.append("lang", lang);
  const r = await api("listen", { method: "POST", body: fd, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error("listen " + r.status);
  return r.json();
}
