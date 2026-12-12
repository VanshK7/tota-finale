"use client";
import BirdArt from "./BirdArt";
import { useToto, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go, checkDone } from "@/lib/actions";
import { record, measures, saveSession, unlockAudio } from "@/lib/audio";
import { listen, NoKeyError, CapError } from "@/lib/api";
import { clamp, normT, wdist, sleep, L } from "@/lib/helpers";
import { Ic, MicSvg } from "@/lib/icons";
import { useRef, useState } from "react";
import { keepClip } from "@/lib/recordings";

// Four sentences per language: two about the person's own day, one about family,
// one articulation line. Plain and short, nothing clinical, nothing promised.
const SENTENCES: Record<"hi" | "hing" | "en", string[]> = {
  hi: ["आज मौसम बहुत सुहाना है", "मेरा पोता रोज़ मुझे फ़ोन करता है", "सुबह की चाय और पोहा सबसे अच्छा नाश्ता है", "चंदू के चाचा ने चांदी की चम्मच से चटनी चटाई"],
  hing: ["Aaj mausam bahut suhana hai", "Mera pota roz mujhe phone karta hai", "Subah ki chai aur poha sabse achha nashta hai", "Chandu ke chacha ne chandi ki chamach se chatni chatayi"],
  en: ["The morning sun is warm and bright", "I spoke with my grandson today", "My family is my greatest joy", "A slow walk after breakfast feels lovely"],
};

export default function ReadAloud({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const lk = S.lang === "hi" ? "hi" : S.lang === "hinglish" ? "hing" : "en";
  const [msg, setMsg] = useState<string | null>(null);
  const [rec, setRec] = useState(false);
  const [busyCls, setBusyCls] = useState(false);
  const [marks, setMarks] = useState<("ok" | "miss" | null)[]>([]);
  const [res, setRes] = useState<{ stars: number } | null>(null);
  const micRef = useRef<HTMLButtonElement>(null);
  const runRef = useRef(false);
  const stopRef = useRef<{ stop: () => void } | null>(null);
  /* The practice set comes from the person's own words when there are enough of
     them, so what they read aloud is something they actually said. Nothing is
     invented and nothing is paraphrased: each line is a transcript of their own
     turn. With fewer than two usable turns the library set is used and the screen
     says so, rather than pretending the words are theirs. */
  /* The script has to match the language being read. The list was filtered by
     length only, so switching to English offered a Devanagari sentence under the
     heading "From your own words": a person asked to read a script they are not
     reading in. Devanagari for Hindi, Latin for English and Hinglish; when nothing
     of theirs matches, the library sentence and its honest label take over. */
  const wantDeva = lk === "hi";
  const scriptOk = (t: string) => (/[\u0900-\u097F]/.test(t) ? wantDeva : !wantDeva);
  const own = (S.chat || [])
    .filter((m) => m.role === "user" && m.text && m.text.trim().split(/\s+/).length >= 3 && m.text.trim().length <= 90 && scriptOk(m.text))
    .map((m) => m.text.trim());
  const uniq = Array.from(new Set(own)).reverse();
  const useOwn = uniq.length >= 2;
  const pool = useOwn ? uniq.slice(0, 4) : SENTENCES[lk];
  const sentence = pool[S.readIdx % pool.length];
  const words = sentence.split(" ");
  const shown = msg ?? L("टैप कीजिए और पढ़िए", "Tap and read", "Tap kijiye aur padhiye");
  /* Say where the sentence came from, so a library line never passes as theirs. */
  const source = useOwn
    ? L("आपके अपने शब्दों से", "From your own words", "Aapke apne shabdon se")
    : L("अभ्यास के लिए तैयार वाक्य, क्योंकि अभी आपके शब्द कम हैं", "A ready sentence, because there are not enough of your own words yet", "Abhyas ke liye taiyar vakya, kyunki abhi aapke shabd kam hain");

  const play = async () => {
    if (runRef.current) { stopRef.current?.stop(); return; }
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setBusyCls(false); setRes(null); setMarks([]);
    setMsg(L("पढ़ रहे हैं…", "Reading…", "Padh rahe hain…"));
    try {
      const r = await record({
        onStop: (c) => { stopRef.current = c; },
        onLevel: (lv) => micRef.current?.style.setProperty("--l", (1 + clamp(lv * 9, 0, 0.35)).toFixed(2)),
      });
      if (r.spoke) void keepClip("read", r);
      stopRef.current = null; setRec(false); setBusyCls(true);
      setMsg(L("सुन रहे हैं…", "Listening…", "Sun rahe hain…"));
      if (!r.spoke) { setMsg(L("एक बार फिर, थोड़ा ज़ोर से", "Once more, a bit louder", "Ek baar phir, thoda zor se")); setBusyCls(false); runRef.current = false; return; }
      const out = await listen(r, lk === "en" ? "en-IN" : "hi-IN");
      const heard = [...new Set([out.engines.sarvam, out.engines.gemini, out.text].filter(Boolean).flatMap((x: string) => normT(x).split(" ")))];
      const ref = sentence.split(" "); let ok = 0;
      const newMarks: ("ok" | "miss")[] = ref.map((w) => {
        const hit = heard.some((h) => wdist(normT(w), h) < 0.34);
        if (hit) ok++;
        return hit ? "ok" : "miss";
      });
      for (let i = 0; i < newMarks.length; i++) {
        const ii = i;
        setTimeout(() => setMarks((m) => { const c = [...m]; c[ii] = newMarks[ii]; return c; }), i * 140);
      }
      const frac = ok / ref.length, stars = frac >= 0.7 ? 3 : frac >= 0.4 ? 2 : 1;
      const m = measures(r, normT(out.text).split(" ").length); saveSession(m, { src: "read" });
      S.today.read = true; S.readIdx++; persist();
      await sleep(ref.length * 140 + 200);
      setRes({ stars });
      setMsg(L("फिर पढ़ने के लिए टैप कीजिए", "Tap to read again", "Phir padhne ke liye tap kijiye"));
      setBusyCls(false);
      if (stars >= 2) { confetti(); buzz(20); }
      checkDone();
    } catch (e) {
      setRec(false); setBusyCls(false);
      setMsg(e instanceof CapError ? e.message : e instanceof NoKeyError
        ? L("आवाज़ अभी आराम कर रही है", "Voice is resting", "Awaaz abhi rest kar rahi hai")
        : L("कुछ गड़बड़ हुई, फिर टैप कीजिए", "Something went wrong, tap to retry", "Kuch gadbad hui, phir tap kijiye"));
    }
    runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("पढ़कर सुनाइए", "Read Aloud", "Padhkar sunaiye")}</div>
      <div className="sub">{L(GAME_TEXT.read.hi, GAME_TEXT.read.en, GAME_TEXT.read.hinglish)}</div>
      <div className="fine" style={{ marginBottom: 6 }}>{source}</div>
      <div className="card center">
        <div className="mascot-sm"><BirdArt width={96} /></div>
        <div className="sent" id="sent">
          {words.map((w, i) => (<span key={i} className={marks[i] || ""}>{w} </span>))}
        </div>
        <button className={"mic" + (rec ? " rec" : "") + (busyCls ? " busy" : "")} id="rmic" ref={micRef} style={{ margin: "10px auto 0" }} onClick={play} aria-label={L("पढ़ना शुरू कीजिए", "Tap and read", "Tap karke padhiye")}>
          <span className="lvl"></span><MicSvg />
        </button>
        <div className="miclabel" id="rmsg" style={{ marginTop: 8 }}>{shown}</div>
        <div id="rres">
          {res && (
            <>
              <div className="stars">
                {[1, 2, 3].map((i) => (<b key={i} className={i <= res.stars ? "" : "off"}><Ic n="star" s={40} /></b>))}
              </div>
              <div className="big">{L(["अच्छा प्रयास!", "बहुत अच्छा पढ़ा!", "शानदार!"][res.stars - 1], ["Good effort!", "Great reading!", "Wonderful!"][res.stars - 1], ["Achha prayas!", "Bahut achha padha!", "Shandar!"][res.stars - 1])}</div>
            </>
          )}
        </div>
      </div>
      <div className="center" style={{ marginTop: 12 }}>
        <button className="btn ghost" onClick={() => { S.readIdx++; persist(); setMarks([]); setRes(null); setMsg(null); }}>{L("अगला वाक्य →", "Next sentence →", "Agla vakya →")}</button>
      </div>
    </>
  );
}
