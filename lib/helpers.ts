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

let forcedLang: "hi" | "hinglish" | "en" | null = null;
export function withLang<T>(lang: "hi" | "hinglish" | "en", fn: () => T): T {
  const before = forcedLang;
  forcedLang = lang;
  try { return fn(); } finally { forcedLang = before; }
}
export const L = (hi: string, en: string, hing: string) => {
  const l = forcedLang ?? getStore().S.lang;
  return l === "hi" ? hi : l === "hinglish" ? hing : en;
};
export const dayLetter = (weekday: number) => L(["र", "सो", "मं", "बु", "गु", "शु", "श"][weekday], "SMTWTFS"[weekday], "SMTWTFS"[weekday]);
export type ExId = "talk" | "oromotor" | "aaah" | "melody" | "read" | "fluency" | "prosody" | "loud" | "breath";
/* One name per exercise, the same on the games list, the Today plan and each exercise screen. */
const EX_NAMES: Record<ExId, [string, string, string]> = {
  talk: ["बातचीत", "Talk", "Baat-cheet"],
  oromotor: ["मुँह की कसरत", "Mouth warm-up", "Muh ki kasrat"],
  aaah: ["तोतो को जगाइए", "Wake Toto", "Toto ko jagaiye"],
  melody: ["सुर वाली आवाज़", "Melody voice", "Sur wali awaaz"],
  read: ["पढ़कर सुनाइए", "Read aloud", "Padhkar sunaiye"],
  fluency: ["चीज़ों के नाम", "Name things", "Cheezon ke naam"],
  prosody: ["आवाज़ की चाल", "Voice movement", "Awaaz ki chaal"],
  loud: ["ज़ोर की आवाज़", "Strong voice", "Zor ki awaaz"],
  breath: ["शांत साँस", "Calm breathing", "Shaant saans"],
};
export const exName = (id: ExId) => L(...EX_NAMES[id]);
export const hasDeva = (s: string) => /[\u0900-\u097F]/.test(s || "");

export const lastTalkedAbout = (): string => getStore().S.lastTopic || L("अपने दिन", "their day", "apne din");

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
