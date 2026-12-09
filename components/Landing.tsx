"use client";
import { useToto } from "@/lib/store";
import { begin, pickLang } from "@/lib/actions";
import { L } from "@/lib/helpers";
import { useState } from "react";
import Stage from "./Stage";

export default function Landing() {
  const { S, ui } = useToto();
  const [name, setName] = useState("");
  if (ui.wstep !== 2) {
    return (
      <div className="welcome">
        <div className="wbird"><Stage pose="waking" /></div>
        <div className="wcopy">
          <div className="brand">Toto</div>
          <h1>{L("तोतो से मिलिए।", S.lang === "hinglish" ? "Toto se miliye." : "Meet Toto.")}</h1>
          <p className="lead">A little talk. A little play. Every day.</p>
          <div className="wlbl">{L("अपनी भाषा चुनिए", "Choose your language")}</div>
          <div className="langs">
            {(["hi", "hinglish", "en"] as const).map((l) => (
              <button key={l} data-lang={l} className={S.lang === l ? "on" : ""} onClick={() => pickLang(l)}>
                {l === "hi" ? "हिन्दी" : l === "hinglish" ? "Hinglish" : "English"}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="welcome">
      <div className="wbird"><Stage pose="proud" /></div>
      <div className="wcopy">
        <div className="brand">Toto</div>
        <h1>{L("आपका नाम?", "Your name?")}</h1>
        
        <input
          className="winput"
          placeholder={L("जैसे: रमेश जी", "e.g. Ramesh ji")}
          autoComplete="off"
          maxLength={24}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="btn green big" data-act="begin" style={{ minWidth: 230 }} onClick={() => begin(name)}>
          {L("शुरू करें", "Begin")} &rarr;
        </button>
        <p className="fine" style={{ maxWidth: 320 }}>Your voice is sent to be understood. Toto keeps short notes, not recordings.</p>
      </div>
    </div>
  );
}
