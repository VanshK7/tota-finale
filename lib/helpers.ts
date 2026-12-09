"use client";
import { getStore } from "./store";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const normT = (s: string) =>
  (s || "").toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
export const lev = (a: string, b: string): number => {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let p = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const c = [i];
    for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = c;
  }
  return p[n];
};
export const wdist = (a: string, b: string) => lev(a, b) / Math.max(a.length, b.length, 1);
export const stripEmoji = (s: string) =>
  (s || "").replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "").replace(/[*_#`]/g, "").replace(/\s+/g, " ").trim();

export const L = (hi: string, en: string, hing?: string) => {
  const l = getStore().S.lang;
  return l === "hi" ? hi : l === "hinglish" ? (hing ?? en) : en;
};
export const hasDeva = (s: string) => /[\u0900-\u097F]/.test(s || "");

export const lastTalkedAbout = (): string => {
  const S = getStore().S;
  if (S.lastTopic) return S.lastTopic;
  const f = [...S.mem].reverse().find((m) => m.src === "talk");
  if (!f) return S.lastTopic || "their day";
  const STOP = new Set(["with", "about", "at", "on", "in", "and", "or", "to", "for", "when", "while", "during", "his", "her", "their", "the", "a", "an"]);
  const words = f.fact.replace(/^(Likes|Loved|Loves|Enjoys|Enjoyed|Watched|Watch|Talked|Talks|Spoke|Has|Had|Is|Was|Were|Felt|Feels|Met|Visited|Got|Went|Played|Listened( to)?|Sang|Ate|Cooked|Made|Did|Saw) +/i, "").split(/\s+/).filter(Boolean);
  const topic: string[] = [];
  for (const wd of words) { if (STOP.has(wd.toLowerCase())) break; topic.push(wd); if (topic.length >= 3) break; }
  return topic.length ? topic.join(" ") : (S.lastTopic || "their day");
};

export function daily() {
  const S = getStore().S;
  const by: Record<string, typeof S.sessions> = {};
  S.sessions.forEach((s) => { (by[s.d] = by[s.d] || []).push(s); });
  const keys = Object.keys(by).sort().slice(-14);
  const avg = (a: typeof S.sessions, k: "loud" | "pace" | "pause") => {
    const v = a.map((x) => x[k]).filter((x): x is number => x != null);
    return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null;
  };
  return keys.map((d) => ({
    d, loud: avg(by[d], "loud"), pace: avg(by[d], "pace"), pause: avg(by[d], "pause"),
    aaah: Math.max(0, ...by[d].map((x) => x.aaah || 0)) || null, sample: by[d].every((x) => x.sample),
  }));
}

export type SparkGeom = { d: string; lx: number; ly: number; x0: number; w: number; h: number } | null;
export function sparkGeom(vals: (number | null)[]): SparkGeom {
  const v = vals.filter((x): x is number => x != null);
  if (v.length < 2) return null;
  const mn = Math.min(...v), mx = Math.max(...v), rg = mx - mn || 1, w = 130, h = 44, p = 5;
  const pts = vals
    .map((x, i) => (x == null ? null : ([p + (i * (w - 2 * p)) / (vals.length - 1), h - p - ((x - mn) / rg) * (h - 2 * p)] as [number, number])))
    .filter((q): q is [number, number] => !!q);
  const d = pts.map((q, i) => (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" ");
  const l = pts[pts.length - 1];
  return { d, lx: l[0], ly: l[1], x0: pts[0][0], w, h };
}
