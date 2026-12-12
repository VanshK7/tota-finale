"use client";
import { useSyncExternalStore } from "react";

export type Mem = { fact: string; matchFact?: string; kind: string; src: string; who: string; fresh?: boolean; ts?: number; kept?: boolean; sample?: boolean; updated?: boolean };
export type Session = { d: string; loud?: number | null; pace?: number | null; pause?: number | null; aaah?: number | null; sample: boolean; src?: string };
export type ChatMsg = { role: string; text: string };
export type Phase = "idle" | "listening" | "thinking" | "speaking-wait" | "speaking" | "happy";
export type Confirm = { text: string; alts: string[]; agree: boolean; engines: Record<string, string | undefined>; diff?: { subs: [string, string][]; dropped: string[]; added: string[] } } | null;
/* One row per time the two engines disagreed and the person was asked. `chosen`
   is empty when the card went away unanswered. This is the only place the app
   records which model was right, so it is what the report and the research use. */
export type Pick = { first: string; chosen: string; alts: string[]; ts: number };
export type Sheet = { kind: "streak" | "celebrate" | "lang" } | null;
export type FlowBeat = { kind: "opener" | "memory" | "follow"; i: number; mem: number };
export type Flow = { step: "idle" | "ask" | "offer" | "game"; plan: FlowBeat[]; idx: number; cyc: number };

export type S = {
  name: string; onboarded: boolean; lang: "hi" | "hinglish" | "en";
  days: Record<string, boolean>; sessions: Session[]; aaahBest: number; loudBest: number; melodyBest: number; quiet: boolean;
  mem: Mem[]; chat: ChatMsg[];
  today: { d: string; turns: number; aaah: boolean; read: boolean; fluency: boolean; loud: boolean; breath: boolean; melody: boolean; oromotor: boolean; prosody: boolean; celebrated: boolean };
  rx: Record<string, boolean>; readIdx: number; fluIdx: number;
  famMode?: string; recOn?: boolean; lastTopic?: string; picks?: Pick[];
};
export type Ui = {
  tab: string; sub: string | null; say: string | null; me: string | null; phase: Phase;
  typing: boolean; confirm: Confirm; famMode: string; wstep: number;
  pose: string; sheet: Sheet; confettiAt: number; ruffleAt: number; navOpen: boolean; flow: Flow;
  stopCtl: { stop: () => void; cancel: () => void } | null; lastMeasure: unknown;
};

export const dayKey = (d = new Date()) =>
  d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
export const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };

const KEY = "tota.v3";

export function seed(): S {
  const days: Record<string, boolean> = {}; for (let i = 1; i <= 6; i++) days[dayKey(addDays(-i))] = true;
  const sessions: Session[] = [];
  const LA = [52, 53, 53, 55, 54, 57, 58, 58, 60, 61, 62, 62, 64], P = [91, 90, 94, 93, 96, 97, 99, 98, 101, 103, 102, 104, 106],
    Z = [11, 12, 11, 10, 10, 9, 9, 8, 8, 8, 7, 7, 7], A = [5.8, 6.1, 6.0, 6.6, 7.0, 6.9, 7.4, 7.9, 8.1, 8.0, 8.6, 9.0, 9.3];
  for (let i = 0; i < 13; i++) sessions.push({ d: dayKey(addDays(i - 13)), loud: LA[i], pace: P[i], pause: Z[i], aaah: A[i], sample: true });
  return {
    name: "Ramesh ji", onboarded: false, lang: "en", days, sessions, aaahBest: 9.3, loudBest: 0, melodyBest: 0, quiet: false, picks: [],
    mem: [
      // Planted demo memories. They are examples, not anything this person said, so they
      // carry no first-person source: the chip reads Example and the talk flow says so.
      { fact: "Daughter visited last Sunday and stayed for lunch", kind: "family", src: "example", who: "", kept: true, sample: true },
      { fact: "Grandson's exam is this month", kind: "family", src: "example", who: "", kept: true, sample: true },
      { fact: "Neighbour sent sweets for the festival", kind: "food", src: "example", who: "", kept: true, sample: true },
      { fact: "Grandson Aarav lives in Bengaluru and studies engineering", kind: "family", src: "example", who: "", sample: true },
      { fact: "Daughter Meena calls every Sunday evening", kind: "family", src: "example", who: "", sample: true },
      { fact: "Was born in Indore and loves poha and jalebi for breakfast", kind: "food", src: "example", who: "", sample: true },
      { fact: "Loves old Kishore Kumar songs", kind: "music", src: "example", who: "", sample: true },
      { fact: "Dr. Mehta: walk for 20 minutes after breakfast and speak loud and slow in exercises", kind: "health", src: "example", who: "", sample: true },
    ],
    chat: [], today: { d: dayKey(), turns: 0, aaah: false, read: false, fluency: false, loud: false, breath: false, melody: false, oromotor: false, prosody: false, celebrated: false },
    rx: { aaah: true, read: true, fluency: false }, readIdx: 0, fluIdx: 0,
  };
}

function loadS(): S {
  if (typeof window === "undefined") return seed();
  let s: S | null = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { s = null; }
  if (/[?&]reset/.test(window.location.search)) s = null;
  if (!s) s = seed();
  s.lang = s.lang || "hinglish";
  if (s.today.d !== dayKey()) s.today = { d: dayKey(), turns: 0, aaah: false, read: false, fluency: false, loud: false, breath: false, melody: false, oromotor: false, prosody: false, celebrated: false };
  return s;
}

export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store.S)); return true; } catch { return false; } };

/* Whether today has counted towards the streak yet. The header shows the
   number of days so far either way, but it says so when today is still open. */
export const todayCounts = () => {
  const t = store.S.today;
  return Boolean(t && (t.turns > 0 || t.aaah || t.read || t.fluency || t.loud || t.breath || t.melody || t.oromotor));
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
    tab: "today", sub: null, say: null, me: null, phase: "idle", typing: false, confirm: null,
    famMode: "family", wstep: 1, pose: "proud", sheet: null, confettiAt: 0, ruffleAt: 0, stopCtl: null, lastMeasure: null, navOpen: false, flow: { step: "idle", plan: [], idx: 0, cyc: 0 },
  },
  toasts: [],
};
export const getStore = () => store;
let version = 0;
export const emit = () => { version++; listeners.forEach((l) => l()); };
export const persist = () => { const saved = save(); emit(); return saved; };
export const toast = (msg: string) => {
  const id = Date.now() + Math.random();
  store.toasts = [...store.toasts, { id, msg }]; emit();
  setTimeout(() => { store.toasts = store.toasts.filter((t) => t.id !== id); emit(); }, 2600);
};
export const buzz = (p: number | number[] = 12) => { try { navigator.vibrate && navigator.vibrate(p); } catch { /* ignore */ } };
export const resetDemo = () => {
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
