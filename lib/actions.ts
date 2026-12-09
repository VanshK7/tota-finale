"use client";
import { getStore, emit, persist, save, toast, buzz, streak, dayKey, Phase } from "./store";
import { L, hasDeva, normT, sleep, clamp } from "./helpers";
import { react } from "../components/BirdArt"
import { KIND_ICON } from "./icons";
import { post, listen, NoKeyError, CapError } from "./api";
import { record, measures, saveSession, speak, unlockAudio, getMic, player, stopSpeaking, startLiveLoop } from "./audio";

let sleepTimer: ReturnType<typeof setTimeout> | 0 = 0;
let busy = false, greeted = false;

export function setPhase(p: Phase) {
  const st = getStore(); st.ui.phase = p;
  if (p === "happy") st.ui.pose = "flying";
  else if (p === "idle") { st.ui.pose = "proud"; armSleep(); }
  else {
    if (sleepTimer) clearTimeout(sleepTimer);
    if (p === "listening") st.ui.pose = "waking";
    else if (p === "thinking") st.ui.pose = "reading";
    else if (p === "speaking") st.ui.pose = "proud";
  }
  if (p !== "speaking") { const t = document.getElementById("tota"); if (t) t.style.transform = ""; }
  emit();
  if (p === "speaking") startLiveLoop();
}
function armSleep() {
  if (sleepTimer) clearTimeout(sleepTimer);
  sleepTimer = setTimeout(() => {
    const st = getStore();
    if (st.ui.phase === "idle" && st.ui.tab === "today") { st.ui.pose = "sleeping"; emit(); }
  }, 45000);
}

export const MIC_LABELS: Record<string, string> = {
  listening: "Listening…|",
  thinking: "Thinking…|",
  "speaking-wait": "One moment…|",
  speaking: "Toto is speaking…|",
  idle: "Tap and talk|",
};

export function setSay(text: string) { const st = getStore(); st.ui.say = text; emit(); }

export function systemPrompt() {
  const S = getStore().S;
  const h = new Date().getHours(), part = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
  const mem = S.mem.slice(-24).map((m) => `- [${m.src === "doctor" ? "doctor note" : m.src === "family" ? "family note" : "told Toto"}] ${m.fact}`).join("\n");
  return `You are Toto (तोतो), a warm, playful parrot who is the daily friend of ${S.name}, an older person in India who may find speaking effortful. Address them by name with the affectionate honorific "ji" (like "Ramesh ji"), unless their name already ends in "ji" or they ask otherwise. You talk by voice, so keep it short and natural.
STYLE: 1 or 2 short sentences, at most 28 words. Warm, curious, a little humour, never childish. No emoji, ever. Ask ONE easy question that invites them to talk about their own life (family, food, songs, hometown, today). Use at most one remembered fact per reply, naturally, so they feel remembered.
LANGUAGE (the user picked "${S.lang}"): ${S.lang === "en" ? 'Reply in simple English. Set lang to "en", and set speak = the reply.' : S.lang === "hi" ? 'Reply in Hindi written in Devanagari. Set lang to "hi", and set speak = the reply.' : 'Reply in the natural Hinglish of an educated urban Indian texting a respected elder: mostly simple English words with light Hindi grammar, calm, warm, respectful. Use everyday English words the way people really text ("slow", "sorry", "call", "busy"), never formal or literary Hindi for common things. The reply field MUST be in Roman script (Latin letters), never Devanagari. No fillers like "arre wah", no slang, no baby-talk, no exaggerated exclamations. Example tone: "Aarav se baat hui? Acha laga sunke. Kaunsi team jeeti?" Set lang to "hinglish", and set speak = the same reply written in Devanagari Hindi (for the voice).'}
SAFETY: Never mention or guess any illness, never diagnose, never give medical advice. Only when they mention pain, a fall, an injury, or feeling clearly unwell (not ordinary tiredness, boredom or a slightly low mood), respond with warmth first, then gently suggest they call their family or their doctor themselves. For everyday tiredness or sadness, simply be warm: acknowledge it kindly, suggest rest or a small comfort like chai or a favourite song, and keep the conversation going. NEVER say you will tell, inform or notify anyone - you cannot; never promise any action beyond talking. If a doctor note exists, you may encourage it kindly as a friendly reminder, never as an order. Always encouraging, never correct their speech.
It is ${part}. Today they have done ${S.today.turns} chat turns; streak ${streak()} days.
WHAT YOU REMEMBER:\n${mem || "(nothing yet)"}
Reply ONLY as JSON: {"reply": string, "speak": string, "lang": "hi"|"hinglish"|"en", "memory": [{"fact": string, "kind": "family|food|music|place|health|routine|other"}], "mood": "warm|happy|gentle", "topic": string or null}. "topic" = the main thing the user talked about this turn, as a 1-3 word lowercase English noun phrase (like "cricket" or "morning walk"), null if nothing specific.
"memory" = NEW durable facts the user just told you, short English third-person statements about them (empty array if none). If the user message is "[START]", greet them for this ${part} by name and mention one remembered thing.`;
}

export async function turn(userText: string, opts: { start?: boolean } = {}) {
  const { start = false } = opts;
  const st = getStore(); const S = st.S;
  setPhase("thinking");
  const hist = S.chat.slice(-12).map((m) => ({ role: m.role, content: m.text }));
  const msgs = start ? [{ role: "user", content: "[START]" }] : [...hist, { role: "user", content: userText }];
  if (!start) { S.chat.push({ role: "user", text: userText }); S.today.turns++; st.ui.me = userText; }
  let j: { reply?: string; speak?: string; lang?: string; mood?: string; topic?: string | null; memory?: { fact?: string; kind?: string }[] };
  try { j = await post("chat", { system: systemPrompt(), messages: msgs }); }
  catch (e) {
    setSay(e instanceof CapError ? e.message
      : e instanceof NoKeyError
      ? L("आवाज़ और बातचीत अभी बंद है। बाकी सब कुछ चलता रहेगा।", "Voice and chat are resting. The games still work.", "Voice aur chat abhi band hai. Games chalte rahenge.")
      : L("नेटवर्क थोड़ा धीमा है। एक बार फिर से बोलिए?", "The network is slow. Could you say that once more?", "Network thoda slow hai. Ek baar phir se boliye?"));
    setPhase("idle"); return;
  }
  let reply = (j.reply || "").trim();
  let speakT = (j.speak || "").trim();
  if (S.lang === "hinglish" && hasDeva(reply)) {
    if (speakT && !hasDeva(speakT)) { const t = reply; reply = speakT; speakT = t; }
    else reply = "";
  }
  if (S.lang === "en" && hasDeva(reply)) reply = "";
  if (!reply) reply = L("हूँ, बताइए, मैं सुन रही हूँ।", "Yes, go on, I am listening.", "Hmm, boliye, main sun rahi hoon.");
  S.chat.push({ role: "assistant", text: reply });
  (j.memory || []).forEach((m) => {
    if (!m || !m.fact) return; const f = String(m.fact).trim();
    if (S.mem.some((x) => normT(x.fact) === normT(f))) return;
    S.mem.push({ fact: f, kind: KIND_ICON[m.kind || "other"] ? (m.kind as string) : "other", src: "talk", who: "From chat", fresh: true, ts: Date.now() });
    const short = f.length > 42 ? f.slice(0, 42).replace(/\s+\S*$/, "") + "…" : f;
    toast("Toto will remember: " + short);
  });
  save(); setSay(reply); checkDone();
  if (j.topic) S.lastTopic = String(j.topic).toLowerCase().slice(0, 30);
  if (j.mood === "happy") { setPhase("happy"); await sleep(900); }
  await speak(speakT || reply, j.lang === "en" ? "en" : "hi", setPhase);
}

export async function talk() {
  const st = getStore();
  if (busy) return;
  if (st.ui.phase === "listening" && st.ui.stopCtl) { st.ui.stopCtl.stop(); return; }
  if (st.ui.phase === "speaking" && player) { stopSpeaking(); setPhase("idle"); return; }
  else if (st.ui.phase !== "idle") return;
  unlockAudio(); busy = true; st.ui.confirm = null; buzz();
  try {
    setPhase("listening");
    const rec = await record({
      onStop: (c) => { st.ui.stopCtl = c; },
      onLevel: (r) => { const m = document.getElementById("mic"); if (m) m.style.setProperty("--l", (1 + clamp(r * 9, 0, 0.35)).toFixed(2)); document.documentElement.style.setProperty("--l", clamp(r * 9, 0, 1).toFixed(3)); },
    });
    st.ui.stopCtl = null; setPhase("thinking");
    if (!rec.spoke || rec.durMs < 700) { setSay(L("मैं सुन नहीं पाई। फिर से बोलिए, आराम से।", "I could not hear that. Once more, slowly?", "Main sun nahi payi. Ek baar phir, aaram se?")); setPhase("idle"); busy = false; return; }
    const res = await listen(rec);
    if (!res.text) { setSay(L("हूँ? ज़रा फिर से बोलिए, मैं यहीं हूँ।", "Sorry, one more time? I am right here.", "Hmm? Ek baar phir se boliye, main yahin hoon.")); setPhase("idle"); busy = false; return; }
    const words = normT(res.text).split(" ").length, m = measures(rec, words); saveSession(m, { src: "talk" });
    st.ui.lastMeasure = m;
    if (!res.agree && res.alts.length > 1) {
      st.ui.confirm = res; emit(); setPhase("idle"); busy = false; buzz([10, 40, 10] as unknown as number); return;
    }
    busy = false; await turn(res.text);
  } catch (e) {
    st.ui.stopCtl = null; setPhase("idle");
    if (e instanceof CapError) setSay(e.message);
    else if (e instanceof NoKeyError)
      setSay(L("आवाज़ और बातचीत अभी बंद है।", "Voice and chat are resting. The games still work.", "Voice aur chat abhi band hai. Games chalte rahenge."));
    else if (e && ((e as DOMException).name === "NotAllowedError" || (e as DOMException).name === "NotFoundError"))
      setSay(L("माइक चालू कीजिए, फिर बात करते हैं।", "Please allow the mic, then we can talk.", "Mic on kijiye, phir baat karte hain."));
    else setSay(L("कुछ गड़बड़ हो गई। एक बार फिर कोशिश कीजिए।", "Something went wrong. One more try?", "Kuch gadbad ho gayi. Ek baar phir try kijiye?"));
  }
  busy = false;
}

export function checkDone() {
  const st = getStore(); const t = st.S.today;
  if (t.turns >= 3 && t.aaah && t.read && !t.celebrated) {
    t.celebrated = true; st.S.days[dayKey()] = true; save();
    st.ui.ruffleAt = Date.now(); emit();
    setTimeout(() => { st.ui.confettiAt = Date.now(); st.ui.sheet = { kind: "celebrate" }; buzz([30, 60, 30] as unknown as number); emit(); }, 900);
  }
}

export function go(t: string) {
  react("hop");
  const st = getStore();
  if (["aaah", "read", "fluency", "loud", "breath"].includes(t)) { st.ui.sub = t; st.ui.tab = "play"; }
  else { st.ui.sub = null; st.ui.tab = t; }
  buzz(6); emit();
  if (typeof document !== "undefined") { const app = document.getElementById("app"); if (app) app.scrollTop = 0; }
}

export async function begin(name: string) {
  const st = getStore();
  unlockAudio(); try { await getMic(); } catch { /* ignore */ }
  if (name && name.trim()) st.S.name = name.trim();
  st.S.onboarded = true; st.ui.wstep = 1; persist(); greet();
}
export async function greet() {
  if (greeted) return; greeted = true; await turn("", { start: true });
}

export function pickLang(l: "hi" | "hinglish" | "en") {
  const st = getStore(); st.S.lang = l; if (!st.S.onboarded) st.ui.wstep = 2; persist();
}
export function langCycle() {
  const st = getStore();
  st.S.lang = ({ hi: "hinglish", hinglish: "en", en: "hi" } as const)[st.S.lang] || "hinglish";
  persist();
  toast(({ hi: "हिन्दी", hinglish: "Hinglish", en: "English" } as const)[st.S.lang]);
}

export function openStreakSheet() { const st = getStore(); react("chirp"); buzz(8); st.ui.sheet = { kind: "streak" }; emit(); }
export function closeSheet(nav?: boolean) {
  const st = getStore(); st.ui.sheet = null; emit();
  if (nav) go("today");
}
export function pickConfirm(i: number) {
  const st = getStore();
  if (!st.ui.confirm) return;
  const t = st.ui.confirm.alts[i]; st.ui.confirm = null; emit(); turn(t);
}
export function sayAgain() { const st = getStore(); st.ui.confirm = null; emit(); talk(); }
