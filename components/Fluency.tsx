"use client";
import { useToto, persist, buzz } from "@/lib/store";
import { go } from "@/lib/actions";
import { record, measures, saveSession, unlockAudio } from "@/lib/audio";
import { listen, NoKeyError, CapError } from "@/lib/api";
import { clamp, normT } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import { useRef, useState } from "react";

const CATS = [{ h: "फलों के नाम", e: "fruits" }, { h: "शहरों के नाम", e: "cities" }, { h: "फूलों के नाम", e: "flowers" }, { h: "मिठाइयों के नाम", e: "sweets" }];

export default function Fluency({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState("Tap to start");
  const [time, setTime] = useState("20");
  const [rec, setRec] = useState(false);
  const [busyCls, setBusyCls] = useState(false);
  const [res, setRes] = useState<{ n: number; toks: string[] } | null>(null);
  const micRef = useRef<HTMLButtonElement>(null);
  const runRef = useRef(false);
  const c = CATS[S.fluIdx % CATS.length];

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setMsg("Keep going…");
    try {
      const r = await record({
        vad: false, fixedMs: 20000,
        onLevel: (lv, _t, _v, el) => {
          setTime(String(Math.max(0, 20 - Math.floor(el / 1000))));
          micRef.current?.style.setProperty("--l", (1 + clamp(lv * 9, 0, 0.35)).toFixed(2));
        },
      });
      setRec(false); setBusyCls(true); setMsg("Counting…");
      const out = await listen(r);
      const toks = [...new Set(normT(out.text || "").split(" ").filter((w) => w.length > 1))];
      const n = toks.length, m = measures(r, n); saveSession(m, { src: "fluency" });
      S.today.fluency = true; S.fluIdx++; persist();
      setRes({ n, toks });
      setMsg("Go back for a new category");
      if (n >= 6) { confetti(); buzz(20); }
    } catch (e) { setMsg(e instanceof CapError ? e.message : e instanceof NoKeyError ? "Voice is resting" : "Please allow the mic"); }
    setRec(false); setBusyCls(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Name Things</div>
      <div className="sub">Say as many as come to mind in 20 seconds.</div>
      <div className="card center">
        <div className="big" style={{ fontSize: 34, margin: "8px 0" }}>{S.lang === "hi" ? c.h : c.e[0].toUpperCase() + c.e.slice(1)}</div>
        <div className="orbwrap" style={{ height: 150 }}>
          <div className="t" id="ftime" style={{ position: "static", fontSize: 64 }}>{time}</div>
        </div>
        <button className={"mic" + (rec ? " rec" : "") + (busyCls ? " busy" : "")} id="fmic" ref={micRef} style={{ margin: "0 auto" }} onClick={play}>
          <span className="lvl"></span><MicSvg />
        </button>
        <div className="miclabel" id="fmsg" style={{ marginTop: 8 }}>{msg}</div>
        <div id="fres">
          {res && (
            <>
              <div className="big" style={{ fontSize: 40 }}>{res.n} words</div>
              <p className="center" style={{ color: "var(--ink2)", fontSize: 17 }}>{res.toks.slice(0, 12).join(" · ")}</p>
            </>
          )}
        </div>
      </div>
    </>
  );
}
