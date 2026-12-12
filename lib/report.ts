import { getStore } from "./store";

/* The report is the page a therapist keeps, so it speaks the language the app is
   set to. Hinglish stays English on paper: it is Roman script and the same words. */
const HI = () => getStore().S.lang === "hi";
const T = (en: string, hi: string) => (HI() ? hi : en);

function esc(s: string) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

function spark(values: (number | null | undefined)[], color: string): string {
  const xs = values.map((v) => (v == null ? null : v));
  const nums = xs.filter((v): v is number => v != null);
  if (!nums.length) return "";
  const min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1;
  const W = 220, H = 44;
  const pts = xs.map((v, i) => (v == null ? null : `${((i / Math.max(xs.length - 1, 1)) * W).toFixed(1)},${(H - 4 - ((v - min) / span) * (H - 8)).toFixed(1)}`));
  const line = pts.filter(Boolean).join(" ");
  const dots = pts.map((p, i) => (p ? `<circle cx="${p.split(",")[0]}" cy="${p.split(",")[1]}" r="2.4" fill="${color}"/>` : "")).join("");
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>${dots}</svg>`;
}

function trendPace(first: number[], second: number[]): string {
  if (!first.length || !second.length) return T("not enough data yet", "अभी पर्याप्त आँकड़े नहीं");
  const a = first.reduce((x, y) => x + y, 0) / first.length;
  const b = second.reduce((x, y) => x + y, 0) / second.length;
  const diff = b - a;
  if (Math.abs(diff) < Math.max(2, Math.abs(a) * 0.04)) return T("steady", "स्थिर");
  return diff > 0 ? T("faster (worth mentioning)", "तेज़ (बात कीजिए)") : T("slower (worth mentioning)", "धीमा (बात कीजिए)");
}

function trendWord(first: number[], second: number[], lowerBetter = false): string {
  if (!first.length || !second.length) return T("not enough data yet", "अभी पर्याप्त आँकड़े नहीं");
  const a = first.reduce((x, y) => x + y, 0) / first.length;
  const b = second.reduce((x, y) => x + y, 0) / second.length;
  const diff = b - a;
  if (Math.abs(diff) < Math.max(2, Math.abs(a) * 0.04)) return T("steady", "स्थिर");
  const up = diff > 0;
  if (lowerBetter) return up ? T("rising (worth watching)", "बढ़ रहा (ध्यान दें)") : T("easing (good)", "कम हो रहा (अच्छा)");
  return up ? T("improving", "सुधर रहा") : T("easing (worth watching)", "कम हो रहा (ध्यान दें)");
}

export function buildReportHtml(): string {
  const S = getStore().S;
  const real = S.sessions.some((x) => !x.sample);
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
  const t = S.today;
  const exDone = [t.aaah && T("Long aaah", "लंबा आआआ"), t.read && T("Read Aloud", "ज़ोर से पढ़ें"), t.fluency && T("Name Things", "नाम बताइए"), t.loud && T("Strong Voice", "ऊँची आवाज़"), t.breath && T("Calm Breathing", "धीमी साँस"), t.oromotor && T("Tongue & Jaw", "जीभ और जबड़ा"), t.prosody && T("Voice Movement", "आवाज़ की चाल")].filter(Boolean).join(", ") || T("none yet today", "अभी कोई नहीं");
  const weekActive = Object.keys(S.days || {}).filter((k) => S.days[k]).slice(-7).length;
  const fmt = (a: number[], u: string) => (a.length ? `${Math.round(a.reduce((x, y) => x + y, 0) / a.length)}${u}` : "-");
  const today = new Date().toLocaleDateString(HI() ? "hi-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric" });

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${T("Toto voice report", "तोतो आवाज़ रिपोर्ट")}</title><style>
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
    .row{font-size:14px;gap:10px} .row b{flex:0 0 auto} .row span{text-align:right}
  }
  @media print{body{margin:0}}</style></head><body>
  <h1>${T("Weekly voice report", "हफ़्ते की आवाज़ रिपोर्ट")}</h1>
  <div class="sub">${esc(S.name)} &middot; ${T("week ending", "हफ़्ते का अंत")} ${today} &middot; ${T("prepared by Toto", "तोतो द्वारा तैयार")}</div>
<p class="fine">${T("Toto measures loudness, pace and pauses quietly during practice and conversation. This is wellness tracking, not a diagnosis or treatment. Please discuss any change with the care team. Demo build: sample history plus real sessions from this device.", "तोतो अभ्यास और बातचीत के दौरान आवाज़ की ऊँचाई, रफ़्तार और रुकाव चुपचाप नापती है। यह सेहत का हिसाब है, इलाज या निदान नहीं। कोई बदलाव दिखे तो देखभाल करने वालों से बात कीजिए। डेमो बिल्ड: नमूना इतिहास और इस डिवाइस के असली सत्र।")}</p>
  ${real ? "" : `<p class="fine"><b>${T("Example data.", "नमूना डेटा।")}</b> ${T("Nothing has been practised on this device yet, so every number below is the demo sample history.", "इस डिवाइस पर अभी कोई अभ्यास नहीं हुआ, इसलिए नीचे के सारे आँकड़े डेमो के नमूना इतिहास हैं।")}</p>`}
  <h2>${T("This week", "इस हफ़्ते")}</h2>
  <div class="row"><b>${T("Days active", "सक्रिय दिन")}</b><span>${weekActive} / 7${real ? "" : T(" (example)", " (नमूना)")}</span></div>
  <div class="row"><b>${T("Conversations", "बातचीत")}</b><span>${T(`${t.turns} today`, `आज ${t.turns}`)}</span></div>
  <div class="row"><b>${T("Exercises today", "आज के अभ्यास")}</b><span>${esc(exDone)}</span></div>
  <div class="row"><b>${T("Longest aaah (phonation)", "सबसे लंबी आआआ अवधि (फ़ोनेशन)")}</b><span>${T("best " + S.aaahBest + "s", "सबसे अच्छा: " + S.aaahBest + " सेकंड")}${real ? "" : T(" (example)", " (नमूना)")}</span></div>
  <div class="row"><b>${T("Strong Voice best", "ऊँची आवाज़ सबसे अच्छी")}</b><span>${S.loudBest ? S.loudBest + T("s in the strong zone", " सेकंड ऊँचे दायरे में") : T("not played yet", "अभी शुरू नहीं किया")}</span></div>
  <div class="row"><b>${T("Melody best", "सुर सबसे अच्छा")}</b><span>${S.melodyBest ? S.melodyBest + T(" semitones of glide", " सेमीटोन का सुर") : T("not played yet", "अभी शुरू नहीं किया")}</span></div>
  <h2>${T("Two-week trends", "दो हफ़्ते का रुझान")}</h2>
  <div class="trend"><div><b>${T("Voice strength", "आवाज़ की ताक़त")}</b><small>${T("average", "औसत")} ${fmt(loud, "/100")}</small></div>${spark(byDay.map((r) => r.loud), "#2FA85A")}<span class="tag ${trendWord(lh1, lh2) === "improving" ? "good" : trendWord(lh1, lh2).includes("watch") ? "watch" : ""}">${trendWord(lh1, lh2)}</span></div>
  <div class="trend"><div><b>${T("Speaking pace", "बोलने की रफ़्तार")}</b><small>${T("average", "औसत")} ${fmt(pace, T(" wpm", " शब्द/मिनट"))}</small></div>${spark(byDay.map((r) => r.pace), "#4DB6E8")}<span class="tag ${trendPace(pc1, pc2).includes("mention") ? "watch" : ""}">${trendPace(pc1, pc2)}</span></div>
  <div class="trend"><div><b>${T("Pauses per minute", "प्रति मिनट रुकाव")}</b><small>${T("average", "औसत")} ${fmt(pause, T("/min", "/मिनट"))}, ${T("fewer is better", "कम बेहतर")}</small></div>${spark(byDay.map((r) => r.pause), "#FF9A1F")}<span class="tag ${trendWord(ps1, ps2, true).includes("good") ? "good" : trendWord(ps1, ps2, true).includes("watch") ? "watch" : ""}">${trendWord(ps1, ps2, true)}</span></div>
  <div class="trend"><div><b>${T("Maximum phonation duration (aaah)", "आआआ की अधिकतम अवधि")}</b><small>${T("average", "औसत")} ${fmt(aaah, T(" s", " सेकंड"))} ${T("of steady ah", "स्थिर आआआ")}</small></div>${spark(byDay.map((r) => r.aaah), "#7A4FD6")}<span class="tag">${trendWord(aa1, aa2)}</span></div>
  <script>window.print&&setTimeout(()=>window.print(),400)</script>
  </body></html>`;
  return html;
}

// Desktop-friendly path kept for anywhere a new tab is still wanted. The in-app
// viewer is what the button uses, because mobile browsers block popups and a blob
// navigation there throws away the app.
export function openDoctorReport() {
  const url = URL.createObjectURL(new Blob([buildReportHtml()], { type: "text/html" }));
  const w = window.open(url, "_blank");
  if (!w) window.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
