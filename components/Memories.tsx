"use client";
import { useTota } from "@/lib/store";
import { Ic, KIND_ICON } from "@/lib/icons";
import { useEffect } from "react";
import { persist } from "@/lib/store";

/* Tota's memory book, grouped by the parts of a life.
   Everything here came from a real conversation or the family, and says so. */
const GROUPS: [string, string][] = [
  ["family", "People you love"],
  ["food", "Favourite foods"],
  ["music", "Music you hum"],
  ["place", "Places in your heart"],
  ["health", "Health notes"],
  ["routine", "Your routines"],
  ["other", "Little things"],
];

export default function Memories() {
  const { S } = useTota();
  useEffect(() => {
    let changed = false;
    S.mem.forEach((m) => { if (m.fresh) { delete m.fresh; changed = true; } });
    if (changed) persist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const src: Record<string, [string, string]> = { talk: ["Heard in chat", "talk"], family: ["From family", "family"], doctor: ["From doctor", "doctor"] };
  const byKind: Record<string, typeof S.mem> = {};
  S.mem.forEach((m) => { (byKind[m.kind] = byKind[m.kind] || []).push(m); });
  const groups = GROUPS.filter(([k]) => byKind[k]?.length);
  Object.keys(byKind).forEach((k) => { if (!GROUPS.some(([g]) => g === k)) groups.push([k, "Little things"]); });
  return (
    <>
      <div className="sec">Tota&#39;s memory book</div>
      <div className="memhero">
        <img className="mascot-xs" src="/tota_reading.png" alt="Tota with his memory book" />
        <p>{S.mem.length
          ? <>I keep <b>{S.mem.length} little {S.mem.length === 1 ? "thing" : "things"}</b> about you safe, so our talks feel like old friends meeting.</>
          : <>Nothing yet. Talk to Tota and this book fills up.</>}</p>
      </div>
      {groups.map(([k, label]) => (
        <div key={k} className="memgroup">
          <div className="memghead"><span className={"memgic k-" + k}><Ic n={KIND_ICON[k] || "heart"} s={17} /></span>{label}</div>
          <div className="card" style={{ marginTop: 6 }}>
            {[...byKind[k]].reverse().map((m, i) => (
              <div key={i} className={"mem" + (m.fresh ? " new" : "")}>
                <div>
                  <b>{m.fact}</b>
                  <span className={"chip " + (src[m.src]?.[1] || "talk")}>
                    {src[m.src]?.[0] || "Heard in chat"}{m.src !== "talk" && m.who ? " · " + m.who : ""}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
