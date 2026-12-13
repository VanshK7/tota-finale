"use client";
import { useToto } from "@/lib/store";
import { go } from "@/lib/actions";
import { L, exName } from "@/lib/helpers";
import type { ExId } from "@/lib/lang";
import { Ic } from "@/lib/icons";
import BirdArt from "./BirdArt";

export default function Journey() {
  const { S } = useToto();
  const t = S.today;
  const nodes: { id: string; ex: ExId; icn: string; done: boolean; rx: boolean }[] = [
    { id: "oromotor", ex: "oromotor", icn: "heart", done: t.oromotor, rx: !!S.rx.oromotor },
    { id: "aaah", ex: "aaah", icn: "wind", done: t.aaah, rx: !!S.rx.aaah },
    { id: "melody", ex: "melody", icn: "wave", done: t.melody, rx: !!S.rx.melody },
    { id: "today", ex: "talk", icn: "chat", done: (t.turns || 0) > 0, rx: false },
    { id: "read", ex: "read", icn: "book", done: t.read, rx: !!S.rx.read },
    { id: "fluency", ex: "fluency", icn: "tag", done: t.fluency, rx: false },
    { id: "prosody", ex: "prosody", icn: "wave", done: t.prosody, rx: !!S.rx.prosody },
    { id: "loud", ex: "loud", icn: "note", done: t.loud, rx: !!S.rx.loud },
    { id: "breath", ex: "breath", icn: "leaf", done: t.breath, rx: !!S.rx.breath },
  ];
  let curSet = false;
  return (
    <>
      <div className="jhead" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div className="sec" style={{ margin: 0 }}>{L("आज का सफ़र", "Today's journey", "Aaj ka safar")}</div>
        <BirdArt pose="flying" width={56} />
      </div>
      <div className="jpath">
        {nodes.some((n) => n.rx && !n.done) && (
          <div className="jrxnote"><Ic n="clip" s={13} /> {L("निशान वाले गेम्स डॉक्टर के प्लान से हैं", "Marked games come from your doctor's plan", "Marked games aapke doctor ke plan se hain")}</div>
        )}
        {nodes.map((n) => {
          const cur = !n.done && !curSet; if (cur) curSet = true;
          const name = exName(n.ex);
          return (
            <div key={n.id} className={"jrow" + (cur ? " cur" : "")}>
              <div className="jmeta">
                <b>{name}</b>
                {n.done && <span className="jdone">✓ {L("आज हो गया", "Done today", "Aaj ho gaya")}</span>}
              </div>
              <button className={"jnode " + (n.done ? "done" : cur ? "cur" : "todo")} onClick={() => go(n.id)} aria-label={n.rx && !n.done ? name + L(", डॉक्टर के प्लान से", ", from your doctor's plan", ", doctor ke plan se") : name}>
                {cur && <img className="jbird" src="/tota_flying.png" alt={L("तोतो यहाँ इंतज़ार कर रही है", "Toto is waiting here", "Toto yahan wait kar rahi hai")} />}
                {n.done ? <span className="jcheck">✓</span> : <Ic n={n.icn} s={26} />}
                {n.rx && !n.done && <span className="jrx" aria-hidden="true"><Ic n="clip" s={16} /></span>}
              </button>
              <div className="jside">{cur && <span className="jnow">{L("अभी यहाँ", "You are here", "Aap yahan hain")}</span>}</div>
            </div>
          );
        })}
      </div>
    </>
  );
}
