"use client";
import { useToto } from "@/lib/store";
import { begin, pickLang } from "@/lib/actions";
import { L } from "@/lib/helpers";
import { careStatus } from "@/lib/care";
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
          <h1>{L("तोतो से मिलिए।", "Meet Toto.", "Toto se miliye.")}</h1>
          <p className="lead">{L("थोड़ी बातें। थोड़ा खेल। हर दिन।", "A little talk. A little play. Every day.", "Thodi baatein. Thoda game. Har din.")}</p>
          <div className="wlbl">{L("अपनी भाषा चुनिए", "Choose your language", "Apni language chuniye")}</div>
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
        <h1>{L("आपका नाम?", "Your name?", "Aapka naam?")}</h1>
        
        <input
          className="winput"
          placeholder={L("जैसे: रमेश जी", "e.g. Ramesh ji", "jaise: Ramesh ji")}
          autoComplete="off"
          maxLength={24}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="btn green big" data-act="begin" style={{ minWidth: 230 }} onClick={() => begin(name)}>
          {L("शुरू करें", "Begin", "Shuru karein")} &rarr;
        </button>
        <p className="fine" style={{ maxWidth: 320 }}>{careStatus() === null ? L("आपकी आवाज़ समझने के लिए भेजी जाती है।", "Your voice is sent to be understood.", "Aapki awaaz samajhne ke liye bheji jaati hai.") : careStatus() ? L(
          "आपकी आवाज़ समझने के लिए भेजी जाती है। रिकॉर्डिंग सँभालकर रखी जाती हैं, ताकि आपके थेरेपिस्ट उन्हें सुन सकें।",
          "Your voice is sent to be understood. Your recordings are kept so your therapist can listen to them.",
          "Aapki awaaz samajhne ke liye bheji jaati hai. Recordings sambhal ke rakhi jaati hain, taaki aapke therapist unhe sun saken.",
        ) : L("आपकी आवाज़ समझने के लिए भेजी जाती है। तोतो छोटे नोट्स रखती है, रिकॉर्डिंग नहीं।", "Your voice is sent to be understood. Toto keeps short notes, not recordings.", "Aapki awaaz samajhne ke liye bheji jaati hai. Toto chhote notes rakhti hai, recording nahi.")}</p>
      </div>
    </div>
  );
}
