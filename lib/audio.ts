"use client";
import { getStore, emit, save, toast, dayKey } from "./store";
import { clamp, stripEmoji, L } from "./helpers";
import { demoLines } from "./demoLines";
import type { Lang } from "./talkflow";
import { VOICE } from "./voice";
import { api, CapError } from "./api";
import { uploadRecording } from "./care";
import type { RecExtra, RecTag } from "./care";

/* annotate is present when the recording was queued for the therapist: call it with the note and transcript once known. */
export type Rec = { blob: Blob; why: string; spoke: boolean; levels: number[]; thr: number; durMs: number; annotate?: (more: RecExtra) => void };
const CARE_MIN_MS = 700;

let micStream: MediaStream | null = null;
export let player: HTMLAudioElement | null = null;
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
export function unlockAudio() {
  if (!player) player = new Audio();
  player.src = SILENT; player.play().catch(() => {});
  // Must happen inside the tap: iOS keeps an AudioContext suspended otherwise, and
  // the player's output is routed through it once liveAttach runs.
  liveAttach();
  if (actx && actx.state === "suspended") actx.resume().catch((e) => console.warn("audio resume failed", e));
}

export const isMicDenied = (e: unknown) => {
  const n = e instanceof DOMException ? e.name : "";
  return n === "NotAllowedError" || n === "NotFoundError" || n === "SecurityError";
};

/* Speech recognition does best with the browser's clean-up switched on. Loudness
   exercises do not: automatic gain and noise suppression flatten exactly the swell
   and fade they measure. So the two kinds of recording ask for different streams. */
let micRaw = false;
export async function getMic(raw = false) {
  if (micStream && micRaw === raw && micStream.getTracks().some((t) => t.readyState === "live")) return micStream;
  micStream?.getTracks().forEach((t) => t.stop());
  micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: !raw, noiseSuppression: !raw, autoGainControl: !raw } });
  micRaw = raw;
  return micStream;
}

let AC: AudioContext | null = null;
let activeRec: { cancel: () => void } | null = null;
let recordGen = 0;
/* Ends the running recording, or one still waiting on the mic permission. Its promise resolves with why === "cancel". */
export function cancelRecording() { recordGen++; if (activeRec) activeRec.cancel(); }

/* The room's quietest moment during a calibration second. Never below this floor:
   a first analyser frame can read exactly 0, which would make any noise "strong". */
const AMBIENT_FLOOR = 0.004;
export const meterLevel = (lv: number, ambient: number | null) => {
  const amb = Math.max(ambient ?? 0, AMBIENT_FLOOR);
  return clamp((lv - amb * 1.3) / Math.max(amb * 2.7, 0.02), 0, 1);
};

export async function record(opts: {
  vad?: boolean; raw?: boolean; maxMs?: number; noSpeechMs?: number; fixedMs?: number;
  /* Marks this recording for the therapist. Uploaded in the background when something was said. */
  tag?: RecTag;
  onLevel?: (rms: number, thr: number, voiced: boolean, el: number) => void;
  onStop?: (c: { stop: () => void; cancel: () => void }) => void;
} = {}): Promise<Rec> {
  // The person's voice always wins: starting a recording stops Toto mid-sentence.
  cancelRecording();
  stopSpeaking();
  const gen = recordGen;
  const { vad = true, raw = false, maxMs = 32000, noSpeechMs = 12000, fixedMs = 0, tag, onLevel, onStop } = opts;
  const stream = await getMic(raw);
  if (gen !== recordGen) return { blob: new Blob(), why: "cancel", spoke: false, levels: [], thr: 0, durMs: 0 };
  AC = AC || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  if (AC.state === "suspended") AC.resume().catch((e) => console.warn("audio resume failed", e));
  const src = AC.createMediaStreamSource(stream), an = AC.createAnalyser(); an.fftSize = 1024; src.connect(an);
  const buf = new Float32Array(an.fftSize);
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find(
    (m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
  let mr: MediaRecorder;
  try { mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); }
  catch (e) { src.disconnect(); throw e; }
  return new Promise<Rec>((resolve, reject) => {
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    const levels: number[] = [];
    let noise = 0.01, lastVoice = 0, spoke = false, done = false;
    const t0 = Date.now();
    const ctrl = { stop: () => finish("manual"), cancel: () => finish("cancel") };
    const iv = setInterval(() => {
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
    function finish(why: string) {
      if (done) return; done = true; clearInterval(iv);
      if (activeRec === ctrl) activeRec = null;
      try { src.disconnect(); } catch { /* already disconnected */ }
      mr.onstop = () => {
        const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        const thr = Math.max(0.012, noise * 2.6);
        const rec: Rec = { blob, why, spoke, levels, thr, durMs: Date.now() - t0 };
        if (tag && why !== "cancel" && spoke && rec.durMs >= CARE_MIN_MS) rec.annotate = uploadRecording(rec, tag);
        resolve(rec);
      };
      if (mr.state !== "inactive") mr.stop(); else mr.onstop(new Event("stop"));
    }
    try { mr.start(); } catch (e) { clearInterval(iv); src.disconnect(); reject(e); return; }
    activeRec = ctrl;
    if (onStop) onStop(ctrl);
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
    // "no-cache": the manifest changes whenever clips are added, so an older copy
    // in the browser (it used to be served as immutable) must never win.
    clipManifestP = fetch("/audio/manifest.json", { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error("manifest " + r.status); return r.json(); })
      .then((j) => { clipManifest = (j || {}) as Record<string, string>; })
      .catch((e) => { console.warn("clip manifest unavailable, speaking live", e); clipManifestP = null; });
  }
  return clipManifestP;
}
export function clipUrl(text: string, lang: string): string | null {
  if (!clipManifest) return null;
  return clipManifest[speakKey(stripEmoji(text), lang)] || null;
}
/* Warm the lines a run through the demo can actually say, in the background, so
   their first play never waits on the network. Deliberately not the whole pool:
   that is 11 MB in Hindi and 5.7 MB in English, which competes with the demo
   itself on a venue network. */
export async function warmPool(lang: string) {
  await loadClips();
  const L: Lang = lang === "en" ? "en" : lang === "hi" ? "hi" : "hinglish";
  const urls: string[] = [];
  for (const t of demoLines(L)) { const u = clipUrl(t, lang); if (u && urls.indexOf(u) < 0) urls.push(u); }
  for (let i = 0; i < urls.length; i += 3) {
    await Promise.all(urls.slice(i, i + 3).map((u) => fetch(u, { cache: "force-cache" }).catch(() => null)));
  }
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

/* Every speak() takes a generation number. stopSpeaking() and any newer speak()
   advance it, so a line that was cut off never touches the phase or the player
   again. speak() resolves true only when the line played to the end. */
let speakGen = 0;
/* Fresh synthesis measured at 1.5-2.5 s; a cold backend can take several more. */
const SPEAK_TIMEOUT_MS = 15000;
let endPhase: (() => void) | null = null;
function haltPlayer() {
  if (player) { player.pause(); player.dispatchEvent(new Event("ended")); }
}

export async function speak(
  text: string,
  lang: string,
  setPhase: (p: "speaking-wait" | "speaking" | "idle") => void,
  opts: { onError?: () => void } = {},
): Promise<boolean> {
  const t = stripEmoji(text); const st = getStore();
  if (!t || st.S.quiet) { setPhase("idle"); return true; }
  haltPlayer();
  const gen = ++speakGen;
  const live = () => gen === speakGen;
  let failed = false;
  endPhase = () => setPhase("idle");
  setPhase("speaking-wait");
  try {
    if (!player) player = new Audio();
    liveAttach();
    if (actx && actx.state === "suspended") actx.resume().catch((e) => console.warn("audio resume failed", e));
    await loadClips();
    if (!live()) return false;
    const staticUrl = clipUrl(t, lang);
    let src: string;
    if (staticUrl) src = staticUrl;
    else {
      const r = await api("speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t, lang: lang === "en" ? "en-IN" : "hi-IN", model: VOICE.model, speaker: VOICE.speaker, pace: VOICE.pace }), signal: AbortSignal.timeout(SPEAK_TIMEOUT_MS) });
      if (!r.ok) throw new Error("speak " + r.status);
      const j = await r.json();
      src = "data:audio/wav;base64," + j.audio;
    }
    if (!live()) return false;
    player.src = src;
    setPhase("speaking");
    await new Promise<void>((res) => {
      let d = false; const fin = () => { if (!d) { d = true; res(); } };
      player!.onended = fin; player!.onerror = fin;
      player!.play().then(() => setTimeout(fin, ((isFinite(player!.duration) && player!.duration) || 8) * 1000 + 2500)).catch((e) => {
        console.warn("playback blocked", e);
        if (live()) toast(e instanceof DOMException && e.name === "NotAllowedError"
          ? L("ब्राउज़र ने तोतो की आवाज़ रोक दी। पेज पर एक बार टैप करके फिर कोशिश कीजिए।", "Your browser blocked Toto's voice. Tap the page once, then try again.", "Browser ne Toto ki awaaz rok di. Page pe ek baar tap karke phir try kijiye.")
          : L("तोतो की आवाज़ नहीं चल पाई। इस फ़ोन की आवाज़ देखिए।", "Toto's voice could not play. Check the sound on this device.", "Toto ki awaaz nahi chal paayi. Is device ka sound check kijiye."));
        fin();
      });
    });
  } catch (e) {
    failed = true;
    console.warn("speak failed", e);
    if (!live()) return false;
    if (opts.onError) opts.onError();
    else toast(e instanceof CapError ? e.message : L("तोतो अभी बोल नहीं पाई। बातचीत जारी रखिए।", "Toto couldn't speak just now. Keep going.", "Toto abhi bol nahi paayi. Baat jaari rakhiye."));
  }
  if (!live()) return false;
  endPhase = null;
  setPhase("idle");
  return !failed;
}

export function stopSpeaking() {
  speakGen++;
  haltPlayer();
  if (endPhase) { const f = endPhase; endPhase = null; f(); }
}
export { emit };
