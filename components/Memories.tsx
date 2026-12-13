"use client";
import { useToto } from "@/lib/store";
import { Ic, KIND_ICON } from "@/lib/icons";
import { useEffect } from "react";
import { persist, memText } from "@/lib/store";
import { L, normT } from "@/lib/helpers";

/* Toto's memory book, grouped by the parts of a life.
   Everything here came from a real conversation or the family, and says so. */
const GROUP_LABEL: Record<string, [string, string, string]> = {
  family: ["जिन्हें आप प्यार करते हैं", "People you love", "Jinhein aap pyaar karte hain"],
  food: ["पसंदीदा खाना", "Favourite foods", "Pasandida khaana"],
  music: ["जो गाने आप गुनगुनाते हैं", "Music you hum", "Jo gaane aap gun gunate hain"],
  place: ["दिल की जगहें", "Places in your heart", "Dil ki jaghein"],
  health: ["सेहत की बातें", "Health notes", "Sehat ki baatein"],
  routine: ["आपकी दिनचर्या", "Your routines", "Aapki dincharya"],
  other: ["छोटी-छोटी बातें", "Little things", "Chhoti-chhoti baatein"],
};
const GROUPS: string[] = ["family", "food", "music", "place", "health", "routine", "other"];
const glabel = (k: string) => { const l = GROUP_LABEL[k] || GROUP_LABEL.other; return L(l[0], l[1], l[2]); };

export default function Memories() {
  const { S } = useToto();
  // New memories stay highlighted while the book is open and are marked seen on leaving.
  useEffect(() => () => {
    let changed = false;
    S.mem.forEach((m) => { if (m.fresh) { delete m.fresh; changed = true; } });
    if (changed) persist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const src: Record<string, [string, string]> = { talk: [L("बातचीत में सुना", "Heard in chat", "Baat-cheet mein suna"), "talk"], family: [L("परिवार से", "From family", "Parivaar se"), "family"], doctor: [L("डॉक्टर से", "From doctor", "Doctor se"), "doctor"] };
  const byKind: Record<string, typeof S.mem> = {};
  S.mem.forEach((m) => { (byKind[m.kind] = byKind[m.kind] || []).push(m); });
  const groups = GROUPS.filter((k) => byKind[k]?.length);
  Object.keys(byKind).forEach((k) => { if (!GROUPS.includes(k)) groups.push(k); });
  return (
    <>
      <div className="sec">{L("तोतो की यादों की किताब", "Toto's memory book", "Toto ki yaadon ki kitaab")}</div>
      <div className="memhero">
        <img className="mascot-xs" src="/tota_reading.png" alt={L("तोतो और उनकी यादों की किताब", "Toto with her memory book", "Toto aur unki yaadon ki kitaab")} />
        <p>{S.mem.length
          ? (S.lang === "en"
            ? <>I keep <b>{S.mem.length} little {S.mem.length === 1 ? "thing" : "things"}</b> about you safe.</>
            : S.lang === "hi"
            ? <>आपके बारे में <b>{S.mem.length} छोटी {S.mem.length === 1 ? "बात" : "बातें"}</b> मैंने सँभाल कर रखी हैं।</>
            : <>Aapke baare mein <b>{S.mem.length} chhoti {S.mem.length === 1 ? "baat" : "baatein"}</b> maine sambhal kar rakhi hain.</>)
          : L("अभी कुछ नहीं। तोतो से बात कीजिए, यह किताब भर जाएगी।", "Nothing yet. Talk to Toto and this book fills up.", "Abhi kuch nahi. Toto se baat kijiye, yeh kitaab bhar jayegi.")}</p>
      </div>
      {groups.map((k) => (
        <div key={k} className="memgroup">
          <div className="memghead"><span className={"memgic k-" + k}><Ic n={KIND_ICON[k] || "heart"} s={17} /></span>{glabel(k)}</div>
          <div style={{ marginTop: 6 }}>
            {[...byKind[k]].reverse().map((m, i) => (
              <div key={i} className={"mem" + (m.fresh ? " new" : "")}>
                <div>
                  <b>{memText(m)}</b>
                  <span className={"chip " + (src[m.src]?.[1] || "talk")}>
                    {src[m.src]?.[0] || "Heard in chat"}{m.src !== "talk" && m.who ? " · " + m.who : ""}
                  </span>
                  {m.sensitive && <span className="chip sample">{L("संवेदनशील: तोतो खुद नहीं छेड़ेगा", "Sensitive: Toto will not bring it up", "Sensitive: Toto khud nahi chhedega")}</span>}
                </div>
                {m.src === "talk" && (
                  <button className="typebtn memrm" onClick={() => { const at = S.mem.indexOf(m); if (at >= 0) { S.mem.splice(at, 1); delete S.ledger[normT(m.fact)]; persist(); } }}>
                    {L("हटाएँ", "Remove", "Hataein")}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
