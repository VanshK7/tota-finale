"use client";

export const TOKEN: string = (() => {
  if (typeof window === "undefined") return "";
  const m = window.location.hash.match(/k=([\w-]+)/);
  if (m) { try { localStorage.setItem("tota.k", m[1]); } catch { /* ignore */ } }
  try { return localStorage.getItem("tota.k") || (m && m[1]) || ""; } catch { return (m && m[1]) || ""; }
})();
const API_BASE =
  typeof window !== "undefined" && window.location.host.includes("vercel.app")
    ? "https://vanshkharidia7--tota-finale-web.us-east.modal.run/api/"
    : "/api/";
export class NoKeyError extends Error {
  constructor() { super("no-access-key"); }
}
export const api = async (p: string, o: RequestInit = {}) => {
  if (!TOKEN) throw new NoKeyError();
  const r = await fetch(API_BASE + p, { ...o, headers: { "x-tota": TOKEN, ...((o.headers as Record<string, string>) || {}) } });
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
