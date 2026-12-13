"use client";
import { useToto, streak, dayKey, addDays, persist, toast, resetDemo } from "@/lib/store";
import { daily, sparkGeom } from "@/lib/helpers";
import { buildReportHtml } from "@/lib/report";
import { Ic } from "@/lib/icons";
import { peopleGraph } from "@/lib/memory";
import { useState } from "react";

export default function Family() {
  const { S, ui } = useToto();
  const [famNote, setFamNote] = useState("");
  const [docNote, setDocNote] = useState("");
  const [report, setReport] = useState("");
  const first = S.name.split(" ")[0];
  const d = daily();
  const last = (k: "loud" | "pace" | "pause" | "aaah") => { const x = [...d].reverse().find((r) => r[k] != null); return x ? x[k] : null; };
  const week = Array.from({ length: 7 }, (_, i) => { const dt = addDays(i - 6); return { k: dayKey(dt), n: ["S", "M", "T", "W", "T", "F", "S"][dt.getDay()] }; });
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
      <button className={fam ? "on" : ""} onClick={() => setFam("family")}>Family</button>
      <button className={fam ? "" : "on"} onClick={() => setFam("doctor")}>Therapist</button>
    </div>
  );

  if (fam) {
    const done = [S.today.aaah && "played the aaah game", S.today.read && "did their reading"].filter(Boolean);
    let wa: string;
    if (S.today.turns || done.length) {
      const parts = [S.today.turns ? `chatted ${S.today.turns} time${S.today.turns > 1 ? "s" : ""}` : "", done.length ? done.join(" and ") : ""].filter(Boolean);
      wa = `${first} had a lovely day: they ${parts.join(" and ")}.`;
    } else wa = `${first} is doing well. They have not finished today's games yet.`;
    return (
      <>
        <div className="sec">{first}&#39;s week</div>
        {tabs}
        <div className="card">
          <h3 style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <img className="mascot-xs" src="/tota_reading.png" alt="" style={{ width: 44, height: 44, objectFit: "contain" }} />
            <Ic n="flame" s={20} /> {streak()}-day streak
          </h3>
          <div className="dots7">
            {week.map((w) => (<div key={w.k}><i className={S.days[w.k] ? "on" : ""}>{S.days[w.k] ? "✓" : ""}</i>{w.n}</div>))}
          </div>
          <p style={{ margin: "10px 0 0", color: "var(--ink2)" }}>Rest days are fine.</p>
        </div>
        <div className="wa" style={{ marginTop: 14 }}>
          <small>Toto → Aarav, this evening</small>{wa}
          <p className="fine">Preview only. Nothing is sent in this demo.</p>
        </div>
        <div className="card">
          <h3><Ic n="heart" s={20} /> Add to Toto&#39;s memory</h3>

          <div className="note">
            <input maxLength={140} placeholder="e.g. Aarav&#39;s exam is tomorrow" value={famNote} onChange={(e) => setFamNote(e.target.value)} />
            <button className="btn green" onClick={() => {
              const v = famNote.trim();
              if (v) { S.mem.push({ fact: v, kind: "family", src: "family", who: "Aarav", fresh: true }); persist(); toast("Toto will remember this"); setFamNote(""); }
            }}>Add</button>
          </div>
        </div>
        {people.length > 0 && (
          <div className="card">
            <h3><Ic n="heart" s={20} /> People and places Toto has heard about</h3>
            {people.slice(0, 6).map((p) => (
              <p key={p.name} style={{ margin: "6px 0" }}><b>{p.name}</b> <span className="chip talk">{p.count} {p.count === 1 ? "memory" : "memories"}</span></p>
            ))}
          </div>
        )}
        <p className="fine center"><button className="typebtn" onClick={resetDemo}>⟳ Restart demo</button></p>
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
      <div className="sec">Therapist view</div>
      <div className="sub">{S.name} · Dr. Mehta (demo)</div>
      {tabs}
      <div className="card">
        <h3>Weekly report</h3>
        <p>A one-page summary of the week for the care team, ready to print or save as PDF.</p>
        <button className="btn green big" style={{ width: "100%" }} data-act="doctor-report" onClick={() => setReport(buildReportHtml())}>Open report</button>
      </div>
      <div className="card">
        <h3>Daily exercises</h3>
        <p>Turn one on and Toto adds it to today&#39;s goals as a game.</p>
        {ex("heart", "Mouth warm-up", "tongue, jaw and lips (oromotor)", "oromotor")}
        {ex("wind", "Sustained \"aaah\" 10 sec", "maximum phonation duration", "aaah")}
        {ex("note", "Strong Voice practice", "speaking up, loud and clear", "loud")}
        {ex("wave", "Melody Voice glides", "voice range, low to high", "melody")}
        {ex("book", "Read sentences aloud", "for loudness and clarity", "read")}
        {ex("wave", "Voice movement", "pitch and loudness moving over a sentence (prosody)", "prosody")}
        {ex("tag", "Word fluency", "thinking and speaking together", "fluency")}
        {ex("leaf", "Calm breathing", "slow breath, steady voice", "breath")}
      </div>
      <div className="card">
        <h3>Voice trends <span className="chip sample">sample history + today&#39;s real sessions</span></h3>
        <p>Toto measures these quietly during conversation; {first} only ever sees encouragement.</p>
        {row("Voice strength", "how loudly they speak", "loud", "#2FA85A", "/100")}
        {row("Speaking pace", "words per minute", "pace", "#4DB6E8", " wpm")}
        {row("Pauses", "per minute (fewer is better)", "pause", "#FF9A1F", "/min")}
        {row("Longest aaah", "maximum phonation duration, seconds", "aaah", "#7A4FD6", " s", 1)}
        <p className="fine">This is wellness tracking, not a diagnosis or treatment. Talk to the doctor about any change.</p>
      </div>
      <div className="card">
        <h3>Alerts <span className="chip sample">demo: nothing is sent</span></h3>
        {S.alerts.length === 0
          ? <p>No alerts. If {first} mentions a fall, chest pain, or feeling very unwell, Toto would tell the family and the doctor, and the alert would appear here.</p>
          : S.alerts.slice(0, 5).map((a) => (
            <p key={a.ts} style={{ margin: "8px 0" }}>
              <b>{a.level === "urgent" ? "Urgent" : "Worth a call"}</b> · {a.reason} · would tell {a.to.join(" and ")}
              <br /><span className="fine">{new Date(a.ts).toLocaleString()} · heard: “{a.heard}”</span>
            </p>
          ))}
      </div>
      <div className="card">
        <h3><Ic n="clip" s={20} /> Doctor&#39;s note</h3>
        <p>Saved to Toto&#39;s memory book and the care summary. Toto does not bring health notes up in chat on his own.</p>
        <div className="note">
          <input maxLength={140} placeholder="e.g. hum for 10 minutes every morning" value={docNote} onChange={(e) => setDocNote(e.target.value)} />
          <button className="btn" onClick={() => {
            const v = docNote.trim();
            if (v) { S.mem.push({ fact: "Dr. Mehta: " + v, kind: "health", src: "doctor", who: "Dr. Mehta", fresh: true }); persist(); toast("Saved to the care summary"); setDocNote(""); }
          }}>Add</button>
        </div>
      </div>
      {report ? (
        <div id="reportview">
          <div className="rvbar">
            <button className="btn" onClick={() => setReport("")}>Close</button>
            <b>Weekly report</b>
            <button className="btn green" onClick={() => {
              const f = document.getElementById("reportframe") as HTMLIFrameElement | null;
              f?.contentWindow?.print();
            }}>Print</button>
          </div>
          <iframe id="reportframe" title="Weekly voice report" srcDoc={report} />
        </div>
      ) : null}
    </>
  );
}