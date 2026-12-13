"use client";
import { useState } from "react";
import { useToto, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go } from "@/lib/actions";
import { L } from "@/lib/helpers";
import BirdArt from "./BirdArt";
import Skip from "./Skip";

/* Tongue, jaw and lip warm-ups: the oromotor part of speech practice, next to
   voice and melody. No microphone on purpose. These moves cannot be measured from
   sound without guessing, and the app must never claim it saw something it did
   not, so the person taps when each move is done. Today is marked done once the
   whole set has been walked through. */
type Move = { hi: string; en: string; hing: string; why: { hi: string; en: string; hing: string } };
const MOVES: Move[] = [
  {
    hi: "जीभ बाहर निकालिए, फिर मुँह के अंदर ले जाइए। दस बार।",
    en: "Stick your tongue out, then pull it back in. Ten times.",
    hing: "Jeebh bahar nikaliye, phir muh ke andar le jaiye. Das baar.",
    why: { hi: "जीभ की चाल से बोलना साफ़ रहता है।", en: "Tongue movement helps keep speech clear.", hing: "Jeebh ki chaal se bolna saaf rehta hai." },
  },
  {
    hi: "जीभ को दाएँ कोने तक ले जाइए, फिर बाएँ कोने तक। दस बार।",
    en: "Move your tongue to the right corner, then the left. Ten times.",
    hing: "Jeebh ko daayein kone tak le jaiye, phir baayein kone tak. Das baar.",
    why: { hi: "जीभ के किनारे की मांसपेशियाँ काम में रहती हैं।", en: "The muscles at the sides of the tongue stay in use.", hing: "Jeebh ke kinare ki muscles kaam mein rehti hain." },
  },
  {
    hi: "जीभ को तालू से लगाइए, दबाइए, फिर छोड़िए। दस बार।",
    en: "Press your tongue up against the roof of your mouth, then let go. Ten times.",
    hing: "Jeebh ko taalu se lagaiye, dabaiye, phir chhodiye. Das baar.",
    why: { hi: "यही ज़ोर बोलने और निगलने, दोनों में लगता है।", en: "That push is used in both speaking and swallowing.", hing: "Yeh zor bolne aur nigalne, dono mein lagta hai." },
  },
  {
    hi: "मुँह धीरे-धीरे खोलिए और बंद कीजिए। दस बार।",
    en: "Open your mouth slowly and close it. Ten times.",
    hing: "Muh dheere-dheere kholiye aur band kijiye. Das baar.",
    why: { hi: "जबड़ा खुला और ढीला रहता है।", en: "The jaw stays open and loose.", hing: "Jabda khula aur dheela rehta hai." },
  },
  {
    hi: "होंठ गोल कीजिए जैसे ‘ऊ’, फिर फैलाइए जैसे ‘ई’। दस बार।",
    en: "Round your lips as if saying ‘oo’, then spread them as if saying ‘ee’. Ten times.",
    hing: "Honth gol kijiye jaise ‘oo’, phir phailaiye jaise ‘ee’. Das baar.",
    why: { hi: "होंठों से आवाज़ को साफ़ आकार मिलता है।", en: "The lips give the voice its shape.", hing: "Honth awaaz ko saaf aakaar dete hain." },
  },
];

export default function Oromotor({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  const m = MOVES[i];
  const last = i + 1 === MOVES.length;

  const next = () => {
    buzz();
    if (!last) { setI(i + 1); return; }
    setDone(true);
    S.today.oromotor = true;
    persist(); confetti();
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("मुँह की कसरत", "Mouth warm-up", "Muh ki kasrat")}</div>
      <div className="sub">{L(GAME_TEXT.oromotor.hi, GAME_TEXT.oromotor.en, GAME_TEXT.oromotor.hinglish)}</div>
      <div className="card center">
        <BirdArt pose={done ? "proud" : "stretching"} width={110} />
        {!done ? (
          <>
            <div className="dots7" style={{ justifyContent: "center", marginTop: 6 }} aria-label={`${i + 1} / ${MOVES.length}`}>
              {MOVES.map((_, k) => <span key={k} className={"d7" + (k < i ? " on" : "")} />)}
            </div>
            <div className="movetext" key={i}>{L(m.hi, m.en, m.hing)}</div>
            <div className="fine">{L(m.why.hi, m.why.en, m.why.hing)}</div>
            <button className="btn green big" style={{ marginTop: 16, minWidth: 220 }} onClick={next}>
              {last ? L("पूरा हुआ", "All done", "Poora hua") : L("हो गया, अगली", "Done, next one", "Ho gaya, agli")}
            </button>
          </>
        ) : (
          <>
            <div className="movetext">{L("शाबाश। मुँह की कसरत पूरी हुई।", "Well done. Your mouth is warmed up.", "Shabaash. Muh ki kasrat poori hui.")}</div>
            <div className="fine">{L("रोज़ की छोटी कसरत से मांसपेशियाँ काम में रहती हैं।", "A little every day keeps the muscles in use.", "Roz ki chhoti kasrat se muscles kaam mein rehti hain.")}</div>
            <button className="btn green big" style={{ marginTop: 16, minWidth: 220 }} onClick={() => go("play")}>{L("हो गया", "Done", "Ho gaya")}</button>
          </>
        )}
      </div>
      <Skip from="oromotor" done={done} />
    </>
  );
}
