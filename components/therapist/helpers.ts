import type { CarePlan, PlanPatch, RecKind, RecordingMeta } from "@/lib/careTypes";
import { REC_KINDS } from "@/lib/careTypes";

export const NOTE_LIMIT = 140;

export type TabId = "recordings" | "progress" | "plan" | "report";
export const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: "recordings", label: "Recordings", icon: "mic" },
  { id: "progress", label: "Progress", icon: "wave" },
  { id: "plan", label: "Plan & notes", icon: "clip" },
  { id: "report", label: "Report", icon: "doc" },
];

export const KIND_META: Record<RecKind, { label: string; icon: string }> = {
  talk: { label: "Conversation", icon: "chat" },
  aaah: { label: "Long aaah", icon: "wind" },
  loud: { label: "Strong voice", icon: "note" },
  read: { label: "Read aloud", icon: "book" },
  fluency: { label: "Word fluency", icon: "tag" },
  breath: { label: "Calm breathing", icon: "leaf" },
  prosody: { label: "Voice movement", icon: "wave" },
};

export const kindLabel = (k: RecKind): string => KIND_META[k].label;

export const EXERCISES: { key: string; icon: string; title: string; sub: string }[] = [
  { key: "oromotor", icon: "heart", title: "Mouth warm-up", sub: "tongue, jaw and lips (oromotor)" },
  { key: "aaah", icon: "wind", title: "Sustained \"aaah\" 10 sec", sub: "maximum phonation duration" },
  { key: "loud", icon: "note", title: "Strong Voice practice", sub: "speaking up, loud and clear" },
  { key: "melody", icon: "wave", title: "Melody Voice glides", sub: "voice range, low to high" },
  { key: "read", icon: "book", title: "Read sentences aloud", sub: "for loudness and clarity" },
  { key: "prosody", icon: "wave", title: "Voice movement", sub: "pitch and loudness moving over a sentence (prosody)" },
  { key: "fluency", icon: "tag", title: "Word fluency", sub: "thinking and speaking together" },
  { key: "breath", icon: "leaf", title: "Calm breathing", sub: "slow breath, steady voice" },
];

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKeyOf = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parseDay(day: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function dayLabel(day: string, now: Date): string {
  const d = parseDay(day);
  if (!d) return day;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - d.getTime()) / 864e5);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const base = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

export function clockTime(ts: number): string {
  const d = new Date(ts);
  const h = d.getHours();
  return `${h % 12 || 12}:${pad(d.getMinutes())} ${h < 12 ? "am" : "pm"}`;
}

/* "7 s", "1 min 12 s": what a person says, for the row. */
export function spokenDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
}

/* "0:07", for the player clock. */
export function clockDuration(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

export function relativeTime(ts: number, now: number): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? "a minute ago" : `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "an hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  if (d < 14) return d === 1 ? "yesterday" : `${d} days ago`;
  return `${Math.round(d / 7)} weeks ago`;
}

export type DayGroup = { day: string; label: string; items: RecordingMeta[] };

export function filterByKind(recs: RecordingMeta[], kind: RecKind | null): RecordingMeta[] {
  return kind ? recs.filter((r) => r.kind === kind) : recs;
}

export function countByKind(recs: RecordingMeta[]): Record<RecKind, number> {
  const out = Object.fromEntries(REC_KINDS.map((k) => [k, 0])) as Record<RecKind, number>;
  for (const r of recs) out[r.kind]++;
  return out;
}

/* Newest first, grouped by the day on the patient's phone. */
export function groupByDay(recs: RecordingMeta[], now: Date): DayGroup[] {
  const sorted = [...recs].sort((a, b) => b.ts - a.ts);
  const groups: DayGroup[] = [];
  for (const r of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.day === r.day) last.items.push(r);
    else groups.push({ day: r.day, label: dayLabel(r.day, now), items: [r] });
  }
  return groups;
}

export function fileExtension(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes("webm")) return "webm";
  if (m.includes("mp4") || m.includes("m4a") || m.includes("aac")) return "m4a";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("wav")) return "wav";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  return "audio";
}

export function downloadName(r: RecordingMeta): string {
  const d = new Date(r.ts);
  return `toto-${r.kind}-${r.day}-${pad(d.getHours())}${pad(d.getMinutes())}.${fileExtension(r.mime)}`;
}

export const speeds = [0.75, 1, 1.25] as const;
export const speedLabel = (s: number): string => `${s}x`;
export const nextSpeed = (s: number): number => speeds[(speeds.indexOf(s as (typeof speeds)[number]) + 1) % speeds.length];

export const rxPatch = (key: string, on: boolean): PlanPatch => ({ rx: { [key]: on } });

/* null when there is nothing to add; the text is trimmed and cut at the limit. */
export function notePatch(text: string): PlanPatch | null {
  const t = text.trim().slice(0, NOTE_LIMIT);
  return t ? { addNote: t } : null;
}

export const removeNotePatch = (id: string): PlanPatch => ({ removeNote: id });

export function applyRx(plan: CarePlan, patch: PlanPatch): CarePlan {
  return patch.rx ? { ...plan, rx: { ...plan.rx, ...patch.rx } } : plan;
}

export type HashState = { tab: TabId; patient: string | null };

const isTab = (v: string): v is TabId => TABS.some((t) => t.id === v);

export function parseHash(hash: string): HashState {
  const [tab, ...rest] = hash.replace(/^#/, "").split("/");
  const patient = rest.join("/");
  return { tab: isTab(tab) ? tab : "recordings", patient: patient ? decodeURIComponent(patient) : null };
}

export function formatHash(s: HashState): string {
  return `#${s.tab}${s.patient ? "/" + encodeURIComponent(s.patient) : ""}`;
}

export function retryAfterSeconds(header: string | null, fallback = 30): number {
  const n = Number(header);
  return Number.isFinite(n) && n > 0 ? Math.ceil(n) : fallback;
}

export function readingOf(plan: CarePlan, key: string): boolean {
  return plan.rx[key] === true;
}
