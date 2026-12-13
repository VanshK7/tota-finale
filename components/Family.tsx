"use client";
import { useToto, streak, dayKey, addDays, persist, toast, resetDemo } from "@/lib/store";
import { Ic } from "@/lib/icons";
import { peopleGraph } from "@/lib/memory";
import { useState } from "react";

export default function Family() {
  const { S } = useToto();
  const [famNote, setFamNote] = useState("");
  const first = S.name.split(" ")[0];
  const week = Array.from({ length: 7 }, (_, i) => { const dt = addDays(i - 6); return { k: dayKey(dt), n: ["S", "M", "T", "W", "T", "F", "S"][dt.getDay()] }; });
  const people = peopleGraph(S.mem);

  const tabs = (
    <div className="seg">
      <button className="on">Family</button>
      <a href="/therapist">Therapist</a>
    </div>
  );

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
