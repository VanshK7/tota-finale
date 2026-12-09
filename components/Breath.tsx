"use client";
import { useTota, persist, buzz } from "@/lib/store";
import { go } from "@/lib/actions";
import BirdArt from "./BirdArt";
import { useEffect, useRef, useState } from "react";

/* Calm Breathing: 4 in, 2 hold, 6 out. Steady breath is the base of a steady voice.
   Five guided cycles with the bird resting on the breath circle. */
const STEPS = [
  { k: "Breathe in", s: 4, scale: 1.35 },
  { k: "Hold", s: 2, scale: 1.35 },
  { k: "Breathe out", s: 6, scale: 1 },
] as const;

export default function Breath({ confetti }: { confetti: () => void }) {
  const { S } = useTota();
  const [running, setRunning] = useState(false);
  const [label, setLabel] = useState("Tap to begin");
  const [count, setCount] = useState("");
  const [scale, setScale] = useState(1);
  const [cycles, setCycles] = useState(0);
  const [done, setDone] = useState(false);
  const stopRef = useRef(false);

  useEffect(() => () => { stopRef.current = true; }, []);

  const run = async () => {
    if (running) return;
    stopRef.current = false; setRunning(true); setDone(false); setCycles(0); buzz();
    for (let c = 0; c < 5 && !stopRef.current; c++) {
      for (const st of STEPS) {
        if (stopRef.current) break;
        setLabel(st.k); setScale(st.scale);
        for (let t = st.s; t >= 1 && !stopRef.current; t--) {
          setCount(String(t));
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
      setCycles((x) => x + 1);
    }
    if (!stopRef.current) {
      S.today.breath = true; persist();
      setDone(true); setLabel("Well done. Five calm breaths."); setCount(""); setScale(1);
      confetti(); buzz(20);
    }
    setRunning(false);
  };

  return (
    <>
      <button className="back" onClick={() => { stopRef.current = true; go("play"); }}>← Back</button>
      <div className="sec">Calm Breathing</div>
      <div className="sub">Slow breath, steady voice. Follow the circle.</div>
      <div className="card center">
        <div className="breathstage">
          <div className="breathcircle" style={{ transform: `scale(${scale})`, transition: `transform ${label === "Hold" ? 0.3 : label === "Breathe in" ? 4 : 6}s ease-in-out` }}>
            <BirdArt pose={done ? "proud" : "sleeping"} state={done ? "happy" : "sleeping"} width={120} />
          </div>
        </div>
        <div className="breathlabel" id="blabel">{label}{count ? ` · ${count}` : ""}</div>
        <div className="dots7" style={{ justifyContent: "center", marginTop: 10 }}>
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className={"d7" + (i < cycles ? " on" : "")} />)}
        </div>
        {!running && !done && <button className="btn green big" style={{ marginTop: 14, minWidth: 200 }} onClick={run}>Begin</button>}
        {running && <button className="typebtn" style={{ marginTop: 14 }} onClick={() => { stopRef.current = true; }}>Stop</button>}
        {done && <button className="btn green big" style={{ marginTop: 14, minWidth: 200 }} onClick={() => go("play")}>Done</button>}
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>Steady breath supports a steady speaking voice.</div>
    </>
  );
}
