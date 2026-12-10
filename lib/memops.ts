"use client";
/* P1: structured memory writes.

   The chat call already returns a memory array, and it under-writes: on the
   baseline the two-hours case was missed in every language. This runs a second,
   cheap extraction call after the reply has been spoken, so it never sits on the
   critical path, and it asks for operations rather than a list, because the
   vocabulary is what fixes the under-write (ADD, UPDATE, SUPERSEDE, NOOP).

   Two guards, both deterministic and both before anything is stored:
   - Every operation carries a quote from the person's own words. If that quote
     does not appear in what they actually said, the operation is dropped. A model
     that invents a fact cannot invent the quote that licenses it.
   - An UPDATE or SUPERSEDE must name a memory that exists. Anything else is
     treated as an ADD, so a hallucinated target cannot delete a real memory.

   Off by default: localStorage "toto.mem2" = "1" turns it on. The inline array
   path stays exactly as it is until this has been measured. */

import { post } from "./api";
import { normT } from "./helpers";

export type MemOp = { op: "ADD" | "UPDATE" | "SUPERSEDE" | "NOOP"; fact?: string; quote?: string; replaces?: string };
import type { Mem } from "./store";
export type { Mem };

const SYS = `You maintain the memory book of Toto, a companion for an older person in India.
Read the person's latest line and the memories already stored. Return the smallest set of operations that keeps the book true.

Operations:
- ADD: a durable fact about the person that is not in the book yet (family, health, routine, food, music, place, a plan with a date).
- UPDATE: the same fact with a detail changed; "replaces" is the existing fact word for word.
- SUPERSEDE: a newer statement contradicts an existing fact; "replaces" is the existing fact word for word.
- NOOP: nothing durable was said. One-off meals, weather, passing moods are NOOP.

Rules:
- Every operation must carry "quote": the exact words from the person's line that support it, copied, not paraphrased.
- Facts are short English statements, third person, no names the person did not say.
- Never invent a detail, a date, a name or a relationship. If the line does not say it, it is not a fact.
- Reply ONLY as JSON: {"ops": [{"op": "ADD"|"UPDATE"|"SUPERSEDE"|"NOOP", "fact": string, "quote": string, "replaces": string}]}`;

export const mem2On = () => {
  try { return localStorage.getItem("toto.mem2") === "1"; } catch { return false; }
};

/* Pure, so it can be tested without a model: given the ops and what the person
   actually said, return the operations that are licensed and applicable. */
export function vetOps(ops: MemOp[], said: string, mem: Mem[], log?: (msg: string) => void): MemOp[] {
  const hay = normT(said || "");
  const known = new Set(mem.map((m) => normT(m.fact)));
  const out: MemOp[] = [];
  for (const o of ops || []) {
    if (!o || !o.op) { log?.("drop: malformed " + JSON.stringify(o)); continue; }
    if (o.op === "NOOP") { log?.("noop: " + (o.quote || "").slice(0, 40)); continue; }
    const fact = String(o.fact || "").trim();
    const quote = normT(String(o.quote || ""));
    if (!fact) { log?.("drop: empty fact"); continue; }
    if (!quote || quote.length < 3 || !hay.includes(quote)) {
      log?.("drop: quote not in what was said -> " + JSON.stringify({ op: o.op, fact: fact.slice(0, 50), quote: (o.quote || "").slice(0, 50) }));
      continue;
    }
    if (o.op === "UPDATE" || o.op === "SUPERSEDE") {
      const target = normT(String(o.replaces || ""));
      /* The model rarely reproduces a stored fact word for word, and an exact-only
         match turned a supersede into a second contradictory row. The target may
         now match fuzzily; the quote check above stays exact. */
      const hit = target && known.has(target) ? target : nearest(target, mem);
      if (!hit) { log?.("downgrade: update target not in book -> ADD " + fact.slice(0, 50)); out.push({ op: "ADD", fact, quote: o.quote }); }
      else out.push({ ...o, fact, replaces: hit });
      continue;
    }
    if (known.has(normT(fact))) { log?.("drop: already in book -> " + fact.slice(0, 50)); continue; }
    out.push({ op: "ADD", fact, quote: o.quote });
  }
  return out;
}

/* Nearest stored fact to a target, by word overlap, or null when nothing is close
   enough to be the same fact. Deliberately conservative: a wrong supersede
   destroys a true memory, so the floor is high. */
function nearest(target: string, mem: Mem[]): string | null {
  if (!target) return null;
  const t = new Set(target.split(" ").filter((w) => w.length > 2));
  let best = "", score = 0;
  for (const m of mem) {
    const f = normT(m.fact);
    const words = new Set(f.split(" ").filter((w) => w.length > 2));
    let hit = 0;
    for (const w of t) if (words.has(w)) hit++;
    const j = hit / Math.max(1, Math.min(t.size, words.size));
    if (j > score) { score = j; best = f; }
  }
  return score >= 0.5 ? best : null;
}

/* Apply vetted operations to a memory list. Returns the new list and what changed,
   so the caller can show a "saving" state and a toast that is true. */
export function applyOps(mem: Mem[], ops: MemOp[]): { mem: Mem[]; added: string[]; replaced: string[] } {
  const next = mem.slice();
  const added: string[] = [], replaced: string[] = [];
  for (const o of ops) {
    const fact = String(o.fact || "").trim();
    if (!fact) continue;
    if (o.op === "ADD") {
      if (next.some((m) => normT(m.fact) === normT(fact))) continue;
      next.push({ fact, kind: "other", src: "talk", who: "From chat", fresh: true, ts: Date.now() });
      added.push(fact);
      continue;
    }
    const target = normT(String(o.replaces || ""));
    const i = next.findIndex((m) => normT(m.fact) === target || normT(m.fact) === normT(String(o.replaces || "")));
    if (i < 0) { next.push({ fact, kind: "other", src: "talk", who: "From chat", fresh: true, ts: Date.now() }); added.push(fact); continue; }
    replaced.push(next[i].fact);
    /* A real statement replaced the seeded example, so the row stops being a
       sample: the person is looking at their own memory now. */
    /* The chip says where this fact came from, so a fact the person just spoke
       stops being credited to whoever put the old version there. */
    next[i] = { ...next[i], fact, fresh: true, updated: true, sample: false, src: "talk", who: "Told Toto", ts: Date.now() };
  }
  return { mem: next, added, replaced };
}

/* The extraction call. Fire-and-forget: a failure changes nothing and is never
   surfaced, because the person is mid-conversation and the book is already
   usable without it. */
export async function remember(said: string, mem: Mem[]): Promise<MemOp[] | null> {
  if (!mem2On() || !said || said.trim().length < 4) return null;
  const top = mem.slice(-12).map((m) => "- " + m.fact).join("\n") || "(empty)";
  try {
    const j = await post("chat", {
      system: SYS,
      /* "content", not "text": the backend forwards these straight to an
         OpenAI-style messages array, and a message with no content reaches the
         model as an empty turn, which is why every extraction answered ops:[] . */
      messages: [{ role: "user", content: "PERSON SAID: " + said + "\n\nMEMORIES STORED:\n" + top }],
    }, { deadlineMs: 10000 });
    /* The backend passes the model's own JSON through untouched, so a
       well-behaved answer arrives as {ops:[...]}, not wrapped in "reply". */
    const jj = j as { ops?: MemOp[]; reply?: string };
    if (Array.isArray(jj.ops)) return jj.ops;
    const raw = String(jj.reply || "");
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const parsed = JSON.parse(m[0]) as { ops?: MemOp[] };
    return Array.isArray(parsed.ops) ? parsed.ops : null;
  } catch { return null; }
}
