"use client";
import { getStore, emit, save } from "./store";
import { clamp, stripEmoji } from "./helpers";
import { demoLines } from "./demoLines";
import type { Lang } from "./talkflow";
import { VOICE } from "./voice";
import { api } from "./api";
import { dayKey } from "./store";

export type Rec = { blob: Blob; why: string; spoke: boolean; levels: number[]; thr: number; durMs: number };

let micStream: MediaStream | null = null;
export let player: HTMLAudioElement | null = null;
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
export function unlockAudio() {
  if (!player) player = new Audio();
  player.src = SILENT; player.play().catch(() => {});
}

export async function getMic() {
  if (micStream && micStream.getTracks().some((t) => t.readyState === "live")) return micStream;
  micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return micStream;
}

let AC: AudioContext | null = null;
export function record(opts: {
  vad?: boolean; maxMs?: number; noSpeechMs?: number; fixedMs?: number;
  onLevel?: (rms: number, thr: number, voiced: boolean, el: number) => void;
  onStop?: (c: { stop: () => void; cancel: () => void }) => void;
} = {}): Promise<Rec> {
  // The person's voice always wins: starting a recording stops Toto mid-sentence.
  noteUserAction();
  stopSpeaking();
  const { vad = true, maxMs = 32000, noSpeechMs = 12000, fixedMs = 0, onLevel, onStop } = opts;
  return new Promise(async (resolve, reject) => {
    let stream: MediaStream;
    try { stream = await getMic(); } catch (e) { return reject(e); }
    AC = AC || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (AC.state === "suspended") AC.resume();
    const src = AC.createMediaStreamSource(stream), an = AC.createAnalyser(); an.fftSize = 1024; src.connect(an);
    const buf = new Float32Array(an.fftSize);
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find(
      (m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    const levels: number[] = [];
    let noise = 0.01, t0 = Date.now(), lastVoice = 0, spoke = false, done = false, iv: ReturnType<typeof setInterval>;
    const ctrl = { stop: () => finish("manual"), cancel: () => finish("cancel") };
    if (onStop) onStop(ctrl);
    function finish(why: string) {
      if (done) return; done = true; clearInterval(iv);
      try { src.disconnect(); } catch { /* ignore */ }
      mr.onstop = () => {
        const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        const thr = Math.max(0.012, noise * 2.6);
        resolve({ blob, why, spoke, levels, thr, durMs: Date.now() - t0 });
      };
      if (mr.state !== "inactive") mr.stop(); else mr.onstop(new Event("stop") as unknown as Event);
    }
    mr.start();
    iv = setInterval(() => {
      an.getFloatTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      const rms = Math.sqrt(s / buf.length), el = Date.now() - t0;
      levels.push(rms);
      if (el < 600) noise = el < 100 ? rms : Math.min(noise, rms);
      const thr = Math.max(0.012, noise * 2.6);
      const voiced = rms > thr;
      if (voiced) { spoke = true; lastVoice = el; }
      if (onLevel) onLevel(rms, thr, voiced, el);
      if (fixedMs) { if (el >= fixedMs) finish("time"); return; }
      if (vad) {
        if (spoke && el - lastVoice > 2800 && el > 900) finish("silence");
        else if (!spoke && el > noSpeechMs) finish("nospeech");
      }
      if (el > maxMs) finish("max");
    }, 50);
  });
}

export function measures(rec: Rec, words: number) {
  const thr = rec.thr, LV = rec.levels; let first = -1, last = -1;
  LV.forEach((v, i) => { if (v > thr) { if (first < 0) first = i; last = i; } });
  if (first < 0) return null;
  const v: number[] = []; let gaps = 0, run = 0;
  for (let i = first; i <= last; i++) { if (LV[i] > thr) { v.push(20 * Math.log10(LV[i])); if (run >= 6) gaps++; run = 0; } else run++; }
  const spanMin = ((last - first + 1) * 0.05) / 60, voicedS = v.length * 0.05;
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return {
    loud: clamp(Math.round((mean + 60) * 2), 0, 100), pause: spanMin > 0 ? Math.round(gaps / spanMin) : 0,
    pace: words && spanMin > 0 ? Math.round(words / spanMin) : null, voicedS,
  };
}

export function saveSession(m: ReturnType<typeof measures>, extra: Record<string, unknown> = {}) {
  if (!m) return;
  const st = getStore();
  st.S.sessions.push({ d: dayKey(), loud: m.loud, pace: m.pace, pause: m.pause, sample: false, ...extra });
  save();
}

/* ---- speaking: TTS + live bird bounce ---- */
let actx: AudioContext | null = null, analyser: AnalyserNode | null = null;
function liveAttach() {
  if (actx || !player) return;
  try {
    actx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const src = actx.createMediaElementSource(player);
    analyser = actx.createAnalyser(); analyser.fftSize = 256;
    src.connect(analyser); analyser.connect(actx.destination);
  } catch { actx = null; }
}
let liveOn = false;
function liveLoop() {
  if (!analyser || liveOn) return; liveOn = true;
  const buf = new Uint8Array(analyser.frequencyBinCount);
  const step = () => {
    if (getStore().ui.phase !== "speaking") { document.documentElement.style.setProperty("--talk", "0"); liveOn = false; return; }
    analyser!.getByteFrequencyData(buf); let s2 = 0; for (let i = 0; i < buf.length; i++) s2 += buf[i];
    const lv = s2 / buf.length / 255;
    document.documentElement.style.setProperty("--talk", Math.min(1, lv * 2.2).toFixed(3));
    requestAnimationFrame(step);
  };
  step();
}
export function startLiveLoop() { liveLoop(); }

/* ---- pre-synthesised lines ---- */
/* The talk flow's lines are a fixed scripted pool, so their audio is generated
   ahead of time by scripts/pregenerate.mjs and served as static files. A line
   that is not in the manifest still goes through /api/speak, unchanged. */
const speakKey = (text: string, lang: string) => (lang === "en" ? "en-IN" : "hi-IN") + "|" + text;
let clipManifest: Record<string, string> | null = null;
let clipManifestP: Promise<void> | null = null;
const warmKeep: HTMLAudioElement[] = [];
export function loadClips(): Promise<void> {
  if (!clipManifestP) {
    clipManifestP = fetch("/audio/manifest.json")
      .then((r) => (r.ok ? r.json() : {}))
      .then((j) => { clipManifest = (j || {}) as Record<string, string>; })
      .catch(() => { clipManifest = {}; });
  }
  return clipManifestP;
}
export function clipUrl(text: string, lang: string): string | null {
  if (!clipManifest) return null;
  return clipManifest[speakKey(stripEmoji(text), lang)] || null;
}
/* Warm the lines a run through the demo can actually say, once per language, so
   their first play never waits on the network. Deliberately not the whole pool:
   that is 11 MB in Hindi and 5.7 MB in English, which competes with the demo
   itself on a venue network.

   Rules, because a background queue in front of a tap is what makes the app feel
   slow: one warm run per language, never two at once; each clip fetched once and
   remembered; and the run stands down while the person is doing something, or
   while the tab is hidden. */
const warmDone = new Set<string>();
const warmFetched = new Set<string>();
let warmToken = 0;
let lastUserAction = 0;
/* The warm run does not start on Begin: it waits until the opening line has
   played, so the first tap of the session never shares the network with it. */
let warmGate = false;
export function openWarmGate() { warmGate = true; }
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/* Called whenever the person taps, speaks or records: prefetch gets out of the way. */
export function noteUserAction() { lastUserAction = Date.now(); }

export async function warmPool(lang: string) {
  const L: Lang = lang === "en" ? "en" : lang === "hi" ? "hi" : "hinglish";
  const key = lang + "|" + L;
  if (warmDone.has(key)) return;
  const my = ++warmToken;
  await loadClips();
  while (!warmGate) { await sleep(200); if (my !== warmToken) return; }
  const urls: string[] = [];
  for (const t of demoLines(L)) { const u = clipUrl(t, lang); if (u && urls.indexOf(u) < 0) urls.push(u); }
  for (let i = 0; i < urls.length; i += 2) {
    if (my !== warmToken) return;
    while (Date.now() - lastUserAction < 700) { await sleep(150); if (my !== warmToken) return; }
    while (document.hidden) { await sleep(250); if (my !== warmToken) return; }
    const batch = urls.slice(i, i + 2).filter((u) => !warmFetched.has(u));
    if (!batch.length) continue;
    await Promise.all(batch.map((u) => fetch(u, { cache: "force-cache" }).then((r) => { if (r.ok) warmFetched.add(u); }).catch(() => null)));
  }
  if (my === warmToken) warmDone.add(key);
}
/* Warm one line the moment it is chosen. */
export function warmLine(text: string, lang: string) {
  loadClips().then(() => {
    const u = clipUrl(text, lang);
    if (!u) return;
    const a = new Audio(); a.preload = "auto"; a.src = u; warmKeep.push(a);
    if (warmKeep.length > 8) warmKeep.shift();
  });
}

export async function speak(text: string, lang: string, setPhase: (p: "speaking-wait" | "speaking" | "idle") => void) {
  noteUserAction();
  const t = stripEmoji(text); const st = getStore();
  if (!t || st.S.quiet) return;
  setPhase("speaking-wait");
  try {
    if (!player) player = new Audio();
    liveAttach(); if (actx && actx.state === "suspended") actx.resume();
    await loadClips();
    const staticUrl = clipUrl(t, lang);
    if (staticUrl) {
      player.src = staticUrl;
    } else {
      const r = await api("speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t, lang: lang === "en" ? "en-IN" : "hi-IN", model: VOICE.model, speaker: VOICE.speaker, pace: VOICE.pace }) });
      if (!r.ok) throw 0; const j = await r.json();
      player.src = "data:audio/wav;base64," + j.audio;
    }
    setPhase("speaking");
    await new Promise<void>((res) => {
      let d = false; const fin = () => { if (!d) { d = true; res(); } };
      player!.onended = fin; player!.onerror = fin;
      player!.play().then(() => setTimeout(fin, ((isFinite(player!.duration) && player!.duration) || 8) * 1000 + 2500)).catch(fin);
    });
    openWarmGate();
  } catch { /* ignore */ }
  setPhase("idle");
}

export function stopSpeaking() {
  if (player) { player.pause(); player.dispatchEvent(new Event("ended")); }
}
export { emit };
