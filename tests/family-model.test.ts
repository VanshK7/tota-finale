import { describe, expect, test } from "bun:test";
import type { CarePlan, PatientSnapshot } from "../lib/careTypes";
import { aaahRow, ago, heroOf, planItems, strengthRow, weekOf, whenText } from "../components/family/model";

const NOW = new Date(2026, 11, 13, 11, 30);
const at = (h: number, m: number, dayOffset = 0) => new Date(2026, 11, 13 + dayOffset, h, m).getTime();
const key = (offset: number) => { const d = new Date(NOW); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

const today = { d: key(0), turns: 0, aaah: false, read: false, fluency: false, loud: false, breath: false, melody: false, oromotor: false, prosody: false, celebrated: false };
const snap = (over: Partial<PatientSnapshot> = {}): PatientSnapshot => ({
  name: "Sunita Devi", lang: "en", ts: NOW.getTime() - 25 * 60_000, sessions: [], days: {}, alerts: [], today, aaahBest: 0, loudBest: 0, melodyBest: 0, ...over,
});
const plan = (rx: Record<string, boolean> = {}): CarePlan => ({ rev: 1, rx, notes: [] });
const fall = { ts: at(10, 42), level: "urgent" as const, reason: "a fall", heard: "main gir gayi", to: [], sent: false as const };

describe("hero", () => {
  test("an urgent alert from today turns the hero red, names the reason and the time, and quotes the words", () => {
    const h = heroOf("en", snap({ alerts: [fall] }), plan(), NOW);
    expect(h.tone).toBe("urgent");
    expect(h.headline).toBe("Sunita mentioned a fall at 10:42 today. Please call them.");
    expect(h.quote).toBe("main gir gayi");
  });

  test("an urgent alert older than 48 hours no longer takes over", () => {
    const old = { ...fall, ts: at(10, 42, -3) };
    expect(heroOf("en", snap({ alerts: [old] }), plan(), NOW).tone).toBe("quiet");
  });

  test("a concern from the last week adds a quieter line without changing the headline", () => {
    const c = { ...fall, level: "concern" as const, reason: "dizziness", ts: at(9, 0, -2) };
    const h = heroOf("en", snap({ alerts: [c] }), plan(), NOW);
    expect(h.tone).toBe("quiet");
    expect(h.watch).toBe("Sunita mentioned dizziness 2 days ago. Worth a call.");
  });

  test("practice today counts talks and the plan's exercises", () => {
    const t = { ...today, turns: 4, aaah: true, read: true, loud: true };
    const h = heroOf("en", snap({ today: t }), plan({ aaah: true, read: true, breath: true }), NOW);
    expect(h.tone).toBe("active");
    expect(h.headline).toBe("Sunita practised today: talked 4 times and finished 2 of 3 exercises from the plan.");
  });

  test("activity stamped with yesterday's date is not today's activity", () => {
    const stale = { ...today, d: key(-1), turns: 5, aaah: true };
    const h = heroOf("en", snap({ today: stale, ts: NOW.getTime() - 26 * 3_600_000 }), plan({ aaah: true }), NOW);
    expect(h.tone).toBe("quiet");
    expect(h.headline).toBe("Sunita hasn't opened Toto today yet.");
  });

  test("a phone that synced today without any practice says Toto was opened", () => {
    const h = heroOf("en", snap(), plan({ aaah: true }), NOW);
    expect(h.tone).toBe("quiet");
    expect(h.headline).toBe("Sunita opened Toto today but hasn't practised yet.");
  });

  test("all three languages produce a sentence, Devanagari for Hindi and Roman for Hinglish", () => {
    const a = snap({ alerts: [fall] });
    expect(heroOf("hi", { ...a, lang: "hi" }, plan(), NOW).headline).toMatch(/[ऀ-ॿ]/);
    const hing = heroOf("hinglish", { ...a, lang: "hinglish" }, plan(), NOW).headline;
    expect(hing).not.toMatch(/[ऀ-ॿ]/);
    expect(hing).toContain("girna");
  });
});

describe("week", () => {
  test("counts active days and the streak, today on the right", () => {
    const days = { [key(0)]: true, [key(-1)]: true, [key(-2)]: true, [key(-4)]: true, [key(-6)]: true };
    const w = weekOf("en", snap({ days }), NOW);
    expect(w.days).toBe(5);
    expect(w.streak).toBe(3);
    expect(w.cells[6]).toMatchObject({ key: key(0), today: true, on: true });
    expect(w.cells[5].on).toBe(true);
    expect(w.cells[3].on).toBe(false);
  });
});

const sess = (offset: number, v: { aaah?: number; loud?: number; sample?: boolean }) => ({ d: key(offset), aaah: v.aaah ?? null, loud: v.loud ?? null, sample: v.sample ?? false });

describe("voice", () => {
  test("longest aaah this week against last week, in seconds", () => {
    const s = snap({ sessions: [sess(-9, { aaah: 8 }), sess(-8, { aaah: 9 }), sess(-2, { aaah: 10.6 }), sess(0, { aaah: 11.2 })] });
    const r = aaahRow("en", s, NOW);
    expect(r.headline).toBe("Held a note for 11 seconds");
    expect(r.detail).toBe("2 seconds longer than last week");
    expect(r.direction).toBe("up");
  });

  test("seeded sample sessions never make a trend", () => {
    const s = snap({ sessions: [sess(-9, { aaah: 3, sample: true }), sess(0, { aaah: 9, sample: true })] });
    const r = aaahRow("en", s, NOW);
    expect(r.direction).toBeNull();
    expect(r.headline).toBe("No “aaah” practice this week yet");
    expect(r.detail).toBe("Not enough sessions yet to compare.");
  });

  test("with only this week's sessions it says there is nothing to compare, instead of inventing a trend", () => {
    const r = aaahRow("en", snap({ sessions: [sess(0, { aaah: 7 })] }), NOW);
    expect(r.headline).toBe("Held a note for 7 seconds");
    expect(r.direction).toBeNull();
  });

  test("voice strength is only ever a direction", () => {
    const louder = strengthRow("en", snap({ sessions: [sess(-8, { loud: 50 }), sess(-1, { loud: 62 })] }), NOW);
    expect(louder.detail).toBe("A little louder than last week");
    const same = strengthRow("en", snap({ sessions: [sess(-8, { loud: 60 }), sess(-1, { loud: 61 })] }), NOW);
    expect(same.detail).toBe("About the same as last week");
    const softer = strengthRow("en", snap({ sessions: [sess(-8, { loud: 70 }), sess(-1, { loud: 55 })] }), NOW);
    expect(softer.detail).toBe("A little softer than last week");
    expect([louder, same, softer].some((r) => /dB|wpm|\d\/100/.test(r.detail))).toBe(false);
  });
});

describe("plan", () => {
  test("lists only prescribed exercises with their real names and a tick for today's", () => {
    const t = { ...today, aaah: true };
    const items = planItems("en", snap({ today: t }), plan({ aaah: true, read: true, breath: false }), NOW);
    expect(items.map((i) => [i.name, i.done])).toEqual([["Wake Toto", true], ["Read aloud", false]]);
    expect(planItems("hinglish", snap(), plan({ read: true }), NOW)[0].name).toBe("Padhkar sunaiye");
  });
});

describe("time words", () => {
  test("relative time reads naturally", () => {
    expect(ago("en", NOW.getTime() - 25 * 60_000, NOW.getTime())).toBe("25 min ago");
    expect(ago("en", NOW.getTime() - 3 * 3_600_000, NOW.getTime())).toBe("3 hours ago");
    expect(ago("en", NOW.getTime() - 26 * 3_600_000, NOW.getTime())).toBe("yesterday");
    expect(whenText("en", at(21, 5, -1), NOW)).toBe("at 21:05 yesterday");
  });
});
