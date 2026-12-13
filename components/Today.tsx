"use client";
import { useToto, streak } from "@/lib/store";
import { go, talk, talkSample, openSettingsSheet, openStreakSheet, pickConfirm, sayAgain, flowChoose, flowGame, startTalk, MIC_LABELS } from "@/lib/actions";
import { exName } from "@/lib/lang";
import { partOfDay } from "@/lib/talkflow";
import { Ic, MicSvg } from "@/lib/icons";
import { warmPool } from "@/lib/audio";
import { useEffect } from "react";
import Stage from "./Stage";

export default function Today() {
  const { S, ui } = useToto();
  // Toto opens the talk session himself: one warm question, from the spec's lines.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (S.onboarded && (ui.flow.step === "idle" || !ui.say)) startTalk(); }, []);
  // Pre-fetch the scripted lines for this language in the background: the demo
  // must never wait on a network round trip for a line we already have.
  useEffect(() => { if (S.onboarded) warmPool(S.lang); }, [S.onboarded, S.lang]);
  // Keep Toto's newest line and the action row in view. On a phone the talk column
  // grows past the screen once the choice card appears, and the mic must never sit
  // half hidden behind the pill nav. No-op wherever the column already fits.
  useEffect(() => {
    const app = document.getElementById("app");
    if (!app) return;
    const toBottom = () => {
      if (app.scrollHeight > app.clientHeight + 2) app.scrollTo({ top: app.scrollHeight, behavior: "smooth" });
    };
    // once now, once after the bubbles have finished their pop-in and the column
    // has reached its final height, so the action row always clears the pill nav.
    const a = window.setTimeout(toBottom, 60);
    const b = window.setTimeout(toBottom, 460);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, [ui.say, ui.me, ui.flow.step, ui.phase]);
  const part = partOfDay();
  const g = part === "morning" ? "Good morning"
    : part === "afternoon" ? "Good afternoon"
    : part === "evening" ? "Good evening"
    : "Hello";
  const t = S.today;
  const pct = Math.min(100, Math.round((t.turns / 3) * 100));
  const rxLine = S.rx.aaah || S.rx.read || S.rx.loud || S.rx.breath || S.rx.melody || S.rx.oromotor || S.rx.prosody;
  const label = MIC_LABELS[ui.phase] || MIC_LABELS.idle;
  const thinking = ui.phase === "thinking" || ui.phase === "speaking-wait";
  const micCls = "mic" + (ui.phase === "listening" ? " rec" : ui.phase === "thinking" || ui.phase === "speaking-wait" ? " busy" : "");

  const goal = (cls: string, icn: string, b: string, bar: number | null, tab: string) => (
    <button key={b} className={"goal " + cls} onClick={() => go(tab)}>
      <Ic n={icn} s={26} /><b>{b}</b>
      {bar != null && <div className="bar"><u style={{ width: bar + "%" }}></u></div>}
    </button>
  );

  return (
    <>
      <div className="top s-today">
        <div className="hello">{g}<b>{S.name}</b></div>
        <div className="topright">
          <button className="setbtn" onClick={openSettingsSheet} aria-label="Settings"><Ic n="gear" s={22} /></button>
          <button className="streak" id="streak" data-act="streaksheet" onClick={openStreakSheet} aria-label="See your streak">
            <span className="fl"><Ic n="flame" s={19} /></span>{streak()}
            <span className="streak-unit">{streak() === 1 ? "day" : "days"}</span>
          </button>
        </div>
      </div>
      <div className="tgrid s-today">
        <div className="tleft">
          <Stage />
          {/* The person's line sits above Toto's newest line, so the two bubbles
              always read in the order they were spoken. */}
          <div className="mesec" id="me">{ui.me && <div className="me"><small>You said</small>{ui.me}</div>}</div>
          <div className="say" id="say" key={ui.say}><small>Toto{ui.scripted && <span className="chip sample fallback" title="Live AI or voice is unavailable, so Toto is running on the fallback script">Fallback{ui.scriptWhy ? ` · ${ui.scriptWhy}` : ""}</span>}</small>{thinking ? <span className="typing" aria-label="Toto is thinking"><i></i><i></i><i></i></span> : (ui.say || "…")}</div>
          <div id="confirm">
            {ui.confirm && (
              <div className="confirm">
                <h3>Did you mean…</h3>
                {ui.confirm.alts.map((a, i) => (
                  <button key={i} className="opt" onClick={() => pickConfirm(i)}>{a}</button>
                ))}
                <div className="row"><button className="btn ghost" onClick={sayAgain}>Say it again</button></div>
              </div>
            )}
          </div>
          <div id="flowchoice">
            {ui.flow.step === "offer" && (
              <div className="choice">
                <button className="opt" onClick={() => flowChoose("keep")}>Keep talking</button>
                <button className="opt" onClick={() => flowChoose("game")}>Play a quick game</button>
              </div>
            )}
            {ui.flow.step === "game" && (
              <div className="choice">
                <button className="opt" onClick={() => flowGame("loud")}>{exName("loud")}</button>
                <button className="opt" onClick={() => flowGame("breath")}>{exName("breath")}</button>
              </div>
            )}
          </div>
          <div className="micwrap">
            <button className={micCls} id="mic" data-act="talk" onClick={talk} aria-label="Talk to Toto"><span className="lvl"></span><MicSvg /></button>
            <div className="miclabel" id="miclabel">
              {label}
            </div>
            <button className="samplebtn" onClick={talkSample} disabled={ui.phase !== "idle"}>Use sample</button>
          </div>
        </div>
        <div className="tright">
          <h3 className="tside-h">Today&#39;s plan</h3>
          <div className="goals" id="goals">
            {goal(t.turns >= 3 ? "done" : "", "chat", exName("talk"), pct, "today")}
            {goal(t.aaah ? "done" : "", "wind", exName("aaah"), null, "aaah")}
            {goal(t.read ? "done" : "", "book", exName("read"), null, "read")}
          </div>
          {rxLine && (
            <div className="rxwrap">
              <span className="rx"><Ic n="clip" s={15} /> {"Today's plan from Dr. Mehta: "}{[S.rx.aaah && "Aaah for 10 seconds", S.rx.loud && "Strong voice once", S.rx.read && "read one sentence", S.rx.breath && "5 calm breaths", S.rx.melody && "melody glides", S.rx.oromotor && "mouth warm-up", S.rx.prosody && "voice movement"].filter(Boolean).join(" · ")}</span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
