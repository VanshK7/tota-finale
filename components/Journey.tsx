"use client";
import { useToto, streak } from "@/lib/store";
import { go } from "@/lib/actions";
import { L } from "@/lib/helpers";
import { Ic } from "@/lib/icons";
import BirdArt from "./BirdArt";

export default function Journey() {
  const { S } = useToto();
  const t = S.today;
  const nodes = [
    { id: "today", icn: "chat", b: "Talk", s: "", done: (t.turns || 0) > 0, rx: false },
    { id: "aaah", icn: "wind", b: L("तोतो को जगाएँ", "Wake Toto", "Toto ko jagayein"), s: "", done: t.aaah, rx: !!S.rx.aaah },
    { id: "read", icn: "book", b: L("ज़ोर से पढ़ें", "Read Aloud", "Zor se padhein"), s: "", done: t.read, rx: !!S.rx.read },
    { id: "fluency", icn: "tag", b: L("नाम बताइए", "Name Things", "Naam bataiye"), s: "", done: t.fluency, rx: false },
    { id: "loud", icn: "note", b: L("ऊँची आवाज़", "Strong Voice", "Oonchi awaaz"), s: "", done: t.loud, rx: !!S.rx.loud },
    { id: "melody", icn: "wave", b: L("सुर की कसरत", "Melody Voice", "Sur ki kasrat"), s: "", done: t.melody, rx: !!S.rx.melody },
    { id: "breath", icn: "leaf", b: L("धीमी साँस", "Calm Breathing", "Dheemi saans"), s: "", done: t.breath, rx: !!S.rx.breath },
    { id: "oromotor", icn: "heart", b: L("जीभ और जबड़ा", "Tongue & Jaw", "Jeebh aur jabda"), s: "", done: t.oromotor, rx: false },
    { id: "prosody", icn: "wave", b: L("आवाज़ की चाल", "Voice Movement", "Awaaz ki chaal"), s: "", done: t.prosody, rx: false },
  ];
  // Adaptive pick: badge the one exercise that helps most today.
  // Doctor's plan first, then weakest skill, then what you have not done lately.
  const recent = S.sessions.slice(-40);
  const avgLoud = (() => { const xs = recent.filter((s) => s.loud != null).map((s) => s.loud as number); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; })();
  const avgPause = (() => { const xs = recent.filter((s) => s.pause != null).map((s) => s.pause as number); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; })();
  const lastDone = (src: string) => { const s = [...recent].reverse().find((x) => x.src === src); return s ? s.d : null; };
  const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const score = (id: string) => {
    let sc = 0;
    if (nodes.find((n) => n.id === id)?.rx) sc += 100;
    if ((id === "loud" || id === "aaah") && (avgLoud == null || avgLoud < 45)) sc += 30;
    if (id === "breath" && avgPause != null && avgPause > 8) sc += 25;
    const ld = lastDone(id);
    if (!ld || ld < yesterday) sc += 20;
    return sc;
  };
  const pick = (() => {
    const todo = nodes.filter((n) => !n.done && n.id !== "today");
    if (!todo.length) return null;
    return todo.reduce((a, b) => (score(b.id) > score(a.id) ? b : a)).id;
  })();
  let curSet = false;
  return (
    <>
      <div className="jhead">
        <div className="sec" style={{ margin: 0 }}>{L("आज का सफ़र", "Today's journey")}</div>
        <BirdArt pose="flying" width={56} />
      </div>
      <div className="jwrap">
      <div className="jpath">
        {nodes.map((n) => {
          const cur = !n.done && !curSet; if (cur) curSet = true;
          return (
            /* The whole row is the target. The words are the obvious thing to tap
               and they used to be dead text beside a button, so a person tapping the
               exercise name saw nothing happen. One button, icon and label inside it,
               no nested control. */
            <button key={n.id} className={"jrow" + (cur ? " cur" : "")} onClick={() => go(n.id)} aria-label={n.b}>
              <div className="jmeta">
                {cur && <span className="jnow">{L("अभी यहाँ", "You are here")}</span>}
                <b>{n.b}</b>{n.s ? <span>{n.s}</span> : null}
                {n.done && <span className="jdone">✓ {L("हो गया", "Done today")}</span>}
              </div>
              <span className={"jnode " + (n.done ? "done" : cur ? "cur" : "todo")}>
                {cur && <img className="jbird" src="/tota_flying.webp" alt="Toto is waiting here" />}
                {n.done ? <span className="jcheck">✓</span> : <Ic n={n.icn} s={26} />}
              </span>
            </button>
          );
        })}
      </div>
      {/* Wide screens only: the rail alone leaves half the frame empty, so the
          space earns itself with what today actually holds. Hidden on phones. */}
      <aside className="jstats" aria-label={L("आज का हिसाब", "Today so far", "Aaj ka hisaab")}>
        <div className="jstat">
          <b>{t.turns || 0}</b>
          <span>{L("बातचीत", "Talks today", "Baat-cheet")}</span>
        </div>
        <div className="jstat">
          <b>{nodes.filter((n) => n.done).length}<i>/{nodes.length}</i></b>
          <span>{L("काम पूरे", "Steps done", "Kaam poore")}</span>
        </div>
        <div className="jstat">
          <b>{streak()}</b>
          <span>{S.lang === "hi" ? "दिन" : "Day streak"}</span>
        </div>
        {nodes.some((n) => n.rx && !n.done) && (
          <p className="jstatnote"><Ic n="clip" s={14} /> {L("कुछ काम डॉक्टर के प्लान से हैं", "Some steps come from your doctor's plan", "Kuch kaam doctor ke plan se hain")}</p>
        )}
      </aside>
      </div>
    </>
  );
}
