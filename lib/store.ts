"use client";
import { useSyncExternalStore } from "react";
import type { Ledger } from "./planner";
import type { CareAlert } from "./safety";

export type Mem = { fact: string; kind: string; src: string; who: string; fresh?: boolean; ts?: number; kept?: boolean; quote?: string; about?: string[]; sensitive?: boolean; noteId?: string };
export type Session = { d: string; loud?: number | null; pace?: number | null; pause?: number | null; aaah?: number | null; melody?: number | null; breathHeard?: number | null; breathLongest?: number | null; aaahSteady?: number | null; prosodySemi?: number | null; prosodyDb?: number | null; sample: boolean; src?: string };
export type ChatMsg = { role: string; text: string };
export type Phase = "idle" | "listening" | "thinking" | "speaking-wait" | "speaking" | "happy";
export type Confirm = { alts: [string, string] } | null;
export type Sheet = { kind: "streak" | "celebrate" | "settings" } | null;
export type Flow = { step: "idle" | "ask" | "offer" | "game" };

export type Today = { d: string; turns: number; aaah: boolean; read: boolean; fluency: boolean; loud: boolean; breath: boolean; melody: boolean; oromotor: boolean; prosody: boolean; celebrated: boolean };
export const freshToday = (): Today => ({ d: dayKey(), turns: 0, aaah: false, read: false, fluency: false, loud: false, breath: false, melody: false, oromotor: false, prosody: false, celebrated: false });

export type S = {
  name: string; onboarded: boolean; lang: "hi" | "hinglish" | "en";
  days: Record<string, boolean>; sessions: Session[]; aaahBest: number; loudBest: number; melodyBest: number; quiet: boolean;
  mem: Mem[]; chat: ChatMsg[];
  today: Today;
  rx: Record<string, boolean>; readIdx: number; fluIdx: number;
  famMode?: string; lastTopic?: string;
  ledger: Ledger; alerts: CareAlert[];
  carePlanRev?: number;
};
export type Ui = {
  tab: string; sub: string | null; say: string | null; me: string | null; phase: Phase;
  confirm: Confirm; famMode: string; wstep: number;
  pose: string; sheet: Sheet; confettiAt: number; ruffleAt: number; navOpen: boolean; flow: Flow;
  stopCtl: { stop: () => void; cancel: () => void } | null;
  /* true while Toto is speaking from the offline script instead of the AI */
  scripted: boolean; scriptWhy: string;
};

export const dayKey = (d = new Date()) =>
  d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
export const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };

/* The planted sample memories, in Hindi and Hinglish. Keyed by their English text, so a
   saved browser from an older build gets them too. A memory the person told Toto never matches. */
const SAMPLE_TEXT: Record<string, { hi: string; hinglish: string }> = {
  "Daughter visited last Sunday and stayed for lunch": { hi: "बेटी पिछले इतवार आई थी और खाने तक रुकी", hinglish: "Beti pichhle Sunday aayi thi aur lunch tak ruki" },
  "Grandson's exam is this month": { hi: "पोते का एग्ज़ाम इस महीने है", hinglish: "Pote ka exam is mahine hai" },
  "Neighbour sent sweets for the festival": { hi: "पड़ोसी ने त्योहार पर मिठाई भेजी", hinglish: "Padosi ne festival pe mithai bheji" },
  "Grandson Aarav lives in Bengaluru and studies engineering": { hi: "पोता आरव बेंगलुरु में रहता है और इंजीनियरिंग पढ़ता है", hinglish: "Pota Aarav Bengaluru mein rehta hai aur engineering padhta hai" },
  "Daughter Meena calls every Sunday evening": { hi: "बेटी मीना हर इतवार शाम को फ़ोन करती है", hinglish: "Beti Meena har Sunday shaam ko call karti hai" },
  "Was born in Indore and loves poha and jalebi for breakfast": { hi: "इंदौर में पैदा हुए, नाश्ते में पोहा और जलेबी बहुत पसंद है", hinglish: "Indore mein paida hue, breakfast mein poha aur jalebi bahut pasand hai" },
  "Loves old Kishore Kumar songs": { hi: "किशोर कुमार के पुराने गाने बहुत पसंद हैं", hinglish: "Kishore Kumar ke purane gaane bahut pasand hain" },
  "Dr. Mehta: walk for 20 minutes after breakfast and speak loud and slow in exercises": { hi: "डॉ. मेहता: नाश्ते के बाद 20 मिनट टहलिए और कसरत में ज़ोर से और धीरे बोलिए", hinglish: "Dr. Mehta: breakfast ke baad 20 minute walk kijiye aur exercises mein zor se aur dheere boliye" },
};
/* What to show for a memory in the current language. Sample memories are translated; the rest keep the person's own words. */
export const memText = (m: Mem): string => {
  const l = store.S.lang;
  return l === "en" ? m.fact : SAMPLE_TEXT[m.fact]?.[l] ?? m.fact;
};

const KEY = "tota.v3";

export function seed(): S {
  const days: Record<string, boolean> = {}; for (let i = 1; i <= 6; i++) days[dayKey(addDays(-i))] = true;
  const sessions: Session[] = [];
  const LA = [52, 53, 53, 55, 54, 57, 58, 58, 60, 61, 62, 62, 64], P = [91, 90, 94, 93, 96, 97, 99, 98, 101, 103, 102, 104, 106],
    Z = [11, 12, 11, 10, 10, 9, 9, 8, 8, 8, 7, 7, 7], A = [5.8, 6.1, 6.0, 6.6, 7.0, 6.9, 7.4, 7.9, 8.1, 8.0, 8.6, 9.0, 9.3];
  for (let i = 0; i < 13; i++) sessions.push({ d: dayKey(addDays(i - 13)), loud: LA[i], pace: P[i], pause: Z[i], aaah: A[i], sample: true });
  return {
    name: "Ramesh ji", onboarded: false, lang: "en", days, sessions, aaahBest: 9.3, loudBest: 0, melodyBest: 0, quiet: false,
    mem: [
      // planted demo memories, kept by the person: the talk flow calls one back
      { fact: "Daughter visited last Sunday and stayed for lunch", kind: "family", src: "talk", who: "Told Toto", kept: true },
      { fact: "Grandson's exam is this month", kind: "family", src: "talk", who: "Told Toto", kept: true },
      { fact: "Neighbour sent sweets for the festival", kind: "food", src: "talk", who: "Told Toto", kept: true },
      { fact: "Grandson Aarav lives in Bengaluru and studies engineering", kind: "family", src: "family", who: "Aarav" },
      { fact: "Daughter Meena calls every Sunday evening", kind: "family", src: "family", who: "Aarav" },
      { fact: "Was born in Indore and loves poha and jalebi for breakfast", kind: "food", src: "family", who: "Aarav" },
      { fact: "Loves old Kishore Kumar songs", kind: "music", src: "family", who: "Aarav" },
      { fact: "Dr. Mehta: walk for 20 minutes after breakfast and speak loud and slow in exercises", kind: "health", src: "doctor", who: "Dr. Mehta" },
    ],
    chat: [], today: freshToday(),
    rx: { aaah: true, read: true, fluency: false }, readIdx: 0, fluIdx: 0,
    ledger: {}, alerts: [],
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/* Keep only well-formed ledger entries from the last 60 days. A bad entry is dropped, never trusted. */
export function cleanLedger(raw: unknown): Ledger {
  const out: Ledger = {};
  if (!isObj(raw)) return out;
  const cutoff = dayKey(addDays(-60));
  for (const [k, v] of Object.entries(raw)) {
    if (isObj(v) && typeof v.day === "string" && DAY.test(v.day) && v.day >= cutoff) out[k] = { day: v.day, n: typeof v.n === "number" && Number.isFinite(v.n) ? v.n : 0 };
  }
  return out;
}

export function cleanAlerts(raw: unknown): CareAlert[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((a): CareAlert[] => {
    if (!isObj(a) || typeof a.ts !== "number" || typeof a.reason !== "string" || typeof a.heard !== "string" || !Array.isArray(a.to)) return [];
    if (a.level !== "urgent" && a.level !== "concern") return [];
    return [{ ts: a.ts, level: a.level, reason: a.reason, heard: a.heard, to: a.to.filter((x): x is string => typeof x === "string"), sent: false }];
  }).slice(0, 20);
}

/* Saved state can come from an older build. */
export function normalizeSaved(raw: unknown): S {
  const base = seed();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const r = raw as Partial<S>;
  const s: S = {
    ...base, ...r,
    days: { ...base.days, ...(r.days && typeof r.days === "object" ? r.days : {}) },
    sessions: Array.isArray(r.sessions) ? r.sessions : base.sessions,
    mem: Array.isArray(r.mem) ? r.mem : base.mem,
    chat: Array.isArray(r.chat) ? r.chat : [],
    ledger: cleanLedger(r.ledger),
    alerts: cleanAlerts(r.alerts),
    rx: { ...base.rx, ...(r.rx && typeof r.rx === "object" ? r.rx : {}) },
    today: { ...base.today, ...(r.today && typeof r.today === "object" ? r.today : {}) },
  };
  if (s.lang !== "hi" && s.lang !== "hinglish" && s.lang !== "en") s.lang = "hinglish";
  if (s.today.d !== dayKey()) { s.today = freshToday(); s.lastTopic = undefined; }
  return s;
}

function loadS(): S {
  if (typeof window === "undefined") return seed();
  let raw: unknown = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { raw = null; }
  if (/[?&]reset/.test(window.location.search)) raw = null;
  return normalizeSaved(raw);
}

let resetting = false;
let persisted: (() => void) | null = null;
export const onPersist = (cb: () => void) => { persisted = cb; };
export const save = () => {
  if (resetting) return;
  try { localStorage.setItem(KEY, JSON.stringify(store.S)); } catch { /* ignore */ }
  persisted?.();
};

export const streak = () => {
  let n = 0, i = store.S.days[dayKey()] ? 0 : 1;
  while (store.S.days[dayKey(addDays(-i))]) { n++; i++; }
  return n;
};

type Store = { S: S; ui: Ui; toasts: { id: number; msg: string }[] };
const listeners = new Set<() => void>();
const store: Store = {
  S: loadS(),
  ui: {
    tab: "today", sub: null, say: null, me: null, phase: "idle", confirm: null,
    famMode: "family", wstep: 1, pose: "proud", sheet: null, confettiAt: 0, ruffleAt: 0, stopCtl: null, navOpen: false, flow: { step: "idle" }, scripted: false, scriptWhy: "",
  },
  toasts: [],
};
export const getStore = () => store;
/* The app can stay open across midnight (a tablet on the table). Call this before
   anything reads or writes today's progress. */
export function ensureToday(): boolean {
  if (store.S.today.d === dayKey()) return false;
  store.S.today = freshToday(); store.S.lastTopic = undefined;
  save(); emit();
  return true;
}
let version = 0;
export const emit = () => { version++; listeners.forEach((l) => l()); };
export const persist = () => { save(); emit(); };
export const toast = (msg: string) => {
  const id = Date.now() + Math.random();
  store.toasts = [...store.toasts, { id, msg }]; emit();
  setTimeout(() => { store.toasts = store.toasts.filter((t) => t.id !== id); emit(); }, 2600);
};
export const buzz = (p: number | number[] = 12) => { try { navigator.vibrate && navigator.vibrate(p); } catch { /* ignore */ } };
let eraseRemote: (() => Promise<boolean>) | null = null;
export const onReset = (cb: () => Promise<boolean>) => { eraseRemote = cb; };
const ERASE_WAIT_MS = 4000;
const ERASE_FAILED = {
  hi: "थेरेपिस्ट के सर्वर से मिटाया नहीं जा सका। इंटरनेट देखकर फिर कोशिश करें।",
  en: "Could not erase it from the therapist's server. Check the internet and try again.",
  hinglish: "Therapist ke server se mita nahi paaye. Internet dekhkar phir try karein.",
};
export const resetDemo = async () => {
  resetting = true;
  const never = new Promise<boolean>((r) => setTimeout(() => r(false), ERASE_WAIT_MS));
  const erased = await Promise.race([eraseRemote ? eraseRemote() : Promise.resolve(true), never]).catch(() => false);
  if (!erased) {
    resetting = false;
    toast(ERASE_FAILED[store.S.lang]);
    return;
  }
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  window.location.reload();
};

export function useToto(): Store {
  useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => version,
    () => 0
  );
  return store;
}

if (typeof window !== "undefined" && !window.location.pathname.startsWith("/therapist")) import("./care").then((m) => m.startCare()).catch((e) => console.warn("care link not started", e));
