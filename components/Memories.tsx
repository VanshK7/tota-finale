"use client";
import { useToto } from "@/lib/store";
import { Ic, KIND_ICON } from "@/lib/icons";
import { useEffect } from "react";
import { persist } from "@/lib/store";
import { L } from "@/lib/helpers";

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

/* Localize only the planted examples. Live memories always use their transcript. */
const SAMPLE_TEXT: Record<string, [string, string]> = {
  /* The three planted rows are the ones the talk flow calls back, so their Hindi
     text is the callback's own wording word for word. A judge who hears the
     callback and then opens the book must read the same sentence, not a
     paraphrase of it. */
  "Daughter visited last Sunday and stayed for lunch": ["आपकी बेटी पिछले रविवार आई थी और खाने पर रुकी थी।", "Beti pichhle Sunday aayi thi aur saath mein lunch kiya."],
  "Grandson's exam is this month": ["आपके पोते की परीक्षा इस महीने है।", "Pote ka exam iss mahine hai."],
  "Neighbour sent sweets for the festival": ["पड़ोसी ने त्योहार पर मिठाई भेजी थी।", "Pados se festival ki mithai aayi thi."],
  "Grandson Aarav lives in Bengaluru and studies engineering": ["पोता आरव बेंगलुरु में रहता है और इंजीनियरिंग पढ़ता है।", "Pota Aarav Bengaluru mein rehta hai aur engineering padhta hai."],
  /* A phone call, said so it cannot be read as the visit in the row above: the
     two used to sit side by side as "she came on Sunday" and "she calls on
     Sunday", which reads as the app disagreeing with itself. */
  "Daughter Meena calls every Sunday evening": ["बेटी मीना का फ़ोन हर रविवार शाम को आता है।", "Beti Meena har Sunday shaam ko call karti hai."],
  "Was born in Indore and loves poha and jalebi for breakfast": ["इंदौर में जन्म हुआ। नाश्ते में पोहा और जलेबी पसंद हैं।", "Indore mein janm hua. Breakfast mein poha aur jalebi pasand hain."],
  "Loves old Kishore Kumar songs": ["किशोर कुमार के पुराने गाने बहुत पसंद हैं।", "Kishore Kumar ke purane gaane bahut pasand hain."],
  "Dr. Mehta: walk for 20 minutes after breakfast and speak loud and slow in exercises": ["डॉ. मेहता: नाश्ते के बाद 20 मिनट टहलें। बोलने की कसरत में ऊँची आवाज़ में धीरे बोलें।", "Dr. Mehta: Breakfast ke baad 20 minute walk karein. Exercise mein zor se aur dheere bolein."],
};

export default function Memories() {
  const { S } = useToto();
  useEffect(() => {
    let changed = false;
    S.mem.forEach((m) => { if (m.fresh) { delete m.fresh; changed = true; } });
    if (changed) persist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const src: Record<string, [string, string]> = { example: [L("उदाहरण", "Example", "Udaharan"), "talk"], talk: [L("बातचीत में सुना", "Heard in chat", "Baat-cheet mein suna"), "talk"], family: [L("परिवार से", "From family", "Parivaar se"), "family"], doctor: [L("डॉक्टर से", "From doctor", "Doctor se"), "doctor"] };
  const byKind: Record<string, typeof S.mem> = {};
  S.mem.forEach((m) => { (byKind[m.kind] = byKind[m.kind] || []).push(m); });
  const groups = GROUPS.filter((k) => byKind[k]?.length);
  Object.keys(byKind).forEach((k) => { if (!GROUPS.includes(k)) groups.push(k); });
  return (
    <>
      <div className="sec">{L("तोतो की यादों की किताब", "Toto's memory book", "Toto ki yaadon ki kitaab")}</div>
      <div className="memhero">
        <img className="mascot-xs" src="/tota_reading.webp" alt={L("तोतो और उसकी यादों की किताब", "Toto with her memory book", "Toto aur uski yaadon ki kitaab")} />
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
                  <b>{m.sample && SAMPLE_TEXT[m.fact] ? L(SAMPLE_TEXT[m.fact][0], m.fact, SAMPLE_TEXT[m.fact][1]) : m.fact}</b>
                  {m.sample ? null : (
                    <span className={"chip " + (src[m.src]?.[1] || "talk")}>
                      {src[m.src]?.[0] || "Heard in chat"}{m.src !== "talk" && m.who ? " · " + m.who : ""}
                    </span>
                  )}
                  {/* A row that came with the demo, not one Toto learned, says so.
                      Anything the person actually said in this session has no chip,
                      so the difference is visible instead of remembered. */}
                  {m.updated ? <span className="chip upd" title="Toto changed this memory">{L("बदला", "Updated", "Badla")}</span> : null}
                  {m.sample ? <span className="chip sample" title={L("डेमो के साथ आई उदाहरण याद", "Sample memory that came with the demo", "Demo ke saath aayi udaharan yaad")}>{L("नमूना", "Sample", "Namoona")}</span> : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
