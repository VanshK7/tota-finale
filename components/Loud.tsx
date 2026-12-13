"use client";
import { useToto, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go } from "@/lib/actions";
import { record, measures, saveSession, unlockAudio, meterLevel } from "@/lib/audio";
import { L } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import Skip from "./Skip";
import { useRef, useState } from "react";

/* Strong Voice: loudness practice inspired by LSVT LOUD.
   Auto-calibrates to the room: a quiet first second sets the ambient level,
   and the strong zone floats a fixed margin above it, so any real mic works.
   The meter shows the live level and the label says exactly what is happening. */
const ZONE = 50;

export default function Loud({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [pct, setPct] = useState(0);
  const [time, setTime] = useState("15");
  const [rec, setRec] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [res, setRes] = useState<{ secs: number } | null>(null);
  const runRef = useRef(false);
  const strongRef = useRef(0);
  const lastRef = useRef(0);
  const ambRef = useRef<number | null>(null);

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setBlocked(false);
    setMsg(L("कमरा सुन रहे हैं… एक पल चुप रहिए", "Listening to your room… stay quiet for a second", "Kamra sun rahe hain… ek pal chup rahiye"));
    strongRef.current = 0; lastRef.current = 0; ambRef.current = null;
    try {
      const r = await record({
        raw: true, tag: { kind: "loud" },
        vad: false, fixedMs: 16000,
        onLevel: (lv, _thr, _v, el) => {
          if (el < 1000) { // calibration second: measure the room, not the player
            ambRef.current = ambRef.current == null ? lv : Math.min(ambRef.current, lv);
            if (el > 800) setMsg(L("ज़ोर से, थोड़ा और स्पष्ट बोलिए!", "Speak up, loud and clear!", "Zor se, thoda aur achhe se boliye!"));
            return;
          }
          const p = meterLevel(lv, ambRef.current);
          setPct(Math.round(p * 100));
          setTime(String(Math.max(0, 15 - Math.floor((el - 1000) / 1000))));
          document.documentElement.style.setProperty("--l", p.toFixed(3));
          if (p >= ZONE / 100) {
            const last = lastRef.current;
            if (last) strongRef.current += Math.min(el - last, 300);
            setMsg(L("वाह! तोतो सुन रहा है", "Lovely! Toto hears you", "Wah! Toto sun raha hai"));
          } else if (p < 0.15) setMsg(L("तोतो सुन रहा है… थोड़ी और आवाज़?", "Toto is listening… a little more voice?", "Toto sun raha hai… thodi aur awaaz?"));
          else setMsg(L("बढ़िया, बढ़ते रहिए", "Lovely, let it grow", "Badhiya, badhte rahiye"));
          lastRef.current = el;
        },
      });
      if (r.why === "cancel") { document.documentElement.style.setProperty("--l", "0"); setPct(0); setRec(false); runRef.current = false; return; }
      const secs = Math.round((strongRef.current / 1000) * 10) / 10;
      if (secs > (S.loudBest || 0)) S.loudBest = secs;
      r.annotate?.({ note: "Strong voice for " + secs.toFixed(1) + " s of 15" });
      S.today.loud = true; persist();
      saveSession(measures(r, 0), { src: "loud" });
      setRes({ secs });
      setMsg(secs >= 8 ? L("पूरा कमरा गूँज उठा!", "That filled the room!", "Poora kamra goonj utha!") : secs >= 4 ? L("अच्छा और मज़बूत।", "Good and strong.", "Achha aur mazboot.") : L("बहुत बढ़िया कोशिश।", "Lovely effort.", "Bahut badhiya koshish."));
      if (secs >= 8) { confetti(); buzz(20); }
    } catch { setBlocked(true); setMsg(L("माइक बंद है - माइक की अनुमति दीजिए, फिर टैप कीजिए", "Mic is blocked or unavailable - allow the microphone, then tap again", "Mic band hai - mic ki permission dijiye, phir tap kijiye")); }
    document.documentElement.style.setProperty("--l", "0");
    setPct(0); setRec(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("ज़ोर की आवाज़", "Strong voice", "Zor ki awaaz")}</div>
      <div className="sub">{L(GAME_TEXT.loud.hi, GAME_TEXT.loud.en, GAME_TEXT.loud.hinglish)}</div>
      <div className="card center">
        <div className="loudstage">
          <svg className="loudarc" viewBox="0 0 220 220" aria-hidden="true">
            <circle cx="110" cy="110" r="100" fill="none" stroke="var(--line)" strokeWidth="10" />
            <circle cx="110" cy="110" r="100" fill="none" stroke="#0A84FF" strokeWidth="10"
              strokeLinecap="round" strokeDasharray={`${(pct / 100) * 628} 628`} transform="rotate(-90 110 110)" style={{ transition: "stroke-dasharray .12s linear, stroke .2s" }} />
          </svg>
          <div className={"loudbird" + (pct >= ZONE ? " strong" : "")}><BirdArt pose="proud" width={150} /></div>
        </div>
        <div className="loudmeter" aria-hidden="true">
          <div className="loudmeter-fill" style={{ width: pct + "%" }} />
        </div>
        <div className="fine">{rec ? L("आपकी आवाज़, लाइव", "your voice, live", "Aapki awaaz, live") : L("जितनी ज़ोर की आवाज़, उतना भरता घेरा", "the louder you go, the more it fills", "Jitni zor ki awaaz, utna bharta ghera")}</div>
        <div className="loudtime" id="ltime">{res ? `${res.secs}${L("s ज़ोर", "s strong", "s zor")}` : rec ? time : "15s"}</div>
        <div className="miclabel" id="lmsg">{msg ?? L("टैप कीजिए, फिर ज़ोर से बोलिए", "Tap, then speak up", "Tap kijiye, phir zor se boliye")}</div>
        <button className={"mic" + (rec ? " rec" : "")} id="lmic" style={{ margin: "10px auto 0" }} onClick={play} aria-label={L("ज़ोर की आवाज़ शुरू कीजिए", "Start strong voice", "Strong voice shuru kijiye")}>
          <span className="lvl"></span><MicSvg />
        </button>
        {blocked && <div className="fine" style={{ marginTop: 6 }}>{L("आवाज़ नहीं आई। ब्राउज़र में इस साइट के लिए माइक की अनुमति देखिए।", "No sound came through. Check the browser's mic permission for this site.", "Awaaz nahi aayi. Browser mein is site ke liye mic ki permission dekhiye.")}</div>}
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>{L("आवाज़ का अभ्यास, LSVT LOUD से प्रेरित।", "Voice practice inspired by LSVT LOUD.", "Awaaz ka abhyas, LSVT LOUD se prerit.")}</div>
      <Skip from="loud" done={!!res} />
    </>
  );
}
