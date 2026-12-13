import { CARE_BASE, PATIENT_ID_HEADER } from "./careTypes";
import type { CarePlan, PatientSnapshot, PlanNote, RecKind, RecordingUpload } from "./careTypes";
import { dayKey, getStore, onPersist, persist } from "./store";
import type { Mem, S } from "./store";

/* The patient's half of the therapist link: background upload of recordings, a stats
   snapshot, and the therapist's plan coming back. The core is built from injected
   pieces (fetch, storage, clock, timers) so tests run it without a browser. If the
   server says it is off, or cannot be reached at start, the whole thing stays inert
   for the session and the patient never sees an error. */

export type RecTag = { kind: RecKind; prompt?: string };
export type RecExtra = { note?: string; heard?: string };
export type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export type CareStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
export type Timers = { set(fn: () => void, ms: number): number; clear(handle: number): void };
export type CareHost = { state(): S; changed(): void };
export type CareDeps = {
  fetch: Fetch;
  storage: CareStorage | null;
  now(): number;
  random(bytes: number): Uint8Array;
  timers: Timers;
  day(): string;
  warn(message: string): void;
  host: CareHost;
};

export const IDENTITY_KEY = "tota.care.v1";
export const MAX_CONCURRENT = 3;
export const MAX_RETRIES = 4;
export const MAX_PENDING = 30;
export const SNAPSHOT_DEBOUNCE_MS = 4000;
export const PLAN_POLL_MS = 5 * 60 * 1000;
/* A talk turn or read-aloud waits for the transcript before it goes up, so its heard text rides along.
   The speech call times out at 25 s; this is a little longer. */
export const ANNOTATE_WINDOW_MS = 30000;
const BASE_BACKOFF_MS = 1000;

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const backoffMs = (failures: number) => BASE_BACKOFF_MS * 2 ** (failures - 1);
const extFor = (mime: string) => (mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm");

/* ---- plan ---- */

export function parsePlan(raw: unknown): CarePlan | null {
  if (!isObj(raw) || typeof raw.rev !== "number" || !Number.isFinite(raw.rev) || !isObj(raw.rx) || !Array.isArray(raw.notes)) return null;
  const rx: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw.rx)) if (typeof v === "boolean") rx[k] = v;
  const notes = raw.notes.flatMap((n): PlanNote[] =>
    isObj(n) && typeof n.id === "string" && typeof n.text === "string" && typeof n.ts === "number" ? [{ id: n.id, ts: n.ts, text: n.text }] : []);
  return { rev: raw.rev, rx, notes };
}

/* Puts the therapist's plan into the patient's state. Returns false when this revision
   was already applied. The applied revision lives in S, so Restart demo (which wipes S)
   makes the next pull apply the plan again. */
export function applyPlan(S: S, plan: CarePlan): boolean {
  if (plan.rev <= (S.carePlanRev ?? 0)) return false;
  for (const [k, v] of Object.entries(plan.rx)) S.rx[k] = v;
  const keep = new Set(plan.notes.map((n) => n.id));
  const have = new Set<string>();
  const mem: Mem[] = [];
  for (const m of S.mem) {
    if (m.noteId && !keep.has(m.noteId)) continue;
    if (m.noteId) have.add(m.noteId);
    mem.push(m);
  }
  for (const n of plan.notes) {
    if (have.has(n.id)) continue;
    mem.push({ fact: "Dr. Mehta: " + n.text, kind: "health", src: "doctor", who: "Dr. Mehta", fresh: true, noteId: n.id, ts: n.ts });
  }
  S.mem = mem;
  S.carePlanRev = plan.rev;
  return true;
}

/* ---- snapshot ---- */

/* Numbers and notes only: no chat, no memory facts. */
export function buildSnapshot(S: S, now: number): PatientSnapshot {
  return {
    name: S.name, lang: S.lang, ts: now, sessions: S.sessions, days: S.days, alerts: S.alerts, today: S.today,
    aaahBest: S.aaahBest, loudBest: S.loudBest, melodyBest: S.melodyBest,
  };
}

/* ---- the link ---- */

type Item = { blob: Blob; meta: RecordingUpload; localDay: string; failures: number; notBefore: number; sending: boolean; held: boolean; releaseTimer: number | null };

export function createCare(deps: CareDeps) {
  const { timers, host } = deps;
  let active: boolean | null = null;
  let queue: Item[] = [];
  let sending = 0;
  let wake: number | null = null;
  let snapTimer: number | null = null;
  let snapSending = false;
  let snapDirty = false;
  let snapFailed = false;
  let planSending = false;
  let identity: { id: string; token: string } | null = null;

  const readIdentity = (): { id: string; token: string } => {
    if (identity) return identity;
    try {
      const raw = deps.storage?.getItem(IDENTITY_KEY);
      const o: unknown = raw ? JSON.parse(raw) : null;
      if (isObj(o) && typeof o.id === "string" && typeof o.token === "string" && o.id && o.token) return (identity = { id: o.id, token: o.token });
    } catch { /* unreadable: make a fresh one below */ }
    identity = { id: hex(deps.random(16)), token: b64url(deps.random(32)) };
    try { deps.storage?.setItem(IDENTITY_KEY, JSON.stringify(identity)); } catch { deps.warn("care: could not save the patient id; it lasts until the page closes"); }
    return identity;
  };
  const headers = (): Record<string, string> => {
    const { id, token } = readIdentity();
    return { [PATIENT_ID_HEADER]: id, authorization: "Bearer " + token };
  };

  /* ---- upload queue ---- */

  const dropItem = (item: Item) => {
    if (item.releaseTimer !== null) timers.clear(item.releaseTimer);
    queue = queue.filter((i) => i !== item);
  };

  function pump() {
    if (wake !== null) { timers.clear(wake); wake = null; }
    if (active !== true) return;
    const now = deps.now();
    for (;;) {
      if (sending >= MAX_CONCURRENT) return;
      const next = queue.find((i) => !i.held && !i.sending && i.notBefore <= now);
      if (!next) break;
      void send(next);
    }
    const waiting = queue.filter((i) => !i.held && !i.sending);
    if (waiting.length) wake = timers.set(() => { wake = null; pump(); }, Math.max(0, Math.min(...waiting.map((i) => i.notBefore)) - now));
  }

  async function send(item: Item) {
    item.sending = true; sending++;
    let retry = false;
    let why = "";
    try {
      const fd = new FormData();
      fd.append("audio", item.blob, "rec." + extFor(item.blob.type));
      fd.append("meta", JSON.stringify(item.meta));
      fd.append("localDay", item.localDay);
      const res = await deps.fetch(CARE_BASE + "/p/recordings", { method: "POST", headers: headers(), body: fd });
      if (res.ok) dropItem(item);
      else if (res.status >= 500 || res.status === 408 || res.status === 429) { retry = true; why = "server answered " + res.status; }
      else { dropItem(item); deps.warn("care: recording not accepted (" + res.status + "), dropped"); }
    } catch (e) { retry = true; why = e instanceof Error ? e.message : "network error"; }
    item.sending = false; sending--;
    if (retry) {
      item.failures++;
      if (item.failures > MAX_RETRIES) { dropItem(item); deps.warn("care: recording dropped after " + MAX_RETRIES + " retries (" + why + ")"); }
      else item.notBefore = deps.now() + backoffMs(item.failures);
    }
    pump();
  }

  /* Queues a recording. The returned function adds the note and transcript once the
     caller has them and releases the upload; if it is never called the upload goes
     after ANNOTATE_WINDOW_MS. */
  function uploadRecording(rec: { blob: Blob; durMs: number }, tag: RecTag, extra: RecExtra = {}): (more: RecExtra) => void {
    if (active === false) return () => undefined;
    const S = host.state();
    const item: Item = {
      blob: rec.blob, localDay: deps.day(), failures: 0, notBefore: 0, sending: false, held: true, releaseTimer: null,
      meta: { kind: tag.kind, durMs: Math.round(rec.durMs), lang: S.lang, prompt: tag.prompt, heard: extra.heard, note: extra.note },
    };
    while (queue.filter((i) => !i.sending).length >= MAX_PENDING) {
      const oldest = queue.find((i) => !i.sending);
      if (!oldest) break;
      dropItem(oldest);
      deps.warn("care: more than " + MAX_PENDING + " recordings waiting, dropped the oldest");
    }
    queue.push(item);
    const release = () => { if (!item.held) return; item.held = false; if (item.releaseTimer !== null) timers.clear(item.releaseTimer); item.releaseTimer = null; pump(); };
    item.releaseTimer = timers.set(release, ANNOTATE_WINDOW_MS);
    return (more) => {
      if (!item.held) return;
      if (more.note !== undefined) item.meta.note = more.note;
      if (more.heard !== undefined) item.meta.heard = more.heard;
      release();
    };
  }

  /* ---- snapshot ---- */

  async function sendSnapshot() {
    if (active !== true) return;
    if (snapSending) { snapDirty = true; return; }
    snapSending = true; snapFailed = false;
    try {
      const body = JSON.stringify(buildSnapshot(host.state(), deps.now()));
      const res = await deps.fetch(CARE_BASE + "/p/snapshot", { method: "PUT", headers: { ...headers(), "content-type": "application/json" }, body });
      if (!res.ok) { snapFailed = res.status >= 500; deps.warn("care: snapshot answered " + res.status); }
    } catch (e) { snapFailed = true; deps.warn("care: snapshot failed: " + (e instanceof Error ? e.message : "network error")); }
    snapSending = false;
    if (snapDirty) { snapDirty = false; scheduleSnapshot(); }
  }

  function scheduleSnapshot() {
    if (active === false) return;
    if (snapTimer !== null) timers.clear(snapTimer);
    snapTimer = timers.set(() => { snapTimer = null; void sendSnapshot(); }, SNAPSHOT_DEBOUNCE_MS);
  }

  /* ---- plan ---- */

  async function pullPlan() {
    if (active !== true || planSending) return;
    planSending = true;
    try {
      const res = await deps.fetch(CARE_BASE + "/p/plan", { method: "GET", headers: headers() });
      if (!res.ok) { deps.warn("care: plan answered " + res.status); return; }
      const raw: unknown = await res.json();
      const plan = parsePlan(raw);
      if (!plan) { deps.warn("care: plan had an unexpected shape, ignored"); return; }
      if (applyPlan(host.state(), plan)) host.changed();
    } catch (e) { deps.warn("care: plan pull failed: " + (e instanceof Error ? e.message : "network error")); }
    finally { planSending = false; }
  }

  /* ---- lifecycle ---- */

  async function start(): Promise<boolean> {
    if (active !== null) return active === true;
    let enabled = false;
    try {
      const res = await deps.fetch(CARE_BASE + "/status", { method: "GET", headers: headers() });
      const raw: unknown = res.ok ? await res.json() : null;
      enabled = isObj(raw) && raw.enabled === true;
      if (!enabled) deps.warn(res.ok ? "care: therapist link is switched off on this server, doing nothing this session" : "care: status answered " + res.status + ", doing nothing this session");
    } catch (e) { deps.warn("care: status call failed (" + (e instanceof Error ? e.message : "network error") + "), doing nothing this session"); }
    active = enabled;
    if (!enabled) {
      for (const i of [...queue]) dropItem(i);
      if (snapTimer !== null) { timers.clear(snapTimer); snapTimer = null; }
      return false;
    }
    pump();
    scheduleSnapshot();
    await pullPlan();
    return true;
  }

  /* Back online or the page came back: retry what is waiting now, and send a snapshot that failed. */
  function flush() {
    if (active !== true) return;
    for (const i of queue) i.notBefore = 0;
    pump();
    if (snapFailed) scheduleSnapshot();
  }

  return {
    start, uploadRecording, scheduleSnapshot, pullPlan, flush,
    isActive: () => active,
    pending: () => queue.length,
    identity: readIdentity,
  };
}

/* ---- the browser instance ---- */

let instance: ReturnType<typeof createCare> | null = null;

function browserCare(): ReturnType<typeof createCare> | null {
  if (typeof window === "undefined") return null;
  if (instance) return instance;
  let storage: CareStorage | null = null;
  try { storage = window.localStorage; } catch { storage = null; }
  instance = createCare({
    fetch: (url, init) => window.fetch(url, init),
    storage,
    now: () => Date.now(),
    random: (n) => crypto.getRandomValues(new Uint8Array(n)),
    timers: { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h) },
    day: () => dayKey(),
    warn: (m) => console.warn(m),
    host: { state: () => getStore().S, changed: persist },
  });
  return instance;
}

let started = false;

export function startCare() {
  const care = browserCare();
  if (!care || started) return;
  started = true;
  onPersist(() => care.scheduleSnapshot());
  void care.start();
  window.addEventListener("online", () => care.flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    care.flush();
    void care.pullPlan();
  });
  window.setInterval(() => { if (document.visibilityState === "visible") void care.pullPlan(); }, PLAN_POLL_MS);
}

const NOOP = () => undefined;

/* Fire and forget. Never throws and never waits; returns a function to attach the note and transcript later. */
export function uploadRecording(rec: { blob: Blob; durMs: number }, tag: RecTag, extra?: RecExtra): (more: RecExtra) => void {
  try { return browserCare()?.uploadRecording(rec, tag, extra) ?? NOOP; }
  catch (e) { console.warn("care: could not queue a recording", e); return NOOP; }
}
