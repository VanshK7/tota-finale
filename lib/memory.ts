/* What Toto may remember and what it may bring up. Pure.

   Rules, from the research brief:
   - A memory taken from a chat needs the person's own words as proof (a quote
     found in what they actually said). No quote, no memory.
   - Anything about death, illness, money or family fights is stored but never
     brought up by Toto on its own.
   - Doctor notes and health facts are never used as small talk, and a pain or
     a fall is never stored as a memory. */

import { normT, wdist } from "./helpers";
import type { MemCand } from "./planner";
import { detectFlag } from "./safety";

export type MemLike = {
  fact: string; kind: string; src: string; who: string;
  fresh?: boolean; ts?: number; kept?: boolean;
  quote?: string; about?: string[]; sensitive?: boolean;
};

export type Extracted = { fact: string; kind: string; quote: string; about: string[] };

const SENSITIVE = new RegExp(
  "(?:^|[^\\p{L}\\p{M}])(?:" + [
    "died", "dead", "death", "passed away", "funeral", "hospital", "cancer", "surgery", "loan", "debt", "money", "divorce", "fight", "fought", "abuse", "beaten", "hit me",
    "guzar", "nidhan", "swargwas", "maut", "karz", "talaq", "jhagda", "jhagde", "marr",
    "मर गए", "मर गई", "मर गया", "गुज़र", "गुजर", "निधन", "स्वर्गवास", "मौत", "अस्पताल", "कर्ज़", "कर्ज", "तलाक", "झगड़ा", "झगड़े", "कैंसर",
  ].join("|") + ")", "iu");

export const isSensitive = (text: string): boolean => SENSITIVE.test((text || "").normalize("NFKC"));

/* Most of the words of the quote must be in what was said. A paraphrase or a
   made-up quote is not. */
export function grounded(quote: string, heard: string): boolean {
  const q = normT(quote).split(" ").filter(Boolean);
  if (q.length < 2) return false;
  const h = new Set(normT(heard).split(" ").filter(Boolean));
  const hit = q.filter((w) => h.has(w)).length;
  return hit / q.length >= 0.7;
}

const DUP = 0.25;
export const isDuplicate = (fact: string, mems: MemLike[]): boolean => {
  const f = normT(fact);
  return mems.some((m) => { const o = normT(m.fact); return o === f || wdist(o, f) < DUP; });
};

/* New memories to add from what the model returned. */
export function fromChat(found: Extracted[], heard: string, existing: MemLike[], now: number): MemLike[] {
  const out: MemLike[] = [];
  for (const m of found) {
    if (!grounded(m.quote, heard)) continue;
    if (detectFlag(m.fact) || detectFlag(m.quote)) continue;
    if (isDuplicate(m.fact, [...existing, ...out])) continue;
    const sensitive = isSensitive(m.fact) || isSensitive(m.quote);
    out.push({
      fact: m.fact, kind: m.kind, src: "talk", who: "From chat", fresh: true, ts: now,
      kept: !sensitive, sensitive, quote: m.quote, about: m.about,
    });
  }
  return out;
}

/* Memories Toto may bring up on its own. */
export function candidates(mems: MemLike[]): MemCand[] {
  return mems.flatMap((m, idx): MemCand[] => {
    if (m.src === "doctor" || m.kind === "health" || m.sensitive || isSensitive(m.fact)) return [];
    if (m.src === "family" || m.kept) return [{ key: normT(m.fact), idx }];
    return [];
  });
}

/* People named in memories, with how many memories mention each. A small
   graph for the family screen. */
export function peopleGraph(mems: MemLike[]): { name: string; count: number; facts: string[] }[] {
  const by = new Map<string, { name: string; count: number; facts: string[] }>();
  for (const m of mems) {
    if (m.sensitive) continue;
    for (const a of m.about ?? []) {
      const key = normT(a);
      if (!key) continue;
      const e = by.get(key) ?? { name: a, count: 0, facts: [] };
      e.count++; e.facts.push(m.fact);
      by.set(key, e);
    }
  }
  return [...by.values()].sort((a, b) => b.count - a.count);
}
