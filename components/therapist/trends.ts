import type { Session } from "@/lib/store";
import type { PatientSnapshot } from "@/lib/careTypes";
import { dayKeyOf } from "@/lib/days";

export type Metric = "loud" | "pace" | "pause" | "aaah";

export type DayPoint = { d: string; value: number | null; sample: boolean };

export const METRICS: { key: Metric; title: string; sub: string; color: string; unit: string; dec: number; better: "up" | "down" | "none" }[] = [
  { key: "loud", title: "Voice strength", sub: "how loudly they speak", color: "#2FA85A", unit: "/100", dec: 0, better: "up" },
  { key: "pace", title: "Speaking pace", sub: "words per minute", color: "#4DB6E8", unit: " wpm", dec: 0, better: "none" },
  { key: "pause", title: "Pauses", sub: "per minute, fewer is better", color: "#FF9A1F", unit: "/min", dec: 0, better: "down" },
  { key: "aaah", title: "Longest aaah", sub: "maximum phonation duration", color: "#7A4FD6", unit: " s", dec: 1, better: "up" },
];

export function dailySeries(sessions: Session[], metric: Metric): DayPoint[] {
  const byDay = new Map<string, Session[]>();
  for (const s of sessions) byDay.set(s.d, [...(byDay.get(s.d) ?? []), s]);
  return [...byDay.keys()].sort().slice(-14).map((d) => {
    const ss = byDay.get(d) ?? [];
    const vals = ss.map((s) => s[metric]).filter((v): v is number => v != null);
    const value = !vals.length ? null : metric === "aaah" ? Math.max(...vals) : vals.reduce((a, b) => a + b, 0) / vals.length;
    return { d, value: value === 0 && metric === "aaah" ? null : value, sample: ss.every((s) => s.sample) };
  });
}

export type Change = { delta: number; tone: "good" | "watch" | "flat" };

export function changeOf(points: DayPoint[], better: "up" | "down" | "none"): Change | null {
  const vals = points.filter((p) => p.value != null);
  if (vals.length < 2) return null;
  const last = vals[vals.length - 1].value ?? 0;
  const prev = vals[vals.length - 2].value ?? 0;
  const delta = last - prev;
  if (Math.abs(delta) <= Math.abs(prev) * 0.005) return { delta: 0, tone: "flat" };
  if (better === "none") return { delta, tone: "flat" };
  return { delta, tone: (delta > 0) === (better === "up") ? "good" : "watch" };
}

export type SparkPaths = { real: string; sample: string; last: { x: number; y: number } | null; w: number; h: number };

export function sparkPaths(points: DayPoint[], w = 240, h = 56, pad = 6): SparkPaths {
  const vals = points.flatMap((p) => (p.value == null ? [] : [p.value]));
  if (vals.length < 2) return { real: "", sample: "", last: null, w, h };
  const mn = Math.min(...vals), mx = Math.max(...vals), span = mx - mn || 1;
  const present = points.flatMap((p, i) =>
    p.value == null ? [] : [{ x: pad + (i * (w - 2 * pad)) / Math.max(points.length - 1, 1), y: h - pad - ((p.value - mn) / span) * (h - 2 * pad), sample: p.sample }],
  );
  const path = (list: typeof present) => (list.length > 1 ? list.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ") : "");
  const firstReal = present.findIndex((q) => !q.sample);
  const sample = firstReal === -1 ? present : present.slice(0, firstReal + 1);
  const real = firstReal === -1 ? [] : present.slice(Math.max(firstReal - 1, 0));
  const last = present[present.length - 1];
  return { real: path(real), sample: path(sample), last: { x: last.x, y: last.y }, w, h };
}

export function lastValue(points: DayPoint[]): number | null {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].value != null) return points[i].value;
  return null;
}

export type WeekCompare = { thisWeek: number | null; lastWeek: number | null };

/* The patient's own sessions only, split into the last 7 days (today included) and the 7 before.
   Loudness is averaged, the longest aaah is the best of the week. */
export function weekCompare(sessions: Session[], metric: Metric, now: Date): WeekCompare {
  const start = new Date(now);
  start.setDate(start.getDate() - 6);
  const prev = new Date(start);
  prev.setDate(prev.getDate() - 7);
  const [thisFrom, lastFrom] = [dayKeyOf(start), dayKeyOf(prev)];
  const points = dailySeries(sessions.filter((x) => !x.sample), metric).filter((p) => p.value != null);
  const fold = (xs: DayPoint[]): number | null => {
    const vals = xs.flatMap((p) => (p.value == null ? [] : [p.value]));
    if (!vals.length) return null;
    return metric === "aaah" ? Math.max(...vals) : vals.reduce((a, b) => a + b, 0) / vals.length;
  };
  return {
    thisWeek: fold(points.filter((p) => p.d >= thisFrom && p.d <= dayKeyOf(now))),
    lastWeek: fold(points.filter((p) => p.d >= lastFrom && p.d < thisFrom)),
  };
}

export const hasSample = (sessions: Session[]): boolean => sessions.some((s) => s.sample);

export const todayDone = (t: PatientSnapshot["today"]): string[] =>
  ([["aaah", "Long aaah"], ["read", "Reading"], ["oromotor", "Mouth warm-up"], ["fluency", "Word fluency"], ["prosody", "Voice movement"], ["loud", "Strong voice"], ["melody", "Melody voice"], ["breath", "Calm breathing"]] as const).filter(([k]) => t[k]).map(([, label]) => label);
