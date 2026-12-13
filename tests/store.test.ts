import { describe, expect, test } from "bun:test";
import { normalizeSaved, dayKey, addDays } from "../lib/store";
import { activeDaysThisWeek } from "../lib/report";
import { meterLevel } from "../lib/audio";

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
