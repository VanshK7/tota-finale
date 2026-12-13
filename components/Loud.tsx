"use client";
import { useToto, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go } from "@/lib/actions";
import { record, measures, saveSession, unlockAudio, meterLevel } from "@/lib/audio";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import Skip from "./Skip";
import { useRef, useState } from "react";

/* Strong Voice: loudness practice inspired by LSVT LOUD.
   Auto-calibrates to the room: a quiet first second sets the ambient level,
   and the strong zone floats a fixed margin above it, so any real mic works.
   The meter shows the live level and the label says exactly what is happening. */
const ZONE = 50;

export default function Loud({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [pct, setPct] = useState(0);
  const [time, setTime] = useState("15");
  const [rec, setRec] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [res, setRes] = useState<{ secs: number } | null>(null);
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
        raw: true, tag: { kind: "loud" },
        vad: false, fixedMs: 16000,
        onLevel: (lv, _thr, _v, el) => {
          if (el < 1000) { // calibration second: measure the room, not the player
            ambRef.current = ambRef.current == null ? lv : Math.min(ambRef.current, lv);
            if (el > 800) setMsg("Speak up, loud and clear!");
            return;
          }
          const p = meterLevel(lv, ambRef.current);
          setPct(Math.round(p * 100));
          setTime(String(Math.max(0, 15 - Math.floor((el - 1000) / 1000))));
          document.documentElement.style.setProperty("--l", p.toFixed(3));
          if (p >= ZONE / 100) {
            const last = lastRef.current;
            if (last) strongRef.current += Math.min(el - last, 300);
            setMsg("Lovely! Toto hears you");
          } else if (p < 0.15) setMsg("Toto is listening… a little more voice?");
          else setMsg("Lovely, let it grow");
          lastRef.current = el;
        },
      });
      if (r.why === "cancel") { document.documentElement.style.setProperty("--l", "0"); setPct(0); setRec(false); runRef.current = false; return; }
      const secs = Math.round((strongRef.current / 1000) * 10) / 10;
      if (secs > (S.loudBest || 0)) S.loudBest = secs;
      r.annotate?.({ note: "Strong voice for " + secs.toFixed(1) + " s of 15" });
      S.today.loud = true; persist();
      saveSession(measures(r, 0), { src: "loud" });
      setRes({ secs });
      setMsg(secs >= 8 ? "That filled the room!" : secs >= 4 ? "Good and strong." : "Lovely effort.");
      if (secs >= 8) { confetti(); buzz(20); }
    } catch { setBlocked(true); setMsg("Mic is blocked or unavailable - allow the microphone, then tap again"); }
    document.documentElement.style.setProperty("--l", "0");
    setPct(0); setRec(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Strong voice</div>
      <div className="sub">{GAME_TEXT.loud.en}</div>
      <div className="card center">
        <div className="loudstage">
          <svg className="loudarc" viewBox="0 0 220 220" aria-hidden="true">
            <circle cx="110" cy="110" r="100" fill="none" stroke="var(--line)" strokeWidth="10" />
            <circle cx="110" cy="110" r="100" fill="none" stroke="#0A84FF" strokeWidth="10"
              strokeLinecap="round" strokeDasharray={`${(pct / 100) * 628} 628`} transform="rotate(-90 110 110)" style={{ transition: "stroke-dasharray .12s linear, stroke .2s" }} />
          </svg>
          <div className={"loudbird" + (pct >= ZONE ? " strong" : "")}><BirdArt pose="proud" width={150} /></div>
        </div>
        <div className="loudmeter" aria-hidden="true">
          <div className="loudmeter-fill" style={{ width: pct + "%" }} />
        </div>
        <div className="fine">{rec ? "your voice, live" : "the louder you go, the more it fills"}</div>
        <div className="loudtime" id="ltime">{res ? `${res.secs}s strong` : rec ? time : "15s"}</div>
        <div className="miclabel" id="lmsg">{msg ?? "Tap, then speak up"}</div>
        <button className={"mic" + (rec ? " rec" : "")} id="lmic" style={{ margin: "10px auto 0" }} onClick={play} aria-label="Start strong voice">
          <span className="lvl"></span><MicSvg />
        </button>
        {blocked && <div className="fine" style={{ marginTop: 6 }}>No sound came through. Check the browser&#39;s mic permission for this site.</div>}
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>Voice practice inspired by LSVT LOUD.</div>
      <Skip from="loud" done={!!res} />
    </>
  );
}
