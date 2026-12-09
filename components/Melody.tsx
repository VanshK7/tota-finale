"use client";
import { useTota, persist, buzz, getStore, save, dayKey } from "@/lib/store";
import { go } from "@/lib/actions";
import { getMic, unlockAudio } from "@/lib/audio";
import { clamp } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import { useRef, useState } from "react";

/* Melody Voice: gentle pitch glides, inspired by SPEAK OUT!.
   Say "ooo" and slide your voice from low to high, like a little siren.
   Tota rides the ladder with your voice. 3 glides, semitone range is the score. */

function pitchOf(buf: Float32Array, sr: number): number | null {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.015) return null;
  const r = (d: number) => { let s = 0; for (let i = 0; i < buf.length - d; i++) s += buf[i] * buf[i + d]; return s; };
  const r0 = r(0);
  if (r0 <= 0) return null;
  const minD = Math.floor(sr / 400), maxD = Math.min(Math.floor(sr / 70), buf.length >> 1);
  let prev = r(minD) / r0, best = -1, bestV = 0;
  for (let d = minD + 1; d < maxD; d++) {
    const v = r(d) / r0, nxt = r(d + 1) / r0;
    if (v > prev && v >= nxt) {
      if (v > 0.55) return sr / d; // first strong peak wins (avoids harmonics)
      if (v > bestV) { bestV = v; best = d; }
    }
    prev = v;
  }
  return best > 0 && bestV > 0.4 ? sr / best : null;
}

const GLIDES = 3, GLIDE_MS = 5000;

export default function Melody({ confetti }: { confetti: () => void }) {
  const { S } = useTota();
  const [msg, setMsg] = useState("Tap, then glide low to high");
  const [round, setRound] = useState(0);
  const [pos, setPos] = useState(0.15);
  const [res, setRes] = useState<{ total: number; best: boolean } | null>(null);
  const [rec, setRec] = useState(false);
  const runRef = useRef(false);

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setMsg("Glide up, like a little siren");
    let total = 0;
    try {
      const stream = await getMic();
      const AC = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      if (AC.state === "suspended") AC.resume();
      const src = AC.createMediaStreamSource(stream), an = AC.createAnalyser(); an.fftSize = 2048; src.connect(an);
      const buf = new Float32Array(an.fftSize);
      for (let g = 0; g < GLIDES; g++) {
        setRound(g + 1);
        let lo = Infinity, hi = 0;
        const t0 = Date.now();
        await new Promise<void>((done) => {
          const iv = setInterval(() => {
            an.getFloatTimeDomainData(buf);
            let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
            const rms = Math.sqrt(s / buf.length);
            document.documentElement.style.setProperty("--l", clamp(rms * 28, 0, 1).toFixed(3));
            const f = pitchOf(buf, AC.sampleRate);
            if (f) {
              lo = Math.min(lo, f); hi = Math.max(hi, f);
              setPos(clamp((Math.log2(f / 70) / Math.log2(400 / 70)), 0.05, 1));
            }
            if (Date.now() - t0 > GLIDE_MS) { clearInterval(iv); done(); }
          }, 66);
        });
        if (lo < Infinity && hi > lo) total += Math.round(12 * Math.log2(hi / lo));
        if (g < GLIDES - 1) { setMsg("And once more"); await new Promise((r) => setTimeout(r, 1200)); }
      }
      try { src.disconnect(); } catch { /* ignore */ }
      AC.close().catch(() => {});
      const best = total > (S.melodyBest || 0);
      if (best) S.melodyBest = total;
      S.today.melody = true; persist();
      const st = getStore();
      st.S.sessions.push({ d: dayKey(), loud: null, pace: null, pause: null, sample: false, src: "melody", melody: total } as never);
      save();
      setRes({ total, best });
      setMsg(total >= 18 ? "What a melody!" : total >= 9 ? "Lovely glide." : "Good start. Stretch a little more next time.");
      if (total >= 18) { confetti(); buzz(20); }
    } catch { setMsg("Please allow the mic"); }
    document.documentElement.style.setProperty("--l", "0");
    setPos(0.15); setRec(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Melody Voice</div>
      <div className="sub">Say "ooo" and slide your voice from low to high. Tota rides along.</div>
      <div className="card center">
        <div className="melstage">
          <div className="meltrack" aria-hidden="true">
            <span className="melmark hi">high</span>
            <span className="melmark lo">low</span>
            <div className="melfill" style={{ height: `${pos * 100}%` }} />
            <div className="meldot" style={{ bottom: `calc(${pos * 100}% - 26px)` }}>
              <BirdArt pose="stretching" width={52} />
            </div>
          </div>
          <div className="melside">
            <div className="melround">{res ? "done" : rec ? `glide ${round} of ${GLIDES}` : `${GLIDES} glides`}</div>
            <div className="meldots">{Array.from({ length: GLIDES }, (_, i) => <span key={i} className={"meld" + (res || round > i ? " on" : "")} />)}</div>
            <div className="miclabel">{msg}{res?.best ? " New best!" : ""}</div>
            {res ? <div className="loudbest">{res.total} semitones of glide</div> : S.melodyBest ? <div className="loudbest">Best: {S.melodyBest} semitones</div> : null}
            <button className={"mic" + (rec ? " rec" : "")} style={{ margin: "14px auto 0" }} onClick={play} aria-label="Start melody voice">
              <span className="lvl"></span><MicSvg />
            </button>
          </div>
        </div>
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>Voice practice inspired by SPEAK OUT!.</div>
    </>
  );
}
