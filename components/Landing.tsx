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
        <div className="wbird"><Stage pose="proud" /></div>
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
        {/* No name, no start: an empty field used to save the demo's own "Ramesh ji"
            as this person's name, which is the app inventing who they are. */}
        <button className="btn green big" data-act="begin" style={{ minWidth: 230, opacity: name.trim() ? 1 : .5 }}
          disabled={!name.trim()} onClick={() => begin(name)}>
          {L("शुरू करें", "Begin")} &rarr;
        </button>
        {!name.trim() ? <p className="fine" style={{ maxWidth: 320 }}>{L("पहले अपना नाम लिखिए।", "Write your name to begin.", "Pehle apna naam likhiye.")}</p> : null}
        <p className="fine" style={{ maxWidth: 320 }}>{L(
          "तोतो में कुछ उदाहरण यादें और दो हफ़्ते का नमूना अभ्यास पहले से हैं, ताकि आप देख सकें कि यह कैसे चलता है। आपकी अपनी बातें बाद में जुड़ती हैं।",
          "Toto starts with example memories and two weeks of sample practice, so you can see how it works. Your own words are added as you talk.",
          "Toto mein kuch udaharan yaadein aur do hafte ka namoona abhyas pehle se hain, taaki aap dekh sakein ki yeh kaise chalta hai. Aapki apni baatein baad mein judti hain.",
        )}</p>
        <p className="fine" style={{ maxWidth: 320 }}>{L(
          "आपकी आवाज़ समझने के लिए भेजी जाती है। तोतो छोटी बातें याद रखती है, रिकॉर्डिंग नहीं।",
          "Your voice is sent to be understood. Toto keeps short notes, not recordings.",
          "Aapki awaaz samajhne ke liye bheji jaati hai. Toto chhoti baatein yaad rakhti hai, recording nahi.",
        )}</p>
      </div>
    </div>
  );
}
