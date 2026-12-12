"use client";
import { useToto, streak, dayKey, addDays, persist, toast, resetDemo } from "@/lib/store";
import { daily, sparkGeom, L } from "@/lib/helpers";
import { buildReportHtml } from "@/lib/report";
import { Ic } from "@/lib/icons";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { listClips, deleteAllClips, type Clip } from "@/lib/recordings";

export default function Family() {
  const { S, ui } = useToto();
  const [famNote, setFamNote] = useState("");
  const [docNote, setDocNote] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [report, setReport] = useState("");
  const [clips, setClips] = useState<Clip[]>([]);
  const [playing, setPlaying] = useState<string | null>(null);
  const first = S.name.split(" ")[0];
  const d = daily();
  const last = (k: "loud" | "pace" | "pause" | "aaah") => { const x = [...d].reverse().find((r) => r[k] != null); return x ? x[k] : null; };
  /* The initials belong to the language the screen is in; Latin initials on a
     Hindi screen are the first thing a reader notices. */
  const week = Array.from({ length: 7 }, (_, i) => {
    const dt = addDays(i - 6);
    const en = ["S", "M", "T", "W", "T", "F", "S"][dt.getDay()];
    const hi = ["र", "सो", "मं", "बु", "गु", "शु", "श"][dt.getDay()];
    const hing = ["R", "So", "Ma", "Bu", "Gu", "Shu", "Sh"][dt.getDay()];
    return { k: dayKey(dt), n: L(hi, en, hing) };
  });
  const fam = (S.famMode || ui.famMode || "family") === "family";
  const setFam = (m: string) => { S.famMode = m; persist(); };

  /* Recordings are the therapist's to open, so the list is only read once the
     toggle is on, and the toggle starts off. */
  const recOn = !!S.recOn;
  useEffect(() => {
    if (!recOn) return;
    let live = true;
    listClips().then((c) => { if (live) setClips(c); }).catch(() => {});
    return () => { live = false; };
  }, [recOn]);
  const clipName: Record<string, string> = {
    read: L("ज़ोर से पढ़ें", "Read Aloud", "Zor se padhein"),
    loud: L("ऊँची आवाज़", "Strong Voice", "Oonchi awaaz"),
    aaah: L("तोतो को जगाएँ", "Wake Toto", "Toto ko jagayein"),
    prosody: L("आवाज़ की चाल", "Voice Movement", "Awaaz ki chaal"),
    fluency: L("नाम बताइए", "Name Things", "Naam bataiye"),
  };
  const playClip = (c: Clip) => {
    const url = URL.createObjectURL(c.blob);
    const a = new Audio(url);
    const done = () => { URL.revokeObjectURL(url); setPlaying((p) => (p === c.id ? null : p)); };
    a.onended = done;
    setPlaying(c.id);
    a.play().catch(done);
  };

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
      <button className={fam ? "on" : ""} onClick={() => setFam("family")}>{L("परिवार", "Family", "Parivaar")}</button>
      <button className={fam ? "" : "on"} onClick={() => setFam("doctor")}>{L("थेरेपिस्ट", "Therapist", "Therapist")}</button>
    </div>
  );

  if (fam) {
    const done = [S.today.aaah && L("आआआ का खेल खेला", "played the aaah game", "aaah ka game khela"), S.today.read && L("पढ़ाई की", "did their reading", "padhai ki")].filter(Boolean);
    let wa: string;
    if (S.today.turns || done.length) {
      const parts = [S.today.turns ? L(`${S.today.turns} बार बात की`, `chatted ${S.today.turns} time${S.today.turns > 1 ? "s" : ""}`, `${S.today.turns} baar baat ki`) : "", done.length ? done.join(L(" और ", " and ", " aur ")) : ""].filter(Boolean);
      wa = L(`${first} का दिन अच्छा रहा: ${parts.join(L(" और ", " and ", " aur "))}।`,
             `${first} had a lovely day: they ${parts.join(" and ")}.`,
             `${first} ka din acha raha: ${parts.join(" aur ")}.`);
    } else wa = L(`${first} ठीक हैं। आज के खेल अभी बाकी हैं।`,
                  `${first} is doing well. They have not finished today's games yet.`,
                  `${first} theek hain. Aaj ke games abhi baaki hain.`);
    return (
      <>
        <div className="sec">{L(`${first} का हफ़्ता`, `${first}'s week`, `${first} ka hafta`)}</div>
        {tabs}
        <div className="card">
          <h3 style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <img className="mascot-xs" src="/tota_reading.webp" alt="" style={{ width: 44, height: 44, objectFit: "contain" }} />
            <Ic n="flame" s={20} /> {L(`${streak()} दिन का सिलसिला`, `${streak()}-day streak`, `${streak()} din ka streak`)}
            <span className="chip sample" style={{ marginLeft: "auto" }}>{L("नमूना", "sample", "sample")}</span>
          </h3>
          <div className="dots7">
            {week.map((w) => (<div key={w.k}><i className={S.days[w.k] ? "on" : ""}>{S.days[w.k] ? "✓" : ""}</i>{w.n}</div>))}
          </div>
          <p style={{ margin: "10px 0 0", color: "var(--ink2)" }}>{L("आराम के दिन भी ठीक हैं।", "Rest days are fine.", "Aaram ke din bhi theek hain.")}</p>
        </div>
        <div className="wa" style={{ marginTop: 14 }}>
          <small>{L("तोतो → आरव, आज शाम", "Toto → Aarav, this evening", "Toto → Aarav, aaj shaam")}</small>{wa}
          <p className="fine">{L("सिर्फ़ झलक। इस डेमो में कुछ नहीं भेजा जाता।", "Preview only. Nothing is sent in this demo.", "Sirf jhalak. Is demo mein kuch nahi bheja jata.")}</p>
        </div>
        <div className="card">
          <h3><Ic n="heart" s={20} /> {L("तोतो की याद में जोड़िए", "Add to Toto's memory", "Toto ki yaad mein jodiye")}</h3>

          <div className="note">
            <input placeholder={L("जैसे: आरव की परीक्षा कल है", "e.g. Aarav's exam is tomorrow", "Jaise: Aarav ka exam kal hai")} value={famNote} onChange={(e) => setFamNote(e.target.value)} />
            <button className="btn green" onClick={() => {
              const v = famNote.trim();
              if (v) { S.mem.push({ fact: v, kind: "family", src: "family", who: "Aarav", fresh: true }); persist(); toast(L("तोतो इसे याद रखेगी", "Toto will remember this", "Toto ise yaad rakhegi")); setFamNote(""); }
            }}>{L("जोड़िए", "Add", "Jodiye")}</button>
          </div>
        </div>
        {/* Two taps, because this wipes every memory and every session and it used to
            sit one tap away on the screen a family member opens. */}
        <p className="fine center">
          <button className="typebtn" onClick={() => setConfirmReset(true)}>⟳ {L("डेमो दोबारा शुरू", "Restart demo", "Demo dobara shuru")}</button>
        </p>
        {confirmReset ? (
          <div className="note" style={{ display: "block" }}>
            <b>{L("सारी यादें और अभ्यास का रिकॉर्ड मिटा दें?", "Erase all memories and practice history?", "Saari yaadein aur practice ka record mita dein?")}</b>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn" onClick={() => setConfirmReset(false)}>{L("सब रहने दीजिए", "Keep everything", "Sab rehne dijiye")}</button>
              <button className="btn" style={{ background: "var(--clay)", color: "#fff" }} onClick={() => { setConfirmReset(false); resetDemo(); }}>{L("मिटाइए", "Erase", "Mitaiye")}</button>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  const ex = (icn: string, t: string, s: string, k: string) => (
    <div className="ex" key={k}>
      <div className="ei"><Ic n={icn} s={21} /></div>
      <div><b>{t}</b><span>{s}</span></div>
      <button className={"tog" + (S.rx[k] ? " on" : "")} aria-label={"toggle " + t} onClick={() => { S.rx[k] = !S.rx[k]; persist(); }}></button>
    </div>
  );
  return (
    <>
      <div className="sec">{L("थेरेपिस्ट के लिए", "Therapist view", "Therapist ke liye")}</div>
      <div className="sub">{S.name} · {L("डॉ. मेहता (डेमो)", "Dr. Mehta (demo)", "Dr. Mehta (demo)")}</div>
      {tabs}
      <div className="card">
        <h3>{L("हफ़्ते की रिपोर्ट", "Weekly report", "Hafte ki report")}</h3>
        <p>{L("देखभाल करने वालों के लिए हफ़्ते का एक पन्ना, छापने या PDF में सहेजने के लिए तैयार।", "A one-page summary of the week for the care team, ready to print or save as PDF.", "Dekhbhaal karne walon ke liye hafte ka ek panna, chhapne ya PDF mein sahejne ke liye taiyar.")}</p>
        <button className="btn green big" style={{ width: "100%" }} data-act="doctor-report" onClick={() => setReport(buildReportHtml())}>{L("रिपोर्ट खोलिए", "Open report", "Report kholiye")}</button>
      </div>
      <div className="card" data-act="recordings">
        <h3>
          {L("अभ्यास की रिकॉर्डिंग", "Practice recordings", "Practice ki recordings")}
          <button className={"tog" + (recOn ? " on" : "")} aria-label={L("रिकॉर्डिंग दिखाएँ या छिपाएँ", "toggle recordings", "toggle recordings")} aria-pressed={recOn} style={{ marginLeft: "auto" }} onClick={() => { S.recOn = !recOn; persist(); }}></button>
        </h3>
        <p>{L("सिर्फ़ इस डिवाइस पर रखी जाती हैं। कुछ अपलोड या भेजा नहीं जाता।", "Kept on this device only. Nothing is uploaded or sent.", "Sirf is device par rakhi jaati hain. Kuch bhi upload nahi hota, kuch bahar nahi jaata.")}</p>
        {recOn ? (
          clips.length ? (
            <>
              {clips.map((c) => (
                <div className="ex" key={c.id}>
                  <div className="ei"><Ic n="note" s={21} /></div>
                  <div>
                    <b>{clipName[c.src] || c.src}</b>
                    <span>{new Date(c.ts).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {Math.max(1, Math.round(c.ms / 1000))} s</span>
                  </div>
                  <button className="btn" style={{ padding: "8px 14px" }} onClick={() => playClip(c)}>{playing === c.id ? L("चल रही है…", "Playing…", "Chal rahi hai…") : L("सुनिए", "Play", "Suniye")}</button>
                </div>
              ))}
              <button className="btn" style={{ marginTop: 10 }} onClick={async () => { await deleteAllClips(); setClips([]); }}>{L("सब मिटाइए", "Delete all", "Sab mitaiye")}</button>
            </>
          ) : (
            <p>{L("अभी कोई रिकॉर्डिंग नहीं। हर अभ्यास के बाद एक सहेजी जाती है।", "No recordings yet. One is saved each time a practice turn finishes.", "Abhi koi recording nahi. Har practice ke baad ek save ho jaati hai.")}</p>
          )
        ) : null}
      </div>
      <div className="card">
        <h3>{L("रोज़ के अभ्यास", "Daily exercises", "Roz ke exercises")}</h3>
        <p>{L("कोई भी अभ्यास चालू कीजिए और तोतो उसे आज के लक्ष्यों में जोड़ देगी।", "Turn one on and Toto adds it to today's goals.", "Koi bhi exercise chalu kijiye aur Toto use aaj ke goals mein jod degi.")}</p>
        {ex("wind", L("10 सेकंड तक \"आआआ\"", "Sustained \"aaah\" 10 sec", "10 second tak \"aaah\""), L("आवाज़ की अवधि, साँस का सहारा", "phonation time, breath support", "awaaz ki avadhi, saans ka sahara"), "aaah")}
        {ex("note", L("ऊँची आवाज़ का अभ्यास", "Strong Voice practice", "Oonchi awaaz ka practice"), L("ऊँचा और साफ़ बोलना", "speaking up, loud and clear", "ooncha aur saaf bolna"), "loud")}
        {ex("wave", L("सुर की कसरत", "Melody Voice glides", "Sur ki kasrat"), L("नीचे से ऊपर तक आवाज़", "voice range, low to high", "neeche se upar tak awaaz"), "melody")}
        {ex("book", L("वाक्य ज़ोर से पढ़ना", "Read sentences aloud", "Vakya zor se padhna"), L("आवाज़ और साफ़ाई के लिए", "for loudness and clarity", "awaaz aur safai ke liye"), "read")}
        {ex("tag", L("शब्द याद करना", "Word fluency", "Shabd yaad karna"), L("सोचना और बोलना, साथ-साथ", "thinking and speaking together", "sochna aur bolna, saath-saath"), "fluency")}
        {ex("leaf", L("धीमी साँस", "Calm breathing", "Dheemi saans"), L("धीमी साँस, स्थिर आवाज़", "slow breath, steady voice", "dheemi saans, sthir awaaz"), "breath")}
      </div>
      <div className="card">
        <h3>{L("आवाज़ का रुझान", "Voice trends", "Awaaz ka trend")} <span className="chip sample">{L("नमूना इतिहास + आज के असली सत्र", "sample history + today's real sessions", "sample history + aaj ke asli sessions")}</span></h3>
        <p>{L(`तोतो यह सब बातचीत में चुपचाप नापती है; ${first} को सिर्फ़ हौसला दिखता है।`, `Toto measures these quietly during conversation; ${first} only ever sees encouragement.`, `Toto ye baatcheet mein chupchap naapti hai; ${first} ko sirf hausla dikhta hai.`)}</p>
        {row(L("आवाज़ की ताक़त", "Voice strength", "Awaaz ki taqat"), L("कितनी ऊँची बोलते हैं", "how loudly they speak", "kitni oonchi bolte hain"), "loud", "#2FA85A", "/100")}
        {row(L("बोलने की रफ़्तार", "Speaking pace", "Bolne ki raftaar"), L("प्रति मिनट शब्द", "words per minute", "words per minute"), "pace", "#4DB6E8", L(" शब्द/मिनट", " wpm", " wpm"))}
        {row(L("रुकाव", "Pauses", "Rukaav"), L("प्रति मिनट (कम बेहतर)", "per minute (fewer is better)", "per minute (kam behtar)"), "pause", "#FF9A1F", L("/मिनट", "/min", "/min"))}
        {row(L("सबसे लंबी आआआ अवधि", "Longest aaah", "Sabse lambi aaah avadhi"), L("साँस का सहारा, सेकंड", "breath support, seconds", "saans ka sahara, second"), "aaah", "#7A4FD6", L(" सेकंड", " s", " seconds"), 1)}
        <p className="fine">{L("यह सेहत का हिसाब है, इलाज या निदान नहीं। कोई बदलाव दिखे तो डॉक्टर से बात कीजिए।", "This is wellness tracking, not a diagnosis or treatment. Talk to the doctor about any change.", "Yeh sehat ka hisaab hai, ilaaj ya nidaan nahi. Koi badlav dikhe to doctor se baat kijiye.")}</p>
      </div>
      <div className="card">
        <h3><Ic n="clip" s={20} /> {L("डॉक्टर की सलाह", "Doctor's note", "Doctor ki salah")}</h3>
        <p>{L("तोतो बातचीत में धीरे से याद दिलाएगी।", "Toto will gently remind them in conversation.", "Toto baatcheet mein dheere se yaad dilayegi.")}</p>
        <div className="note">
          <input placeholder={L("जैसे: रोज़ सुबह 10 मिनट हम करें", "e.g. hum for 10 minutes every morning", "Jaise: roz subah 10 minute hum karein")} value={docNote} onChange={(e) => setDocNote(e.target.value)} />
          <button className="btn" onClick={() => {
            const v = docNote.trim();
            if (v) { S.mem.push({ fact: "Dr. Mehta: " + v, kind: "health", src: "doctor", who: "Dr. Mehta", fresh: true }); persist(); toast(L("तोतो इसे याद दिलाएगी", "Toto will remind them of this", "Toto ise yaad dilayegi")); setDocNote(""); }
          }}>{L("जोड़िए", "Add", "Jodiye")}</button>
        </div>
      </div>
      <p className="bstamp" aria-label={L("बिल्ड", "Build", "Build")}>{`build ${process.env.NEXT_PUBLIC_BUILD_SHA || "local"} · ${process.env.NEXT_PUBLIC_BUILD_AT || ""}`}</p>
      {/* The report is portalled to the body. Inside #app it was trapped in that
          stacking context and the app header painted over Close and Print, which
          made the report impossible to close on a phone. */}
      {report ? createPortal(
        <div id="reportview">
          <div className="rvbar">
            <b>{L("हफ़्ते की रिपोर्ट", "Weekly report", "Hafte ki report")}</b>
            <button className="btn green" onClick={() => {
              const f = document.getElementById("reportframe") as HTMLIFrameElement | null;
              f?.contentWindow?.print();
            }}>{L("छापिए", "Print", "Chhapiye")}</button>
          </div>
          <iframe id="reportframe" title={L("हफ़्ते की आवाज़ रिपोर्ट", "Weekly voice report", "Hafte ki awaaz report")} srcDoc={report} />
          <div className="rvfoot">
            <button className="btn green big" style={{ width: "100%" }} onClick={() => setReport("")}>{L("बंद कीजिए", "Close", "Band kijiye")}</button>
          </div>
        </div>, document.body) : null}
    </>
  );
}