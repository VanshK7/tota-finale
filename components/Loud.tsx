"use client";
import { useToto, persist, buzz } from "@/lib/store";
import { go } from "@/lib/actions";
import { record, measures, saveSession, unlockAudio } from "@/lib/audio";
import { clamp } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import { useRef, useState } from "react";

/* Strong Voice: loudness practice inspired by LSVT LOUD.
   Auto-calibrates to the room: a quiet first second sets the ambient level,
   and the strong zone floats a fixed margin above it, so any real mic works.
   The meter shows the live level and the label says exactly what is happening. */
const ZONE = 50;

export default function Loud({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState("Tap, then speak up");
  const [pct, setPct] = useState(0);
  const [time, setTime] = useState("15");
  const [rec, setRec] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [res, setRes] = useState<{ secs: number; best: boolean } | null>(null);
  const runRef = useRef(false);
  const strongRef = useRef(0);
  const lastRef = useRef(0);
  const ambRef = useRef<number | null>(null);

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setBlocked(false);
    setMsg("Listening to your room… stay quiet for a second");
    strongRef.current = 0; lastRef.current = 0; ambRef.current = null;
    try {
      const r = await record({
        vad: false, fixedMs: 16000,
        onLevel: (lv, _thr, _v, el) => {
          if (el < 1000) { // calibration second: measure the room, not the player
            ambRef.current = ambRef.current == null ? lv : Math.min(ambRef.current, lv);
            if (el > 800) setMsg("Speak up, loud and clear!");
            return;
          }
          const amb = ambRef.current ?? 0.005;
          const span = Math.max(amb * 2.7, 0.02);
          const p = clamp((lv - amb * 1.3) / span, 0, 1);
          setPct(Math.round(p * 100));
          setTime(String(Math.max(0, 15 - Math.floor((el - 1000) / 1000))));
          document.documentElement.style.setProperty("--l", p.toFixed(3));
          if (p >= ZONE / 100) {
            const last = lastRef.current;
            if (last) strongRef.current += Math.min(el - last, 300);
            setMsg("Strong! Toto is awake");
          } else if (p < 0.15) setMsg("Too quiet - speak up so Toto can hear you");
          else setMsg("Almost there - a little louder");
          lastRef.current = el;
        },
      });
      const secs = Math.round((strongRef.current / 1000) * 10) / 10;
      const best = secs > (S.loudBest || 0);
      if (best) { S.loudBest = secs; }
      S.today.loud = true; persist();
      saveSession(measures(r, 0), { src: "loud" });
      setRes({ secs, best });
      setMsg(secs >= 8 ? "That filled the room!" : secs >= 4 ? "Good and strong." : "Good start. A little louder next time.");
      if (secs >= 8) { confetti(); buzz(20); }
    } catch { setBlocked(true); setMsg("Mic is blocked or unavailable - allow the microphone, then tap again"); }
    document.documentElement.style.setProperty("--l", "0");
    setPct(0); setRec(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Strong Voice</div>
      <div className="sub">Speak up, loud and clear. Your voice wakes Toto up.</div>
      <div className="card center">
        <div className="loudstage">
          <svg className="loudarc" viewBox="0 0 220 220" aria-hidden="true">
            <circle cx="110" cy="110" r="100" fill="none" stroke="var(--line)" strokeWidth="10" />
            <circle cx="110" cy="110" r="100" fill="none" stroke={pct >= ZONE ? "#34C759" : "#0A84FF"} strokeWidth="10"
              strokeLinecap="round" strokeDasharray={`${(pct / 100) * 628} 628`} transform="rotate(-90 110 110)" style={{ transition: "stroke-dasharray .12s linear, stroke .2s" }} />
            <circle cx={110 + 100 * Math.cos((Math.PI * 2 * ZONE) / 100 - Math.PI / 2)} cy={110 + 100 * Math.sin((Math.PI * 2 * ZONE) / 100 - Math.PI / 2)} r="5" fill="#34C759" />
          </svg>
          <div className={"loudbird" + (pct >= ZONE ? " strong" : "")}><BirdArt pose="proud" width={150} /></div>
        </div>
        <div className="loudmeter" aria-hidden="true">
          <div className="loudmeter-fill" style={{ width: pct + "%", background: pct >= ZONE ? "#34C759" : "#0A84FF" }} />
          <i className="loudmeter-zone" style={{ left: ZONE + "%" }} />
        </div>
        <div className="fine">{rec ? (pct >= ZONE ? "in the strong zone" : "your voice, live - the green mark is the goal") : "the green mark is the strong zone"}</div>
        <div className="loudtime" id="ltime">{res ? `${res.secs}s strong` : rec ? time : "15s"}</div>
        <div className="miclabel" id="lmsg">{msg}{res?.best ? " New best!" : ""}</div>
        {S.loudBest ? <div className="loudbest">Best: {S.loudBest}s</div> : null}
        <button className={"mic" + (rec ? " rec" : "")} id="lmic" style={{ margin: "10px auto 0" }} onClick={play} aria-label="Start strong voice">
          <span className="lvl"></span><MicSvg />
        </button>
        {blocked && <div className="fine" style={{ marginTop: 6 }}>No sound came through. Check the browser's mic permission for this site.</div>}
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>Voice practice inspired by LSVT LOUD.</div>
    </>
  );
}
