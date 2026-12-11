"use client";
import { useState } from "react";
import { useToto, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { L } from "@/lib/helpers";
import { Ic } from "@/lib/icons";

/* Tongue and jaw exercises, the oromotor half of the therapy this app is built
   around. The three targets a speech therapist works on are oromotor movement,
   voice and phonation, and prosody; the library had the other two and none of
   this one. Each move is one line a person can follow alone at home, with the
   reason under it so it does not read as filler.

   No microphone here on purpose: these moves are not measurable from audio in a
   way we could honestly score, and the app must never claim it saw something it
   did not. The person taps when the set is done. */

const MOVES: { hi: string; en: string; hing: string; why: { hi: string; en: string; hing: string } }[] = [
  {
    hi: "जीभ बाहर निकालिए, फिर मुँह के अंदर ले जाइए। दस बार।",
    en: "Stick your tongue out, then pull it back in. Ten times.",
    hing: "Jeebh bahar nikaliye, phir muh ke andar le jaiye. Das baar.",
    why: { hi: "जीभ की गति बोलने को साफ़ रखती है।", en: "Tongue movement helps keep speech clear.", hing: "Jeebh ki gati bolne ko saaf rakhti hai." },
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
    why: { hi: "यह दबाव निगलने और बोलने, दोनों में लगता है।", en: "That pressure is used in both swallowing and speaking.", hing: "Yeh dabav nigalne aur bolne, dono mein lagta hai." },
  },
  {
    hi: "मुँह धीरे-धीरे खोलिए और बंद कीजिए। दस बार।",
    en: "Open your mouth slowly and close it. Ten times.",
    hing: "Muh dheere-dheere kholiye aur band kijiye. Das baar.",
    why: { hi: "जबड़ा खुला और लचीला रहता है।", en: "The jaw stays open and loose.", hing: "Jabda khula aur lachila rehta hai." },
  },
  {
    hi: "होंठ गोल कीजिए जैसे ‘ऊ’, फिर फैलाइए जैसे ‘ई’। दस बार।",
    en: "Round your lips as if saying ‘oo’, then spread them as if saying ‘ee’. Ten times.",
    hing: "Honth gol kijiye jaise ‘oo’, phir phailaiye jaise ‘ee’. Das baar.",
    why: { hi: "होंठ आवाज़ को साफ़ आकार देते हैं।", en: "The lips give the voice its shape.", hing: "Honth awaaz ko saaf aakaar dete hain." },
  },
];

export default function Oromotor({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  const m = MOVES[i];

  const next = () => {
    buzz();
    if (i + 1 < MOVES.length) { setI(i + 1); return; }
    setDone(true);
    S.today.oromotor = true;
    persist();
    confetti();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", minHeight: "76vh", gap: 10 }}>
      <img className="mascot-xs" src="/tota_proud.webp" alt={L("तोतो", "Toto", "Toto")} style={{ alignSelf: "center" }} />
      <div className="sub">{L(GAME_TEXT.oromotor.hi, GAME_TEXT.oromotor.en, GAME_TEXT.oromotor.hinglish)}</div>
      {!done ? (
        <>
          <div className="card" style={{ padding: 18 }}>
            <div className="fine">{L("कसरत", "Move", "Kasrat")} {i + 1} / {MOVES.length}</div>
            <div style={{ fontSize: 20, lineHeight: 1.45, margin: "8px 0 10px" }}>{L(m.hi, m.en, m.hing)}</div>
            <div className="fine" style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
              <Ic n="heart" s={16} /><span>{L(m.why.hi, m.why.en, m.why.hing)}</span>
            </div>
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn green big" data-act="oromotor-next" onClick={next}>
              {i + 1 < MOVES.length ? L("अगली कसरत", "Next move", "Agli kasrat") : L("पूरा हुआ", "Done", "Poora hua")}
            </button>
          </div>
        </>
      ) : (
        <div className="card" style={{ padding: 18 }}>
          <div style={{ fontSize: 18, lineHeight: 1.5 }}>
            {L(
              "आज की कसरत पूरी। ऐसा अभ्यास गिरावट की गति धीमी रखता है और मांसपेशियों को काम में रखता है, बदलाव उलटता नहीं।",
              "That is the set done. Practice like this slows the decline and keeps the muscles in use. It does not reverse it.",
              "Aaj ki kasrat poori. Aisa abhyas girawat ki gati dheemi rakhta hai aur muscles ko kaam mein rakhta hai, badlav ulat-ta nahi.",
            )}
          </div>
        </div>
      )}
    </div>
  );
}
