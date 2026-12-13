"use client";
import { useEffect, useRef, useState } from "react";
import { useToto, persist, buzz, dayKey } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go, checkDone } from "@/lib/actions";
import { record, unlockAudio, isMicDenied } from "@/lib/audio";
import { MicSvg } from "@/lib/icons";
import { trackFrames, pitchSpan, loudnessSpanDb } from "@/lib/vocal";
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
  let buf: AudioBuffer;
  try { buf = await ac.decodeAudioData(await blob.arrayBuffer()); }
  finally { void ac.close(); }
  const frames = trackFrames(buf.getChannelData(0), buf.sampleRate);
  return { semi: pitchSpan(frames.map((x) => x.f0)), db: loudnessSpanDb(frames) };
}

/* The sentence the person says aloud, so it follows their language. Everything around it is English. */
const SENTENCE = {
  hi: "“आज मौसम बहुत अच्छा है।”",
  hinglish: "“Aaj mausam bahut achha hai.”",
  en: "“The weather is lovely today.”",
} as const;

export default function Prosody({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const [happy, setHappy] = useState(false);
  const [tried, setTried] = useState(false);
  const [bad, setBad] = useState(false);
  const runRef = useRef(false);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; setBusy(true); setRec(true); setHappy(false); setBad(false); unlockAudio(); buzz();
    setMsg("Speak… the way you usually do.");
    try {
      const r = await record({ raw: true, noSpeechMs: 8000, maxMs: 12000, tag: { kind: "prosody" } });
      if (r.why === "cancel" || !aliveRef.current) return;
      setRec(false);
      if (!r.spoke) {
        setMsg("Nothing came through. Say it once more.");
        return;
      }
      const m = await analyse(r.blob);
      if (!aliveRef.current) return;
      /* Only pitch is claimed to the person. Any ordinary sentence swings in loudness by more
         than a few dB, so "the loudness moved" would be true almost every time and mean
         nothing. Loudness is still recorded for the Reports tab, as an approximate reading.
         The day is marked on the attempt, not the verdict: a flat reading still counts. */
      r.annotate?.({ note: "Pitch moved " + m.semi.toFixed(1) + " semitones" });
      const moved = m.semi >= 3;
      setMsg(moved
        ? "Lovely, your voice rose and fell."
        : "Nice try. This time let your voice rise and fall a little.");
      S.sessions.push({ d: dayKey(), loud: null, sample: false, src: "prosody", prosodySemi: m.semi, prosodyDb: m.db });
      S.today.prosody = true; persist(); checkDone(); setTried(true);
      if (moved) { setHappy(true); confetti(); }
    } catch (e) {
      console.warn("voice movement failed", e);
      if (!aliveRef.current) return;
      setRec(false); setBad(true);
      setMsg(isMicDenied(e)
        ? "The mic is not working. Allow the microphone, then tap again."
        : "I could not read that recording. Please try once more.");
    } finally { if (aliveRef.current) setBusy(false); runRef.current = false; }
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Voice movement</div>
      <div className="sub">{GAME_TEXT.prosody.en}</div>
      <div className={"card center g-prosody" + (rec ? " is-rec" : "") + (happy ? " is-done" : "")}>
        <BirdArt pose={happy ? "proud" : rec ? "flying" : "stretching"} state={happy ? "happy" : undefined} width={110} />
        <div className="movetext">{SENTENCE[S.lang]}</div>
        <div className={"miclabel" + (bad ? " bad" : "")} role="status" aria-live="polite">
          {msg ?? "Tap, then say it. Or any sentence of your own."}
        </div>
        <button className={"mic" + (rec ? " rec" : busy ? " busy" : "")} onClick={play} disabled={busy} aria-label="Start speaking">
          <span className="lvl"></span><MicSvg />
        </button>
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>A voice that rises and falls keeps speech lively and easy to follow.</div>
      <Skip from="prosody" done={tried} />
    </>
  );
}
