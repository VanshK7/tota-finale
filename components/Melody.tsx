"use client";
import { useToto, persist, buzz, save, dayKey } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go } from "@/lib/actions";
import { getMic, unlockAudio, isMicDenied, stopSpeaking } from "@/lib/audio";
import { clamp } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import { pitchOf, pitchSpan } from "@/lib/vocal";
import { openSample, type Sample } from "@/lib/sample";
import BirdArt from "./BirdArt";
import Skip from "./Skip";
import { useEffect, useRef, useState, type CSSProperties } from "react";

/* Melody Voice: gentle pitch glides, inspired by SPEAK OUT!
   Say "ooo" and slide your voice from low to high, like a little siren.
   Toto rides the ladder with your voice. 3 glides, semitone range is the score. */

const GLIDES = 3, GLIDE_MS = 5000;

export default function Melody({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [pos, setPos] = useState(0.15);
  const [res, setRes] = useState<{ total: number } | null>(null);
  const [rec, setRec] = useState(false);
  const [bad, setBad] = useState(false);
  const runRef = useRef(false);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  /* useSample glides along the bundled recording instead of the mic: each glide starts
     the clip afresh, and the five seconds of a glide cut it short. */
  const play = async (useSample = false) => {
    if (runRef.current) return;
    runRef.current = true; unlockAudio(); stopSpeaking(); buzz();
    setRec(true); setRes(null); setBad(false); setMsg("Glide up, like a little siren");
    let total = 0;
    let AC: AudioContext | null = null;
    let clip: Sample | null = null;
    try {
      if (useSample) clip = await openSample("melody");
      const stream = clip ? clip.stream : await getMic(true);
      if (!aliveRef.current) { runRef.current = false; return; }
      AC = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const ctx = AC;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser(); an.fftSize = 2048; src.connect(an);
      const buf = new Float32Array(an.fftSize);
      for (let g = 0; g < GLIDES; g++) {
        setRound(g + 1);
        const heard: (number | null)[] = [];
        clip?.play(0, GLIDE_MS);
        const t0 = Date.now();
        await new Promise<void>((done) => {
          const iv = setInterval(() => {
            an.getFloatTimeDomainData(buf);
            let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
            const rms = Math.sqrt(s / buf.length);
            document.documentElement.style.setProperty("--l", clamp(rms * 28, 0, 1).toFixed(3));
            const f = pitchOf(buf, ctx.sampleRate);
            heard.push(f);
            if (f) {
              setPos(clamp((Math.log2(f / 70) / Math.log2(400 / 70)), 0.05, 1));
            }
            if (!aliveRef.current || Date.now() - t0 > GLIDE_MS) { clearInterval(iv); done(); }
          }, 66);
        });
        if (!aliveRef.current) break;
        total += Math.round(pitchSpan(heard, 0.05, 0.95, 6));
        if (g < GLIDES - 1) { setMsg("And once more"); await new Promise((r) => setTimeout(r, 1200)); if (!aliveRef.current) break; }
      }
      try { src.disconnect(); } catch { /* already disconnected */ }
      if (!aliveRef.current) { document.documentElement.style.setProperty("--l", "0"); runRef.current = false; return; }
      if (total > (S.melodyBest || 0)) S.melodyBest = total;
      S.today.melody = true; persist();
      S.sessions.push({ d: dayKey(), loud: null, pace: null, pause: null, sample: false, src: "melody", melody: total });
      save();
      setRes({ total });
      setMsg(total >= 18 ? "What a melody!" : total >= 9 ? "Lovely glide." : "Lovely effort.");
      if (total >= 18) { confetti(); buzz(20); }
    } catch (e) {
      if (aliveRef.current) setBad(true);
      if (aliveRef.current) setMsg(isMicDenied(e) ? "Please allow the mic"
        : "Something went wrong, tap to retry");
    } finally {
      clip?.close();
      if (AC) AC.close().catch(() => {});
    }
    document.documentElement.style.setProperty("--l", "0");
    setPos(0.15); setRec(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Melody voice</div>
      <div className="sub">{GAME_TEXT.melody.en}</div>
      <div className={"card center g-melody" + (rec ? " is-rec" : "") + (res ? " is-done" : "")}>
        <div className="melstage">
          <div className="meltrack" aria-hidden="true" style={{ "--pos": pos } as CSSProperties}>
            <span className="melmark hi">high</span>
            <span className="melmark lo">low</span>
            <div className="melfill" />
            <div className="meldot">
              <BirdArt pose="stretching" width={52} />
            </div>
          </div>
          <div className="melside">
            <div className="melround">{res ? "done" : rec ? `glide ${round} of ${GLIDES}` : `${GLIDES} glides`}</div>
            <div className="meldots">{Array.from({ length: GLIDES }, (_, i) => <span key={i} className={"meld" + (res || round > i ? " on" : "")} />)}</div>
            <div className={"miclabel" + (bad ? " bad" : "")} role="status" aria-live="polite">{msg ?? "Tap, then glide low to high"}</div>
            {res ? <div className="loudbest">{res.total} semitones of glide</div> : null}
            <button className={"mic" + (rec ? " rec" : "")} onClick={() => play()} aria-label="Start melody voice">
              <span className="lvl"></span><MicSvg />
            </button>
            <button className="samplebtn" onClick={() => play(true)} disabled={rec}>Use sample</button>
          </div>
        </div>
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>Voice practice inspired by SPEAK OUT!</div>
      <Skip from="melody" done={!!res} />
    </>
  );
}
