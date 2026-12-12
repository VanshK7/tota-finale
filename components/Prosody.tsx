"use client";
import { useRef, useState } from "react";
import { useToto, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go, checkDone } from "@/lib/actions";
import { record, unlockAudio } from "@/lib/audio";
import { L } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import { keepClip } from "@/lib/recordings";

/* Voice movement, not word stress.

   The three things therapy targets are oromotor movement, voice and phonation, and
   prosody. Monotone speech is the sign a therapist listens for, and it is visible
   without knowing which word was stressed: across a sentence, does the pitch move
   and does the loudness move. That is measurable from the recording we already
   have, and it needs no per-word timings, which the transcription endpoint does
   not return.

   So this measures two spans over the whole utterance: the 10th to 90th percentile
   of the fundamental in semitones, and the same percentile span of loudness in dB.
   It reports what it measured and never says a word was emphasised, because it
   cannot know that. */

type Measure = { semi: number; db: number; voiced: number };

async function analyse(blob: Blob): Promise<Measure> {
  const ac = new AudioContext();
  const buf = await ac.decodeAudioData(await blob.arrayBuffer());
  await ac.close();
  const data = buf.getChannelData(0), sr = buf.sampleRate;
  const frame = Math.round(sr * 0.04), hop = Math.round(sr * 0.05);
  const minLag = Math.floor(sr / 400), maxLag = Math.floor(sr / 60);
  // One frame carries both its loudness and, when the autocorrelation is strong
  // enough to trust, its pitch. Silence and noise must not enter either span, so
  // frames are gated against the loudest part of the utterance, not the median:
  // a recording with a long silent tail would otherwise read as enormous change.
  const frames: { r: number; f: number | null }[] = [];
  for (let i = 0; i + frame < data.length; i += hop) {
    let e = 0;
    for (let j = 0; j < frame; j++) e += data[i + j] * data[i + j];
    const r = Math.sqrt(e / frame);
    let best = 0, bestLag = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let s = 0;
      for (let j = 0; j < frame - lag; j++) s += data[i + j] * data[i + j + lag];
      const norm = s / (frame - lag);
      if (norm > best) { best = norm; bestLag = lag; }
    }
    const corr = e > 0 ? best / (e / frame) : 0;
    frames.push({ r, f: bestLag && corr > 0.35 ? sr / bestLag : null });
  }
  const pct = (xs: number[], p: number) => {
    if (!xs.length) return 0;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))];
  };
  const gate = Math.max(pct(frames.map((x) => x.r), 0.95) * 0.12, 0.002);
  const loud = frames.filter((x) => x.r > gate).map((x) => x.r);
  const f0 = frames.filter((x) => x.r > gate && x.f != null && x.f >= 60 && x.f <= 400).map((x) => x.f as number);
  const semi = f0.length >= 8 ? 12 * Math.log2(pct(f0, 0.9) / Math.max(1e-6, pct(f0, 0.1))) : 0;
  const db = loud.length >= 4 ? 20 * Math.log10(pct(loud, 0.9) / Math.max(1e-6, pct(loud, 0.1))) : 0;
  return { semi: Math.round(semi * 10) / 10, db: Math.round(db * 10) / 10, voiced: f0.length };
}

export default function Prosody({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Measure | null>(null);
  const runRef = useRef(false);
  const lang = S.lang === "en" ? "en" : "hi";

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; setBusy(true); setRes(null); unlockAudio(); buzz();
    setMsg(L("बोलिए… जैसे रोज़ बोलते हैं।", "Speak… the way you usually do.", "Boliye… jaise roz bolte hain."));
    try {
      const r = await record({ noSpeechMs: 8000, maxMs: 12000 });
      if (r.spoke) void keepClip("prosody", r);
      if (!r.spoke) {
        setMsg(L("आवाज़ नहीं आई। फिर से बोलिए।", "Nothing came through. Say it once more.", "Awaaz nahi aayi. Phir se boliye."));
        setBusy(false); runRef.current = false; return;
      }
      const m = await analyse(r.blob);
      setRes(m);
      /* Pitch and loudness are two different measurements and the old line
         reported them as one: a voice that only got louder was told its pitch had
         moved. Each claim now has to be true on its own, and the day is marked on
         the attempt, not on the verdict, so a flat reading still counts as practice
         done. Moved or level stays feedback. */
      const semiMoved = m.semi >= 2, dbMoved = m.db >= 6;
      setMsg(semiMoved && dbMoved
        ? L("आवाज़ ऊपर-नीचे चली, और ज़ोर भी बदला।", "Your voice rose and fell, and the loudness changed too.", "Awaaz upar-neeche chali, aur zor bhi badla.")
        : semiMoved
          ? L("आवाज़ ऊपर-नीचे चली।", "Your voice rose and fell.", "Awaaz upar-neeche chali.")
          : dbMoved
            ? L("ज़ोर ऊपर-नीचे चला, सुर एक जैसा रहा।", "The loudness rose and fell; the pitch stayed level.", "Zor upar-neeche chala, sur ek jaisa raha.")
            : L("आवाज़ एक जैसी रही। एक बार और, ज़रा ऊपर-नीचे करके।",
                "Your voice stayed level. Once more, letting it rise and fall.",
                "Awaaz ek jaisi rahi. Ek baar aur, zara upar-neeche karke."));
      S.sessions.push({ d: new Date().toISOString().slice(0, 10), sample: false, prosodySemi: m.semi, prosodyDb: m.db } as never);
      S.today.prosody = true; persist(); checkDone();
      if (semiMoved || dbMoved) confetti();
    } catch {
      setMsg(L("माइक नहीं चल रहा? आईफ़ोन में सेटिंग्स खोलिए, माइक चालू कीजिए, फिर दोबारा दबाइए।",
        "The mic is not working. On an iPhone, open Settings, turn the microphone on, then tap again.",
        "Mic nahi chal raha? iPhone mein Settings kholiye, mic chalu kijiye, phir dobara dabaiye."));
    }
    setBusy(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("आवाज़ की चाल", "Voice movement", "Awaaz ki chaal")}</div>
      <div className="sub">{L(GAME_TEXT.prosody.hi, GAME_TEXT.prosody.en, GAME_TEXT.prosody.hinglish)}</div>
      <div className="card center fit-top" style={{ padding: 20 }}>
        <div className="miclabel" style={{ marginBottom: 14 }}>
          {msg ?? L("टैप कीजिए, फिर एक वाक्य बोलिए", "Tap, then say one sentence", "Tap kijiye, phir ek vakya boliye")}
        </div>
        {res ? (
          <div className="fine" style={{ marginBottom: 10 }}>
            {L(`सुर का फैलाव ${res.semi} सेमीटोन, ज़ोर का फैलाव ${res.db} डेसिबल।`,
               `Pitch span ${res.semi} semitones, loudness span ${res.db} dB.`,
               `Sur ka failav ${res.semi} semitone, zor ka failav ${res.db} decibel.`)}
          </div>
        ) : null}
        <button className={"mic" + (busy ? " rec" : "")} style={{ margin: "0 auto" }} onClick={play} aria-label="Start voice movement">
          <span className="lvl"></span><MicSvg />
        </button>
      </div>
      <p className="fine" style={{ marginTop: 14 }}>
        {L("यह आवाज़ की नाप है, इलाज या निदान नहीं। अभ्यास गिरावट की रफ़्तार धीमी करता है।",
           "This is a measure of the voice, not a treatment or a diagnosis. Practice slows the decline.",
           "Yeh awaaz ki naap hai, ilaaj ya nidaan nahi. Abhyas girawat ki raftaar dheemi karta hai.")}
      </p>
      <span hidden>{lang}</span>
    </>
  );
}
