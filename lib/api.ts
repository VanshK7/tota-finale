"use client";
import { L } from "./helpers";

export const REQUEST_TIMEOUT_MS = 25000;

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
    let msg = L("तोतो अभी आराम कर रही है, बहुत लोग आए हैं। थोड़ी देर बाद आइए।", "Toto is resting now - too many visitors. Please come back a little later.", "Toto abhi rest kar rahi hai, bahut saare visitors hain. Thodi der baad aayiye.");
    try { const j = await r.json(); if (j && j.error) msg = String(j.error); } catch { /* ignore */ }
    throw new CapError(msg);
  }
  // 503 is the proxy saying the server has no gate token: same "voice is resting" path.
  if (r.status === 401 || r.status === 403 || r.status === 503) throw new NoKeyError();
  return r;
};

export const post = async (p: string, body: unknown, signal?: AbortSignal) => {
  const r = await api(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!r.ok) throw new Error(p + " " + r.status);
  return r.json();
};

export async function listen(rec: { blob: Blob }, lang = "unknown") {
  const fd = new FormData();
  fd.append("audio", rec.blob, "a." + (rec.blob.type.includes("mp4") ? "m4a" : "webm"));
  fd.append("lang", lang);
  const r = await api("listen", { method: "POST", body: fd, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!r.ok) throw new Error("listen " + r.status);
  return r.json();
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

/* What /api/listen heard: the transcript it used, and Sarvam's own reading
   (empty when Sarvam heard nothing and the server fell back to another engine). */
export function readingOf(res: unknown): { text: string; sarvam: string } {
  const r = rec(res);
  return { text: str(r.text), sarvam: str(rec(r.engines).sarvam) };
}

/* The second, independent reading of the same recording: Whisper on Groq, with
   Gemini as the server's fallback. "" when neither heard anything. The language
   is pinned because Whisper left to guess turns Hinglish into English. */
export async function listen2(r: { blob: Blob }, lang: "hi" | "en", signal: AbortSignal): Promise<string> {
  const fd = new FormData();
  fd.append("audio", r.blob, "a." + (r.blob.type.includes("mp4") ? "m4a" : "webm"));
  fd.append("first", "");
  fd.append("lang", lang);
  const res = await api("listen2", { method: "POST", body: fd, signal });
  if (!res.ok) throw new Error("listen2 " + res.status);
  const j = rec(await res.json());
  if (Array.isArray(j.errors) && j.errors.length) console.warn("second reading engine errors", j.errors);
  return str(j.gemini);
}
