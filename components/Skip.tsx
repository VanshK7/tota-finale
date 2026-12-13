"use client";
import { go } from "@/lib/actions";

const ORDER = ["oromotor", "aaah", "read", "fluency", "prosody", "loud", "melody", "breath"] as const;

/* Every exercise ends with a way out that never reads as failing. Before the exercise is
   done it says Skip and records nothing; once done the same button says Next. */
export default function Skip({ from, done = false }: { from: (typeof ORDER)[number]; done?: boolean }) {
  const next = ORDER[(ORDER.indexOf(from) + 1) % ORDER.length];
  return (
    <div className="skiprow">
      <button className="skipbtn" onClick={() => go(next)}>
        {done ? "Next" : "Skip"} <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}
