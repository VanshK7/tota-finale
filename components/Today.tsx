"use client";
import { useToto, streak, dayKey, addDays } from "@/lib/store";
import { talk, turn, langCycle, openStreakSheet, pickConfirm, sayAgain, flowAnswer, flowChoose, flowGame, startTalk, MIC_LABELS } from "@/lib/actions";
import { L } from "@/lib/helpers";
import { toRoman } from "@/lib/roman";
import { Ic, MicSvg } from "@/lib/icons";
import { unlockAudio, warmPool } from "@/lib/audio";
import { useEffect, useState } from "react";
import Stage from "./Stage";

export default function Today() {
  const { S, ui } = useToto();
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  /* A very slow turn is not a hang, but from the person's side it looks like one:
     three dots for forty seconds. After eight seconds the screen says so, once,
     and promises nothing the system has not done. */
  const [slow, setSlow] = useState(false);
  // Toto opens the talk session himself: one warm question, from the spec's lines.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (S.onboarded && ui.flow.step === "idle") startTalk(); }, []);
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
  }, [ui.say, ui.me, ui.flow.step, ui.phase, typing, ui.confirm]);
  const h = new Date().getHours();
  const t = S.today;
  const pct = Math.min(100, Math.round((t.turns / 3) * 100));
  const rxLine = S.rx.aaah || S.rx.read || S.rx.loud || S.rx.breath || S.rx.melody;
  const label = S.lang === "hi"
    ? [({ listening: "सुन रही हूँ…", thinking: "सोच रही हूँ…", "speaking-wait": "एक पल…", speaking: "तोतो बोल रही है…", idle: "टैप कीजिए और बोलिए" } as Record<string, string>)[ui.phase] || "टैप कीजिए और बोलिए"]
    : (MIC_LABELS[ui.phase] || MIC_LABELS.idle).split("|");
  const thinking = ui.phase === "thinking" || ui.phase === "speaking-wait";
  useEffect(() => {
    if (!thinking) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, [thinking]);
  const micCls = "mic" + (ui.phase === "listening" ? " rec" : ui.phase === "thinking" || ui.phase === "speaking-wait" ? " busy" : "");

  const goal = (cls: string, icn: string, b: string, s: string, bar: number | null, tab: string) => (
    <button key={b} className={"goal " + cls} onClick={() => import("@/lib/actions").then((a) => a.go(tab))}>
      <Ic n={icn} s={26} /><b>{b}</b>
      {bar != null && <div className="bar"><u style={{ width: bar + "%" }}></u></div>}
    </button>
  );

  const sendTyped = () => {
    const v = typed.trim();
    /* Typed words go to the model exactly as spoken ones do. They used to walk
       the scripted flow, which answered with prepared beats and told the person
       they had said things they never said. */
    if (v) { setTyped(""); unlockAudio(); void turn(v); }
  };

  return (
    <>
      <div className="tgrid">
        <div className="tleft">
          <Stage />
          {/* The person's line sits above Toto's newest line, so the two bubbles
              always read in the order they were spoken. */}
          <div className="mesec" id="me">{ui.me && <div className="me"><small>{L("आपने कहा", "You said", "Aapne kaha")}</small>{S.lang === "hinglish" ? toRoman(ui.me) : ui.me}</div>}</div>
          <div className="say" id="say" key={ui.say}><small>Toto</small>{thinking ? <>{ui.say ? <span className="ack">{ui.say}</span> : null}<span className="typing" aria-label="Toto is thinking"><i></i><i></i><i></i></span>{slow && <span className="slowline" id="slowline">{L("एक पल, यह वाला थोड़ा लंबा चल रहा है।", "One moment, this one is taking longer.", "Ek pal, yeh wala thoda lamba chal raha hai.")}</span>}</> : (ui.say || "…")}</div>
          <div id="confirm">
            {ui.confirm && (
              <div className="confirm">
                <h3>{L("दो तरह से सुनाई दिया। आपने क्या कहा?", "I heard that two ways. Which one did you say?", "Do tarah se suna. Aapne kya kaha?")}</h3>
                {ui.confirm.alts.map((a, i) => {
                  /* Only the words the engines disagree on are loud; the rest of the
                     reading is greyed. Two whole sentences side by side is a puzzle,
                     one changed word is a glance. */
                  const d = ui.confirm?.diff;
                  const hot = new Set<string>();
                  if (d) {
                    d.subs.forEach((pair) => { const w = pair[i === 0 ? 0 : 1]; if (w) hot.add(w); });
                    (i === 0 ? d.dropped : d.added).forEach((w) => hot.add(w));
                  }
                  const bare = (t: string) => t.replace(/[.,!?;:"'।]/g, "").replace(/\u093c/g, "").toLowerCase();
                  const hotBare = new Set(Array.from(hot).map(bare));
                  const toks = a.split(/\s+/).filter(Boolean);
                  /* Keep the words around the one in question and let the rest go: a
                     full sentence per option runs past the fold on a phone, and the
                     person is answering about one word, not proofreading a transcript. */
                  const idx = toks.findIndex((t) => hotBare.has(bare(t)));
                  const from = idx < 0 ? 0 : Math.max(0, idx - 2);
                  const to = idx < 0 ? Math.min(toks.length, 6) : Math.min(toks.length, idx + 3);
                  return (
                    <button key={i} className="opt" onClick={() => pickConfirm(i)}>
                      {/* When there is no word-level diff to show, the reading is
                          rendered plainly: greying every word makes a tappable
                          option look disabled. */}
                      {hotBare.size === 0
                        ? <>{from > 0 ? "… " : ""}{toks.slice(from, to).join(" ")}{to < toks.length ? " …" : ""}</>
                        : <>
                            {from > 0 && <span className="dim">… </span>}
                            {toks.slice(from, to).map((tok, k) => (
                              <span key={k} className={hotBare.has(bare(tok)) ? "mark" : "dim"}>
                                {S.lang === "hinglish" ? toRoman(tok) : tok}{k < to - from - 1 ? " " : ""}
                              </span>
                            ))}
                            {to < toks.length && <span className="dim"> …</span>}
                          </>}
                    </button>
                  );
                })}
                <div className="row"><button className="btn ghost" onClick={sayAgain}>{L("फिर से बोलिए", "Say it again")}</button></div>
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
                <button className="opt" onClick={() => flowGame("loud")}>Strong Voice</button>
                <button className="opt" onClick={() => flowGame("breath")}>Calm Breathing</button>
              </div>
            )}
          </div>
          <div className="micwrap">
            <button className={micCls} id="mic" data-act="talk" onClick={talk} aria-label={thinking ? L("तोतो सोच रही है", "Toto is thinking", "Toto soch rahi hai") : "Talk to Toto"} aria-disabled={thinking || undefined}><span className="lvl"></span><MicSvg /></button>
            {/* One wait, one indicator: while the turn is in flight the bubble and the
                slow line carry it, so the label under the mic stays out of the way. */}
            <div className={"miclabel" + (thinking ? " quiet" : "")} id="miclabel">
              {label[0]}{label[1] ? <><br /><small>{label[1]}</small></> : null}
            </div>
            <button className={"typebtn kbquiet" + (typing ? " on" : "")} data-act="typetoggle" aria-label={L("लिखकर बताइए", "Type instead")} aria-expanded={typing} onClick={() => setTyping((x) => !x)}><Ic n="kb" s={24} />{typing ? <span className="lbl">{L("लिखकर बताइए", "Type instead")}</span> : null}</button>
            <div className={"typebox" + (typing ? "" : " hide")} id="typebox">
              <input
                id="typein" placeholder={L("यहाँ लिखिए…", "Type here…")} autoComplete="off"
                value={typed} onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") sendTyped(); }}
              />
              <button className="btn" onClick={sendTyped}>{L("भेजें", "Send")}</button>
            </div>
          </div>
        </div>
        <div className="tright">
          <h3 className="tside-h">{L("आज की योजना", "Today's plan")}</h3>
          <div className="goals" id="goals">
            {goal(t.turns >= 3 ? "done" : "", "chat", L("बातचीत", "Talk"), "Talk", pct, "today")}
            {goal(t.aaah ? "done" : "", "wind", L("तोतो को जगाएँ", "Wake Toto"), "Aaah", null, "aaah")}
            {goal(t.read ? "done" : "", "book", L("पढ़ें", "Read"), "Read", null, "read")}
          </div>
          {rxLine && (
            <div style={{ textAlign: "center", marginTop: 10 }}>
              <span className="rx"><Ic n="clip" s={15} /> {L("डॉ. मेहता की आज की योजना: ", "Today's plan from Dr. Mehta: ")}{[S.rx.aaah && L("10 सेकंड तक आआआ", "Aaah for 10 seconds"), S.rx.loud && L("एक बार Strong Voice", "Strong Voice once"), S.rx.read && L("एक वाक्य पढ़ें", "read one sentence"), S.rx.breath && L("5 शांत साँसें", "5 calm breaths"), S.rx.melody && L("मेलोडी ग्लाइड", "melody glides")].filter(Boolean).join(" · ")}</span>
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
