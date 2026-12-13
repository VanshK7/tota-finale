import { describe, expect, test } from "bun:test";
import type { RecordingMeta } from "../lib/careTypes";
import {
  clockDuration, clockTime, countByKind, dayLabel, downloadName, filterByKind, formatHash, groupByDay, kindLabel, nextSpeed,
  notePatch, NOTE_LIMIT, parseHash, relativeTime, retryAfterSeconds, rxPatch, spokenDuration,
} from "../components/therapist/helpers";
import { changeOf, dailySeries, sparkPaths } from "../components/therapist/trends";
import { streakOf, weekStrip } from "../lib/days";
import type { Session } from "../lib/store";

const NOW = new Date(2026, 11, 13, 10, 30);
const rec = (id: string, ts: number, day: string, kind: RecordingMeta["kind"] = "talk"): RecordingMeta => ({ id, ts, day, kind, durMs: 4000, mime: "audio/webm", bytes: 10 });

describe("dayLabel", () => {
  test("names today and yesterday, then dates", () => {
    expect(dayLabel("2026-12-13", NOW)).toBe("Today");
    expect(dayLabel("2026-12-12", NOW)).toBe("Yesterday");
    expect(dayLabel("2026-12-08", NOW)).toBe("Tue 8 Dec");
  });
  test("adds the year only for another year", () => {
    expect(dayLabel("2025-12-31", NOW)).toBe("Wed 31 Dec 2025");
  });
  test("crosses a month end for yesterday", () => {
    expect(dayLabel("2026-11-30", new Date(2026, 11, 1, 0, 5))).toBe("Yesterday");
  });
  test("a malformed day comes back unchanged", () => {
    expect(dayLabel("soon", NOW)).toBe("soon");
  });
});

describe("groupByDay", () => {
  test("newest first, one group per day, order inside a day newest first", () => {
    const g = groupByDay([rec("a", 4, "2026-12-12"), rec("b", 5, "2026-12-13"), rec("c", 9, "2026-12-13"), rec("d", 3, "2026-12-08")], NOW);
    expect(g.map((x) => x.label)).toEqual(["Today", "Yesterday", "Tue 8 Dec"]);
    expect(g[0].items.map((r) => r.id)).toEqual(["c", "b"]);
  });
  test("nothing in, nothing out", () => {
    expect(groupByDay([], NOW)).toEqual([]);
  });
  test("does not reorder the caller's array", () => {
    const input = [rec("a", 1, "2026-12-13"), rec("b", 2, "2026-12-13")];
    groupByDay(input, NOW);
    expect(input.map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("kinds", () => {
  test("every kind has a human name", () => {
    expect(kindLabel("aaah")).toBe("Long aaah");
    expect(kindLabel("talk")).toBe("Conversation");
  });
  test("filter and count", () => {
    const recs = [rec("a", 1, "d", "talk"), rec("b", 2, "d", "aaah"), rec("c", 3, "d", "aaah")];
    expect(filterByKind(recs, "aaah").map((r) => r.id)).toEqual(["b", "c"]);
    expect(filterByKind(recs, null)).toHaveLength(3);
    expect(countByKind(recs)).toMatchObject({ talk: 1, aaah: 2, loud: 0 });
  });
});

describe("time and duration", () => {
  test("clock time is 12-hour", () => {
    expect(clockTime(new Date(2026, 11, 13, 0, 5).getTime())).toBe("12:05 am");
    expect(clockTime(new Date(2026, 11, 13, 12, 0).getTime())).toBe("12:00 pm");
    expect(clockTime(new Date(2026, 11, 13, 21, 41).getTime())).toBe("9:41 pm");
  });
  test("spoken duration", () => {
    expect(spokenDuration(7200)).toBe("7 s");
    expect(spokenDuration(60000)).toBe("1 min");
    expect(spokenDuration(72000)).toBe("1 min 12 s");
    expect(spokenDuration(-5)).toBe("0 s");
  });
  test("player clock", () => {
    expect(clockDuration(7.9)).toBe("0:07");
    expect(clockDuration(125)).toBe("2:05");
    expect(clockDuration(Number.NaN)).toBe("0:00");
  });
  test("relative time", () => {
    const now = 1_000_000_000;
    expect(relativeTime(now - 10_000, now)).toBe("just now");
    expect(relativeTime(now - 5 * 60_000, now)).toBe("5 minutes ago");
    expect(relativeTime(now - 2 * 3600_000, now)).toBe("2 hours ago");
    expect(relativeTime(now - 86400_000, now)).toBe("yesterday");
    expect(relativeTime(now - 21 * 86400_000, now)).toBe("3 weeks ago");
    expect(relativeTime(now + 5000, now)).toBe("just now");
  });
});

describe("downloads", () => {
  test("file name carries kind, day, time and the right extension", () => {
    const ts = new Date(2026, 11, 13, 9, 4).getTime();
    expect(downloadName({ ...rec("a", ts, "2026-12-13", "read"), mime: "audio/webm;codecs=opus" })).toBe("toto-read-2026-12-13-0904.webm");
    expect(downloadName({ ...rec("a", ts, "2026-12-13"), mime: "audio/mp4" }).endsWith(".m4a")).toBe(true);
  });
});

describe("playback speed", () => {
  test("cycles 0.75, 1, 1.25 and back", () => {
    expect(nextSpeed(0.75)).toBe(1);
    expect(nextSpeed(1)).toBe(1.25);
    expect(nextSpeed(1.25)).toBe(0.75);
  });
});

describe("plan patches", () => {
  test("a toggle patches one key", () => {
    expect(rxPatch("aaah", true)).toEqual({ rx: { aaah: true } });
  });
  test("a note is trimmed, cut at the limit, and empty is refused", () => {
    expect(notePatch("  hum daily  ")).toEqual({ addNote: "hum daily" });
    expect(notePatch("   ")).toBeNull();
    expect(notePatch("x".repeat(300))?.addNote?.length).toBe(NOTE_LIMIT);
  });
});

describe("hash", () => {
  test("round-trips tab and patient", () => {
    expect(parseHash("#plan/p 1")).toEqual({ tab: "plan", patient: "p 1" });
    expect(formatHash({ tab: "plan", patient: "p 1" })).toBe("#plan/p%201");
    expect(formatHash({ tab: "report", patient: null })).toBe("#report");
  });
  test("an unknown or empty hash opens recordings", () => {
    expect(parseHash("")).toEqual({ tab: "recordings", patient: null });
    expect(parseHash("#nonsense")).toEqual({ tab: "recordings", patient: null });
  });
});

describe("retry-after", () => {
  test("reads whole seconds, falls back when missing or odd", () => {
    expect(retryAfterSeconds("42")).toBe(42);
    expect(retryAfterSeconds("1.2")).toBe(2);
    expect(retryAfterSeconds(null)).toBe(30);
    expect(retryAfterSeconds("soon")).toBe(30);
    expect(retryAfterSeconds("0")).toBe(30);
  });
});

const s = (d: string, loud: number | null, sample = false, aaah: number | null = null): Session => ({ d, loud, aaah, sample });

describe("trends", () => {
  test("daily series averages loud and takes the best aaah", () => {
    const sess = [s("2026-12-12", 50, true, 5), { ...s("2026-12-12", 70, true, 8) }, s("2026-12-13", 60, false, 0)];
    expect(dailySeries(sess, "loud").map((p) => p.value)).toEqual([60, 60]);
    expect(dailySeries(sess, "aaah").map((p) => p.value)).toEqual([8, null]);
    expect(dailySeries(sess, "loud").map((p) => p.sample)).toEqual([true, false]);
  });
  test("change reads direction against what is better", () => {
    const pts = [{ d: "a", value: 60, sample: false }, { d: "b", value: 66, sample: false }];
    expect(changeOf(pts, "up")).toEqual({ delta: 6, tone: "good" });
    expect(changeOf(pts, "down")?.tone).toBe("watch");
    expect(changeOf(pts, "none")?.tone).toBe("flat");
    expect(changeOf([pts[0]], "up")).toBeNull();
    expect(changeOf([pts[0], { ...pts[0], d: "c" }], "up")).toEqual({ delta: 0, tone: "flat" });
  });
  test("sparkline needs two points and keeps sample and real apart", () => {
    expect(sparkPaths([{ d: "a", value: 1, sample: false }]).last).toBeNull();
    const g = sparkPaths([{ d: "a", value: 1, sample: true }, { d: "b", value: 2, sample: true }, { d: "c", value: 3, sample: false }, { d: "d", value: 4, sample: false }]);
    expect(g.sample.startsWith("M")).toBe(true);
    expect(g.real.split("L").length).toBe(3);
  });
  test("streak counts back from today, or from yesterday when today is not done yet", () => {
    const days = { "2026-12-12": true, "2026-12-11": true, "2026-12-09": true };
    expect(streakOf(days, NOW)).toBe(2);
    expect(streakOf({ ...days, "2026-12-13": true }, NOW)).toBe(3);
    expect(streakOf({}, NOW)).toBe(0);
  });
  test("week strip covers seven days ending today", () => {
    const w = weekStrip({ "2026-12-13": true }, NOW);
    expect(w).toHaveLength(7);
    expect(w[6]).toMatchObject({ key: "2026-12-13", on: true });
    expect(w[0].key).toBe("2026-12-07");
  });
});
