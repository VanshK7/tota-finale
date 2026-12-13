"use client";
import { useToto, streak, resetDemo } from "@/lib/store";
import { go, talk, langCycle, openStreakSheet, pickConfirm, sayAgain, flowChoose, flowGame, startTalk, MIC_LABELS } from "@/lib/actions";
import { L, exName } from "@/lib/helpers";
import { partOfDay } from "@/lib/talkflow";
import { Ic, MicSvg } from "@/lib/icons";
import { warmPool } from "@/lib/audio";
import { useEffect, useState } from "react";
import Stage from "./Stage";

export default function Today() {
  const { S, ui } = useToto();
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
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
  const g = part === "morning" ? L("सुप्रभात", "Good morning", "Good morning")
    : part === "afternoon" ? L("नमस्ते", "Good afternoon", "Good afternoon")
    : part === "evening" ? L("शुभ संध्या", "Good evening", "Good evening")
    : L("नमस्ते", "Hello", "Namaste");
  const t = S.today;
  const pct = Math.min(100, Math.round((t.turns / 3) * 100));
  const rxLine = S.rx.aaah || S.rx.read || S.rx.loud || S.rx.breath || S.rx.melody || S.rx.oromotor || S.rx.prosody;
  const label = MIC_LABELS[S.lang][ui.phase] || MIC_LABELS[S.lang].idle;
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
      <div className="top">
        <div className="hello">{g}<b>{S.name}</b></div>
        <div className="topright">
          <button className="langdot" onClick={langCycle} aria-label={L("भाषा बदलिए", "Change language", "Language badliye")}>{S.lang === "hi" ? "अ" : S.lang === "hinglish" ? "Aa" : "EN"}</button>
          <button className="streak" id="streak" data-act="streaksheet" onClick={openStreakSheet} aria-label={L("अपनी लगातार दिनों की गिनती देखिए", "See your streak", "Apni streak dekhiye")}>
            <span className="fl"><Ic n="flame" s={19} /></span>{streak()}
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink2)" }}>{L("दिन", streak() === 1 ? "day" : "days", streak() === 1 ? "day" : "days")}</span>
          </button>
        </div>
      </div>
      <div className="tgrid">
        <div className="tleft">
          <Stage />
          {/* The person's line sits above Toto's newest line, so the two bubbles
              always read in the order they were spoken. */}
          <div className="mesec" id="me">{ui.me && <div className="me"><small>{L("आपने कहा", "You said", "Aapne kaha")}</small>{ui.me}</div>}</div>
          <div className="say" id="say" key={ui.say}><small>Toto{ui.scripted && <span className="chip sample" style={{ marginLeft: 10, textTransform: "none", letterSpacing: 0 }} title={L("AI या आवाज़ अभी उपलब्ध नहीं है, इसलिए बैकअप स्क्रिप्ट चल रही है", "Live AI or voice is unavailable, so Toto is running on the fallback script", "AI ya awaaz abhi available nahi hai, isliye fallback script chal rahi hai")}>{L("बैकअप मोड", "Fallback", "Fallback")}{ui.scriptWhy ? ` · ${ui.scriptWhy}` : ""}</span>}</small>{thinking ? <span className="typing" aria-label={L("तोतो सोच रही है", "Toto is thinking", "Toto soch rahi hai")}><i></i><i></i><i></i></span> : (ui.say || "…")}</div>
          <div id="confirm">
            {ui.confirm && (
              <div className="confirm">
                <h3>{L("क्या आपने यह कहा?", "Did you mean…", "Kya aapne yeh kaha?")}</h3>
                {ui.confirm.alts.map((a, i) => (
                  <button key={i} className="opt" onClick={() => pickConfirm(i)}>{a}</button>
                ))}
                <div className="row"><button className="btn ghost" onClick={sayAgain}>{L("फिर से बोलिए", "Say it again", "Phir se boliye")}</button></div>
              </div>
            )}
          </div>
          <div id="flowchoice">
            {ui.flow.step === "offer" && (
              <div className="choice">
                <button className="opt" onClick={() => flowChoose("keep")}>{L("बात करते रहें", "Keep talking", "Baat karte rahen")}</button>
                <button className="opt" onClick={() => flowChoose("game")}>{L("छोटा गेम खेलें", "Play a quick game", "Ek chhota game khelen")}</button>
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
            <button className={micCls} id="mic" data-act="talk" onClick={talk} aria-label={L("तोतो से बात कीजिए", "Talk to Toto", "Toto se baat kijiye")}><span className="lvl"></span><MicSvg /></button>
            <div className="miclabel" id="miclabel">
              {label}
            </div>
          </div>
        </div>
        <div className="tright">
          <h3 className="tside-h">{L("आज की योजना", "Today's plan", "Aaj ka plan")}</h3>
          <div className="goals" id="goals">
            {goal(t.turns >= 3 ? "done" : "", "chat", exName("talk"), pct, "today")}
            {goal(t.aaah ? "done" : "", "wind", exName("aaah"), null, "aaah")}
            {goal(t.read ? "done" : "", "book", exName("read"), null, "read")}
          </div>
          {rxLine && (
            <div style={{ textAlign: "center", marginTop: 10 }}>
              <span className="rx"><Ic n="clip" s={15} /> {L("डॉ. मेहता की आज की योजना: ", "Today's plan from Dr. Mehta: ", "Dr. Mehta ka aaj ka plan: ")}{[S.rx.aaah && L("10 सेकंड तक आआआ", "Aaah for 10 seconds", "10 second tak aaah"), S.rx.loud && L("एक बार ज़ोर की आवाज़", "Strong voice once", "Ek baar strong voice"), S.rx.read && L("एक वाक्य पढ़ें", "read one sentence", "ek sentence padhein"), S.rx.breath && L("5 शांत साँसें", "5 calm breaths", "5 calm breaths"), S.rx.melody && L("सुर ऊपर-नीचे", "melody glides", "melody glides"), S.rx.oromotor && L("मुँह की कसरत", "mouth warm-up", "mouth warm-up"), S.rx.prosody && L("आवाज़ की चाल", "voice movement", "voice movement")].filter(Boolean).join(" · ")}</span>
            </div>
          )}
        </div>
      </div>
      <p className="resetrow">
        <button className={"resetbtn" + (armed ? " armed" : "")} onClick={() => (armed ? resetDemo() : setArmed(true))}>
          <Ic n="restart" s={20} />
          {armed ? L("फिर से दबाइए, सब मिट जाएगा", "Tap again to erase everything and restart", "Phir se dabaiye, sab mit jayega") : L("डेमो फिर से शुरू करें", "Restart demo", "Demo phir se shuru karein")}
        </button>
      </p>
    </>
  );
}
