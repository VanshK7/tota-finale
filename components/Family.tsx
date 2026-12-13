"use client";
import { useToto, streak, dayKey, addDays, persist, toast, resetDemo } from "@/lib/store";
import { daily, sparkGeom, L, exName, dayLetter } from "@/lib/helpers";
import { buildReportHtml } from "@/lib/report";
import { Ic } from "@/lib/icons";
import { peopleGraph } from "@/lib/memory";
import { reasonText } from "@/lib/safety";
import { useState } from "react";

export default function Family() {
  const { S, ui } = useToto();
  const [famNote, setFamNote] = useState("");
  const [docNote, setDocNote] = useState("");
  const [report, setReport] = useState("");
  const first = S.name.split(" ")[0];
  const d = daily();
  const last = (k: "loud" | "pace" | "pause" | "aaah") => { const x = [...d].reverse().find((r) => r[k] != null); return x ? x[k] : null; };
  const week = Array.from({ length: 7 }, (_, i) => { const dt = addDays(i - 6); return { k: dayKey(dt), n: dayLetter(dt.getDay()) }; });
  const people = peopleGraph(S.mem);
  const fam = (S.famMode || ui.famMode || "family") === "family";
  const setFam = (m: string) => { S.famMode = m; persist(); };

  const spark = (k: "loud" | "pace" | "pause" | "aaah", col: string) => {
    const g = sparkGeom(d.map((r) => r[k]));
    if (!g) return <svg viewBox="0 0 130 44"></svg>;
    return (
      <svg viewBox={`0 0 ${g.w} ${g.h}`}>
        <path d={`${g.d} L${g.lx} ${g.h} L${g.x0} ${g.h}Z`} fill={col} opacity={0.12} />
        <path d={g.d} stroke={col} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={g.lx} cy={g.ly} r={4.5} fill={col} />
      </svg>
    );
  };
  const locale = S.lang === "hi" ? "hi-IN" : "en-IN";
  const row = (t: string, sub: string, k: "loud" | "pace" | "pause" | "aaah", col: string, unit: string, dec = 0) => {
    const v = last(k);
    return (
      <div className="spark" key={k}>
        <div className="l"><b>{t}</b><span>{sub}</span></div>
        {spark(k, col)}
        <div className="v">{v == null ? "–" : v.toFixed(dec)}<small style={{ fontSize: 12, color: "var(--ink2)", fontWeight: 600 }}>{unit}</small></div>
      </div>
    );
  };
  const tabs = (
    <div className="seg">
      <button className={fam ? "on" : ""} onClick={() => setFam("family")}>{L("परिवार", "Family", "Family")}</button>
      <button className={fam ? "" : "on"} onClick={() => setFam("doctor")}>{L("थेरेपिस्ट", "Therapist", "Therapist")}</button>
    </div>
  );

  if (fam) {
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

  const ex = (icn: string, t: string, s: string, k: string) => (
    <div className="ex" key={k}>
      <div className="ei"><Ic n={icn} s={21} /></div>
      <div><b>{t}</b><span>{s}</span></div>
      <button className={"tog" + (S.rx[k] ? " on" : "")} aria-label={L("चालू या बंद: ", "toggle ", "toggle: ") + t} onClick={() => { S.rx[k] = !S.rx[k]; persist(); }}></button>
    </div>
  );
  return (
    <>
      <div className="sec">{L("थेरेपिस्ट के लिए", "Therapist view", "Therapist view")}</div>
      <div className="sub">{S.name} · {L("डॉ. मेहता (डेमो)", "Dr. Mehta (demo)", "Dr. Mehta (demo)")}</div>
      {tabs}
      <div className="card">
        <h3>{L("हफ़्ते की रिपोर्ट", "Weekly report", "Weekly report")}</h3>
        <p>{L("हफ़्ते का एक पन्ने का सार, केयर टीम के लिए। प्रिंट या PDF में सेव कर सकते हैं।", "A one-page summary of the week for the care team, ready to print or save as PDF.", "Hafte ka one-page summary, care team ke liye. Print ya PDF save kar sakte hain.")}</p>
        <button className="btn green big" style={{ width: "100%" }} data-act="doctor-report" onClick={() => setReport(buildReportHtml())}>{L("रिपोर्ट खोलिए", "Open report", "Report kholiye")}</button>
      </div>
      <div className="card">
        <h3>{L("रोज़ की कसरतें", "Daily exercises", "Roz ki exercises")}</h3>
        <p>{L("एक चालू कीजिए, तोतो उसे आज की योजना में गेम की तरह जोड़ देगी।", "Turn one on and Toto adds it to today's goals as a game.", "Ek on kijiye, Toto use aaj ke plan mein game ki tarah jod degi.")}</p>
        {ex("heart", exName("oromotor"), L("जीभ, जबड़ा और होंठ", "tongue, jaw and lips (oromotor)", "tongue, jaw aur lips (oromotor)"), "oromotor")}
        {ex("wind", L("10 सेकंड तक लंबा \"आआआ\"", "Sustained \"aaah\" 10 sec", "10 second ka lamba \"aaah\""), L("आवाज़ कितनी देर टिकती है", "maximum phonation duration", "maximum phonation duration"), "aaah")}
        {ex("note", L("ज़ोर की आवाज़ का अभ्यास", "Strong voice practice", "Strong voice practice"), L("ऊँची और साफ़ आवाज़ में बोलना", "speaking up, loud and clear", "zor se aur saaf bolna"), "loud")}
        {ex("wave", L("सुर ऊपर-नीचे ले जाना", "Melody voice glides", "Melody voice glides"), L("आवाज़ की रेंज, नीचे से ऊपर", "voice range, low to high", "voice range, low se high"), "melody")}
        {ex("book", L("वाक्य पढ़कर सुनाना", "Read sentences aloud", "Sentences padhkar sunana"), L("ज़ोर और साफ़ आवाज़ के लिए", "for loudness and clarity", "loudness aur clarity ke liye"), "read")}
        {ex("wave", exName("prosody"), L("वाक्य में आवाज़ का ऊपर-नीचे और ज़ोर बदलना (प्रोसोडी)", "pitch and loudness moving over a sentence (prosody)", "sentence mein pitch aur loudness ka badalna (prosody)"), "prosody")}
        {ex("tag", L("चीज़ों के नाम बोलना", "Word fluency", "Word fluency"), L("सोचना और बोलना साथ-साथ", "thinking and speaking together", "sochna aur bolna saath mein"), "fluency")}
        {ex("leaf", exName("breath"), L("धीमी साँस, स्थिर आवाज़", "slow breath, steady voice", "slow saans, steady awaaz"), "breath")}
      </div>
      <div className="card">
        <h3>{L("आवाज़ का ट्रेंड", "Voice trends", "Voice trends")} <span className="chip sample">{L("नमूना इतिहास + आज के असली सेशन", "sample history + today's real sessions", "sample history + aaj ke real sessions")}</span></h3>
        <p>{L(`तोतो बातचीत के दौरान चुपचाप इन्हें नापती है; ${first} को सिर्फ़ हौसला बढ़ाने वाली बातें दिखती हैं।`, `Toto measures these quietly during conversation; ${first} only ever sees encouragement.`, `Toto baat-cheet ke dauraan chupchaap inhein measure karti hai; ${first} ko sirf encouragement dikhta hai.`)}</p>
        {row(L("आवाज़ की ताक़त", "Voice strength", "Voice strength"), L("कितनी ज़ोर से बोलते हैं", "how loudly they speak", "kitni loud awaaz mein bolte hain"), "loud", "#2FA85A", "/100")}
        {row(L("बोलने की रफ़्तार", "Speaking pace", "Speaking pace"), L("प्रति मिनट शब्द", "words per minute", "words per minute"), "pace", "#4DB6E8", L(" शब्द/मिनट", " wpm", " wpm"))}
        {row(L("रुकावटें", "Pauses", "Pauses"), L("प्रति मिनट (कम बेहतर है)", "per minute (fewer is better)", "per minute (kam better hai)"), "pause", "#FF9A1F", L("/मिनट", "/min", "/min"))}
        {row(L("सबसे लंबा आआआ", "Longest aaah", "Longest aaah"), L("सेकंड में, आवाज़ कितनी देर टिकी", "maximum phonation duration, seconds", "maximum phonation duration, seconds mein"), "aaah", "#7A4FD6", L(" सेक", " s", " s"), 1)}
        <p className="fine">{L("यह सेहत पर नज़र रखने के लिए है, कोई जाँच या इलाज नहीं। कोई बदलाव दिखे तो डॉक्टर से बात कीजिए।", "This is wellness tracking, not a diagnosis or treatment. Talk to the doctor about any change.", "Yeh wellness tracking hai, diagnosis ya treatment nahi. Koi change dikhe to doctor se baat kijiye.")}</p>
      </div>
      <div className="card">
        <h3>{L("अलर्ट", "Alerts", "Alerts")} <span className="chip sample">{L("डेमो: कुछ भेजा नहीं जाता", "demo: nothing is sent", "demo: kuch bheja nahi jaata")}</span></h3>
        {S.alerts.length === 0
          ? <p>{L(`कोई अलर्ट नहीं। अगर ${first} गिरने, सीने में दर्द या बहुत बीमार महसूस करने की बात कहें, तो तोतो परिवार और डॉक्टर को बताएगी, और अलर्ट यहाँ दिखेगा।`, `No alerts. If ${first} mentions a fall, chest pain, or feeling very unwell, Toto would tell the family and the doctor, and the alert would appear here.`, `Koi alert nahi. Agar ${first} girne, seene mein dard ya bahut bimaar mehsoos karne ki baat karein, to Toto family aur doctor ko batayegi, aur alert yahan dikhega.`)}</p>
          : S.alerts.slice(0, 5).map((a) => (
            <p key={a.ts} style={{ margin: "8px 0" }}>
              <b>{a.level === "urgent" ? L("ज़रूरी", "Urgent", "Urgent") : L("एक कॉल करने लायक", "Worth a call", "Ek call karne layak")}</b> · {reasonText(a.reason, S.lang)} · {L("बताया जाएगा: ", "would tell ", "batayegi: ")}{a.to.join(L(" और ", " and ", " aur "))}
              <br /><span className="fine">{new Date(a.ts).toLocaleString(locale)} · {L("सुना: ", "heard: ", "suna: ")}“{a.heard}”</span>
            </p>
          ))}
      </div>
      <div className="card">
        <h3><Ic n="clip" s={20} /> {L("डॉक्टर का नोट", "Doctor's note", "Doctor ka note")}</h3>
        <p>{L("तोतो की यादों की किताब और केयर समरी में सेव होता है। तोतो बातचीत में सेहत के नोट खुद नहीं छेड़ती।", "Saved to Toto's memory book and the care summary. Toto does not bring health notes up in chat on her own.", "Toto ki yaadon ki kitaab aur care summary mein save hota hai. Toto baat-cheet mein health notes khud nahi uthaati.")}</p>
        <div className="note">
          <input maxLength={140} placeholder={L("जैसे: रोज़ सुबह 10 मिनट गुनगुनाएँ", "e.g. hum for 10 minutes every morning", "jaise: roz subah 10 minute hum karein")} value={docNote} onChange={(e) => setDocNote(e.target.value)} />
          <button className="btn" onClick={() => {
            const v = docNote.trim();
            if (v) { S.mem.push({ fact: "Dr. Mehta: " + v, kind: "health", src: "doctor", who: "Dr. Mehta", fresh: true }); persist(); toast(L("केयर समरी में सेव हो गया", "Saved to the care summary", "Care summary mein save ho gaya")); setDocNote(""); }
          }}>{L("जोड़ें", "Add", "Add karein")}</button>
        </div>
      </div>
      {report ? (
        <div id="reportview">
          <div className="rvbar">
            <button className="btn" onClick={() => setReport("")}>{L("बंद करें", "Close", "Band karein")}</button>
            <b>{L("हफ़्ते की रिपोर्ट", "Weekly report", "Weekly report")}</b>
            <button className="btn green" onClick={() => {
              const f = document.getElementById("reportframe") as HTMLIFrameElement | null;
              f?.contentWindow?.print();
            }}>{L("प्रिंट", "Print", "Print")}</button>
          </div>
          <iframe id="reportframe" title={L("आवाज़ की हफ़्ते की रिपोर्ट", "Weekly voice report", "Weekly voice report")} srcDoc={report} />
        </div>
      ) : null}
    </>
  );
}