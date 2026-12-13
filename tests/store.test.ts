import { describe, expect, test } from "bun:test";
import { normalizeSaved, dayKey, addDays } from "../lib/store";
import { activeDaysThisWeek } from "../lib/report";
import { meterLevel } from "../lib/audio";

describe("dualHear", () => {
  test("the second listener is off by default and for saved state from an older build", () => {
    expect(normalizeSaved(null).dualHear).toBe(false);
    expect(normalizeSaved({ name: "Asha" }).dualHear).toBe(false);
  });
  test("only a real true turns it on", () => {
    expect(normalizeSaved({ dualHear: true }).dualHear).toBe(true);
    for (const bad of ["true", 1, {}, null]) expect(normalizeSaved({ dualHear: bad }).dualHear).toBe(false);
  });
});

describe("normalizeSaved", () => {
  test("falls back to the seed for anything that is not an object", () => {
    for (const bad of [null, 5, "x", [], undefined]) expect(normalizeSaved(bad).today.d).toBe(dayKey());
  });
  test("an old save missing fields still loads whole", () => {
    const s = normalizeSaved({ name: "Sunita", onboarded: true });
    expect(s.name).toBe("Sunita");
    expect(Array.isArray(s.sessions)).toBe(true);
    expect(s.today.celebrated).toBe(false);
  });
  test("yesterday's progress does not carry into today", () => {
    const y = dayKey(addDays(-1));
    const s = normalizeSaved({ today: { d: y, turns: 9, celebrated: true }, lastTopic: "cricket" });
    expect(s.today.d).toBe(dayKey());
    expect(s.today.turns).toBe(0);
    expect(s.today.celebrated).toBe(false);
    expect(s.lastTopic).toBeUndefined();
  });
  test("today's progress is kept", () => {
    expect(normalizeSaved({ today: { d: dayKey(), turns: 2 } }).today.turns).toBe(2);
  });
});

describe("activeDaysThisWeek", () => {
  test("counts the last seven calendar days, not the last seven keys", () => {
    const days: Record<string, boolean> = {};
    for (let i = 20; i >= 0; i--) days[dayKey(addDays(-i))] = i % 2 === 0;
    expect(activeDaysThisWeek(days)).toBe(4);
  });
  test("ignores days older than a week", () => {
    expect(activeDaysThisWeek({ [dayKey(addDays(-30))]: true })).toBe(0);
  });
});

describe("meterLevel", () => {
  test("a zero ambient reading does not make quiet noise count as strong", () => {
    expect(meterLevel(0.01, 0)).toBeLessThan(0.5);
  });
  test("a loud voice over a quiet room fills the meter", () => {
    expect(meterLevel(0.2, 0.005)).toBe(1);
  });
});

import { cleanLedger, cleanAlerts } from "../lib/store";
import { planBeat, freshSitting } from "../lib/planner";

describe("saved conversation state", () => {
  test("a malformed ledger entry is dropped, not trusted", () => {
    const today = dayKey();
    const l = cleanLedger({ a: "2026-12-12", b: {}, c: { day: "bad", n: 1 }, d: { day: today, n: 2 }, e: { day: "2020-01-01", n: 1 } });
    expect(Object.keys(l)).toEqual(["d"]);
  });
  test("a corrupt save does not crash the planner or make it fixate", () => {
    const s = normalizeSaved({ ledger: { breakfast: { day: "bad", n: 1 }, x: "y" } });
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const b = planBeat({ part: "morning", day: dayKey(), heard: false, mems: [], ledger: s.ledger, sitting: freshSitting(), rand: Math.random });
      if (b.kind === "opener") seen.add(b.topic.key);
    }
    expect(seen.size).toBeGreaterThan(2);
  });
  test("malformed alerts are filtered", () => {
    expect(cleanAlerts([{ ts: 1 }, "x", { ts: 2, level: "urgent", reason: "a fall", heard: "h", to: ["Meena", 5] }])).toEqual([
      { ts: 2, level: "urgent", reason: "a fall", heard: "h", to: ["Meena"], sent: false },
    ]);
    expect(cleanAlerts("nope")).toEqual([]);
  });
  test("an invalid language falls back to Hinglish", () => {
    expect(normalizeSaved({ lang: "klingon" }).lang).toBe("hinglish");
  });
});
