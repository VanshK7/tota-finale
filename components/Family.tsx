"use client";
import { useToto, streak, dayKey, addDays, persist, toast, resetDemo } from "@/lib/store";
import { daily, sparkGeom } from "@/lib/helpers";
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
  const week = Array.from({ length: 7 }, (_, i) => { const dt = addDays(i - 6); return { k: dayKey(dt), n: ["S", "M", "T", "W", "T", "F", "S"][dt.getDay()] }; });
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
  const clipName: Record<string, string> = { read: "Read Aloud", loud: "Strong Voice", aaah: "Wake Toto", prosody: "Voice Movement", fluency: "Name Things" };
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
            <img className="mascot-xs" src="/tota_reading.webp" alt="" style={{ width: 44, height: 44, objectFit: "contain" }} />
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
            <input placeholder="e.g. Aarav&#39;s exam is tomorrow" value={famNote} onChange={(e) => setFamNote(e.target.value)} />
            <button className="btn green" onClick={() => {
              const v = famNote.trim();
              if (v) { S.mem.push({ fact: v, kind: "family", src: "family", who: "Aarav", fresh: true }); persist(); toast("Toto will remember this"); setFamNote(""); }
            }}>Add</button>
          </div>
        </div>
        {/* Two taps, because this wipes every memory and every session and it used to
            sit one tap away on the screen a family member opens. */}
        <p className="fine center">
          <button className="typebtn" onClick={() => setConfirmReset(true)}>⟳ Restart demo</button>
        </p>
        {confirmReset ? (
          <div className="note" style={{ display: "block" }}>
            <b>Erase all memories and practice history?</b>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn" onClick={() => setConfirmReset(false)}>Keep everything</button>
              <button className="btn" style={{ background: "var(--clay)", color: "#fff" }} onClick={() => { setConfirmReset(false); resetDemo(); }}>Erase</button>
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
      <div className="sec">Therapist view</div>
      <div className="sub">{S.name} · Dr. Mehta (demo)</div>
      {tabs}
      <div className="card">
        <h3>Weekly report</h3>
        <p>A one-page summary of the week for the care team, ready to print or save as PDF.</p>
        <button className="btn green big" style={{ width: "100%" }} data-act="doctor-report" onClick={() => setReport(buildReportHtml())}>Open report</button>
      </div>
      <div className="card" data-act="recordings">
        <h3>
          Practice recordings
          <button className={"tog" + (recOn ? " on" : "")} aria-label="toggle recordings" aria-pressed={recOn} style={{ marginLeft: "auto" }} onClick={() => { S.recOn = !recOn; persist(); }}></button>
        </h3>
        <p>Kept on this device only. Nothing is uploaded or sent.</p>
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
                  <button className="btn" style={{ padding: "8px 14px" }} onClick={() => playClip(c)}>{playing === c.id ? "Playing…" : "Play"}</button>
                </div>
              ))}
              <button className="btn" style={{ marginTop: 10 }} onClick={async () => { await deleteAllClips(); setClips([]); }}>Delete all</button>
            </>
          ) : (
            <p>No recordings yet. One is saved each time a practice turn finishes.</p>
          )
        ) : null}
      </div>
      <div className="card">
        <h3>Daily exercises</h3>
        <p>Turn one on and Toto adds it to today&#39;s goals as a game.</p>
        {ex("wind", "Sustained \"aaah\" 10 sec", "phonation time, breath support", "aaah")}
        {ex("note", "Strong Voice practice", "speaking up, loud and clear", "loud")}
        {ex("wave", "Melody Voice glides", "voice range, low to high", "melody")}
        {ex("book", "Read sentences aloud", "for loudness and clarity", "read")}
        {ex("tag", "Word fluency", "thinking and speaking together", "fluency")}
        {ex("leaf", "Calm breathing", "slow breath, steady voice", "breath")}
      </div>
      <div className="card">
        <h3>Voice trends <span className="chip sample">sample history + today&#39;s real sessions</span></h3>
        <p>Toto measures these quietly during conversation; Ramesh only ever sees encouragement.</p>
        {row("Voice strength", "how loudly they speak", "loud", "#2FA85A", "/100")}
        {row("Speaking pace", "words per minute", "pace", "#4DB6E8", " wpm")}
        {row("Pauses", "per minute (fewer is better)", "pause", "#FF9A1F", "/min")}
        {row("Longest aaah", "breath support, seconds", "aaah", "#7A4FD6", " s", 1)}
        <p className="fine">This is wellness tracking, not a diagnosis or treatment. Talk to the doctor about any change.</p>
      </div>
      <div className="card">
        <h3><Ic n="clip" s={20} /> Doctor&#39;s note</h3>
        <p>Toto will gently remind them in conversation.</p>
        <div className="note">
          <input placeholder="e.g. hum for 10 minutes every morning" value={docNote} onChange={(e) => setDocNote(e.target.value)} />
          <button className="btn" onClick={() => {
            const v = docNote.trim();
            if (v) { S.mem.push({ fact: "Dr. Mehta: " + v, kind: "health", src: "doctor", who: "Dr. Mehta", fresh: true }); persist(); toast("Toto will remind them of this"); setDocNote(""); }
          }}>Add</button>
        </div>
      </div>
      {/* The report is portalled to the body. Inside #app it was trapped in that
          stacking context and the app header painted over Close and Print, which
          made the report impossible to close on a phone. */}
      {report ? createPortal(
        <div id="reportview">
          <div className="rvbar">
            <b>Weekly report</b>
            <button className="btn green" onClick={() => {
              const f = document.getElementById("reportframe") as HTMLIFrameElement | null;
              f?.contentWindow?.print();
            }}>Print</button>
          </div>
          <iframe id="reportframe" title="Weekly voice report" srcDoc={report} />
          <div className="rvfoot">
            <button className="btn green big" style={{ width: "100%" }} onClick={() => setReport("")}>Close</button>
          </div>
        </div>, document.body) : null}
    </>
  );
}