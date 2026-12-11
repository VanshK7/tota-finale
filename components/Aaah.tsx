"use client";
import { useToto, dayKey, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go, checkDone } from "@/lib/actions";
import { record, measures, unlockAudio } from "@/lib/audio";
import { clamp, L } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import { useRef, useState } from "react";
import { keepClip } from "@/lib/recordings";

/* Wake Toto (inspired by the Dec 7 team call, judged against the old balloon).
   Toto is asleep. One long, loud "aaah" is the alarm: he stirs, wakes, and
   flies higher for every second it is held. 10 seconds is the daily goal.
   Same honest core as before (held seconds, personal best), more delight.
   A game, never a measure. Encouraging only, no failure states. */
const TARGET = 10;

export default function Aaah({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<React.ReactNode>(null);
  const [time, setTime] = useState(0);
  const [rec, setRec] = useState(false);
  const [res, setRes] = useState<string | null>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const runRef = useRef(false);
  const stopRef = useRef<{ stop: () => void } | null>(null);

  const play = async () => {
    if (runRef.current) { stopRef.current?.stop(); return; }
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setMsg(L("आआआ… बोलते रहिए", "Aaaaah… keep it going", "Aaaaah… bolte rahiye"));
    let ticks = 0;
    try {
      const r = await record({
        noSpeechMs: 8000, maxMs: 30000,
        onStop: (c) => { stopRef.current = c; },
        onLevel: (_l, _t, v) => {
          if (v) ticks++;
          const sec = ticks * 0.05;
          setTime(sec);
          if (birdRef.current) {
            const h = clamp(sec / TARGET, 0, 1) * 60;
            birdRef.current.style.bottom = (15 + h) + "%";
            birdRef.current.style.transform = `rotate(${v ? -5 : 0}deg)`;
          }
        },
      });
      if (r.spoke) void keepClip("aaah", r);
      stopRef.current = null; setRec(false);
      const sec = Math.round(ticks * 5) / 100;
      const m = measures(r, 0);
      if (sec < 1) { setTime(0); if (birdRef.current) { birdRef.current.style.bottom = "15%"; birdRef.current.style.transform = "rotate(0deg)"; } setMsg("Toto is still sleepy. Once more, a little louder?"); }
      else {
        const best = sec > S.aaahBest; if (best) S.aaahBest = sec;
        if (sec >= 3) S.today.aaah = true;
        S.sessions.push({ d: dayKey(), aaah: sec, loud: m ? m.loud : null, sample: false });
        persist(); checkDone();
        setRes(sec.toFixed(1) + "s");
        setMsg(best ? <b style={{ fontSize: 22 }}>New best! Toto flew {sec.toFixed(1)} seconds</b>
          : sec >= TARGET ? <b style={{ fontSize: 22 }}>Wide awake! {sec.toFixed(1)} seconds</b>
          : <b style={{ fontSize: 22 }}>Toto flew {sec.toFixed(1)} seconds</b>);
        if (best || sec >= 8) { confetti(); buzz(20); }
      }
    } catch { setRec(false); setMsg(L("माइक नहीं चल रहा? आईफ़ोन में सेटिंग्स खोलिए, माइक चालू कीजिए, फिर दोबारा दबाइए।", "The mic is not working. On an iPhone, open Settings, turn the microphone on, then tap again.", "Mic nahi chal raha? iPhone mein Settings kholiye, mic chalu kijiye, phir dobara dabaiye.")); }
    runRef.current = false;
  };

  const pose = res ? "flying" : time < 0.8 ? "sleeping" : time < 2.5 ? "proud" : "flying";

  return (
    <>
      <button className="back" onClick={() => go("play")}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("तोतो को जगाइए", "Wake Toto", "Toto ko jagaiye")}</div>
      <div className="sub">{L(GAME_TEXT.aaah.hi, GAME_TEXT.aaah.en, GAME_TEXT.aaah.hinglish)}</div>
      <div className="wakestage" style={{ position: "relative", height: 360, margin: "0 auto", maxWidth: 420, width: "100%", background: "linear-gradient(180deg,#EAF4FF 0%,#F7FBFF 70%,#FFF6E8 100%)", borderRadius: 28, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 16, right: 16, top: "18%", borderTop: "2px dashed #B9D9F5" }} />
        <div style={{ position: "absolute", right: 20, top: "14%", fontSize: 12, fontWeight: 700, color: "#7FB3E8" }}>{TARGET}{L("s · आज का लक्ष्य", "s · the daily goal", "s · aaj ka target")}</div>
        <div ref={birdRef} style={{ position: "absolute", left: "50%", marginLeft: -88, bottom: "15%", transition: "bottom .15s linear, transform .3s", width: 176 }}>
          <BirdArt pose={pose as "sleeping" | "proud" | "flying"} width={176} />
        </div>
        <div style={{ position: "absolute", bottom: 14, left: 0, right: 0, textAlign: "center", fontSize: 26, fontWeight: 800, color: "#1D1D1F" }}>{res ? res : time.toFixed(1) + "s"}</div>
      </div>
      <div className="center">
        <button className={"mic" + (rec ? " rec" : "")} id="amic" style={{ margin: "14px auto 0" }} onClick={play} aria-label="Start wake Toto">
          <span className="lvl"></span><MicSvg />
        </button>
        <div className="miclabel" id="amsg" style={{ marginTop: 10 }}>{msg ?? L("टैप कीजिए, फिर एक लंबी \"आआआ\"", "Tap, then one long \"aaaah\"", "Tap kijiye, phir ek lambi \"aaah\"")}</div>
        <div className="fine">{S.sessions.some((x) => !x.sample)
          ? <>{L("आपका सबसे अच्छा", "Your best", "Aapka sabse achha")}: {S.aaahBest.toFixed(1)} {L("सेकंड", "seconds", "second")}</>
          : <>{L("उदाहरण:", "Example:", "Udaharan:")} {S.aaahBest.toFixed(1)} {L("सेकंड", "seconds", "second")}</>}</div>
      </div>
    </>
  );
}
