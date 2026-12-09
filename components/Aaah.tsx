"use client";
import { useTota, dayKey, persist, buzz } from "@/lib/store";
import { go, checkDone } from "@/lib/actions";
import { record, measures, unlockAudio } from "@/lib/audio";
import { clamp } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import { useRef, useState } from "react";

export default function Aaah({ confetti }: { confetti: () => void }) {
  const { S } = useTota();
  const [msg, setMsg] = useState<React.ReactNode>(`Tap and say "aaaah"`);
  const [time, setTime] = useState("0.0s");
  const [rec, setRec] = useState(false);
  const [yay, setYay] = useState(false);
  const orbRef = useRef<HTMLDivElement>(null);
  const runRef = useRef(false);
  const stopRef = useRef<{ stop: () => void } | null>(null);

  const play = async () => {
    if (runRef.current) { stopRef.current?.stop(); return; }
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setMsg("Say it now… aaaaah");
    let voicedTicks = 0;
    try {
      const r = await record({
        noSpeechMs: 8000, maxMs: 30000,
        onStop: (c) => { stopRef.current = c; },
        onLevel: (_r, _thr, v) => {
          if (v) voicedTicks++;
          orbRef.current?.style.setProperty("--s", (1 + clamp(voicedTicks * 0.05, 0, 3) * 0.55 + (v ? 0.12 : 0)).toFixed(2));
          setTime((voicedTicks * 0.05).toFixed(1) + "s");
        },
      });
      stopRef.current = null; setRec(false);
      const sec = Math.round(voicedTicks * 5) / 100;
      const m = measures(r, 0);
      if (sec < 1) setMsg("Try again, a little louder");
      else {
        const best = sec > S.aaahBest; if (best) S.aaahBest = sec;
        if (sec >= 3) S.today.aaah = true;
        S.sessions.push({ d: dayKey(), aaah: sec, loud: m ? m.loud : null, sample: false });
        persist();
        setMsg(best ? <b style={{ fontSize: 24 }}>New best · {sec.toFixed(1)} seconds</b> : <b style={{ fontSize: 24 }}>{sec.toFixed(1)} seconds</b>);
        if (best || sec >= 6) { confetti(); buzz(20); setYay(true); }
        checkDone();
      }
    } catch { setRec(false); setMsg("Please allow the mic"); }
    runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Balloon Aaah</div>
      <div className="sub">Say one long, loud "aaah".</div>
      <div className="orbwrap"><div className="orb" id="orb" ref={orbRef}></div><div className="t" id="atime">{time}</div></div>
      <div className="center">
        <button className={"mic" + (rec ? " rec" : "") + (yay ? " yay" : "")} id="amic" style={{ margin: "0 auto" }} onClick={play}>
          <span className="lvl"></span><MicSvg />
        </button>
        <div className="miclabel" id="amsg" style={{ marginTop: 10 }}>{msg}</div>
        <div className="fine">Your best: {S.aaahBest.toFixed(1)} seconds</div>
      </div>
    </>
  );
}
