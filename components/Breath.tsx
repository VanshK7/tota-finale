"use client";
import { useToto, persist, buzz, dayKey } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go } from "@/lib/actions";
import { record, unlockAudio, meterLevel, cancelRecording } from "@/lib/audio";
import { L } from "@/lib/helpers";
import BirdArt, { react } from "./BirdArt";
import Skip from "./Skip";
import { useEffect, useRef, useState } from "react";

/* Calm Breathing: 4 in, 2 hold, 6 out. Steady breath is the base of a steady voice.
   The mic listens for the exhale, calibrated to the room's ambient level, and the
   meter follows the breath live. If the mic is blocked or missing, the guided
   circle still runs - tap "Begin without mic". */
type Label = "idle" | "calibrate" | "in" | "hold" | "out" | "done" | "doneQuiet";
const STEPS = [
  { k: "in", s: 4, scale: 1.35 },
  { k: "hold", s: 2, scale: 1.35 },
  { k: "out", s: 6, scale: 1 },
] as const;
const stepLabel = (k: Label) =>
  k === "in" ? L("साँस लीजिए", "Breathe in", "Saans lijiye")
  : k === "hold" ? L("रोकिए", "Hold", "Rokiye")
  : k === "out" ? L("साँस छोड़िए", "Breathe out", "Saans chhodiye")
  : k === "calibrate" ? L("कमरा सुन रहे हैं", "Listening to your room", "Kamra sun rahe hain")
  : k === "done" ? L("शाबाश। पाँच शांत साँसें पूरी हुईं।", "Well done. Five calm breaths.", "Shabaash. Paanch shaant saansein poori hui.")
  : k === "doneQuiet" ? L("शाबाश। पाँच शांत साँसें। तोतो को आवाज़ कम सुनाई दी - अगली बार धीरे और लगातार फूँकिए।", "Well done. Five calm breaths.", "Shabaash. Paanch shaant saansein. Toto ko awaaz kam sunai di - agli baar dheere aur lagaatar phoonkiye.")
  : L("शुरू करने के लिए टैप कीजिए", "Tap to begin", "Shuru karne ke liye tap kijiye");
const CYCLES = 5;
const TOTAL_S = CYCLES * (4 + 2 + 6);
const HEAR_P = 0.2;

export default function Breath({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [running, setRunning] = useState(false);
  const [label, setLabel] = useState<Label>("idle");
  const [count, setCount] = useState("");
  const [scale, setScale] = useState(1);
  const [cycles, setCycles] = useState(0);
  const [heard, setHeard] = useState<boolean[]>([]);
  const [pct, setPct] = useState(0);
  const [micState, setMicState] = useState<"off" | "listening" | "blocked">("off");
  const [done, setDone] = useState(false);
  const stopRef = useRef(false);
  const ambRef = useRef<number | null>(null);
  const hearRef = useRef(0);
  const stepRef = useRef<Label>("idle");
  const micOkRef = useRef(false);
  const stopRecRef = useRef<(() => void) | null>(null);
  const longestRef = useRef(0);
  const finishRecRef = useRef<(() => void) | null>(null);
  const runRef = useRef(false);
  const readyRef = useRef(false);

  const stopRecording = () => { const f = stopRecRef.current as (() => void) | null; if (f) f(); stopRecRef.current = null; cancelRecording(); };
  useEffect(() => () => { stopRef.current = true; stopRecording(); }, []);

  const run = async (withMic: boolean) => {
    if (runRef.current) return;
    runRef.current = true; readyRef.current = false;
    stopRef.current = false; setRunning(true); setDone(false); setCycles(0); setHeard([]); setPct(0); buzz();
    unlockAudio();
    ambRef.current = null; hearRef.current = 0; stepRef.current = "idle"; stopRecRef.current = null; micOkRef.current = false; longestRef.current = 0;
    if (withMic) {
      setMicState("listening"); micOkRef.current = true;
      record({
        raw: true, vad: false, fixedMs: (TOTAL_S + 3) * 1000, tag: { kind: "breath" },
        onStop: (c) => { stopRecRef.current = () => c.cancel(); finishRecRef.current = () => c.stop(); },
        onLevel: (lv, _t, _v, el) => {
          readyRef.current = true;
          if (el < 1000) { // calibration second
            ambRef.current = ambRef.current == null ? lv : Math.min(ambRef.current, lv);
            return;
          }
          const p = meterLevel(lv, ambRef.current);
          setPct(Math.round(p * 100));
          if (stepRef.current === "out" && p >= HEAR_P) hearRef.current += 0.05;
        },
      }).then((r) => r.annotate?.({ note: "Longest out-breath heard " + longestRef.current.toFixed(1) + " s" }))
        .catch((e) => { console.warn("breathing mic failed", e); micOkRef.current = false; setMicState("blocked"); setPct(0); });
    } else setMicState("off");

    if (withMic) {
      /* The permission prompt can take as long as the person likes. The room is only
         listened to, and the circle only starts, once the microphone is really open. */
      setLabel("calibrate");
      for (let i = 0; i < 600 && !stopRef.current && micOkRef.current && !readyRef.current; i++) await new Promise((r) => setTimeout(r, 100));
      for (let i = 0; i < 10 && !stopRef.current; i++) await new Promise((r) => setTimeout(r, 100));
    }

    let heardCount = 0;
    for (let c = 0; c < CYCLES && !stopRef.current; c++) {
      hearRef.current = 0;
      for (const st of STEPS) {
        if (stopRef.current) break;
        stepRef.current = st.k;
        setLabel(st.k); setScale(st.scale);
        for (let t = st.s; t >= 1 && !stopRef.current; t--) {
          setCount(String(t));
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
      longestRef.current = Math.max(longestRef.current, hearRef.current);
      const wasHeard = hearRef.current >= 0.5;
      if (wasHeard) { heardCount++; react("hop"); buzz(12); }
      setHeard((h) => [...h, wasHeard]);
      setCycles((x) => x + 1);
    }
    stepRef.current = "idle";
    /* A round that ran to the end stops the recording as finished, so it reaches the therapist; Stop and Back cancel it. */
    if (!stopRef.current) finishRecRef.current?.();
    finishRecRef.current = null;
    stopRecording();
    setCount(""); setScale(1); setPct(0);
    if (!stopRef.current) {
      S.today.breath = true;
      if (micOkRef.current) S.sessions.push({ d: dayKey(), loud: null, sample: false, src: "breath", breathHeard: heardCount, breathLongest: Math.round(longestRef.current * 10) / 10 });
      persist();
      setDone(true);
      setLabel(micOkRef.current && heardCount === 0 ? "doneQuiet" : "done");
      confetti(); buzz(20);
    } else setLabel("idle");
    setRunning(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => { stopRef.current = true; stopRecording(); go("play"); }}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("शांत साँस", "Calm breathing", "Shaant saans")}</div>
      <div className="sub">{L(GAME_TEXT.breath.hi, GAME_TEXT.breath.en, GAME_TEXT.breath.hinglish)}</div>
      <div className="card center">
        <div className="breathstage">
          <div className="breathcircle" style={{ transform: `scale(${scale})`, transition: `transform ${label === "hold" ? 0.3 : label === "in" ? 4 : 6}s ease-in-out` }}>
            <BirdArt pose={done ? "proud" : "sleeping"} state={done ? "happy" : "sleeping"} width={120} />
          </div>
        </div>
        <div className="breathlabel" id="blabel">{stepLabel(label)}{count ? ` · ${count}` : ""}</div>
        {micState === "listening" && (
          <>
            <div className="loudmeter" style={{ marginTop: 10 }} aria-hidden="true">
              <div className="loudmeter-fill" style={{ width: pct + "%", background: pct >= HEAR_P * 100 ? "#34C759" : "#0A84FF" }} />
              <i className="loudmeter-zone" style={{ left: HEAR_P * 100 + "%" }} />
            </div>
            <div className="fine">{L("आपकी साँस, लाइव - हरे निशान के आगे सुनाई मानी जाएगी", "your breath, live - past the green mark counts as heard", "Aapki saans, live - hare nishan ke aage sunai maani jayegi")}</div>
          </>
        )}
        {micState === "blocked" && (
          <div className="fine" style={{ marginTop: 8, color: "#B3261E" }}>{L("माइक बंद है - गोले के साथ चलिए; तोतो सुन नहीं रहे।", "Mic is blocked or unavailable - follow the circle; Toto is not listening.", "Mic band hai - gole ke saath chaliye; Toto sun nahi rahe.")}</div>
        )}
        <div className="dots7" style={{ justifyContent: "center", marginTop: 10 }}>
          {Array.from({ length: CYCLES }).map((_, i) => (
            <span key={i} className={"d7" + (i < cycles ? " on" : "") + (heard[i] ? " heard" : "")} />
          ))}
        </div>
        {!running && !done && (
          <>
            <button className="btn green big" style={{ marginTop: 14, minWidth: 200 }} onClick={() => run(true)}>{L("शुरू कीजिए", "Begin", "Shuru kijiye")}</button>
            <button className="typebtn" style={{ marginTop: 8 }} onClick={() => run(false)}>{L("माइक नहीं? बिना माइक शुरू कीजिए", "No mic? Begin without it", "Mic nahi? Bina mic shuru kijiye")}</button>
          </>
        )}
        {running && <button className="typebtn" style={{ marginTop: 14 }} onClick={() => { stopRef.current = true; stopRecording(); }}>{L("रोकिए", "Stop", "Rokiye")}</button>}
        {done && <button className="btn green big" style={{ marginTop: 14, minWidth: 200 }} onClick={() => go("play")}>{L("हो गया", "Done", "Ho gaya")}</button>}
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>{L("स्थिर साँस से आवाज़ स्थिर रहती है।", "Steady breath supports a steady speaking voice.", "Sthir saans se awaaz sthir rehti hai.")}</div>
      <Skip from="breath" done={done} />
    </>
  );
}
