/* Picks what Toto talks about next. Pure: no store, no clock, no randomness of
   its own (the caller passes `rand`), so the same input always gives the same
   answer and it can be tested.

   The model never chooses the topic. Language models fixate on whatever they
   said last, so code decides the topic and the model only words it. */

export type Part = "morning" | "afternoon" | "evening" | "night";

/* `light` marks plain daily small talk (sleep, meals, how the day went). Only a light topic may open a
   sitting; the deeper ones (a funny story, a first job) come after the person has warmed up. */
export type Topic = { key: string; hint: string; parts: Part[]; light: boolean };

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
const t = (key: string, hint: string, parts: Part[] = ALL, light = false): Topic => ({ key, hint, parts, light });
const light = (key: string, hint: string, parts: Part[] = ALL): Topic => t(key, hint, parts, true);

/* The hint is for the model, in English. Each one invites a few sentences or a story, never a pick from a short list:
   no "X or Y", no yes or no, nothing about the weather or the view. */
export const EVERYDAY: Topic[] = [
  light("sleep", "how they slept last night, and how they feel this morning", ["morning"]),
  light("breakfast", "what they had for breakfast today and who made it", ["morning", "afternoon"]),
  light("chai", "their chai or tea: how they like it made and who they usually drink it with", ["morning", "afternoon", "evening"]),
  light("lunch", "what they ate for lunch and how it tasted", ["afternoon"]),
  t("funnyFriends", "a funny incident with their friends: ask them to tell you the story", ALL),
  t("funnyFamily", "the funniest thing that ever happened in their family: ask them to tell you the story", ALL),
  t("spouseFilm", "a film they enjoyed watching with their husband or wife or with the family, and what they loved about it", ALL),
  t("song", "a song or singer they love, and what it reminds them of", ALL),
  t("film", "an old film or actor they loved watching, and why", ALL),
  t("festival", "their favourite festival: what the house was like, the food, the people", ALL),
  t("hometown", "the town or street where they grew up: what it smelled and sounded like", ALL),
  t("childhood", "a favourite memory from their childhood: ask them to tell you the story", ALL),
  light("call", "who they last talked to today and what it was about", ["afternoon", "evening"]),
  light("dinner", "what is for dinner tonight, and the dish they love most to cook or eat", ["afternoon", "evening"]),
  light("tv", "a programme, a cricket match or the news they watch, and what they think of it", ["afternoon", "evening", "night"]),
  light("dayWas", "how their day has gone so far, in their own words", ["afternoon", "evening", "night"]),
  light("bestPart", "the best small thing that happened today, and who they would tell first", ["evening", "night"]),
  t("tomorrow", "what they are looking forward to tomorrow", ["evening", "night"]),
  t("recipe", "a recipe or dish they are known for in the family: ask them how they make it", ALL),
  t("schoolFriend", "a friend from their school days: ask them directly to tell you about one", ALL),
  t("collegeFriend", "a friend from their college or early working years: ask them directly to tell you about one", ALL),
  t("bestFriend", "who their best friend is: ask it directly, as \"who is your best friend?\"", ALL),
  t("neighbours", "the neighbours and the small news around the house: ask what they have heard lately", ["morning", "afternoon", "evening"]),
  t("firstJob", "their first job or something they were proud to do in their working life", ALL),
  t("proud", "something they did that they are proud of: ask them to tell you about it", ALL),
  t("advice", "the best advice they ever got, and who gave it", ALL),
];

const WEIGHT = { everyday: 0.4, memory: 0.3, followup: 0.3 };
/* Memories are texture, not proof: at most one every few turns, whichever one it is. */
export const MEMORY_GAP_TURNS = 5;
/* A sitting opens with a remembered thing this often, when one is allowed; otherwise with light small talk. */
export const MEMORY_OPENER_CHANCE = 0.4;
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

function eligibleTopics(i: PlanIn, openerOnly: boolean): Topic[] {
  const forPart = EVERYDAY.filter((x) => x.parts.includes(i.part) && (!openerOnly || x.light));
  const fresh = forPart.filter((x) => !i.sitting.keys.includes(x.key) && i.ledger[x.key]?.day !== i.day);
  if (fresh.length) return fresh;
  const asked = i.sitting.keys.filter((_, n) => i.sitting.kinds[n] === "opener" || i.sitting.kinds[n] === "everyday");
  const lastThree = new Set(asked.slice(-3));
  return forPart.filter((x) => !lastThree.has(x.key));
}

function pickTopic(i: PlanIn, openerOnly = false): Topic {
  const pool = eligibleTopics(i, openerOnly);
  const list = pool.length ? pool : EVERYDAY.filter((x) => x.light || !openerOnly);
  /* Topics not asked for the longest come first. */
  const w = list.map((x) => {
    const seen = i.ledger[x.key];
    return { v: x, w: !seen ? 1.6 : Math.min(2, 1 + daysBetween(seen.day, i.day) / 3) };
  });
  return pickWeighted(w, i.rand) ?? list[0];
}

export function planBeat(i: PlanIn): Beat {
  const { sitting } = i;
  if (sitting.turn === 0) {
    const mems = eligibleMemories(i);
    const m = mems.length && i.rand() < MEMORY_OPENER_CHANCE ? pickWeighted(mems, i.rand) : null;
    return m ? { kind: "memory", idx: m.idx } : { kind: "opener", topic: pickTopic(i, true) };
  }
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
