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
  if (r.status === 401 || r.status === 403) throw new NoKeyError();
  return r;
};

export const post = async (p: string, body: unknown) => {
  const r = await api(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(p + " " + r.status);
  return r.json();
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
