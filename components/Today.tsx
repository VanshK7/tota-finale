"use client";
import { useToto, streak, dayKey, addDays } from "@/lib/store";
import { talk, langCycle, openStreakSheet, pickConfirm, sayAgain, turn, MIC_LABELS } from "@/lib/actions";
import { L } from "@/lib/helpers";
import { Ic, MicSvg } from "@/lib/icons";
import { unlockAudio } from "@/lib/audio";
import { useState } from "react";
import Stage from "./Stage";

export default function Today() {
  const { S, ui } = useToto();
  const [typing, setTyping] = useState(false);
  const [info, setInfo] = useState(false);
  const [typed, setTyped] = useState("");
  const h = new Date().getHours();
  const g = S.lang === "hi" ? (h < 12 ? "सुप्रभात" : h < 17 ? "नमस्ते" : "शुभ संध्या") : h < 12 ? "Good morning" : h < 17 ? "Hello" : "Good evening";
  const t = S.today;
  const pct = Math.min(100, Math.round((t.turns / 3) * 100));
  const rxLine = S.rx.aaah || S.rx.read || S.rx.loud || S.rx.breath || S.rx.melody;
  const label = (MIC_LABELS[ui.phase] || MIC_LABELS.idle).split("|");
  const thinking = ui.phase === "thinking" || ui.phase === "speaking-wait";
  const micCls = "mic" + (ui.phase === "listening" ? " rec" : ui.phase === "thinking" || ui.phase === "speaking-wait" ? " busy" : "");

  const goal = (cls: string, icn: string, b: string, s: string, bar: number | null, tab: string) => (
    <button key={b} className={"goal " + cls} onClick={() => import("@/lib/actions").then((a) => a.go(tab))}>
      <Ic n={icn} s={26} /><b>{b}</b>
      {bar != null && <div className="bar"><u style={{ width: bar + "%" }}></u></div>}
    </button>
  );

  const sendTyped = () => {
    const v = typed.trim();
    if (v) { setTyped(""); unlockAudio(); turn(v); }
  };

  return (
    <>
      <div className="top">
        <div className="hello">{g}<b>{S.name}</b></div>
        <div className="topright">
          <button className="langdot" onClick={langCycle} aria-label="Change language">{S.lang === "hi" ? "अ" : S.lang === "hinglish" ? "Aa" : "EN"}</button>
          <button className="streak" id="streak" data-act="streaksheet" onClick={openStreakSheet} aria-label="See your streak">
            <span className="fl"><Ic n="flame" s={19} /></span>{streak()}
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink2)" }}>{S.lang === "hi" ? "दिन" : "days"}</span>
          </button>
        </div>
      </div>
      <div className="tgrid">
        <div className="tleft">
          <Stage />
          <div className="say" id="say" key={ui.say}><small>Toto</small>{thinking ? <span className="typing" aria-label="Toto is thinking"><i></i><i></i><i></i></span> : (ui.say || "…")}</div>
          <div className="mesec" id="me">{ui.me && <div className="me"><small>{L("आपने कहा", "You said")}</small>{ui.me}</div>}</div>
          <div id="confirm">
            {ui.confirm && (
              <div className="confirm">
                <h3>क्या आपने यह कहा? <span style={{ fontSize: 14, color: "var(--ink2)", fontWeight: 500 }}>Did you mean…</span></h3>
                {ui.confirm.alts.map((a, i) => (
                  <button key={i} className="opt" onClick={() => pickConfirm(i)}>{a}</button>
                ))}
                <div className="row"><button className="btn ghost" onClick={sayAgain}>Say it again</button></div>
              </div>
            )}
          </div>
          <div className="micwrap">
            <button className={micCls} id="mic" data-act="talk" onClick={talk} aria-label="Talk to Toto"><span className="lvl"></span><MicSvg /></button>
            <div className="miclabel" id="miclabel">
              {label[0]}{label[1] ? <><br /><small>{label[1]}</small></> : null}
            </div>
            <button className="infodot" onClick={() => setInfo((x) => !x)} aria-label="Privacy info">i</button>
            {info && <div className="fine" style={{ marginTop: 6, textAlign: "center" }}>Your voice is sent to be understood. Toto keeps short notes, not recordings.</div>}
            <button className="typebtn bigalt" data-act="typetoggle" onClick={() => setTyping((x) => !x)}><Ic n="kb" s={20} /> Type instead</button>
            <div className={"typebox" + (typing ? "" : " hide")} id="typebox">
              <input
                id="typein" placeholder="Type here…" autoComplete="off"
                value={typed} onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") sendTyped(); }}
              />
              <button className="btn" onClick={sendTyped}>Send</button>
            </div>
          </div>
        </div>
        <div className="tright">
          <h3 className="tside-h">Today&#39;s plan</h3>
          <div className="goals" id="goals">
            {goal(t.turns >= 3 ? "done" : "", "chat", "Talk", "Talk", pct, "today")}
            {goal(t.aaah ? "done" : "", "wind", "Wake Toto", "Aaah", null, "aaah")}
            {goal(t.read ? "done" : "", "book", "Read", "Read", null, "read")}
          </div>
          {rxLine && (
            <div style={{ textAlign: "center", marginTop: 10 }}>
              <span className="rx"><Ic n="clip" s={15} /> Today&#39;s plan from Dr. Mehta: {[S.rx.aaah && "Aaah for 10 seconds", S.rx.loud && "Strong Voice once", S.rx.read && "read one sentence", S.rx.breath && "5 calm breaths", S.rx.melody && "melody glides"].filter(Boolean).join(" · ")}</span>
            </div>
          )}
          <div className="card weekcard" style={{ display: "none" }}>
            <h3><Ic n="sun" s={20} /> This week</h3>
            <div className="dots7">
              {Array.from({ length: 7 }, (_, i) => { const dt = addDays(i - 6); const k = dayKey(dt); return (
                <div key={k}><i className={S.days[k] ? "on" : ""}>{S.days[k] ? "✓" : ""}</i>{["S", "M", "T", "W", "T", "F", "S"][dt.getDay()]}</div>
              ); })}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
