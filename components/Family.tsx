"use client";
import { useToto, streak, dayKey, addDays, persist, toast, resetDemo } from "@/lib/store";
import { L, dayLetter } from "@/lib/helpers";
import { Ic } from "@/lib/icons";
import { peopleGraph } from "@/lib/memory";
import { useState } from "react";

export default function Family() {
  const { S } = useToto();
  const [famNote, setFamNote] = useState("");
  const first = S.name.split(" ")[0];
  const week = Array.from({ length: 7 }, (_, i) => { const dt = addDays(i - 6); return { k: dayKey(dt), n: dayLetter(dt.getDay()) }; });
  const people = peopleGraph(S.mem);

  const tabs = (
    <div className="seg">
      <button className="on">{L("परिवार", "Family", "Family")}</button>
      <a href="/therapist">{L("थेरेपिस्ट", "Therapist", "Therapist")}</a>
    </div>
  );

  const and = L(" और ", " and ", " aur ");
  const done = [
    S.today.aaah && L("आआआ गेम खेला", "played the aaah game", "aaah game khela"),
    S.today.read && L("पढ़कर सुनाया", "did their reading", "reading ki"),
  ].filter(Boolean);
  const n = S.today.turns;
  let wa: string;
  if (n || done.length) {
    const parts = [n ? L(`${n} बार बात की`, `chatted ${n} time${n > 1 ? "s" : ""}`, `${n} baar baat ki`) : "", done.length ? done.join(and) : ""].filter(Boolean).join(and);
    wa = L(`${first} का आज का दिन बहुत अच्छा रहा: उन्होंने ${parts}।`, `${first} had a lovely day: they ${parts}.`, `${first} ka aaj ka din bahut accha raha: unhone ${parts}.`);
  } else wa = L(`${first} ठीक हैं। उन्होंने आज के गेम अभी पूरे नहीं किए हैं।`, `${first} is doing well. They have not finished today's games yet.`, `${first} theek hain. Unhone aaj ke games abhi pure nahi kiye hain.`);
  return (
    <>
      <div className="sec">{L(`${first} का हफ़्ता`, `${first}'s week`, `${first} ka week`)}</div>
      {tabs}
      <div className="card">
        <h3 style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img className="mascot-xs" src="/tota_reading.png" alt="" style={{ width: 44, height: 44, objectFit: "contain" }} />
          <Ic n="flame" s={20} /> {L(`${streak()} दिन लगातार`, `${streak()}-day streak`, `${streak()}-day streak`)}
        </h3>
        <div className="dots7">
          {week.map((w) => (<div key={w.k}><i className={S.days[w.k] ? "on" : ""}>{S.days[w.k] ? "✓" : ""}</i>{w.n}</div>))}
        </div>
        <p style={{ margin: "10px 0 0", color: "var(--ink2)" }}>{L("आराम के दिन भी ठीक हैं।", "Rest days are fine.", "Rest days bhi theek hain.")}</p>
      </div>
      <div className="wa" style={{ marginTop: 14 }}>
        <small>{L("तोतो → आरव, आज शाम", "Toto → Aarav, this evening", "Toto → Aarav, aaj shaam")}</small>{wa}
        <p className="fine">{L("सिर्फ़ झलक है। इस डेमो में कुछ भेजा नहीं जाता।", "Preview only. Nothing is sent in this demo.", "Sirf preview hai. Is demo mein kuch bheja nahi jaata.")}</p>
      </div>
      <div className="card">
        <h3><Ic n="heart" s={20} /> {L("तोतो की यादों में जोड़िए", "Add to Toto's memory", "Toto ki yaadon mein jodiye")}</h3>

        <div className="note">
          <input maxLength={140} placeholder={L("जैसे: आरव की परीक्षा कल है", "e.g. Aarav's exam is tomorrow", "jaise: Aarav ka exam kal hai")} value={famNote} onChange={(e) => setFamNote(e.target.value)} />
          <button className="btn green" onClick={() => {
            const v = famNote.trim();
            if (v) { S.mem.push({ fact: v, kind: "family", src: "family", who: "Aarav", fresh: true }); persist(); toast(L("तोतो यह याद रखेगी", "Toto will remember this", "Toto yeh yaad rakhegi")); setFamNote(""); }
          }}>{L("जोड़ें", "Add", "Add karein")}</button>
        </div>
      </div>
      {people.length > 0 && (
        <div className="card">
          <h3><Ic n="heart" s={20} /> {L("लोग और जगहें जिनके बारे में तोतो ने सुना है", "People and places Toto has heard about", "Log aur jagahein jinke baare mein Toto ne suna hai")}</h3>
          {people.slice(0, 6).map((p) => (
            <p key={p.name} style={{ margin: "6px 0" }}><b>{p.name}</b> <span className="chip talk">{p.count} {p.count === 1 ? L("याद", "memory", "yaad") : L("यादें", "memories", "yaadein")}</span></p>
          ))}
        </div>
      )}
      <p className="fine center"><button className="typebtn" onClick={resetDemo}>⟳ {L("डेमो फिर से शुरू करें", "Restart demo", "Demo phir se shuru karein")}</button></p>
    </>
  );
}
