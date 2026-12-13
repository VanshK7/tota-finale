"use client";
import { useEffect, useState } from "react";
import { useToto, streak, dayKey, addDays, resetDemo } from "@/lib/store";
import { closeSheet, setDualHear } from "@/lib/actions";
import { weekdayLetter } from "@/lib/lang";
import { lastTalkedAbout } from "@/lib/helpers";
import { Ic } from "@/lib/icons";

function SettingsSheet() {
  const { S } = useToto();
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeSheet(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div id="sheet" onClick={(e) => { if (e.target === e.currentTarget) closeSheet(false); }}>
      <div className="in" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <h2 id="settings-title">Settings</h2>
        <div className="setrow">
          <button type="button" role="switch" aria-checked={S.dualHear} aria-labelledby="dual-title" aria-describedby="dual-note" className="switchrow" onClick={() => setDualHear(!S.dualHear)}>
            <span id="dual-title">Double-check what I hear</span>
            <span className="switch" aria-hidden="true"><i /></span>
          </button>
          <p id="dual-note" className="fine">{S.dualHear ? "Two listeners read each recording. If they disagree, Toto asks which one you said. A little slower." : "One listener (Sarvam) reads each recording. Turn this on for a second listener to check it."}</p>
        </div>
        <div className="setrow">
          <button className={"resetbtn" + (armed ? " armed" : "")} onClick={() => (armed ? resetDemo() : setArmed(true))}>
            <Ic n="restart" s={20} />
            {armed ? "Tap again to erase everything" : "Restart demo"}
          </button>
          <p className="fine">This clears progress and memories on this device. You then choose the language again.</p>
        </div>
        <button className="btn green big" style={{ width: "100%", marginTop: 18 }} autoFocus onClick={() => closeSheet(false)}>Done</button>
      </div>
    </div>
  );
}

export default function Sheets() {
  const { S, ui } = useToto();
  if (!ui.sheet) return null;
  if (ui.sheet.kind === "settings") return <SettingsSheet />;
  const n = streak(), first = S.name.split(" ")[0];
  const week = Array.from({ length: 7 }, (_, i) => { const dt = addDays(i - 6); return { k: dayKey(dt), d: weekdayLetter(dt.getDay()) }; });
  if (ui.sheet.kind === "streak") {
    return (
      <div id="sheet">
        <div className="in center">
          <img className="mascot-sm" src="/tota_flying.png" alt="Toto flying with joy" style={{ width: 150 }} />
          <div className="bignum">{n}</div>
          <div className="bigsub">days together</div>
          <div className="dots7" style={{ maxWidth: 340, margin: "18px auto 0" }}>
            {week.map((w) => (<div key={w.k}><i className={S.days[w.k] ? "on" : ""}>{S.days[w.k] ? "✓" : ""}</i>{w.d}</div>))}
          </div>
          <p className="center" style={{ fontSize: 19, color: "var(--ink2)", margin: "18px 0 0" }}>
            {n > 0
              ? `Wonderful, ${first} ji! Every day you show up matters.`
              : "Let us begin today."}
            {" "}Rest days are always fine.
          </p>
          <button className="btn green big" style={{ width: "100%", marginTop: 18 }} onClick={() => closeSheet(false)}>Continue</button>
        </div>
      </div>
    );
  }
  return (
    <div id="sheet">
      <div className="in">
        <img className="mascot-sm" src="/tota_flying.png" alt="Toto flying with joy" />
        <h2>{`Well done, ${first}!`}</h2>
        <p className="center" style={{ fontSize: 18, color: "var(--ink2)", margin: "6px 0 14px" }}>
          All of today&#39;s goals are done. <b>{n} days</b> in a row.
        </p>
        <div className="wa">
          <small>Message to the family · for Aarav</small>
          {`Toto: ${first} finished all of today's goals and is on a ${n}-day streak. Today they talked about ${lastTalkedAbout()}. A short message from you would make their day.`}
        </div>
        <p className="fine">Preview only. In the real app this goes to the family&#39;s WhatsApp. Nothing was sent in this demo.</p>
        <button className="btn green big" style={{ width: "100%", marginTop: 14 }} onClick={() => closeSheet(true)}>Continue</button>
      </div>
    </div>
  );
}
