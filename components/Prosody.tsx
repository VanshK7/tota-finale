"use client";
import { useRef, useState } from "react";
import { useToto, persist, buzz, dayKey } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go, checkDone } from "@/lib/actions";
import { record, unlockAudio } from "@/lib/audio";
import { L } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import Skip from "./Skip";

/* Voice movement, not word stress. A flat, monotone voice is what a speech
   therapist listens for, and it can be seen without knowing which word was
   stressed: across one sentence, does the pitch move and does the loudness move.
   This measures two spans over the whole utterance, the 10th to 90th percentile of
   the fundamental in semitones and the same span of loudness in dB. It never says
   a word was emphasised, because it cannot know that. The numbers go to the
   Reports tab only; the person sees a gentle sentence. */
type Measure = { semi: number; db: number };

async function analyse(blob: Blob): Promise<Measure> {
  const ac = new AudioContext();
  const buf = await ac.decodeAudioData(await blob.arrayBuffer());
  await ac.close();
  const data = buf.getChannelData(0), sr = buf.sampleRate;
  const frame = Math.round(sr * 0.04), hop = Math.round(sr * 0.05);
  const minLag = Math.floor(sr / 400), maxLag = Math.floor(sr / 60);
  /* A frame carries its loudness and, when the autocorrelation is strong enough to
     trust, its pitch. Silence and noise must not enter either span, so frames are
     gated against the loudest part of the utterance, not the median. */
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
  return { semi: Math.round(semi * 10) / 10, db: Math.round(db * 10) / 10 };
}

export default function Prosody({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const [happy, setHappy] = useState(false);
  const runRef = useRef(false);

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; setBusy(true); setRec(true); setHappy(false); unlockAudio(); buzz();
    setMsg(L("बोलिए… जैसे रोज़ बोलते हैं।", "Speak… the way you usually do.", "Boliye… jaise roz bolte hain."));
    try {
      const r = await record({ noSpeechMs: 8000, maxMs: 12000 });
      setRec(false);
      if (!r.spoke) {
        setMsg(L("आवाज़ नहीं आई। एक बार फिर बोलिए।", "Nothing came through. Say it once more.", "Awaaz nahi aayi. Ek baar phir boliye."));
        return;
      }
      const m = await analyse(r.blob);
      /* Pitch and loudness are two separate measurements, so each claim has to be
         true on its own. The day is marked on the attempt, not on the verdict: a
         flat reading still counts as practice done. */
      const semiMoved = m.semi >= 2, dbMoved = m.db >= 6;
      setMsg(semiMoved && dbMoved
        ? L("वाह, आवाज़ ऊपर-नीचे चली, और ज़ोर भी बदला।", "Lovely, your voice rose and fell, and the loudness changed too.", "Wah, awaaz upar-neeche chali, aur zor bhi badla.")
        : semiMoved
          ? L("वाह, आवाज़ ऊपर-नीचे चली।", "Lovely, your voice rose and fell.", "Wah, awaaz upar-neeche chali.")
          : dbMoved
            ? L("ज़ोर ऊपर-नीचे चला। अब सुर को भी चलने दीजिए।", "The loudness moved. Now let the pitch move too.", "Zor upar-neeche chala. Ab sur ko bhi chalne dijiye.")
            : L("अच्छा प्रयास। इस बार ज़रा ऊपर-नीचे करके बोलिए।", "Nice try. This time let your voice rise and fall a little.", "Achha prayas. Is baar zara upar-neeche karke boliye."));
      S.sessions.push({ d: dayKey(), loud: null, sample: false, src: "prosody", prosodySemi: m.semi, prosodyDb: m.db });
      S.today.prosody = true; persist(); checkDone();
      if (semiMoved || dbMoved) { setHappy(true); confetti(); }
    } catch (e) {
      console.warn("voice movement failed", e);
      setRec(false);
      setMsg(L("माइक नहीं चल रहा। माइक की अनुमति दीजिए, फिर दोबारा दबाइए।", "The mic is not working. Allow the microphone, then tap again.", "Mic nahi chal raha. Mic ki anumati dijiye, phir dobara dabaiye."));
    } finally { setBusy(false); runRef.current = false; }
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("आवाज़ की चाल", "Voice movement", "Awaaz ki chaal")}</div>
      <div className="sub">{L(GAME_TEXT.prosody.hi, GAME_TEXT.prosody.en, GAME_TEXT.prosody.hinglish)}</div>
      <div className="card center">
        <BirdArt pose={happy ? "proud" : rec ? "flying" : "stretching"} state={happy ? "happy" : undefined} width={110} />
        <div className="movetext">{L("“आज मौसम बहुत अच्छा है।”", "“The weather is lovely today.”", "“Aaj mausam bahut achha hai.”")}</div>
        <div className="miclabel" style={{ marginBottom: 14 }}>
          {msg ?? L("टैप कीजिए, फिर यह वाक्य बोलिए। या अपना कोई वाक्य।", "Tap, then say it. Or any sentence of your own.", "Tap kijiye, phir yeh vakya boliye. Ya apna koi vakya.")}
        </div>
        <button className={"mic" + (rec ? " rec" : busy ? " busy" : "")} style={{ margin: "0 auto" }} onClick={play} disabled={busy} aria-label={L("बोलना शुरू कीजिए", "Start speaking", "Bolna shuru kijiye")}>
          <span className="lvl"></span><MicSvg />
        </button>
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>{L("बोलते समय आवाज़ का ऊपर-नीचे चलना बातचीत को जीवंत रखता है।", "A voice that rises and falls keeps speech lively and easy to follow.", "Bolte samay awaaz ka upar-neeche chalna baat ko jeevant rakhta hai.")}</div>
      <Skip from="prosody" />
    </>
  );
}
