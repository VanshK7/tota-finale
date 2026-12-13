"use client";
import { useToto } from "@/lib/store";
import { go } from "@/lib/actions";
import { L } from "@/lib/helpers";
import { Ic } from "@/lib/icons";
import BirdArt from "./BirdArt";

export default function Journey() {
  const { S } = useToto();
  const t = S.today;
  const nodes = [
    { id: "today", icn: "chat", b: "Talk", s: "", done: (t.turns || 0) > 0, rx: false },
    { id: "oromotor", icn: "heart", b: "Mouth Warm-up", s: "", done: t.oromotor, rx: !!S.rx.oromotor },
    { id: "aaah", icn: "wind", b: "Wake Toto", s: "", done: t.aaah, rx: !!S.rx.aaah },
    { id: "read", icn: "book", b: "Read Aloud", s: "", done: t.read, rx: !!S.rx.read },
    { id: "fluency", icn: "tag", b: "Name Things", s: "", done: t.fluency, rx: false },
    { id: "prosody", icn: "wave", b: "Voice Movement", s: "", done: t.prosody, rx: !!S.rx.prosody },
    { id: "loud", icn: "note", b: "Strong Voice", s: "", done: t.loud, rx: !!S.rx.loud },
    { id: "melody", icn: "wave", b: "Melody Voice", s: "", done: t.melody, rx: !!S.rx.melody },
    { id: "breath", icn: "leaf", b: "Calm Breathing", s: "", done: t.breath, rx: !!S.rx.breath },
  ];
  let curSet = false;
  return (
    <>
      <div className="jhead" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div className="sec" style={{ margin: 0 }}>{L("आज का सफ़र", "Today's journey")}</div>
        <BirdArt pose="flying" width={56} />
      </div>
      <div className="jpath">
        {nodes.some((n) => n.rx && !n.done) && (
          <div className="jrxnote"><Ic n="clip" s={13} /> {L("निशान वाले गेम्स डॉक्टर के प्लान से हैं", "Marked games come from your doctor's plan", "Marked games doctor ke plan se hain")}</div>
        )}
        {nodes.map((n) => {
          const cur = !n.done && !curSet; if (cur) curSet = true;
          return (
            <div key={n.id} className={"jrow" + (cur ? " cur" : "")}>
              <div className="jmeta">
                <b>{n.b}</b>{n.s ? <span>{n.s}</span> : null}
                {n.done && <span className="jdone">✓ {L("हो गया", "Done today")}</span>}
              </div>
              <button className={"jnode " + (n.done ? "done" : cur ? "cur" : "todo")} onClick={() => go(n.id)} aria-label={n.b}>
                {cur && <img className="jbird" src="/tota_flying.png" alt="Toto is waiting here" />}
                {n.done ? <span className="jcheck">✓</span> : <Ic n={n.icn} s={26} />}
              </button>
              <div className="jside">{cur && <span className="jnow">{L("अभी यहाँ", "You are here")}</span>}</div>
            </div>
          );
        })}
      </div>
    </>
  );
}
