"use client";
import BirdArt from "./BirdArt";
import { useToto, persist, buzz } from "@/lib/store";
import { go, checkDone } from "@/lib/actions";
import { record, measures, saveSession, unlockAudio } from "@/lib/audio";
import { listen, NoKeyError, CapError } from "@/lib/api";
import { clamp, normT, wdist, sleep } from "@/lib/helpers";
import { Ic, MicSvg } from "@/lib/icons";
import { useRef, useState } from "react";

const SENTENCES = [
  { t: "आज मौसम बहुत सुहाना है", l: "hi" }, { t: "मेरा पोता रोज़ मुझे फ़ोन करता है", l: "hi" },
  { t: "सुबह की चाय और पोहा सबसे अच्छा नाश्ता है", l: "hi" }, { t: "The morning sun is warm and bright", l: "en" }, { t: "I spoke with my grandson today", l: "en" },
  { t: "चंदू के चाचा ने चांदी की चम्मच से चटनी चटाई", l: "hi" }, { t: "My family is my greatest joy", l: "en" }, { t: "A slow walk after breakfast feels lovely", l: "en" },
];

export default function ReadAloud({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState("Tap and read");
  const [rec, setRec] = useState(false);
  const [busyCls, setBusyCls] = useState(false);
  const [marks, setMarks] = useState<("ok" | "miss" | null)[]>([]);
  const [res, setRes] = useState<{ stars: number } | null>(null);
  const micRef = useRef<HTMLButtonElement>(null);
  const runRef = useRef(false);
  const stopRef = useRef<{ stop: () => void } | null>(null);
  const pool = SENTENCES.filter((x) => (S.lang === "hi" ? x.l === "hi" : x.l === "en"));
  const s = pool[S.readIdx % pool.length];
  const words = s.t.split(" ");

  const play = async () => {
    if (runRef.current) { stopRef.current?.stop(); return; }
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setBusyCls(false); setRes(null); setMarks([]); setMsg("Reading…");
    try {
      const r = await record({
        onStop: (c) => { stopRef.current = c; },
        onLevel: (lv) => micRef.current?.style.setProperty("--l", (1 + clamp(lv * 9, 0, 0.35)).toFixed(2)),
      });
      stopRef.current = null; setRec(false); setBusyCls(true); setMsg("Listening…");
      if (!r.spoke) { setMsg("Once more, a bit louder"); setBusyCls(false); runRef.current = false; return; }
      const out = await listen(r, s.l === "en" ? "en-IN" : "hi-IN");
      const heard = [...new Set([out.engines.sarvam, out.engines.gemini, out.text].filter(Boolean).flatMap((x: string) => normT(x).split(" ")))];
      const ref = s.t.split(" "); let ok = 0;
      const newMarks: ("ok" | "miss")[] = ref.map((w, i) => {
        const hit = heard.some((h) => wdist(normT(w), h) < 0.34);
        if (hit) ok++;
        return hit ? "ok" : "miss";
      });
      for (let i = 0; i < newMarks.length; i++) {
        const ii = i;
        setTimeout(() => setMarks((m) => { const c = [...m]; c[ii] = newMarks[ii]; return c; }), i * 140);
      }
      const frac = ok / ref.length, stars = frac >= 0.7 ? 3 : frac >= 0.4 ? 2 : 1;
      const m = measures(r, normT(out.text).split(" ").length); saveSession(m, { src: "read" });
      S.today.read = true; S.readIdx++; persist();
      await sleep(ref.length * 140 + 200);
      setRes({ stars });
      setMsg("Tap to read again"); setBusyCls(false);
      if (stars >= 2) { confetti(); buzz(20); }
      checkDone();
    } catch (e) { setRec(false); setBusyCls(false); setMsg(e instanceof CapError ? e.message : e instanceof NoKeyError ? "Voice is resting" : "Something went wrong, tap to retry"); }
    runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Read Aloud</div>
      <div className="sub">Read this sentence out loud, nice and slow.</div>
      <div className="card center">
        <div className="mascot-sm"><BirdArt width={96} /></div>
        <div className="sent" id="sent">
          {words.map((w, i) => (<span key={i} className={marks[i] || ""}>{w} </span>))}
        </div>
        <button className={"mic" + (rec ? " rec" : "") + (busyCls ? " busy" : "")} id="rmic" ref={micRef} style={{ margin: "10px auto 0" }} onClick={play}>
          <span className="lvl"></span><MicSvg />
        </button>
        <div className="miclabel" id="rmsg" style={{ marginTop: 8 }}>{msg}</div>
        <div id="rres">
          {res && (
            <>
              <div className="stars">
                {[1, 2, 3].map((i) => (<b key={i} className={i <= res.stars ? "" : "off"}><Ic n="star" s={40} /></b>))}
              </div>
              <div className="big">{["Good effort!", "Great reading!", "Wonderful!"][res.stars - 1]}</div>
            </>
          )}
        </div>
      </div>
      <div className="center" style={{ marginTop: 12 }}>
        <button className="btn ghost" onClick={() => { S.readIdx++; persist(); setMarks([]); setRes(null); }}>Next sentence →</button>
      </div>
    </>
  );
}
