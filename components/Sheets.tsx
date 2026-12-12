"use client";
import { useToto, streak, dayKey, addDays } from "@/lib/store";
import { closeSheet, pickLang } from "@/lib/actions";
import { L } from "@/lib/helpers";
import { lastTalkedAbout } from "@/lib/helpers";

export default function Sheets() {
  const { S, ui } = useToto();
  if (!ui.sheet) return null;
  const n = streak(), first = S.name.split(" ")[0];
  const week = Array.from({ length: 7 }, (_, i) => { const dt = addDays(i - 6); return { k: dayKey(dt), d: ["S", "M", "T", "W", "T", "F", "S"][dt.getDay()] }; });
  if (ui.sheet.kind === "lang") {
    const opts = [["hi", "हिन्दी"], ["hinglish", "Hinglish"], ["en", "English"]] as const;
    return (
      <div id="sheet" onClick={() => closeSheet(false)}>
        <div className="in" onClick={(e) => e.stopPropagation()}>
          <h2>{L("भाषा चुनिए", "Choose language", "Bhasha chuniye")}</h2>
          {opts.map(([k, label]) => (
            <button key={k} className={"btn" + (S.lang === k ? " green" : "")} style={{ width: "100%", marginTop: 12, justifyContent: "space-between" }}
              aria-pressed={S.lang === k} onClick={() => { pickLang(k); closeSheet(false); }}>
              <span>{label}</span>{S.lang === k ? <span aria-hidden>✓</span> : null}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (ui.sheet.kind === "streak") {
    return (
      <div id="sheet">
        <div className="in center">
          <img className="mascot-sm" src="/tota_flying.webp" alt="Toto flying with joy" style={{ width: 150 }} />
          <div className="bignum">{n}</div>
          <div className="bigsub">{S.lang === "hi" ? "दिन लगातार" : "days together"}</div>
          <div className="dots7" style={{ maxWidth: 340, margin: "18px auto 0" }}>
            {week.map((w) => (<div key={w.k}><i className={S.days[w.k] ? "on" : ""}>{S.days[w.k] ? "✓" : ""}</i>{w.d}</div>))}
          </div>
          <p className="center" style={{ fontSize: 19, color: "var(--ink2)", margin: "18px 0 0" }}>
            {n > 0 ? `Wonderful, ${first} ji! Every day you show up matters.` : "Let us begin today."} Rest days are always fine.
          </p>
          <button className="btn green big" style={{ width: "100%", marginTop: 18 }} onClick={() => closeSheet(false)}>Continue</button>
        </div>
      </div>
    );
  }
  return (
    <div id="sheet">
      <div className="in">
        <img className="mascot-sm" src="/tota_flying.webp" alt="Toto flying with joy" />
        <h2>Well done, {first}!</h2>
        <p className="center" style={{ fontSize: 18, color: "var(--ink2)", margin: "6px 0 14px" }}>
          All of today&#39;s goals are done. <b>{n} days</b> in a row.
        </p>
        <div className="wa">
          <small>Message to the family · for Aarav</small>
          Toto: {first} finished all of today's goals and is on a {n}-day streak. Today they talked about {lastTalkedAbout()}. A short message from you would make their day.
        </div>
        <p className="fine">Preview only. In the real app this goes to the family&#39;s WhatsApp. Nothing was sent in this demo.</p>
        <button className="btn green big" style={{ width: "100%", marginTop: 14 }} onClick={() => closeSheet(true)}>Continue</button>
      </div>
    </div>
  );
}
