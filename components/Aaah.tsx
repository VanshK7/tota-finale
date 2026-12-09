"use client";
import { useToto, dayKey, persist, buzz } from "@/lib/store";
import { go, checkDone } from "@/lib/actions";
import { record, measures, unlockAudio } from "@/lib/audio";
import { clamp } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import { useRef, useState } from "react";

/* Wake Toto (inspired by the Dec 7 team call, judged against the old balloon).
   Toto is asleep. One long, loud "aaah" is the alarm: he stirs, wakes, and
   flies higher for every second it is held. 10 seconds is the daily goal.
   Same honest core as before (held seconds, personal best), more delight.
   A game, never a measure. Encouraging only, no failure states. */
const TARGET = 10;

export default function Aaah({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<React.ReactNode>(`Tap, then one long "aaaah"`);
  const [time, setTime] = useState(0);
  const [rec, setRec] = useState(false);
  const [res, setRes] = useState<string | null>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const runRef = useRef(false);
  const stopRef = useRef<{ stop: () => void } | null>(null);

  const play = async () => {
    if (runRef.current) { stopRef.current?.stop(); return; }
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setMsg("Aaaaah… keep it going");
    let ticks = 0;
    try {
      const r = await record({
        noSpeechMs: 8000, maxMs: 30000,
        onStop: (c) => { stopRef.current = c; },
        onLevel: (_l, _t, v) => {
          if (v) ticks++;
          const sec = ticks * 0.05;
          setTime(sec);
          if (birdRef.current) {
            const h = clamp(sec / TARGET, 0, 1) * 68;
            birdRef.current.style.bottom = (10 + h) + "%";
            birdRef.current.style.transform = `rotate(${v ? -5 : 0}deg)`;
          }
        },
      });
      stopRef.current = null; setRec(false);
      const sec = Math.round(ticks * 5) / 100;
      const m = measures(r, 0);
      if (sec < 1) { setTime(0); if (birdRef.current) { birdRef.current.style.bottom = "10%"; birdRef.current.style.transform = "rotate(0deg)"; } setMsg("Toto is still sleepy. Once more, a little louder?"); }
      else {
        const best = sec > S.aaahBest; if (best) S.aaahBest = sec;
        if (sec >= 3) S.today.aaah = true;
        S.sessions.push({ d: dayKey(), aaah: sec, loud: m ? m.loud : null, sample: false });
        persist(); checkDone();
        setRes(sec.toFixed(1) + "s");
        setMsg(best ? <b style={{ fontSize: 22 }}>New best! Toto flew {sec.toFixed(1)} seconds</b>
          : sec >= TARGET ? <b style={{ fontSize: 22 }}>Wide awake! {sec.toFixed(1)} seconds</b>
          : <b style={{ fontSize: 22 }}>Toto flew {sec.toFixed(1)} seconds</b>);
        if (best || sec >= 8) { confetti(); buzz(20); }
      }
    } catch { setRec(false); setMsg("Please allow the mic"); }
    runRef.current = false;
  };

  const pose = res ? "flying" : time < 0.8 ? "sleeping" : time < 2.5 ? "waking" : "flying";

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Wake Toto</div>
      <div className="sub">Toto is asleep. One long, loud "aaah" is the alarm.</div>
      <div className="wakestage" style={{ position: "relative", height: 320, margin: "0 auto", maxWidth: 420, background: "linear-gradient(180deg,#EAF4FF 0%,#F7FBFF 70%,#FFF6E8 100%)", borderRadius: 28, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 16, right: 16, top: "18%", borderTop: "2px dashed #B9D9F5" }} />
        <div style={{ position: "absolute", right: 20, top: "14%", fontSize: 12, fontWeight: 700, color: "#7FB3E8" }}>{TARGET}s · the daily goal</div>
        <div ref={birdRef} style={{ position: "absolute", left: "50%", marginLeft: -70, bottom: "10%", transition: "bottom .15s linear, transform .3s", width: 140 }}>
          <BirdArt pose={pose as "sleeping" | "waking" | "flying"} width={140} />
        </div>
        <div style={{ position: "absolute", bottom: 12, left: 0, right: 0, textAlign: "center", fontSize: 26, fontWeight: 800, color: "#1D1D1F" }}>{res ? res : time.toFixed(1) + "s"}</div>
      </div>
      <div className="center">
        <button className={"mic" + (rec ? " rec" : "")} id="amic" style={{ margin: "14px auto 0" }} onClick={play} aria-label="Start wake Toto">
          <span className="lvl"></span><MicSvg />
        </button>
        <div className="miclabel" id="amsg" style={{ marginTop: 10 }}>{msg}</div>
        <div className="fine">Your best: {S.aaahBest.toFixed(1)} seconds</div>
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 8 }}>The classic voice exercise: hold one long aaah for about 10 seconds.</div>
    </>
  );
}
