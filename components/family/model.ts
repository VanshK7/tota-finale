import type { CarePlan, NoteFrom, PatientSnapshot, PlanNote } from "@/lib/careTypes";
import { dayKeyOf, streakOf, weekStrip } from "@/lib/days";
import type { WeekCell } from "@/lib/days";
import { exName, weekdayLetter } from "@/lib/lang";
import type { CareAlert } from "@/lib/safety";
import { dailySeries, sparkPaths, weekCompare } from "@/components/therapist/trends";
import type { SparkPaths } from "@/components/therapist/trends";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const URGENT_WINDOW_MS = 48 * HOUR;
export const CONCERN_WINDOW_MS = 7 * DAY;

export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? "";

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (ts: number) => `${pad(new Date(ts).getHours())}:${pad(new Date(ts).getMinutes())}`;

export function ago(ts: number, now: number): string {
  const min = Math.max(0, Math.round((now - ts) / 60_000));
  if (min < 2) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? "an hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

/* "at 10:42 today", "at 21:05 yesterday", "3 days ago". */
export function whenText(ts: number, now: Date): string {
  const days = Math.round((new Date(dayKeyOf(now)).getTime() - new Date(dayKeyOf(new Date(ts))).getTime()) / DAY);
  if (days <= 0) return `at ${clock(ts)} today`;
  if (days === 1) return `at ${clock(ts)} yesterday`;
  return `${days} days ago`;
}

const newest = (alerts: CareAlert[], level: CareAlert["level"], within: number, now: number): CareAlert | null =>
  alerts.filter((a) => a.level === level && now - a.ts <= within && a.ts <= now + HOUR).sort((a, b) => b.ts - a.ts)[0] ?? null;

export type Tone = "urgent" | "active" | "quiet";
export type Hero = { tone: Tone; headline: string; quote: string | null; watch: string | null };

const GAME_KEYS = ["oromotor", "aaah", "read", "fluency", "prosody", "loud", "melody", "breath"] as const;
type GameKey = (typeof GAME_KEYS)[number];
const isGame = (k: string): k is GameKey => (GAME_KEYS as readonly string[]).includes(k);

export const notesFrom = (plan: CarePlan, from: NoteFrom): PlanNote[] => plan.notes.filter((n) => n.from === from);

export type PlanItem = { id: GameKey; name: string; done: boolean };

export function planItems(snap: PatientSnapshot | null, plan: CarePlan, now: Date): PlanItem[] {
  const fresh = snap !== null && snap.today.d === dayKeyOf(now);
  return Object.entries(plan.rx).flatMap(([key, on]): PlanItem[] =>
    on && isGame(key) ? [{ id: key, name: exName(key), done: fresh && snap.today[key] }] : []);
}

export function heroOf(snap: PatientSnapshot, plan: CarePlan, now: Date): Hero {
  const first = firstName(snap.name) || "They";
  const at = now.getTime();
  const urgent = newest(snap.alerts, "urgent", URGENT_WINDOW_MS, at);
  const concern = newest(snap.alerts, "concern", CONCERN_WINDOW_MS, at);
  const watch = concern
    ? `${first} mentioned ${concern.reason} ${whenText(concern.ts, now)}. Worth a call.`
    : null;

  if (urgent) {
    return {
      tone: "urgent",
      headline: `${first} mentioned ${urgent.reason} ${whenText(urgent.ts, now)}. Please call them.`,
      quote: urgent.heard.trim() || null,
      watch,
    };
  }

  const today = snap.today.d === dayKeyOf(now) ? snap.today : null;
  const prescribed = Object.entries(plan.rx).filter(([k, on]) => on && isGame(k)).map(([k]) => k as GameKey);
  const doneAll = today ? GAME_KEYS.filter((k) => today[k]).length : 0;
  const turns = today?.turns ?? 0;
  if (today && (turns > 0 || doneAll > 0)) {
    const talked = turns > 0 ? `talked ${turns} time${turns === 1 ? "" : "s"}` : "";
    const planned = prescribed.filter((k) => today[k]).length;
    const exercises = prescribed.length
      ? `finished ${planned} of ${prescribed.length} exercises from the plan`
      : doneAll > 0
        ? `did ${doneAll} exercise${doneAll === 1 ? "" : "s"}`
        : "";
    const parts = [talked, exercises].filter(Boolean).join(" and ");
    return {
      tone: "active",
      headline: `${first} practised today: ${parts}.`,
      quote: null,
      watch,
    };
  }
  const openedToday = dayKeyOf(new Date(snap.ts)) === dayKeyOf(now);
  return {
    tone: "quiet",
    headline: openedToday
      ? `${first} opened Toto today but hasn't practised yet.`
      : `${first} hasn't opened Toto today yet.`,
    quote: null,
    watch,
  };
}

export type WeekView = { cells: (WeekCell & { label: string; today: boolean })[]; days: number; streak: number };

export function weekOf(snap: PatientSnapshot, now: Date): WeekView {
  const cells = weekStrip(snap.days, now).map((c, i) => ({ ...c, label: weekdayLetter(c.weekday), today: i === 6 }));
  return { cells, days: cells.filter((c) => c.on).length, streak: streakOf(snap.days, now) };
}

export type Direction = "up" | "same" | "down";
export type VoiceRow = { headline: string; detail: string; direction: Direction | null; spark: SparkPaths | null };

const SAME_AAAH_S = 0.5;
const SAME_LOUD = 3;

const directionOf = (delta: number, same: number): Direction => (Math.abs(delta) <= same ? "same" : delta > 0 ? "up" : "down");

export function aaahRow(snap: PatientSnapshot, now: Date): VoiceRow {
  const { thisWeek, lastWeek } = weekCompare(snap.sessions, "aaah", now);
  const spark = sparkPaths(dailySeries(snap.sessions.filter((s) => !s.sample), "aaah"));
  const tooFew = "Not enough sessions yet to compare.";
  if (thisWeek == null) {
    return {
      headline: "No “aaah” practice this week yet",
      detail: lastWeek == null ? tooFew : "",
      direction: null,
      spark,
    };
  }
  const secs = Math.round(thisWeek);
  const headline = `Held a note for ${secs} second${secs === 1 ? "" : "s"}`;
  if (lastWeek == null) return { headline, detail: "No practice last week, so nothing to compare with yet.", direction: null, spark };
  const direction = directionOf(thisWeek - lastWeek, SAME_AAAH_S);
  const gap = Math.max(1, Math.round(Math.abs(thisWeek - lastWeek)));
  const detail = direction === "same"
    ? "About the same as last week"
    : direction === "up"
      ? `${gap} second${gap === 1 ? "" : "s"} longer than last week`
      : `${gap} second${gap === 1 ? "" : "s"} shorter than last week`;
  return { headline, detail, direction, spark };
}

export function strengthRow(snap: PatientSnapshot, now: Date): VoiceRow {
  const { thisWeek, lastWeek } = weekCompare(snap.sessions, "loud", now);
  const headline = "Voice strength";
  if (thisWeek == null || lastWeek == null) {
    return { headline, detail: "Not enough sessions in both weeks to compare yet.", direction: null, spark: null };
  }
  const direction = directionOf(thisWeek - lastWeek, SAME_LOUD);
  const detail = direction === "same"
    ? "About the same as last week"
    : direction === "up"
      ? "A little louder than last week"
      : "A little softer than last week";
  return { headline, detail, direction, spark: null };
}
