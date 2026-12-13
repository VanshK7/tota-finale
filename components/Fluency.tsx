"use client";
import { useToto, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go } from "@/lib/actions";
import { record, measures, saveSession, unlockAudio, isMicDenied } from "@/lib/audio";
import { listen, NoKeyError, CapError } from "@/lib/api";
import { clamp, normT } from "@/lib/helpers";
import Skip from "./Skip";
import { MicSvg } from "@/lib/icons";
import { useEffect, useRef, useState } from "react";

const CATS = ["Fruits", "Cities", "Flowers", "Sweets"];

export default function Fluency({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [time, setTime] = useState("20");
  const [rec, setRec] = useState(false);
  const [busyCls, setBusyCls] = useState(false);
  const [bad, setBad] = useState(false);
  const [res, setRes] = useState<{ n: number; toks: string[] } | null>(null);
  const micRef = useRef<HTMLButtonElement>(null);
  const runRef = useRef(false);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);
  // Pinned for this visit: the saved index moves on once a round finishes, and the
  // category on screen must not change under the result.
  const [catIdx] = useState(S.fluIdx);
  const c = CATS[catIdx % CATS.length];

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setBad(false); setTime("20"); setMsg("Keep going…");
    try {
      const r = await record({
        tag: { kind: "fluency", prompt: c },
        vad: false, fixedMs: 20000,
        onLevel: (lv, _t, _v, el) => {
          setTime(String(Math.max(0, 20 - Math.floor(el / 1000))));
          micRef.current?.style.setProperty("--l", (1 + clamp(lv * 9, 0, 0.35)).toFixed(2));
        },
      });
      if (r.why === "cancel") { runRef.current = false; return; }
      setRec(false); setBusyCls(true); setMsg("Counting…");
      const out = await listen(r);
      if (!aliveRef.current) { runRef.current = false; return; }
      const toks = [...new Set(normT(out.text || "").split(" ").filter((w) => w.length > 1))];
      const n = toks.length, m = measures(r, n); saveSession(m, { src: "fluency" });
      r.annotate?.({ heard: out.text || "", note: n + " different words in 20 s" });
      S.today.fluency = true; S.fluIdx++; persist();
      setRes({ n, toks });
      setMsg("Go back for a new category");
      if (n >= 6) { confetti(); buzz(20); }
    } catch (e) { setBad(true); setMsg(e instanceof CapError ? e.message : e instanceof NoKeyError ? "Voice is resting"
      : isMicDenied(e) ? "Please allow the mic"
      : "Something went wrong, tap to retry"); }
    setRec(false); setBusyCls(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Name things</div>
      <div className="sub">{GAME_TEXT.fluency.en}</div>
      <div className={"card center g-fluency" + (rec ? " is-rec" : "") + (res ? " is-done" : "")}>
        <div className="flu-eyebrow">Category</div>
        <div className="flu-cat">{c}</div>
        <div className="flu-timer" role="timer" aria-label="Seconds left">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle className="trk" cx="60" cy="60" r="54" />
            <circle className="prog" cx="60" cy="60" r="54" pathLength={100} style={{ strokeDashoffset: 100 - (rec ? clamp(Number(time) / 20, 0, 1) * 100 : 100) }} />
          </svg>
          <div className="t" id="ftime">{time}</div>
        </div>
        <button className={"mic" + (rec ? " rec" : "") + (busyCls ? " busy" : "")} id="fmic" ref={micRef} onClick={play} aria-label="Start naming">
          <span className="lvl"></span><MicSvg />
        </button>
        <div className={"miclabel" + (bad ? " bad" : "")} id="fmsg" role="status" aria-live="polite">{msg ?? "Tap to start"}</div>
        <div id="fres">
          {res && (
            <>
              <div className="flu-count"><b>{res.n}</b> {res.n === 1 ? "word" : "words"}</div>
              {res.toks.length > 0 && <ul className="flu-words">{res.toks.slice(0, 12).map((w) => <li key={w}>{w}</li>)}</ul>}
            </>
          )}
        </div>
      </div>
      <Skip from="fluency" done={!!res} />
    </>
  );
}
