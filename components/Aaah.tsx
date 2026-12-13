"use client";
import { useToto, dayKey, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go, checkDone } from "@/lib/actions";
import { record, measures, unlockAudio, isMicDenied } from "@/lib/audio";
import { clamp, L } from "@/lib/helpers";
import { steadinessDb } from "@/lib/vocal";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import Skip from "./Skip";
import { useRef, useState } from "react";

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

  const play = async () => {
    if (runRef.current) { stopRef.current?.stop(); return; }
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setMsg(L("आआआ… बोलते रहिए", "Aaaaah… keep it going", "Aaaaah… bolte rahiye"));
    let ticks = 0;
    setTime(0);
    if (birdRef.current) birdRef.current.style.bottom = REST_PX + "px";
    const held: number[] = [];
    try {
      const r = await record({
        raw: true, noSpeechMs: 15000, maxMs: 30000, tag: { kind: "aaah" },
        onStop: (c) => { stopRef.current = c; },
        onLevel: (l, _t, v) => {
          if (v) { ticks++; held.push(l); }
          const sec = ticks * 0.05;
          setTime(sec);
          if (birdRef.current) {
            const room = Math.max(0, (stageRef.current?.clientHeight ?? STAGE_PX) - BIRD_PX - REST_PX - 8);
            birdRef.current.style.bottom = (REST_PX + clamp(sec / TARGET, 0, 1) * room) + "px";
            birdRef.current.style.transform = `rotate(${v ? -5 : 0}deg)`;
          }
        },
      });
      stopRef.current = null; setRec(false);
      if (r.why === "cancel") { runRef.current = false; return; }
      const sec = Math.round(ticks * 5) / 100;
      const m = measures(r, 0);
      r.annotate?.({ note: sec < 1 ? "Aaah under 1 s" : "Held aaah for " + sec.toFixed(1) + " s" });
      if (sec < 1) { setTime(0); if (birdRef.current) { birdRef.current.style.bottom = REST_PX + "px"; birdRef.current.style.transform = "rotate(0deg)"; } setMsg(L("तोतो अभी नींद में है। एक बार और?", "Toto is still sleepy. Once more?", "Toto abhi neend mein hai. Ek baar aur?")); }
      else {
        if (sec > S.aaahBest) S.aaahBest = sec;
        if (sec >= 3) S.today.aaah = true;
        S.sessions.push({ d: dayKey(), aaah: sec, aaahSteady: steadinessDb(held), loud: m ? m.loud : null, sample: false });
        persist(); checkDone();
        setRes(sec.toFixed(1) + "s");
        setMsg(sec >= TARGET ? <b style={{ fontSize: 22 }}>Wide awake! {sec.toFixed(1)} seconds</b>
          : <b style={{ fontSize: 22 }}>Toto flew {sec.toFixed(1)} seconds</b>);
        if (sec >= TARGET) { confetti(); buzz(20); }
      }
    } catch (e) {
      setRec(false);
      setMsg(isMicDenied(e) ? L("कृपया माइक की अनुमति दीजिए", "Please allow the mic", "Kripya mic ki permission dijiye")
        : L("कुछ गड़बड़ हुई, फिर टैप कीजिए", "Something went wrong, tap to retry", "Kuch gadbad hui, phir tap kijiye"));
    }
    runRef.current = false;
  };

  const pose = res ? "flying" : time < 0.8 ? "sleeping" : time < 2.5 ? "stretching" : "flying";

  return (
    <>
      <button className="back" onClick={() => go("play")}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("तोतो को जगाइए", "Wake Toto", "Toto ko jagaiye")}</div>
      <div className="sub">{L(GAME_TEXT.aaah.hi, GAME_TEXT.aaah.en, GAME_TEXT.aaah.hinglish)}</div>
      <div ref={stageRef} className="wakestage" style={{ position: "relative", height: STAGE_PX, flexShrink: 0, margin: "0 auto", maxWidth: 420, width: "100%", background: "linear-gradient(180deg,#EAF4FF 0%,#F7FBFF 70%,#FFF6E8 100%)", borderRadius: 28, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 16, right: 16, top: "28%", borderTop: "2px dashed #B9D9F5" }} />
        <div style={{ position: "absolute", left: 20, top: "28%", marginTop: -20, fontSize: 12, fontWeight: 700, color: "#7FB3E8" }}>{TARGET}{L("s · आज का लक्ष्य", "s · the daily goal", "s · aaj ka target")}</div>
        <div ref={birdRef} style={{ position: "absolute", left: "50%", marginLeft: -BIRD_PX / 2, bottom: REST_PX, transition: "bottom .15s linear, transform .3s", width: BIRD_PX }}>
          <BirdArt pose={pose as "sleeping" | "stretching" | "flying"} width={BIRD_PX} />
        </div>
        <div style={{ position: "absolute", bottom: 14, left: 0, right: 0, textAlign: "center", fontSize: 26, fontWeight: 800, color: "#1D1D1F" }}>{res ? res : time.toFixed(1) + "s"}</div>
      </div>
      <div className="center">
        <button className={"mic" + (rec ? " rec" : "")} id="amic" style={{ margin: "14px auto 0" }} onClick={play} aria-label="Start wake Toto">
          <span className="lvl"></span><MicSvg />
        </button>
        <div className="miclabel" id="amsg" style={{ marginTop: 10 }}>{msg ?? L("टैप कीजिए, फिर एक लंबी \"आआआ\"", "Tap, then one long \"aaaah\"", "Tap kijiye, phir ek lambi \"aaah\"")}</div>
      </div>
      <Skip from="aaah" done={!!res} />
    </>
  );
}
