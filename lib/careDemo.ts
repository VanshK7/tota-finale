import type { CarePlan, PatientSnapshot } from "./careTypes";
import type { Session } from "./store";

export const DEMO_PATIENT_ID = "demo-sunita-devi-0001";

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;
const LAST_SEEN_MS = 25 * 60_000;
const URGENT_AGO_MS = 2 * 3_600_000;
const REST_DAYS_AGO = new Set([3, 6, 10]);

/* Day keys in India time, so the demo's "today" matches what an Indian viewer sees whatever the server's clock zone. */
const istDay = (ms: number): string => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);

export function demoSnapshot(nowMs: number): PatientSnapshot {
  const days: Record<string, boolean> = {};
  const sessions: Session[] = [];
  for (let ago = 13; ago >= 0; ago--) {
    if (REST_DAYS_AGO.has(ago)) continue;
    const d = istDay(nowMs - ago * DAY_MS);
    const step = 13 - ago;
    days[d] = true;
    sessions.push({
      d,
      aaah: Math.round((6.2 + step * 0.38) * 10) / 10,
      loud: Math.round(54 + step * 0.7),
      pace: Math.round(92 + step * 1.1),
      pause: Math.max(6, 12 - Math.floor(step / 2)),
      sample: false,
    });
  }
  const aaahBest = Math.max(...sessions.map((s) => s.aaah ?? 0));
  const loudBest = Math.max(...sessions.map((s) => s.loud ?? 0));
  return {
    name: "Sunita Devi",
    lang: "hinglish",
    ts: nowMs - LAST_SEEN_MS,
    sessions,
    days,
    alerts: [
      { ts: nowMs - 3 * DAY_MS, level: "concern", reason: "dizziness", heard: "Subah uthte hi thoda chakkar sa aaya", to: [], sent: false },
      { ts: nowMs - URGENT_AGO_MS, level: "urgent", reason: "a fall", heard: "Bathroom mein phisal gayi, ghutne mein bahut dard hai", to: [], sent: false },
    ],
    today: { d: istDay(nowMs), turns: 4, aaah: true, read: true, fluency: false, loud: false, breath: false, melody: false, oromotor: false, prosody: false, celebrated: false },
    aaahBest,
    loudBest,
    melodyBest: 0,
  };
}

export function demoPlan(nowMs: number): CarePlan {
  return {
    rev: 1,
    rx: { aaah: true, read: true, breath: true },
    notes: [{ id: "demo-note-0001", ts: nowMs - 2 * DAY_MS, text: "Sip warm water before the aaah. Stop if the throat feels tight.", from: "doctor" }],
  };
}
