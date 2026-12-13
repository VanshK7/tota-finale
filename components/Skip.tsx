"use client";
import { go } from "@/lib/actions";
import { L } from "@/lib/helpers";

const ORDER = ["oromotor", "aaah", "read", "fluency", "prosody", "loud", "melody", "breath"] as const;

/* Every exercise ends with a way out that never reads as failing: it moves on
   to the next exercise and records nothing for the one left behind. */
export default function Skip({ from }: { from: (typeof ORDER)[number] }) {
  const next = ORDER[(ORDER.indexOf(from) + 1) % ORDER.length];
  return (
    <div className="skiprow">
      <button className="skipbtn" onClick={() => go(next)}>
        {L("आज रहने दीजिए, अगला", "Not today, next one", "Aaj rehne dijiye, agla")} <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}
