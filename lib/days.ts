/* Calendar-day helpers with no store and no language, so the patient app, the therapist
   page and the family page all count days the same way. */

const pad = (n: number) => String(n).padStart(2, "0");

export const dayKeyOf = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function streakOf(days: Record<string, boolean>, now: Date): number {
  let n = 0;
  const d = new Date(now);
  if (!days[dayKeyOf(d)]) d.setDate(d.getDate() - 1);
  while (days[dayKeyOf(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export type WeekCell = { key: string; weekday: number; letter: string; on: boolean };

/* Seven days ending today, oldest first. */
export function weekStrip(days: Record<string, boolean>, now: Date): WeekCell[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    const key = dayKeyOf(d);
    return { key, weekday: d.getDay(), letter: "SMTWTFS"[d.getDay()], on: days[key] === true };
  });
}
