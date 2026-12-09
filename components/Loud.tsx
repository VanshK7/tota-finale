"use client";
import { useTota, persist, buzz } from "@/lib/store";
import { go } from "@/lib/actions";
import { record, measures, saveSession, unlockAudio } from "@/lib/audio";
import { clamp } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import { useRef, useState } from "react";

/* Strong Voice: loudness practice inspired by LSVT LOUD.
   The parrot is a living mirror of your voice: the louder you speak,
   the more alive Tota gets. 15 seconds, keep your voice in the strong zone. */
export default function Loud({ confetti }: { confetti: () => void }) {
  const { S } = useTota();
  const [msg, setMsg] = useState("Tap, then speak up");
  const [pct, setPct] = useState(0);
  const [time, setTime] = useState("15");
  const [rec, setRec] = useState(false);
  const [res, setRes] = useState<{ secs: number; best: boolean } | null>(null);
  const runRef = useRef(false);
  const strongRef = useRef(0);
  const lastRef = useRef(0);

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setMsg("Loud and clear!");
    strongRef.current = 0; lastRef.current = 0;
    try {
      const r = await record({
        vad: false, fixedMs: 15000,
        onLevel: (lv, thr, _v, el) => {
          const p = clamp(lv / Math.max(thr * 3.2, 1e-6), 0, 1);
          setPct(Math.round(p * 100));
          setTime(String(Math.max(0, 15 - Math.floor(el / 1000))));
          // the bird mirrors your voice
          document.documentElement.style.setProperty("--l", p.toFixed(3));
          if (p >= 0.55) {
            const last = lastRef.current;
            if (last) strongRef.current += Math.min(el - last, 300);
          }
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
    } catch { setMsg("Please allow the mic"); }
    document.documentElement.style.setProperty("--l", "0");
    setPct(0); setRec(false); runRef.current = false;
  };

  const zone = 55;
  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Strong Voice</div>
      <div className="sub">Speak up, loud and clear. Your voice wakes Tota up.</div>
      <div className="card center">
        <div className="loudstage">
          <svg className="loudarc" viewBox="0 0 220 220" aria-hidden="true">
            <circle cx="110" cy="110" r="100" fill="none" stroke="var(--line)" strokeWidth="10" />
            <circle cx="110" cy="110" r="100" fill="none" stroke={pct >= zone ? "#34C759" : "#0A84FF"} strokeWidth="10"
              strokeLinecap="round" strokeDasharray={`${(pct / 100) * 628} 628`} transform="rotate(-90 110 110)" style={{ transition: "stroke-dasharray .12s linear, stroke .2s" }} />
            <line x1="210" y1="110" x2="210" y2="110" stroke="none" />
            <circle cx={110 + 100 * Math.cos((Math.PI * 2 * zone) / 100 - Math.PI / 2)} cy={110 + 100 * Math.sin((Math.PI * 2 * zone) / 100 - Math.PI / 2)} r="5" fill="#34C759" />
          </svg>
          <div className={"loudbird" + (pct >= zone ? " strong" : "")}><BirdArt pose="proud" width={150} /></div>
        </div>
        <div className="loudtime" id="ltime">{res ? `${res.secs}s strong` : rec ? time : "15s"}</div>
        <div className="miclabel" id="lmsg">{msg}{res?.best ? " New best!" : ""}</div>
        {S.loudBest ? <div className="loudbest">Best: {S.loudBest}s</div> : null}
        <button className={"mic" + (rec ? " rec" : "")} id="lmic" style={{ margin: "10px auto 0" }} onClick={play} aria-label="Start strong voice">
          <span className="lvl"></span><MicSvg />
        </button>
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>Voice practice inspired by LSVT LOUD.</div>
    </>
  );
}
