"use client";
import { useToto, streak, dayKey, addDays } from "@/lib/store";
import { closeSheet } from "@/lib/actions";
import { L, lastTalkedAbout } from "@/lib/helpers";

export default function Sheets() {
  const { S, ui } = useToto();
  if (!ui.sheet) return null;
  const n = streak(), first = S.name.split(" ")[0];
  const week = Array.from({ length: 7 }, (_, i) => { const dt = addDays(i - 6); return { k: dayKey(dt), d: ["S", "M", "T", "W", "T", "F", "S"][dt.getDay()] }; });
  if (ui.sheet.kind === "streak") {
    return (
      <div id="sheet">
        <div className="in center">
          <img className="mascot-sm" src="/tota_flying.png" alt={L("खुशी से उड़ती तोतो", "Toto flying with joy", "Khushi se udti Toto")} style={{ width: 150 }} />
          <div className="bignum">{n}</div>
          <div className="bigsub">{L("दिन लगातार", "days together", "days saath mein")}</div>
          <div className="dots7" style={{ maxWidth: 340, margin: "18px auto 0" }}>
            {week.map((w) => (<div key={w.k}><i className={S.days[w.k] ? "on" : ""}>{S.days[w.k] ? "✓" : ""}</i>{w.d}</div>))}
          </div>
          <p className="center" style={{ fontSize: 19, color: "var(--ink2)", margin: "18px 0 0" }}>
            {n > 0
              ? L(`वाह ${first} जी! आप हर दिन आते हैं, यही सबसे बड़ी बात है।`, `Wonderful, ${first} ji! Every day you show up matters.`, `Wonderful, ${first} ji! Aap roz aate hain, yehi sabse badi baat hai.`)
              : L("आइए आज शुरू करें।", "Let us begin today.", "Chaliye aaj shuru karte hain.")}
            {" "}{L("आराम के दिन भी बिल्कुल ठीक हैं।", "Rest days are always fine.", "Rest days bhi bilkul theek hain.")}
          </p>
          <button className="btn green big" style={{ width: "100%", marginTop: 18 }} onClick={() => closeSheet(false)}>{L("आगे बढ़िए", "Continue", "Continue")}</button>
        </div>
      </div>
    );
  }
  return (
    <div id="sheet">
      <div className="in">
        <img className="mascot-sm" src="/tota_flying.png" alt={L("खुशी से उड़ती तोतो", "Toto flying with joy", "Khushi se udti Toto")} />
        <h2>{L(`शाबाश ${first} जी!`, `Well done, ${first}!`, `Shabash ${first} ji!`)}</h2>
        <p className="center" style={{ fontSize: 18, color: "var(--ink2)", margin: "6px 0 14px" }}>
          {S.lang === "hi" ? <>आज का पूरा प्लान हो गया। लगातार <b>{n} दिन</b>।</>
            : S.lang === "hinglish" ? <>Aaj ka poora plan ho gaya. Lagatar <b>{n} days</b>.</>
            : <>All of today&#39;s goals are done. <b>{n} days</b> in a row.</>}
        </p>
        <div className="wa">
          <small>{L("परिवार के लिए संदेश · आरव के लिए", "Message to the family · for Aarav", "Family ke liye message · Aarav ke liye")}</small>
          {L(
            `तोतो: ${first} ने आज का पूरा प्लान कर लिया और ${n} दिन से लगातार आ रहे हैं। आज उन्होंने ${lastTalkedAbout()} के बारे में बात की। आपका एक छोटा सा संदेश उनका दिन बना देगा।`,
            `Toto: ${first} finished all of today's goals and is on a ${n}-day streak. Today they talked about ${lastTalkedAbout()}. A short message from you would make their day.`,
            `Toto: ${first} ne aaj ka poora plan kar liya aur ${n} din se lagatar aa rahe hain. Aaj unhone ${lastTalkedAbout()} ke baare mein baat ki. Aapka ek chhota sa message unka din bana dega.`,
          )}
        </div>
        <p className="fine">{L("सिर्फ़ झलक है। असली ऐप में यह परिवार के WhatsApp पर जाएगा। इस डेमो में कुछ नहीं भेजा गया।", "Preview only. In the real app this goes to the family's WhatsApp. Nothing was sent in this demo.", "Sirf preview hai. Real app mein yeh family ke WhatsApp pe jayega. Is demo mein kuch nahi bheja gaya.")}</p>
        <button className="btn green big" style={{ width: "100%", marginTop: 14 }} onClick={() => closeSheet(true)}>{L("आगे बढ़िए", "Continue", "Continue")}</button>
      </div>
    </div>
  );
}
