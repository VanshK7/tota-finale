// Pre-synthesises every fixed line the talk flow can speak, using the same
// /api/speak endpoint the app uses at runtime, so the voice and delivery are
// identical to a live call. Writes public/audio/<hash>.mp3 plus a manifest.
// Re-run after any change to lib/talkflow.ts.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
import { writeFile, mkdir, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { OPENERS, FOLLOWS, OFFER, PLANTED, callbackText, memoryFollow } from "../lib/talkflow.ts";
import { INTRO, GAME_TEXT } from "../lib/gameVoice.ts";
import { FIXED } from "../lib/talkflow.ts";
import { demoLines } from "../lib/demoLines.ts";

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
for (const l of LANGS) for (const t of demoLines(l)) lines.add(l + "|" + t);
// The exercises: the intro line, then the prompt the screen shows.
for (const l of LANGS) {
  lines.add(l + "|" + INTRO[l]);
  for (const id of Object.keys(GAME_TEXT)) lines.add(l + "|" + GAME_TEXT[id][l]);
}

const all = [...lines];
console.log("lines to synthesise:", all.length);

const manifest = (() => { try { return JSON.parse(require("node:fs").readFileSync(new URL("manifest.json", OUT), "utf8")); } catch { return {}; } })();
let done = 0; const failed = [];
async function one(key) {
  const lang = key.slice(0, key.indexOf("|"));
  const text = key.slice(key.indexOf("|") + 1);
  const hash = createHash("sha1").update(key).digest("hex").slice(0, 16);
  const wav = hash + ".wav"; const file = hash + (FORMAT === "wav" ? ".wav" : ".mp3");
  const mkey = speakLang(lang) + "|" + text;
  // Already have it: either recorded in the manifest, or the clip landed during an
  // interrupted run (the filename is a pure hash of the line, so its presence is proof).
  if (existsSync(new URL(file, OUT))) { if (manifest[mkey] !== "/audio/" + file) { manifest[mkey] = "/audio/" + file; done++; } return; }
  for (let attempt = 0; attempt < 7; attempt++) {
    try {
      const r = await fetch(BASE + "/api/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang: speakLang(lang) }) });
      if (r.status === 429) { if (attempt === 6) failed.push(key + " :: 429 after 7 tries"); else await new Promise((x) => setTimeout(x, 2000 * (attempt + 1))); continue; }
      if (!r.ok) throw new Error("status " + r.status);
      const j = await r.json();
      const buf = Buffer.from(String(j.audio || ""), "base64");
      if (buf.length < 500) throw new Error("too small " + buf.length);
      // 22 kHz mono wav from the API is ~90 KB for two seconds; mp3 at 64k mono is
      // the same speech at a fifth of the size, which matters on a venue network.
      const wavPath = new URL(wav, OUT).pathname;
      await writeFile(wavPath, buf);
      if (FORMAT !== "wav") {
        const mp3Path = new URL(file, OUT).pathname;
        execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wavPath, "-c:a", "libmp3lame", "-b:a", "64k", "-ac", "1", mp3Path]);
        await unlink(wavPath).catch(() => {});
      }
      manifest[speakLang(lang) + "|" + text] = "/audio/" + file;
      done++;
      return;
    } catch (e) {
      if (attempt === 3) failed.push(key + " :: " + e.message);
      else await new Promise((x) => setTimeout(x, 800 * (attempt + 1)));
    }
  }
}
await mkdir(OUT, { recursive: true });
let i = 0;
await Promise.all(Array.from({ length: Number(process.env.PREGEN_POOL || 3) }, async () => {
  while (i < all.length) { const k = all[i++]; await one(k); }
}));
await writeFile(new URL("manifest.json", OUT), JSON.stringify(manifest, null, 1));
console.log("wrote", done, "clips,", failed.length, "failed");
if (failed.length) console.log(failed.slice(0, 4).join("\n"));
