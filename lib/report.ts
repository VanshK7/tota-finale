import { getStore, dayKey, addDays, freshToday } from "./store";
import type { Today, Session } from "./store";
import { exName } from "@/lib/lang";

function esc(s: string) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

/* Days with a finished day among the last seven calendar days, today included. */
export function activeDaysThisWeek(days: Record<string, boolean>): number {
  let n = 0;
  for (let i = 0; i < 7; i++) if (days[dayKey(addDays(-i))]) n++;
  return n;
}

function spark(xs: (number | null)[], color: string): string {
  const nums = xs.filter((v): v is number => v != null);
  if (!nums.length) return "";
  const min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1;
  const W = 220, H = 44;
  const pts = xs.map((v, i) => (v == null ? null : `${((i / Math.max(xs.length - 1, 1)) * W).toFixed(1)},${(H - 4 - ((v - min) / span) * (H - 8)).toFixed(1)}`));
  const line = pts.filter(Boolean).join(" ");
  const dots = pts.map((p) => (p ? `<circle cx="${p.split(",")[0]}" cy="${p.split(",")[1]}" r="2.4" fill="${color}"/>` : "")).join("");
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>${dots}</svg>`;
}

/* The colour of a trend tag follows its direction, never its wording, so it holds if the wording changes. */
type Tone = "good" | "watch" | "";
type Trend = { tone: Tone; label: string };

const NO_DATA = (): Trend => ({ tone: "", label: "not enough data yet" });
const STEADY = (): Trend => ({ tone: "", label: "steady" });
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
/* Change from the first half to the second half, "flat" when it is too small to call. */
function change(first: number[], second: number[]): number | "none" | "flat" {
  if (!first.length || !second.length) return "none";
  const a = mean(first), diff = mean(second) - a;
  return Math.abs(diff) < Math.max(2, Math.abs(a) * 0.04) ? "flat" : diff;
}

function trendPace(first: number[], second: number[]): Trend {
  const c = change(first, second);
  if (c === "none") return NO_DATA();
  if (c === "flat") return STEADY();
  return { tone: "watch", label: c > 0 ? "faster (worth mentioning)" : "slower (worth mentioning)" };
}

function trendWord(first: number[], second: number[], lowerBetter = false): Trend {
  const c = change(first, second);
  if (c === "none") return NO_DATA();
  if (c === "flat") return STEADY();
  const up = c > 0;
  if (lowerBetter) return up
    ? { tone: "watch", label: "rising (worth watching)" }
    : { tone: "good", label: "easing (good)" };
  return up
    ? { tone: "good", label: "improving" }
    : { tone: "watch", label: "easing (worth watching)" };
}

const tag = (t: Trend) => `<span class="tag ${t.tone}">${esc(t.label)}</span>`;

export type ReportSource = {
  name: string; sessions: Session[]; days: Record<string, boolean>; today: Today;
  aaahBest: number; loudBest: number; melodyBest: number; ts?: number;
};

export function buildReportHtml(source?: ReportSource): string {
  const S: ReportSource = source ?? getStore().S;
  const days = [...new Set(S.sessions.map((s) => s.d))].sort().slice(-14);
  const byDay = days.map((d) => {
    const ss = S.sessions.filter((x) => x.d === d);
    const avg = (k: "loud" | "pace" | "pause" | "aaah") => {
      const xs = ss.filter((x) => x[k] != null).map((x) => x[k] as number);
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    };
    return { d, loud: avg("loud"), pace: avg("pace"), pause: avg("pause"), aaah: avg("aaah") };
  });
  const col = (k: "loud" | "pace" | "pause" | "aaah") => byDay.map((r) => r[k]).filter((v): v is number => v != null);
  const loud = col("loud"), pace = col("pace"), pause = col("pause"), aaah = col("aaah");
  const half = (a: number[]) => [a.slice(0, Math.ceil(a.length / 2)), a.slice(Math.ceil(a.length / 2))];
  const [lh1, lh2] = half(loud), [pc1, pc2] = half(pace), [ps1, ps2] = half(pause), [aa1, aa2] = half(aaah);
  const t = S.today.d === dayKey() ? S.today : freshToday();
  const exDone = [t.aaah && "Long aaah", t.read && exName("read"), t.oromotor && exName("oromotor"), t.fluency && exName("fluency"), t.prosody && exName("prosody"), t.loud && exName("loud"), t.melody && exName("melody"), t.breath && exName("breath")].filter(Boolean).join(", ") || "none yet today";
  const lastOf = (src: string) => [...S.sessions].reverse().find((x) => x.src === src && !x.sample);
  const lastBreath = lastOf("breath"), lastMelody = lastOf("melody"), lastProsody = lastOf("prosody");
  const lastSteady = [...S.sessions].reverse().find((x) => x.aaahSteady != null && !x.sample);
  const weekActive = activeDaysThisWeek(S.days);
  const fmt = (a: number[], u: string) => (a.length ? `${Math.round(a.reduce((x, y) => x + y, 0) / a.length)}${u}` : "-");
  const today = new Date(S.ts ?? Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Toto voice report</title><style>
  body{font-family:-apple-system,'Inter',system-ui,sans-serif;color:#1D1D1F;max-width:640px;margin:32px auto;padding:0 20px}
  h1{font-size:26px;margin:0 0 2px;letter-spacing:-.01em} h2{font-size:17px;margin:26px 0 8px}
  .sub{color:#6E6E73;font-size:14px;margin-bottom:20px}
  .row{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #eee;padding:10px 0;font-size:15px}
  .row b{font-weight:600}.row span{color:#6E6E73}
  .trend{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #eee;padding:12px 0}
  .trend b{font-size:15px;display:block}.trend small{color:#6E6E73;font-size:13px}
  .tag{font-size:12px;font-weight:700;padding:2px 8px;border-radius:99px;background:#F0F0F2;color:#6E6E73}
  .good{background:#E6F7EC;color:#1E7A3C}.watch{background:#FFF3E0;color:#9A5B00}
  .fine{margin-top:28px;font-size:12.5px;color:#A1A1A6;line-height:1.5}
  @media (max-width:520px){
    body{margin:18px auto;padding:0 16px}
    h1{font-size:22px} h2{font-size:16px;margin:22px 0 6px}
    .sub{font-size:13px}
    .trend{flex-wrap:wrap;gap:2px 8px;padding:10px 0}
    .trend>div{flex:1 1 100%}
    .trend b{display:inline;font-size:14.5px} .trend small{display:inline;margin-left:6px;font-size:12.5px}
    .trend svg{width:150px;height:30px}
    .tag{font-size:11.5px;padding:2px 7px;white-space:nowrap}
    .row{font-size:14px;gap:10px} .row b{flex:0 1 auto} .row span{text-align:right}
  }
  @media print{body{margin:0}}</style></head><body>
  <h1>Weekly voice report</h1>
  <div class="sub">${esc(S.name)} &middot; week ending ${today} &middot; prepared by Toto</div>
  <h2>This week</h2>
  <div class="row"><b>Days active</b><span>${`${weekActive} of 7`}</span></div>
  <div class="row"><b>Conversations</b><span>${`${t.turns} today`}</span></div>
  <div class="row"><b>Exercises today</b><span>${esc(exDone)}</span></div>
  <div class="row"><b>Longest aaah (maximum phonation duration)</b><span>${`${S.aaahBest}s best`}</span></div>
  <div class="row"><b>Strong voice best</b><span>${S.loudBest ? `${S.loudBest}s in the strong zone` : "not played yet"}</span></div>
  <div class="row"><b>Melody best</b><span>${S.melodyBest ? `${S.melodyBest} semitones of glide` : "not played yet"}</span></div>
  <div class="row"><b>Loudness steadiness (approximate)</b><span>${lastSteady ? `loudness varied by about ${lastSteady.aaahSteady} dB while holding aaah (smaller is steadier)` : "no hold long enough to judge yet"}</span></div>
  <div class="row"><b>Calm breathing (approximate)</b><span>${lastBreath ? `${lastBreath.breathHeard} of 5 breaths out heard, longest ${lastBreath.breathLongest}s` : "no mic reading yet"}</span></div>
  <div class="row"><b>Melody pitch range (approximate)</b><span>${lastMelody && lastMelody.melody != null ? `about ${lastMelody.melody} semitones over 3 glides` : "not played yet"}</span></div>
  <div class="row"><b>Voice movement (approximate)</b><span>${lastProsody && lastProsody.prosodySemi != null ? `pitch moved ${lastProsody.prosodySemi} semitones, loudness moved ${lastProsody.prosodyDb} dB over one sentence` : "not played yet"}</span></div>
  <h2>Two-week trends</h2>
  <div class="trend"><div><b>Voice strength</b><small>average ${fmt(loud, "/100")}</small></div>${spark(byDay.map((r) => r.loud), "#2FA85A")}${tag(trendWord(lh1, lh2))}</div>
  <div class="trend"><div><b>Speaking pace</b><small>average ${fmt(pace, " wpm")}</small></div>${spark(byDay.map((r) => r.pace), "#4DB6E8")}${tag(trendPace(pc1, pc2))}</div>
  <div class="trend"><div><b>Pauses per minute</b><small>average ${fmt(pause, "/min")}, fewer is better</small></div>${spark(byDay.map((r) => r.pause), "#FF9A1F")}${tag(trendWord(ps1, ps2, true))}</div>
  <div class="trend"><div><b>Maximum phonation duration (aaah)</b><small>average ${fmt(aaah, " s")}</small></div>${spark(byDay.map((r) => r.aaah), "#7A4FD6")}${tag(trendWord(aa1, aa2))}</div>
  <p class="fine">Toto measures loudness, pace and pauses quietly during practice and conversation. This is wellness tracking, not a diagnosis or treatment. Please discuss any change with the care team. Demo build: sample history plus real sessions from this device.</p>
  </body></html>`;
  return html;
}
