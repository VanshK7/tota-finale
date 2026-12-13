// Pre-synthesises every fixed line the talk flow can speak, using the same
// /api/speak endpoint the app uses at runtime, so the voice and delivery are
// identical to a live call. Writes public/audio/<hash>.mp3 plus a manifest.
// Re-run after any change to lib/talkflow.ts.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
import { writeFile, mkdir, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { OPENERS, FOLLOWS, OFFER, PLANTED, callbackText, memoryFollow } from "../lib/talkflow.ts";
import { INTRO, GAME_TEXT } from "../lib/gameVoice.ts";
import { FIXED } from "../lib/talkflow.ts";
import { VOICE, WPM_BAND, WPM_TARGET } from "../lib/voice.ts";

const BASE = process.env.PREGEN_BASE || "https://tota-finale.vercel.app";
const OUT = new URL("../public/audio/", import.meta.url);
// One flag decides the delivered format. "wav" restores the old uncompressed
// clips (about 16 MB for the pool) without touching the app: the manifest is
// what the app reads, so switching is a re-run plus a deploy of static files.
const FORMAT = (process.env.AUDIO_FORMAT || "mp3").toLowerCase();
const LANGS = ["hi", "hinglish", "en"];
const speakLang = (l) => (l === "en" ? "en-IN" : "hi-IN");

const lines = new Set();
for (const l of LANGS) {
  for (const part of Object.keys(OPENERS[l])) for (const t of OPENERS[l][part]) lines.add(l + "|" + t);
  for (const t of FOLLOWS[l]) lines.add(l + "|" + t);
  lines.add(l + "|" + OFFER[l]);
  for (let m = 0; m < PLANTED[l].length; m++) {
    for (let v = 0; v < 2; v++) lines.add(l + "|" + callbackText(l, m, v));
    for (let k = 0; k < 3; k++) lines.add(l + "|" + memoryFollow(l, m, k));
  }
}
for (const l of LANGS) for (const t of FIXED[l]) lines.add(l + "|" + t);
// The exercises: the intro line, then the prompt the screen shows.
for (const l of LANGS) {
  lines.add(l + "|" + INTRO[l]);
  for (const id of Object.keys(GAME_TEXT)) lines.add(l + "|" + GAME_TEXT[id][l]);
}

const all = [...lines];
console.log("lines to synthesise:", all.length);

const manifest = (() => { try { return JSON.parse(require("node:fs").readFileSync(new URL("manifest.json", OUT), "utf8")); } catch { return {}; } })();
let done = 0; const failed = []; const retried = []; const outOfBand = [];
const words = (t) => (t.trim().split(/\s+/).filter(Boolean).length || 1);
async function fetchOnce(text, lang) {
  for (let attempt = 0; attempt < 7; attempt++) {
    try {
      const r = await fetch(BASE + "/api/speak", {
        method: "POST", headers: Object.assign({ "content-type": "application/json" }, process.env.PREGEN_KEY ? { "x-tota": process.env.PREGEN_KEY } : {}),
        body: JSON.stringify({ text, lang: speakLang(lang), model: VOICE.model, speaker: VOICE.speaker, pace: VOICE.pace }),
      });
      if (r.status === 429) { await new Promise((x) => setTimeout(x, 2000 * (attempt + 1))); continue; }
      if (!r.ok) throw new Error("status " + r.status);
      const j = await r.json();
      const buf = Buffer.from(String(j.audio || ""), "base64");
      if (buf.length < 500) throw new Error("too small " + buf.length);
      return buf;
    } catch (e) {
      if (attempt === 6) throw e;
      await new Promise((x) => setTimeout(x, 800 * (attempt + 1)));
    }
  }
  return null;
}
const durationOf = (p) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p]).toString().trim());
async function one(key) {
  const lang = key.slice(0, key.indexOf("|"));
  const text = key.slice(key.indexOf("|") + 1);
  const hash = createHash("sha1").update(key).digest("hex").slice(0, 16);
  const wav = hash + ".wav"; const file = hash + (FORMAT === "wav" ? ".wav" : ".mp3");
  const mkey = speakLang(lang) + "|" + text;
  // Already have it: either recorded in the manifest, or the clip landed during an
  // interrupted run (the filename is a pure hash of the line, so its presence is proof).
  if (existsSync(new URL(file, OUT))) { if (manifest[mkey] !== "/audio/" + file) { manifest[mkey] = "/audio/" + file; done++; } return; }
  const n = words(text);
  const wavPath = new URL(wav, OUT).pathname;
  let best = null; let attempts = 0;
  for (let a = 1; a <= 5; a++) {
    let buf;
    try { buf = await fetchOnce(text, lang); } catch (e) { failed.push(key + " :: " + e.message); break; }
    if (!buf) break;
    attempts = a;
    await writeFile(wavPath, buf);
    const dur = durationOf(wavPath);
    const wpm = n / (dur / 60);
    const score = Math.abs(wpm - WPM_TARGET);
    if (!best || score < best.score) best = { buf, dur, wpm, score };
    if (wpm >= WPM_BAND[0] && wpm <= WPM_BAND[1]) break;
  }
  if (!best) return;
  await writeFile(wavPath, best.buf);
  if (attempts > 2) retried.push({ key, attempts, wpm: Math.round(best.wpm) });
  if (best.wpm < WPM_BAND[0] || best.wpm > WPM_BAND[1]) outOfBand.push({ key, wpm: Math.round(best.wpm), attempts });
  if (FORMAT !== "wav") {
    const mp3Path = new URL(file, OUT).pathname;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wavPath, "-c:a", "libmp3lame", "-b:a", "64k", "-ac", "1", mp3Path]);
    await unlink(wavPath).catch(() => {});
  }
  manifest[mkey] = "/audio/" + file;
  done++;
}
await mkdir(OUT, { recursive: true });
let i = 0;
await Promise.all(Array.from({ length: Number(process.env.PREGEN_POOL || 3) }, async () => {
  while (i < all.length) { const k = all[i++]; await one(k); }
}));
await writeFile(new URL("manifest.json", OUT), JSON.stringify(manifest, null, 1));
console.log("wrote", done, "clips,", failed.length, "failed,", retried.length, "needed more than two takes,", outOfBand.length, "out of band after five");
const logDir = join(tmpdir(), "tota");
await mkdir(logDir, { recursive: true });
await writeFile(join(logDir, "pool-log.json"), JSON.stringify({ done, failed, retried, outOfBand }, null, 1));
if (outOfBand.length) console.log("OUT OF BAND:", outOfBand.slice(0, 10).map((o) => o.key + " " + o.wpm).join(" | "));
if (failed.length) console.log(failed.slice(0, 4).join("\n"));
