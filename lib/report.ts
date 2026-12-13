import { getStore, dayKey, addDays, freshToday } from "./store";
import type { Today, Session } from "./store";
import { L, exName, withLang } from "./helpers";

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

/* The colour of a trend tag follows its direction, never its wording, so it holds in every language. */
type Tone = "good" | "watch" | "";
type Trend = { tone: Tone; label: string };

const NO_DATA = (): Trend => ({ tone: "", label: L("अभी काफ़ी डेटा नहीं", "not enough data yet", "abhi enough data nahi") });
const STEADY = (): Trend => ({ tone: "", label: L("स्थिर", "steady", "steady") });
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
  return { tone: "watch", label: c > 0 ? L("पहले से तेज़ (बताने लायक)", "faster (worth mentioning)", "pehle se tez (batane layak)") : L("पहले से धीमी (बताने लायक)", "slower (worth mentioning)", "pehle se slow (batane layak)") };
}

function trendWord(first: number[], second: number[], lowerBetter = false): Trend {
  const c = change(first, second);
  if (c === "none") return NO_DATA();
  if (c === "flat") return STEADY();
  const up = c > 0;
  if (lowerBetter) return up
    ? { tone: "watch", label: L("बढ़ोतरी (ध्यान दें)", "rising (worth watching)", "badh raha hai (dhyan dein)") }
    : { tone: "good", label: L("कमी आई (अच्छा)", "easing (good)", "kam ho raha hai (accha)") };
  return up
    ? { tone: "good", label: L("सुधार", "improving", "improving") }
    : { tone: "watch", label: L("कमी आई (ध्यान दें)", "easing (worth watching)", "kam ho raha hai (dhyan dein)") };
}

const tag = (t: Trend) => `<span class="tag ${t.tone}">${esc(t.label)}</span>`;

export type ReportSource = {
  name: string; lang: "hi" | "hinglish" | "en"; sessions: Session[]; days: Record<string, boolean>; today: Today;
  aaahBest: number; loudBest: number; melodyBest: number; ts?: number;
};

export function buildReportHtml(source?: ReportSource): string {
  const S: ReportSource = source ?? getStore().S;
  return withLang(S.lang, () => renderReport(S));
}

function renderReport(S: ReportSource): string {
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
  const exDone = [t.aaah && L("लंबा आआआ", "Long aaah", "Lamba aaah"), t.read && exName("read"), t.oromotor && exName("oromotor"), t.fluency && exName("fluency"), t.prosody && exName("prosody"), t.loud && exName("loud"), t.melody && exName("melody"), t.breath && exName("breath")].filter(Boolean).join(", ") || L("आज अभी कोई नहीं", "none yet today", "aaj abhi koi nahi");
  const lastOf = (src: string) => [...S.sessions].reverse().find((x) => x.src === src && !x.sample);
  const lastBreath = lastOf("breath"), lastMelody = lastOf("melody"), lastProsody = lastOf("prosody");
  const lastSteady = [...S.sessions].reverse().find((x) => x.aaahSteady != null && !x.sample);
  const weekActive = activeDaysThisWeek(S.days);
  const fmt = (a: number[], u: string) => (a.length ? `${Math.round(a.reduce((x, y) => x + y, 0) / a.length)}${u}` : "-");
  const today = new Date(S.ts ?? Date.now()).toLocaleDateString(S.lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric" });

  const html = `<!doctype html><html lang="${S.lang === "hi" ? "hi" : "en"}"><head><meta charset="utf-8"><title>${L("तोतो की आवाज़ रिपोर्ट", "Toto voice report", "Toto voice report")}</title><style>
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
  <h1>${L("हफ़्ते की आवाज़ रिपोर्ट", "Weekly voice report", "Weekly voice report")}</h1>
  <div class="sub">${esc(S.name)} &middot; ${L("हफ़्ता ख़त्म ", "week ending ", "week ending ")}${today} &middot; ${L("तोतो ने तैयार की", "prepared by Toto", "Toto ne banayi")}</div>
  <h2>${L("इस हफ़्ते", "This week", "Is hafte")}</h2>
  <div class="row"><b>${L("कितने दिन अभ्यास किया", "Days active", "Kitne din practice kiya")}</b><span>${L(`7 में से ${weekActive}`, `${weekActive} of 7`, `${weekActive} of 7`)}</span></div>
  <div class="row"><b>${L("बातचीत", "Conversations", "Baat-cheet")}</b><span>${L(`आज ${t.turns} बार`, `${t.turns} today`, `aaj ${t.turns} baar`)}</span></div>
  <div class="row"><b>${L("आज की कसरतें", "Exercises today", "Aaj ki exercises")}</b><span>${esc(exDone)}</span></div>
  <div class="row"><b>${L("सबसे लंबा आआआ (आवाज़ कितनी देर टिकी)", "Longest aaah (maximum phonation duration)", "Longest aaah (maximum phonation duration)")}</b><span>${L(`सबसे अच्छा ${S.aaahBest} सेकंड`, `${S.aaahBest}s best`, `${S.aaahBest}s best`)}</span></div>
  <div class="row"><b>${L("ज़ोर की आवाज़: सबसे अच्छा", "Strong voice best", "Strong voice best")}</b><span>${S.loudBest ? L(`${S.loudBest} सेकंड सही ज़ोन में`, `${S.loudBest}s in the strong zone`, `${S.loudBest}s strong zone mein`) : L("अभी खेला नहीं", "not played yet", "abhi khela nahi")}</span></div>
  <div class="row"><b>${L("सुर वाली आवाज़: सबसे अच्छा", "Melody best", "Melody best")}</b><span>${S.melodyBest ? L(`${S.melodyBest} सेमीटोन की ग्लाइड`, `${S.melodyBest} semitones of glide`, `${S.melodyBest} semitones ki glide`) : L("अभी खेला नहीं", "not played yet", "abhi khela nahi")}</span></div>
  <div class="row"><b>${L("आवाज़ की स्थिरता (अनुमानित)", "Loudness steadiness (approximate)", "Loudness steadiness (approximate)")}</b><span>${lastSteady ? L(`आआआ रोकते समय आवाज़ लगभग ${lastSteady.aaahSteady} dB बदली (कम मतलब ज़्यादा स्थिर)`, `loudness varied by about ${lastSteady.aaahSteady} dB while holding aaah (smaller is steadier)`, `aaah hold karte waqt loudness lagbhag ${lastSteady.aaahSteady} dB badli (kam matlab zyada steady)`) : L("अभी इतनी लंबी आवाज़ नहीं मिली कि परखा जा सके", "no hold long enough to judge yet", "abhi itna lamba hold nahi mila")}</span></div>
  <div class="row"><b>${L("शांत साँस (अनुमानित)", "Calm breathing (approximate)", "Calm breathing (approximate)")}</b><span>${lastBreath ? L(`5 में से ${lastBreath.breathHeard} साँसें सुनाई दीं, सबसे लंबी ${lastBreath.breathLongest} सेकंड`, `${lastBreath.breathHeard} of 5 breaths out heard, longest ${lastBreath.breathLongest}s`, `5 mein se ${lastBreath.breathHeard} breaths sunai di, sabse lambi ${lastBreath.breathLongest}s`) : L("अभी माइक से कुछ नहीं मिला", "no mic reading yet", "abhi mic reading nahi mili")}</span></div>
  <div class="row"><b>${L("सुर की रेंज (अनुमानित)", "Melody pitch range (approximate)", "Melody pitch range (approximate)")}</b><span>${lastMelody && lastMelody.melody != null ? L(`3 ग्लाइड में लगभग ${lastMelody.melody} सेमीटोन`, `about ${lastMelody.melody} semitones over 3 glides`, `3 glides mein lagbhag ${lastMelody.melody} semitones`) : L("अभी खेला नहीं", "not played yet", "abhi khela nahi")}</span></div>
  <div class="row"><b>${L("आवाज़ की चाल (अनुमानित)", "Voice movement (approximate)", "Voice movement (approximate)")}</b><span>${lastProsody && lastProsody.prosodySemi != null ? L(`एक वाक्य में पिच ${lastProsody.prosodySemi} सेमीटोन और आवाज़ ${lastProsody.prosodyDb} dB बदली`, `pitch moved ${lastProsody.prosodySemi} semitones, loudness moved ${lastProsody.prosodyDb} dB over one sentence`, `ek sentence mein pitch ${lastProsody.prosodySemi} semitones aur loudness ${lastProsody.prosodyDb} dB badli`) : L("अभी खेला नहीं", "not played yet", "abhi khela nahi")}</span></div>
  <h2>${L("दो हफ़्ते का ट्रेंड", "Two-week trends", "2 hafte ka trend")}</h2>
  <div class="trend"><div><b>${L("आवाज़ की ताक़त", "Voice strength", "Voice strength")}</b><small>${L("औसत ", "average ", "average ")}${fmt(loud, "/100")}</small></div>${spark(byDay.map((r) => r.loud), "#2FA85A")}${tag(trendWord(lh1, lh2))}</div>
  <div class="trend"><div><b>${L("बोलने की रफ़्तार", "Speaking pace", "Speaking pace")}</b><small>${L("औसत ", "average ", "average ")}${fmt(pace, L(" शब्द/मिनट", " wpm", " wpm"))}</small></div>${spark(byDay.map((r) => r.pace), "#4DB6E8")}${tag(trendPace(pc1, pc2))}</div>
  <div class="trend"><div><b>${L("प्रति मिनट रुकावटें", "Pauses per minute", "Pauses per minute")}</b><small>${L("औसत ", "average ", "average ")}${fmt(pause, L("/मिनट", "/min", "/min"))}${L(", कम बेहतर है", ", fewer is better", ", kam better hai")}</small></div>${spark(byDay.map((r) => r.pause), "#FF9A1F")}${tag(trendWord(ps1, ps2, true))}</div>
  <div class="trend"><div><b>${L("सबसे लंबा आआआ (आवाज़ कितनी देर टिकी)", "Maximum phonation duration (aaah)", "Maximum phonation duration (aaah)")}</b><small>${L("औसत ", "average ", "average ")}${fmt(aaah, L(" सेक", " s", " s"))}</small></div>${spark(byDay.map((r) => r.aaah), "#7A4FD6")}${tag(trendWord(aa1, aa2))}</div>
  <p class="fine">${L("तोतो अभ्यास और बातचीत के दौरान चुपचाप आवाज़ का ज़ोर, रफ़्तार और रुकावटें नापती है। यह सेहत पर नज़र रखने के लिए है, कोई जाँच या इलाज नहीं। कोई बदलाव दिखे तो केयर टीम से बात कीजिए। डेमो बिल्ड: नमूना इतिहास और इसी डिवाइस के असली सेशन।", "Toto measures loudness, pace and pauses quietly during practice and conversation. This is wellness tracking, not a diagnosis or treatment. Please discuss any change with the care team. Demo build: sample history plus real sessions from this device.", "Toto practice aur baat-cheet ke dauraan chupchaap loudness, pace aur pauses measure karti hai. Yeh wellness tracking hai, diagnosis ya treatment nahi. Koi change dikhe to care team se baat kijiye. Demo build: sample history aur is device ke real sessions.")}</p>
  </body></html>`;
  return html;
}
