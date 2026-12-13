"use client";
import { useToto, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go } from "@/lib/actions";
import { record, measures, saveSession, unlockAudio, isMicDenied } from "@/lib/audio";
import { listen, NoKeyError, CapError } from "@/lib/api";
import { clamp, normT, L } from "@/lib/helpers";
import Skip from "./Skip";
import { MicSvg } from "@/lib/icons";
import { useEffect, useRef, useState } from "react";

const CATS = [
  { hi: "फलों के नाम", hing: "Phalon ke naam", en: "Fruits" },
  { hi: "शहरों के नाम", hing: "Shehron ke naam", en: "Cities" },
  { hi: "फूलों के नाम", hing: "Phoolon ke naam", en: "Flowers" },
  { hi: "मिठाइयों के नाम", hing: "Mithaiyon ke naam", en: "Sweets" },
];

export default function Fluency({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [time, setTime] = useState("20");
  const [rec, setRec] = useState(false);
  const [busyCls, setBusyCls] = useState(false);
  const [res, setRes] = useState<{ n: number; toks: string[] } | null>(null);
  const micRef = useRef<HTMLButtonElement>(null);
  const runRef = useRef(false);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);
  // Pinned for this visit: the saved index moves on once a round finishes, and the
  // category on screen must not change under the result.
  const [catIdx] = useState(S.fluIdx);
  const c = CATS[catIdx % CATS.length];

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setMsg(L("बोलते रहिए…", "Keep going…", "Bolte rahiye…"));
    try {
      const r = await record({
        tag: { kind: "fluency", prompt: c.en },
        vad: false, fixedMs: 20000,
        onLevel: (lv, _t, _v, el) => {
          setTime(String(Math.max(0, 20 - Math.floor(el / 1000))));
          micRef.current?.style.setProperty("--l", (1 + clamp(lv * 9, 0, 0.35)).toFixed(2));
        },
      });
      if (r.why === "cancel") { runRef.current = false; return; }
      setRec(false); setBusyCls(true); setMsg(L("गिन रहे हैं…", "Counting…", "Gin rahe hain…"));
      const out = await listen(r);
      if (!aliveRef.current) { runRef.current = false; return; }
      const toks = [...new Set(normT(out.text || "").split(" ").filter((w) => w.length > 1))];
      const n = toks.length, m = measures(r, n); saveSession(m, { src: "fluency" });
      r.annotate?.({ heard: out.text || "", note: n + " different words in 20 s" });
      S.today.fluency = true; S.fluIdx++; persist();
      setRes({ n, toks });
      setMsg(L("नई श्रेणी के लिए वापस जाइए", "Go back for a new category", "Nayi category ke liye wapas jaiye"));
      if (n >= 6) { confetti(); buzz(20); }
    } catch (e) { setMsg(e instanceof CapError ? e.message : e instanceof NoKeyError ? L("आवाज़ अभी आराम कर रही है", "Voice is resting", "Awaaz abhi rest kar rahi hai")
      : isMicDenied(e) ? L("कृपया माइक की अनुमति दीजिए", "Please allow the mic", "Kripya mic ki permission dijiye")
      : L("कुछ गड़बड़ हुई, फिर टैप कीजिए", "Something went wrong, tap to retry", "Kuch gadbad hui, phir tap kijiye")); }
    setRec(false); setBusyCls(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("चीज़ों के नाम", "Name things", "Cheezon ke naam")}</div>
      <div className="sub">{L(GAME_TEXT.fluency.hi, GAME_TEXT.fluency.en, GAME_TEXT.fluency.hinglish)}</div>
      <div className="card center">
        <div className="big" style={{ fontSize: 34, margin: "8px 0" }}>{S.lang === "hi" ? c.hi : S.lang === "hinglish" ? c.hing : c.en}</div>
        <div className="orbwrap" style={{ height: 150 }}>
          <div className="t" id="ftime" style={{ position: "static", fontSize: 64 }}>{time}</div>
        </div>
        <button className={"mic" + (rec ? " rec" : "") + (busyCls ? " busy" : "")} id="fmic" ref={micRef} style={{ margin: "0 auto" }} onClick={play}>
          <span className="lvl"></span><MicSvg />
        </button>
        <div className="miclabel" id="fmsg" style={{ marginTop: 8 }}>{msg ?? L("शुरू करने के लिए टैप कीजिए", "Tap to start", "Shuru karne ke liye tap kijiye")}</div>
        <div id="fres">
          {res && (
            <>
              <div className="big" style={{ fontSize: 40 }}>{res.n} {L("शब्द", "words", "shabd")}</div>
              <p className="center" style={{ color: "var(--ink2)", fontSize: 17 }}>{res.toks.slice(0, 12).join(" · ")}</p>
            </>
          )}
        </div>
      </div>
      <Skip from="fluency" done={!!res} />
    </>
  );
}
