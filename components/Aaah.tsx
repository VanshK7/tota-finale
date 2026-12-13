"use client";
import { useToto, dayKey, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go, checkDone } from "@/lib/actions";
import { record, measures, unlockAudio, isMicDenied } from "@/lib/audio";
import { openSample, SAMPLE_LEAD_MS, type Sample } from "@/lib/sample";
import { clamp } from "@/lib/helpers";
import { steadinessDb } from "@/lib/vocal";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import Skip from "./Skip";
import { useEffect, useRef, useState } from "react";

/* Wake Toto (inspired by the Dec 7 team call, judged against the old balloon).
   Toto is asleep. One long, loud "aaah" is the alarm: he stirs, wakes, and
   flies higher for every second it is held. 10 seconds is the daily goal.
   Held seconds are saved for the care team; the patient never sees a comparison
   with a past result. Encouraging only, no failure states. */
const TARGET = 10;
/* The bird must stay fully inside the stage. The stage can be squeezed by a short screen, so the
   rise is measured from the stage as it really is, never from a constant. */
const STAGE_PX = 320, BIRD_PX = 150, REST_PX = 28;

export default function Aaah({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<React.ReactNode>(null);
  const [time, setTime] = useState(0);
  const [rec, setRec] = useState(false);
  const [res, setRes] = useState<string | null>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const runRef = useRef(false);
  const stopRef = useRef<{ stop: () => void } | null>(null);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  const lift = (px: number, deg: number) => {
    if (birdRef.current) birdRef.current.style.transform = `translateY(${-px}px) rotate(${deg}deg)`;
  };

  const play = async (useSample = false) => {
    if (runRef.current) { stopRef.current?.stop(); return; }
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setMsg("Aaaaah… keep it going");
    let ticks = 0;
    setTime(0);
    lift(0, 0);
    const held: number[] = [];
    let clip: Sample | null = null;
    try {
      if (useSample) clip = await openSample("aaah");
      if (!aliveRef.current) { runRef.current = false; return; }
      clip?.play(SAMPLE_LEAD_MS);
      const r = await record({
        raw: true, noSpeechMs: 15000, maxMs: 30000, tag: { kind: "aaah" },
        stream: clip?.stream, fixedMs: clip ? SAMPLE_LEAD_MS + clip.durMs + 300 : 0,
        onStop: (c) => { stopRef.current = c; },
        onLevel: (l, _t, v) => {
          if (v) { ticks++; held.push(l); }
          const sec = ticks * 0.05;
          setTime(sec);
          const room = Math.max(0, (stageRef.current?.clientHeight ?? STAGE_PX) - BIRD_PX - REST_PX - 8);
          lift(clamp(sec / TARGET, 0, 1) * room, v ? -5 : 0);
        },
      });
      stopRef.current = null; setRec(false);
      if (r.why === "cancel") { runRef.current = false; return; }
      const sec = Math.round(ticks * 5) / 100;
      const m = measures(r, 0);
      const noteText = sec < 1 ? "Aaah under 1 s" : "Held aaah for " + sec.toFixed(1) + " s";
      r.annotate?.({ note: clip ? "Sample clip. " + noteText : noteText });
      if (sec < 1) { setTime(0); lift(0, 0); setMsg("Toto is still sleepy. Once more?"); }
      else {
        if (sec > S.aaahBest) S.aaahBest = sec;
        if (sec >= 3) S.today.aaah = true;
        S.sessions.push({ d: dayKey(), aaah: sec, aaahSteady: steadinessDb(held), loud: m ? m.loud : null, sample: false });
        persist(); checkDone();
        setRes(sec.toFixed(1) + "s");
        setMsg(sec >= TARGET ? <b className="g-result">Wide awake! {sec.toFixed(1)} seconds</b>
          : <b className="g-result">Toto flew {sec.toFixed(1)} seconds</b>);
        if (sec >= TARGET) { confetti(); buzz(20); }
      }
    } catch (e) {
      setRec(false);
      setMsg(isMicDenied(e) ? "Please allow the mic"
        : "Something went wrong, tap to retry");
    } finally { clip?.close(); }
    runRef.current = false;
  };

  const pose = res ? "flying" : time < 0.8 ? "sleeping" : time < 2.5 ? "stretching" : "flying";

  return (
    <>
      <button className="back g-aaah" onClick={() => go("play")}>← Back</button>
      <div className="sec">Wake Toto</div>
      <div className="sub">{GAME_TEXT.aaah.en}</div>
      <div ref={stageRef} className="wakestage" style={{ height: STAGE_PX }}>
        <div className="wakeline" />
        <div className="wakelabel">{TARGET}s · the daily goal</div>
        <div ref={birdRef} className="wakebird" style={{ marginLeft: -BIRD_PX / 2, bottom: REST_PX, width: BIRD_PX }}>
          <BirdArt pose={pose as "sleeping" | "stretching" | "flying"} width={BIRD_PX} />
        </div>
        <div className="waketime">{res ? res : time.toFixed(1) + "s"}</div>
        {rec && <div className="wakehint">Hold it steady</div>}
      </div>
      <div className="center g-aaah-ctl">
        <button className={"mic" + (rec ? " rec" : "")} id="amic" onClick={() => play()} aria-label="Start waking Toto">
          <span className="lvl"></span><MicSvg />
        </button>
        <div className="miclabel" id="amsg" aria-live="polite">{msg ?? "Tap, then one long \"aaaah\""}</div>
        <button className="samplebtn" onClick={() => play(true)} disabled={rec}>Use sample</button>
      </div>
      <Skip from="aaah" done={!!res} />
    </>
  );
}
