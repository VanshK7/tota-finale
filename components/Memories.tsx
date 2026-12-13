"use client";
import { useToto } from "@/lib/store";
import { Ic, KIND_ICON } from "@/lib/icons";
import { useEffect } from "react";
import { persist, memText } from "@/lib/store";
import { normT } from "@/lib/helpers";

/* Toto's memory book, grouped by the parts of a life.
   Everything here came from a real conversation or the family, and says so. */
const GROUP_LABEL: Record<string, string> = {
  family: "People you love",
  food: "Favourite foods",
  music: "Music you hum",
  place: "Places in your heart",
  health: "Health notes",
  routine: "Your routines",
  other: "Little things",
};
const GROUPS: string[] = ["family", "food", "music", "place", "health", "routine", "other"];
const glabel = (k: string) => GROUP_LABEL[k] || GROUP_LABEL.other;

export default function Memories() {
  const { S } = useToto();
  // New memories stay highlighted while the book is open and are marked seen on leaving.
  useEffect(() => () => {
    let changed = false;
    S.mem.forEach((m) => { if (m.fresh) { delete m.fresh; changed = true; } });
    if (changed) persist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const src: Record<string, [string, string]> = { talk: ["Heard in chat", "talk"], family: ["From family", "family"], doctor: ["From doctor", "doctor"] };
  const byKind: Record<string, typeof S.mem> = {};
  S.mem.forEach((m) => { (byKind[m.kind] = byKind[m.kind] || []).push(m); });
  const groups = GROUPS.filter((k) => byKind[k]?.length);
  Object.keys(byKind).forEach((k) => { if (!GROUPS.includes(k)) groups.push(k); });
  return (
    <div className="s-memories">
      <div className="sec">Toto&#39;s memory book</div>
      <div className="memhero">
        <img className="mascot-xs" src="/tota_reading.png" alt="Toto with her memory book" />
        <p>{S.mem.length
          ? <>I keep <b>{S.mem.length} little {S.mem.length === 1 ? "thing" : "things"}</b> about you safe.</>
          : "Nothing yet. Talk to Toto and this book fills up."}</p>
      </div>
      {S.mem.length === 0 && <div className="memempty" aria-hidden="true"><i /><i /><i /></div>}
      {groups.map((k) => (
        <div key={k} className="memgroup">
          <div className="memghead"><span className={"memgic k-" + (GROUPS.includes(k) ? k : "other")}><Ic n={KIND_ICON[k] || "heart"} s={17} /></span>{glabel(k)}<span className="memn">{byKind[k].length}</span></div>
          <div className="memlist">
            {[...byKind[k]].reverse().map((m, i) => (
              <div key={i} className={"mem" + (m.fresh ? " new" : "")}>
                <div>
                  <b>{memText(m)}</b>
                  <span className={"chip " + (src[m.src]?.[1] || "talk")}>
                    {src[m.src]?.[0] || "Heard in chat"}{m.src !== "talk" && m.who ? " · " + m.who : ""}
                  </span>
                  {m.sensitive && <span className="chip sample">Sensitive: Toto will not bring it up</span>}
                </div>
                {m.src === "talk" && (
                  <button className="typebtn memrm" onClick={() => { const at = S.mem.indexOf(m); if (at >= 0) { S.mem.splice(at, 1); delete S.ledger[normT(m.fact)]; persist(); } }}>
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
