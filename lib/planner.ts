/* Picks what Toto talks about next. Pure: no store, no clock, no randomness of
   its own (the caller passes `rand`), so the same input always gives the same
   answer and it can be tested.

   The model never chooses the topic. Language models fixate on whatever they
   said last, so code decides the topic and the model only words it. */

export type Part = "morning" | "afternoon" | "evening" | "night";

export type Topic = { key: string; hint: string; parts: Part[] };

export type Beat =
  | { kind: "opener"; topic: Topic }
  | { kind: "everyday"; topic: Topic }
  | { kind: "memory"; idx: number }
  | { kind: "followup" }
  | { kind: "offer" }
  /* Replaces the plan when the person mentions pain or a fall. No topic, no game. */
  | { kind: "care" };

export type BeatKind = Beat["kind"];

/* key -> the last time Toto brought it up. Kept across days. */
export type Ledger = Record<string, { day: string; n: number }>;

/* What happened so far in this sitting. Kept in memory, not saved. */
export type Sitting = { turn: number; kinds: BeatKind[]; keys: string[]; lastOffer: number; offers: number; declined: boolean };

export type MemCand = { key: string; idx: number };

export const freshSitting = (): Sitting => ({ turn: 0, kinds: [], keys: [], lastOffer: -99, offers: 0, declined: false });

const ALL: Part[] = ["morning", "afternoon", "evening", "night"];
const t = (key: string, hint: string, parts: Part[] = ALL): Topic => ({ key, hint, parts });

/* The hint is for the model, in English. Concrete and sensory, never a quiz. */
export const EVERYDAY: Topic[] = [
  t("breakfast", "what they had for breakfast today, or like to have", ["morning", "afternoon"]),
  t("sleep", "how they slept last night", ["morning"]),
  t("chai", "their chai or tea: how they take it, who they drink it with", ["morning", "afternoon", "evening"]),
  t("lunch", "what they ate for lunch, and whether they liked it", ["afternoon"]),
  t("walk", "a walk, the garden, or the weather outside right now", ["morning", "afternoon", "evening"]),
  t("weather", "the weather today and how it feels to them", ALL),
  t("song", "a song or singer they enjoy; ask which one they would hum today", ALL),
  t("film", "an old film or actor they loved watching", ALL),
  t("festival", "a festival or celebration and the food and people around it", ALL),
  t("garden", "plants, birds or anything they can see from their window", ["morning", "afternoon"]),
  t("hometown", "the town or street where they grew up and what it smelled or sounded like", ALL),
  t("call", "who they last talked to on the phone or in person today", ["afternoon", "evening"]),
  t("dinner", "what is for dinner tonight, or a dish they enjoy cooking or eating", ["afternoon", "evening"]),
  t("tv", "a programme, a cricket match or the news they watch", ["afternoon", "evening", "night"]),
  t("bestPart", "the best small thing that happened today", ["evening", "night"]),
  t("tomorrow", "something they are looking forward to tomorrow", ["evening", "night"]),
  t("recipe", "a recipe or dish they are known for in the family", ALL),
  t("schoolFriend", "a friend from their school days: ask them directly to tell you about one", ALL),
  t("collegeFriend", "a friend from their college or early working years: ask them directly to tell you about one", ALL),
  t("bestFriend", "who their best friend is: ask it directly, as \"who is your best friend?\"", ALL),
  t("neighbours", "neighbours, the street and the small news around the house", ["morning", "afternoon", "evening"]),
  t("firstJob", "their first job or something they were proud to do in their working life", ALL),
];

const WEIGHT = { everyday: 0.4, memory: 0.3, followup: 0.3 };
/* Memories are texture, not proof: at most one every few turns, whichever one it is. */
export const MEMORY_GAP_TURNS = 5;
/* Offer an exercise after this many turns, then again after the gap, at most
   twice a sitting, and never again once the person has said no. */
export const OFFER_AFTER = 3;
export const OFFER_GAP_TURNS = 6;
export const OFFERS_MAX = 2;

/* A bad date in a saved ledger counts as "long ago", never as NaN. */
const dayNumber = (d: string): number => {
  const [y, m, dd] = String(d).split("-").map(Number);
  const n = Math.floor(Date.UTC(y, (m || 1) - 1, dd || 1) / 86400000);
  return Number.isFinite(n) ? n : 0;
};
const daysBetween = (a: string, b: string) => Math.max(0, dayNumber(b) - dayNumber(a));

export type PlanIn = {
  part: Part;
  day: string;
  heard: boolean;
  mems: MemCand[];
  ledger: Ledger;
  sitting: Sitting;
  rand: () => number;
};

function pickWeighted<T>(items: { v: T; w: number }[], rand: () => number): T | null {
  const total = items.reduce((s, x) => s + x.w, 0);
  if (total <= 0) return null;
  let r = rand() * total;
  for (const x of items) { r -= x.w; if (r <= 0) return x.v; }
  return items[items.length - 1].v;
}

/* A memory is allowed when it was not asked today, not already in this sitting,
   and not within the gap. Memories not asked for the longest weigh more, and a
   memory never asked before weighs most. That is the comeback. */
function eligibleMemories(i: PlanIn): { v: MemCand; w: number }[] {
  if (i.sitting.kinds.slice(-MEMORY_GAP_TURNS).includes("memory")) return [];
  return i.mems
    .filter((m) => !i.sitting.keys.includes(m.key) && i.ledger[m.key]?.day !== i.day)
    .map((m) => {
      const seen = i.ledger[m.key];
      const w = !seen ? 1.6 : Math.min(2, 1 + daysBetween(seen.day, i.day) / 3);
      return { v: m, w };
    });
}

function eligibleTopics(i: PlanIn): Topic[] {
  const forPart = EVERYDAY.filter((x) => x.parts.includes(i.part));
  const fresh = forPart.filter((x) => !i.sitting.keys.includes(x.key) && i.ledger[x.key]?.day !== i.day);
  if (fresh.length) return fresh;
  const asked = i.sitting.keys.filter((_, n) => i.sitting.kinds[n] === "opener" || i.sitting.kinds[n] === "everyday");
  const lastThree = new Set(asked.slice(-3));
  return forPart.filter((x) => !lastThree.has(x.key));
}

function pickTopic(i: PlanIn): Topic {
  const pool = eligibleTopics(i);
  const list = pool.length ? pool : EVERYDAY;
  /* Topics not asked for the longest come first. */
  const w = list.map((x) => {
    const seen = i.ledger[x.key];
    return { v: x, w: !seen ? 1.6 : Math.min(2, 1 + daysBetween(seen.day, i.day) / 3) };
  });
  return pickWeighted(w, i.rand) ?? list[0];
}

export function planBeat(i: PlanIn): Beat {
  const { sitting } = i;
  if (sitting.turn === 0) return { kind: "opener", topic: pickTopic(i) };
  const last = sitting.kinds[sitting.kinds.length - 1];
  if (sitting.turn >= OFFER_AFTER && sitting.turn - sitting.lastOffer >= OFFER_GAP_TURNS && sitting.offers < OFFERS_MAX && !sitting.declined) return { kind: "offer" };

  const lastTwoFollow = sitting.kinds.slice(-2).every((k) => k === "followup") && sitting.kinds.length >= 2;
  const mems = eligibleMemories(i);
  const w = {
    everyday: WEIGHT.everyday,
    memory: mems.length ? WEIGHT.memory : 0,
    followup: i.heard && last !== "offer" && !lastTwoFollow ? WEIGHT.followup : 0,
  };
  const kind = pickWeighted([
    { v: "everyday" as const, w: w.everyday },
    { v: "memory" as const, w: w.memory },
    { v: "followup" as const, w: w.followup },
  ], i.rand) ?? "everyday";

  if (kind === "memory") {
    const m = pickWeighted(mems, i.rand);
    if (m) return { kind: "memory", idx: m.idx };
  }
  if (kind === "followup") return { kind: "followup" };
  return { kind: "everyday", topic: pickTopic(i) };
}

export const beatKey = (b: Beat, mems: MemCand[]): string => {
  if (b.kind === "opener" || b.kind === "everyday") return b.topic.key;
  if (b.kind === "memory") return mems.find((m) => m.idx === b.idx)?.key ?? "mem:" + b.idx;
  return b.kind;
};

/* Record what was just asked, in the sitting and in the saved ledger. */
export function recordBeat(b: Beat, mems: MemCand[], day: string, sitting: Sitting, ledger: Ledger): { sitting: Sitting; ledger: Ledger } {
  const key = beatKey(b, mems);
  const next: Sitting = {
    turn: sitting.turn + 1,
    kinds: [...sitting.kinds, b.kind],
    keys: [...sitting.keys, key],
    lastOffer: b.kind === "offer" ? sitting.turn : sitting.lastOffer,
    offers: sitting.offers + (b.kind === "offer" ? 1 : 0),
    declined: sitting.declined,
  };
  const topical = b.kind === "opener" || b.kind === "everyday" || b.kind === "memory";
  const nextLedger: Ledger = topical ? { ...ledger, [key]: { day, n: (ledger[key]?.n ?? 0) + 1 } } : ledger;
  return { sitting: next, ledger: nextLedger };
}
