import type { CarePlan, NoteFrom, PatientSnapshot, PlanNote } from "@/lib/careTypes";
import { dayKeyOf, streakOf, weekStrip } from "@/lib/days";
import type { WeekCell } from "@/lib/days";
import { exNameIn, t, weekdayLetter } from "@/lib/lang";
import type { Lang } from "@/lib/lang";
import { reasonText } from "@/lib/safety";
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

export function ago(lang: Lang, ts: number, now: number): string {
  const min = Math.max(0, Math.round((now - ts) / 60_000));
  if (min < 2) return t(lang, "अभी-अभी", "just now", "abhi abhi");
  if (min < 60) return t(lang, `${min} मिनट पहले`, `${min} min ago`, `${min} min pehle`);
  const h = Math.round(min / 60);
  if (h < 24) return t(lang, `${h} घंटे पहले`, h === 1 ? "an hour ago" : `${h} hours ago`, `${h} ghante pehle`);
  const d = Math.round(h / 24);
  if (d === 1) return t(lang, "कल", "yesterday", "kal");
  return t(lang, `${d} दिन पहले`, `${d} days ago`, `${d} din pehle`);
}

/* "at 10:42 today", "at 21:05 yesterday", "3 days ago". */
export function whenText(lang: Lang, ts: number, now: Date): string {
  const days = Math.round((new Date(dayKeyOf(now)).getTime() - new Date(dayKeyOf(new Date(ts))).getTime()) / DAY);
  if (days <= 0) return t(lang, `आज ${clock(ts)} बजे`, `at ${clock(ts)} today`, `aaj ${clock(ts)} baje`);
  if (days === 1) return t(lang, `कल ${clock(ts)} बजे`, `at ${clock(ts)} yesterday`, `kal ${clock(ts)} baje`);
  return t(lang, `${days} दिन पहले`, `${days} days ago`, `${days} din pehle`);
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

export function planItems(lang: Lang, snap: PatientSnapshot | null, plan: CarePlan, now: Date): PlanItem[] {
  const fresh = snap !== null && snap.today.d === dayKeyOf(now);
  return Object.entries(plan.rx).flatMap(([key, on]): PlanItem[] =>
    on && isGame(key) ? [{ id: key, name: exNameIn(lang, key), done: fresh && snap.today[key] }] : []);
}

export function heroOf(lang: Lang, snap: PatientSnapshot, plan: CarePlan, now: Date): Hero {
  const first = firstName(snap.name) || t(lang, "वे", "They", "Woh");
  const at = now.getTime();
  const urgent = newest(snap.alerts, "urgent", URGENT_WINDOW_MS, at);
  const concern = newest(snap.alerts, "concern", CONCERN_WINDOW_MS, at);
  const watch = concern
    ? t(
        lang,
        `${first} ने ${whenText(lang, concern.ts, now)} बताया: ${reasonText(concern.reason, lang)}। एक फ़ोन करना ठीक रहेगा।`,
        `${first} mentioned ${reasonText(concern.reason, lang)} ${whenText(lang, concern.ts, now)}. Worth a call.`,
        `${first} ne ${whenText(lang, concern.ts, now)} bataya: ${reasonText(concern.reason, lang)}. Ek call kar lena theek rahega.`,
      )
    : null;

  if (urgent) {
    return {
      tone: "urgent",
      headline: t(
        lang,
        `${first} ने ${whenText(lang, urgent.ts, now)} बताया: ${reasonText(urgent.reason, lang)}। कृपया उन्हें फ़ोन कीजिए।`,
        `${first} mentioned ${reasonText(urgent.reason, lang)} ${whenText(lang, urgent.ts, now)}. Please call them.`,
        `${first} ne ${whenText(lang, urgent.ts, now)} bataya: ${reasonText(urgent.reason, lang)}. Please unhe call kijiye.`,
      ),
      quote: urgent.heard.trim() || null,
      watch,
    };
  }

  const today = snap.today.d === dayKeyOf(now) ? snap.today : null;
  const prescribed = Object.entries(plan.rx).filter(([k, on]) => on && isGame(k)).map(([k]) => k as GameKey);
  const doneAll = today ? GAME_KEYS.filter((k) => today[k]).length : 0;
  const turns = today?.turns ?? 0;
  if (today && (turns > 0 || doneAll > 0)) {
    const talked = turns > 0 ? t(lang, `${turns} बार बात की`, `talked ${turns} time${turns === 1 ? "" : "s"}`, `${turns} baar baat ki`) : "";
    const planned = prescribed.filter((k) => today[k]).length;
    const exercises = prescribed.length
      ? t(lang, `योजना की ${prescribed.length} में से ${planned} कसरतें पूरी कीं`, `finished ${planned} of ${prescribed.length} exercises from the plan`, `plan ki ${prescribed.length} mein se ${planned} exercises poori ki`)
      : doneAll > 0
        ? t(lang, `${doneAll} कसरतें कीं`, `did ${doneAll} exercise${doneAll === 1 ? "" : "s"}`, `${doneAll} exercise${doneAll === 1 ? "" : "s"} ki`)
        : "";
    const parts = [talked, exercises].filter(Boolean).join(t(lang, " और ", " and ", " aur "));
    return {
      tone: "active",
      headline: t(lang, `आज ${first} ने अभ्यास किया: ${parts}।`, `${first} practised today: ${parts}.`, `${first} ne aaj practice ki: ${parts}.`),
      quote: null,
      watch,
    };
  }
  const openedToday = dayKeyOf(new Date(snap.ts)) === dayKeyOf(now);
  return {
    tone: "quiet",
    headline: openedToday
      ? t(lang, `${first} ने आज तोतो खोला, पर अभी अभ्यास नहीं किया।`, `${first} opened Toto today but hasn't practised yet.`, `${first} ne aaj Toto khola, par abhi practice nahi ki.`)
      : t(lang, `${first} ने आज अभी तक तोतो नहीं खोला है।`, `${first} hasn't opened Toto today yet.`, `${first} ne aaj abhi tak Toto nahi khola hai.`),
    quote: null,
    watch,
  };
}

export type WeekView = { cells: (WeekCell & { label: string; today: boolean })[]; days: number; streak: number };

export function weekOf(lang: Lang, snap: PatientSnapshot, now: Date): WeekView {
  const cells = weekStrip(snap.days, now).map((c, i) => ({ ...c, label: weekdayLetter(lang, c.weekday), today: i === 6 }));
  return { cells, days: cells.filter((c) => c.on).length, streak: streakOf(snap.days, now) };
}

export type Direction = "up" | "same" | "down";
export type VoiceRow = { headline: string; detail: string; direction: Direction | null; spark: SparkPaths | null };

const SAME_AAAH_S = 0.5;
const SAME_LOUD = 3;

const directionOf = (delta: number, same: number): Direction => (Math.abs(delta) <= same ? "same" : delta > 0 ? "up" : "down");

export function aaahRow(lang: Lang, snap: PatientSnapshot, now: Date): VoiceRow {
  const { thisWeek, lastWeek } = weekCompare(snap.sessions, "aaah", now);
  const spark = sparkPaths(dailySeries(snap.sessions.filter((s) => !s.sample), "aaah"));
  const tooFew = t(lang, "तुलना के लिए अभी काफ़ी सत्र नहीं हैं।", "Not enough sessions yet to compare.", "Compare karne ke liye abhi kaafi sessions nahi hain.");
  if (thisWeek == null) {
    return {
      headline: t(lang, "इस हफ़्ते अभी “आआआ” का अभ्यास नहीं हुआ", "No “aaah” practice this week yet", "Is week abhi “aaah” ka practice nahi hua"),
      detail: lastWeek == null ? tooFew : "",
      direction: null,
      spark,
    };
  }
  const secs = Math.round(thisWeek);
  const headline = t(lang, `${secs} सेकंड तक एक सुर थामे रखा`, `Held a note for ${secs} second${secs === 1 ? "" : "s"}`, `${secs} second tak ek note thaama`);
  if (lastWeek == null) return { headline, detail: t(lang, "पिछले हफ़्ते अभ्यास नहीं हुआ, इसलिए तुलना नहीं हो सकती।", "No practice last week, so nothing to compare with yet.", "Pichhle week practice nahi hua, isliye abhi compare nahi ho sakta."), direction: null, spark };
  const direction = directionOf(thisWeek - lastWeek, SAME_AAAH_S);
  const gap = Math.max(1, Math.round(Math.abs(thisWeek - lastWeek)));
  const detail = direction === "same"
    ? t(lang, "पिछले हफ़्ते जितना ही", "About the same as last week", "Pichhle week jitna hi")
    : direction === "up"
      ? t(lang, `पिछले हफ़्ते से ${gap} सेकंड ज़्यादा`, `${gap} second${gap === 1 ? "" : "s"} longer than last week`, `Pichhle week se ${gap} second zyada`)
      : t(lang, `पिछले हफ़्ते से ${gap} सेकंड कम`, `${gap} second${gap === 1 ? "" : "s"} shorter than last week`, `Pichhle week se ${gap} second kam`);
  return { headline, detail, direction, spark };
}

export function strengthRow(lang: Lang, snap: PatientSnapshot, now: Date): VoiceRow {
  const { thisWeek, lastWeek } = weekCompare(snap.sessions, "loud", now);
  const headline = t(lang, "आवाज़ का दम", "Voice strength", "Awaaz ka dum");
  if (thisWeek == null || lastWeek == null) {
    return { headline, detail: t(lang, "तुलना के लिए अभी दोनों हफ़्तों के सत्र नहीं हैं।", "Not enough sessions in both weeks to compare yet.", "Compare karne ke liye abhi dono weeks ke sessions nahi hain."), direction: null, spark: null };
  }
  const direction = directionOf(thisWeek - lastWeek, SAME_LOUD);
  const detail = direction === "same"
    ? t(lang, "पिछले हफ़्ते जैसी ही", "About the same as last week", "Pichhle week jaisi hi")
    : direction === "up"
      ? t(lang, "पिछले हफ़्ते से थोड़ी तेज़", "A little louder than last week", "Pichhle week se thodi tez")
      : t(lang, "पिछले हफ़्ते से थोड़ी धीमी", "A little softer than last week", "Pichhle week se thodi dheemi");
  return { headline, detail, direction, spark: null };
}
