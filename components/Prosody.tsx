"use client";
import { useEffect, useRef, useState } from "react";
import { useToto, persist, buzz, dayKey } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go, checkDone } from "@/lib/actions";
import { record, unlockAudio, isMicDenied } from "@/lib/audio";
import { L } from "@/lib/helpers";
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

export default function Prosody({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const [happy, setHappy] = useState(false);
  const [tried, setTried] = useState(false);
  const runRef = useRef(false);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; setBusy(true); setRec(true); setHappy(false); unlockAudio(); buzz();
    setMsg(L("बोलिए… जैसे रोज़ बोलते हैं।", "Speak… the way you usually do.", "Boliye… jaise roz bolte hain."));
    try {
      const r = await record({ raw: true, noSpeechMs: 8000, maxMs: 12000, tag: { kind: "prosody" } });
      if (r.why === "cancel" || !aliveRef.current) return;
      setRec(false);
      if (!r.spoke) {
        setMsg(L("आवाज़ नहीं आई। एक बार फिर बोलिए।", "Nothing came through. Say it once more.", "Awaaz nahi aayi. Ek baar phir boliye."));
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
        ? L("वाह, आवाज़ ऊपर-नीचे चली।", "Lovely, your voice rose and fell.", "Wah, awaaz upar-neeche chali.")
        : L("अच्छा प्रयास। इस बार ज़रा ऊपर-नीचे करके बोलिए।", "Nice try. This time let your voice rise and fall a little.", "Achha prayas. Is baar zara upar-neeche karke boliye."));
      S.sessions.push({ d: dayKey(), loud: null, sample: false, src: "prosody", prosodySemi: m.semi, prosodyDb: m.db });
      S.today.prosody = true; persist(); checkDone(); setTried(true);
      if (moved) { setHappy(true); confetti(); }
    } catch (e) {
      console.warn("voice movement failed", e);
      if (!aliveRef.current) return;
      setRec(false);
      setMsg(isMicDenied(e)
        ? L("माइक नहीं चल रहा। माइक की अनुमति दीजिए, फिर दोबारा दबाइए।", "The mic is not working. Allow the microphone, then tap again.", "Mic nahi chal raha. Mic ki anumati dijiye, phir dobara dabaiye.")
        : L("रिकॉर्डिंग समझ नहीं आई। एक बार फिर बोलिए।", "I could not read that recording. Please try once more.", "Recording samajh nahi aayi. Ek baar phir boliye."));
    } finally { if (aliveRef.current) setBusy(false); runRef.current = false; }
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
      <Skip from="prosody" done={tried} />
    </>
  );
}
