"use client";
import { getStore, emit, persist, save, toast, buzz, dayKey, ensureToday, Phase, Mem } from "./store";
import { normT, sleep, clamp } from "./helpers";
import { react } from "../components/BirdArt";
import { post, listen, listen2, readingOf, NoKeyError, CapError } from "./api";
import { gather, judge, soloVerdict, scriptsDiffer, parseSame, MEANING_SYSTEM, meaningQuestion, type Verdict } from "./hear";
import { record, measures, saveSession, speak, unlockAudio, getMic, player, stopSpeaking, cancelRecording, isMicDenied, startLiveLoop, clipUrl, loadClips } from "./audio";
import { INTRO, gamePrompt } from "./gameVoice";
import { routeGame, scriptedLine, isYes, isNo, partOfDay, type Lang } from "./talkflow";
import { planBeat, recordBeat, freshSitting, type Beat, type Sitting } from "./planner";
import { chatMessages, systemPrompt, parseReply, lintReply, askThisTurn, normaliseScripts, stripStyle, isSoftFail, STYLE_WHY, BadReply, type PromptIn, type Reply } from "./prompt";
import { detectFlag, makeAlert, whoToTell, URGENT_LINES, CARE_LINES, type Flag } from "./safety";
import { candidates, fromChat } from "./memory";
import { SAMPLE_TURN } from "./talkSample";

let sleepTimer: ReturnType<typeof setTimeout> | 0 = 0;
let busy = false;
/* Which talk() call owns `busy`. Leaving the screen hands it to nobody, so a turn that is still winding down cannot free a newer turn's lock. */
let talkTurn = 0;
/* Toto says the "let's play a game" line once per session, not before every exercise. */
let introSaid = false;

export function setPhase(p: Phase) {
  const st = getStore(); st.ui.phase = p;
  if (p === "happy") st.ui.pose = "flying";
  else if (p === "idle") { st.ui.pose = "proud"; armSleep(); }
  else {
    if (sleepTimer) clearTimeout(sleepTimer);
    if (p === "listening") st.ui.pose = "proud";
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

export const MIC_LABELS: Record<string, string> = { listening: "Listening…", thinking: "Thinking…", "speaking-wait": "One moment…", speaking: "Toto is speaking…", idle: "Tap and talk" };

export function setSay(text: string) { const st = getStore(); st.ui.say = text; emit(); }

/* ---- the conversation ------------------------------------------------------
   Every line comes from the AI. Code decides WHAT to talk about (lib/planner.ts),
   builds the prompt (lib/prompt.ts), screens the words for danger (lib/safety.ts)
   and decides what to remember (lib/memory.ts). If the AI fails or is too slow,
   Megha's scripted line is spoken instead and the screen says so. */
let sitting: Sitting = freshSitting();
let convGen = 0;
/* What the last turn was, so a language switch repeats a safety message as a safety message. */
let lastKind: "urgent" | "care" | null = null;
let inflight: AbortController | null = null;
const AI_TIMEOUT_MS = 15000;
const langOf = (): Lang => (getStore().S.lang || "hinglish") as Lang;
const voiceOf = (): "hi" | "en" => (langOf() === "en" ? "en" : "hi");

/* Abandon whatever turn is in flight: it must not speak, save or burn a topic. */
export function cancelConversation() {
  convGen++;
  if (inflight) inflight.abort();
  inflight = null;
  stopSpeaking();
}

/* The person moved to another screen: drop the turn, the recording and the voice, and free the mic button for next time. */
function leaveTurn() {
  cancelConversation(); cancelRecording();
  talkTurn++; busy = false;
  setPhase("idle");
}

function careNames() {
  const mem = getStore().S.mem;
  return {
    family: mem.find((m) => m.src === "family" && m.who)?.who || "your family",
    doctor: mem.find((m) => m.src === "doctor")?.who || "your doctor",
  };
}

/* The alert tool is a mock: it records who would be told and shows it, it sends nothing. */
function raiseAlert(flag: Flag, heard: string) {
  const { S } = getStore(); const n = careNames();
  const alert = makeAlert(flag, heard, whoToTell(flag.level, n.family, n.doctor));
  S.alerts = [alert, ...S.alerts].slice(0, 20);
  save();
  const to = alert.to.join(" + ");
  toast("Demo alert for " + to + ". Nothing is sent.");
}

type Spoken = { text: string; speakText: string; voice: "hi" | "en"; mood: Reply["mood"]; reply: Reply | null };

/* Ask the model once or twice, within one overall time limit. */
async function generate(beat: Beat, fact: string | null, heard: string, flag: Flag | null, askQuestion: boolean, ctl: AbortController, fresh = false): Promise<Reply> {
  const { S } = getStore(); const lang = langOf();
  const input: PromptIn = {
    name: S.name, lang, part: partOfDay(), beat, fact, heard, askQuestion, opening: sitting.turn === 0, flag, family: careNames().family,
    recent: fresh ? [] : S.chat.filter((m) => m.role === "assistant").slice(-3).map((m) => m.text),
  };
  const msgs = chatMessages(fresh ? [] : S.chat, S.name, heard);
  const timer = setTimeout(() => ctl.abort(), AI_TIMEOUT_MS);
  try {
    let why: string | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const system = systemPrompt(input) + (why ? `\nYour last answer broke a rule (${why}). Answer again and obey it.` : "");
      let raw: unknown;
      try { raw = await post("chat", { system, messages: msgs }, ctl.signal); }
      catch (e) {
        if (ctl.signal.aborted || e instanceof CapError || e instanceof NoKeyError || attempt === 1) throw e;
        console.warn("chat call failed, trying once more", e);
        continue;
      }
      let r: Reply;
      try { r = normaliseScripts(parseReply(raw, lang), lang); }
      catch (e) {
        if (!(e instanceof BadReply) || attempt === 1) throw e;
        why = e.message || "the answer was not in the right shape";
        continue;
      }
      why = lintReply(r, lang, { safety: !!flag });
      if (!why) return r;
      console.warn("reply rejected:", why, r.reply);
      if (attempt === 1) {
        /* After one retry, symbols are removed and length or script slips are let through.
           Every hard rule (medicine, claims, banned lines) was already checked first. */
        if (why === STYLE_WHY) {
          const c = stripStyle(r);
          if (!lintReply(c, lang, { safety: !!flag })) return c;
        } else if (isSoftFail(why)) return r;
      }
    }
    throw new BadReply(why ?? "rejected");
  } finally { clearTimeout(timer); }
}

function scriptedFor(beat: Beat, fact: string | null, heard: string, turn = sitting.turn): Spoken {
  const lang = langOf();
  const text = scriptedLine(beat, lang, partOfDay(), turn, heard, fact);
  const speakText = beat.kind === "care" && lang === "hinglish" ? CARE_LINES.hi : text;
  return { text, speakText, voice: voiceOf(), mood: "warm", reply: null };
}

function scriptWhyOf(e: unknown, aborted: boolean): string {
  if (e instanceof CapError) return "service busy";
  if (e instanceof NoKeyError) return "AI off";
  if (e instanceof BadReply) return "reply rejected: " + e.message;
  return aborted ? "slow connection" : "no connection";
}

async function speakWithFallback(out: Spoken, fallback: Spoken | null, gen: number): Promise<void> {
  const st = getStore();
  let canFallback = false;
  if (out.reply !== null && fallback) {
    await loadClips();
    if (gen !== convGen || st.ui.tab !== "today" || st.ui.sub) return;
    canFallback = Boolean(clipUrl(fallback.speakText, fallback.voice));
  }
  let ttsFailed = false;
  await speak(out.speakText, out.voice, setPhase, canFallback ? { onError: () => { ttsFailed = true; } } : undefined);
  if (!ttsFailed || !fallback || gen !== convGen || st.ui.tab !== "today" || st.ui.sub) return;
  st.ui.scripted = true;
  st.ui.scriptWhy = "voice unavailable";
  const last = st.S.chat[st.S.chat.length - 1];
  if (last && last.role === "assistant") last.text = fallback.text;
  else { st.S.chat.push({ role: "assistant", text: fallback.text }); st.S.chat = st.S.chat.slice(-40); }
  save(); setSay(fallback.text);
  await speak(fallback.speakText, fallback.voice, setPhase);
}

/* One turn: take what the person said (or nothing, to open), choose a beat,
   get Toto's line, speak it. `prompt` is shown to the model instead of the
   person's words, for a button press that has no words.
   Any failure is logged and shown; the screen never stays on "thinking". */
/* checked: the reading can be trusted for memory: both recognisers agreed, the person picked it, or the
   double-check is off and Sarvam heard it.
   Only a checked turn may add to the memory book. */
type TurnOpts = { prompt?: string; checked?: boolean };

async function converse(user: string, o: TurnOpts = {}) {
  cancelConversation();
  const gen = convGen;
  try { await runTurn(user, o, gen); }
  catch (e) {
    console.error("conversation turn failed", e);
    if (gen !== convGen) return;
    setSay("Something went wrong. One more try?");
    setPhase("idle");
  }
}

async function runTurn(user: string, o: TurnOpts, gen: number) {
  const st = getStore(); const S = st.S;
  ensureToday();
  const heard = user.trim();
  if (heard) {
    S.chat.push({ role: "user", text: heard }); S.chat = S.chat.slice(-40);
    S.today.turns++; st.ui.me = heard; save(); checkDone();
  } else st.ui.me = null;
  const flag = heard ? detectFlag(heard) : null;
  if (flag) raiseAlert(flag, heard);
  if (flag?.level === "urgent") {
    const lang = langOf(), text = URGENT_LINES[lang];
    S.chat.push({ role: "assistant", text }); S.chat = S.chat.slice(-40);
    st.ui.scripted = false; st.ui.flow = { step: "ask" }; lastKind = "urgent";
    save(); setSay(text);
    await speak(lang === "hinglish" ? URGENT_LINES.hi : text, voiceOf(), setPhase);
    return;
  }
  setPhase("thinking");
  const mems = candidates(S.mem), day = dayKey();
  const beat: Beat = flag ? { kind: "care" } : planBeat({ part: partOfDay(), day, heard: !!(heard || o.prompt), mems, ledger: S.ledger, sitting, rand: Math.random });
  const fact = beat.kind === "memory" ? S.mem[beat.idx]?.fact ?? null : null;
  const askQuestion = !flag && askThisTurn(sitting.turn, beat);
  const said = o.prompt ?? heard;
  const ctl = new AbortController();
  inflight = ctl;
  const turn = sitting.turn;
  let out: Spoken;
  try {
    const r = await generate(beat, fact, said, flag, askQuestion, ctl);
    out = { text: r.reply, speakText: r.lang === "hinglish" ? r.speak : r.reply, voice: r.lang === "en" ? "en" : "hi", mood: r.mood, reply: r };
  } catch (e) {
    if (gen !== convGen) return;
    console.warn("AI reply failed, using the script", e);
    st.ui.scriptWhy = scriptWhyOf(e, ctl.signal.aborted);
    if (e instanceof CapError) toast(e.message);
    else if (e instanceof NoKeyError) toast("The AI service is off, using the written script");
    out = scriptedFor(beat, fact, said, turn);
  } finally { if (inflight === ctl) inflight = null; }
  if (gen !== convGen || st.ui.tab !== "today" || st.ui.sub) return;

  lastKind = beat.kind === "care" ? "care" : null;
  const rec = recordBeat(beat, mems, day, sitting, S.ledger);
  sitting = rec.sitting; S.ledger = rec.ledger;
  st.ui.scripted = out.reply === null; if (out.reply) st.ui.scriptWhy = "";
  st.ui.flow = { step: beat.kind === "offer" ? "offer" : "ask" };
  S.chat.push({ role: "assistant", text: out.text }); S.chat = S.chat.slice(-40);
  if (out.reply) {
    const added = o.checked ? fromChat(out.reply.memory, heard, S.mem, Date.now()) : [];
    added.forEach((m) => { S.mem.push(m as Mem); S.ledger[normT(m.fact)] = { day, n: 0 }; });
    if (added.length) toast("Toto noted: " + added[0].fact.slice(0, 40));
    if (out.reply.topic) S.lastTopic = out.reply.topic;
  } else if (fact) S.lastTopic = fact.slice(0, 30);
  save(); setSay(out.text); checkDone();
  if (out.mood === "happy" && beat.kind !== "care") { setPhase("happy"); await sleep(900); if (gen !== convGen || st.ui.tab !== "today" || st.ui.sub) return; }
  await speakWithFallback(out, beat.kind === "care" ? null : scriptedFor(beat, fact, said, turn), gen);
}

export function startTalk() {
  ensureToday();
  const st = getStore();
  sitting = freshSitting();
  st.ui.flow = { step: "ask" }; st.ui.me = null; st.ui.confirm = null; st.ui.scripted = false;
  emit();
  void converse("");
}

/* What the person says when they decline the game offer, in the language they speak. */
const KEEP_TALKING: Record<Lang, string> = {
  hi: "नहीं, अभी बात करते हैं।",
  hinglish: "Nahi, abhi baat karte hain.",
  en: "No thanks, let's keep talking.",
};

export function flowChoose(k: "keep" | "game") {
  const st = getStore(); buzz();
  leaveTurn();
  st.ui.confirm = null;
  if (k === "game") { st.ui.flow = { step: "game" }; emit(); return; }
  sitting = { ...sitting, declined: true };
  st.ui.flow = { step: "ask" }; emit();
  void converse("", { prompt: KEEP_TALKING[langOf()] });
}

export function flowGame(kind: "loud" | "breath") {
  const st = getStore(); buzz();
  st.ui.flow = { step: "idle" };
  go(kind);
}

/* The same moment, said again in the new language. It is not a new turn: it plans nothing,
   records nothing in the topic ledger and leaves the offer buttons exactly as they were. The
   old-language history is left out so the model is not pulled back into it. */
async function reVoice(gen: number) {
  const st = getStore();
  const lang = langOf();
  const beat: Beat = st.ui.flow.step === "offer" ? { kind: "offer" } : { kind: "followup" };
  const prev = [...st.S.chat].reverse().find((m) => m.role === "assistant")?.text ?? st.ui.say ?? "";
  const said = `[The person just changed the app language. Here is what you just said: "${prev}". Say the same thing again, in the language you are now speaking, in one or two short sentences. Do not add anything new.]`;
  setPhase("thinking");
  const ctl = new AbortController();
  inflight = ctl;
  let out: Spoken;
  try {
    if (lastKind) {
      /* A fall or a health remark is never improvised a second time. */
      const t = (lastKind === "urgent" ? URGENT_LINES : CARE_LINES)[lang];
      const v = (lastKind === "urgent" ? URGENT_LINES : CARE_LINES)[lang === "hinglish" ? "hi" : lang];
      out = { text: t, speakText: v, voice: voiceOf(), mood: "warm", reply: null };
    } else {
      const r = await generate(beat, null, said, null, false, ctl, true);
      out = { text: r.reply, speakText: r.lang === "hinglish" ? r.speak : r.reply, voice: r.lang === "en" ? "en" : "hi", mood: r.mood, reply: r };
    }
  } catch (e) {
    if (gen !== convGen) return;
    console.warn("language re-say failed, using the script", e);
    st.ui.scriptWhy = scriptWhyOf(e, ctl.signal.aborted);
    out = scriptedFor(beat, null, "");
  } finally { if (inflight === ctl) inflight = null; }
  if (gen !== convGen || st.ui.tab !== "today" || st.ui.sub) return;
  st.ui.scripted = !lastKind && out.reply === null;
  if (out.reply || lastKind) st.ui.scriptWhy = "";
  st.S.chat.push({ role: "assistant", text: out.text }); st.S.chat = st.S.chat.slice(-40);
  save(); setSay(out.text);
  await speakWithFallback(out, lastKind ? null : scriptedFor(beat, null, ""), gen);
}

/* A language switch stops what is being said. The next line comes in the new language. */
export function flowRefresh() {
  const st = getStore();
  leaveTurn();
  st.ui.confirm = null;
  /* The line already on screen is in the old language. Toto says it again in the new one. */
  if (st.S.onboarded && st.ui.tab === "today" && !st.ui.sub && st.ui.say) void reVoice(convGen);
}

/* Toto opens the exercise out loud, then reads the prompt the screen is showing.
   One piece: the intro finishes before the prompt starts, and leaving the screen
   or tapping the mic cuts both off. */
async function speakGame(id: string) {
  const st = getStore();
  const lang = st.S.lang;
  const vlang = voiceOf();
  const prompt = gamePrompt(id, lang);
  if (!prompt) return;
  if (!introSaid) {
    if (!(await speak(INTRO[lang], vlang, setPhase))) return;
    introSaid = true;
    if (getStore().ui.sub !== id) return;
  }
  await speak(prompt, vlang, setPhase);
}

/* What the person said arrives here. A game is started only on an explicit ask,
   or a yes to an invitation. A no ends invitations for this sitting. */
export async function flowAnswer(text: string, o: { checked: boolean }) {
  const st = getStore(); const f = st.ui.flow;
  const t = (text || "").trim();
  stopSpeaking();
  /* Danger words come first: "I can't breathe" must never start a breathing game. */
  if (t && detectFlag(t)) return converse(t, o);
  if (t && (f.step === "offer" || f.step === "game")) {
    const g = routeGame(t);
    if (g) { st.ui.me = t; st.S.today.turns++; save(); checkDone(); return flowGame(g); }
    if (f.step === "offer" && isYes(t)) { st.ui.me = t; st.S.today.turns++; st.ui.flow = { step: "game" }; save(); checkDone(); emit(); return; }
    if (f.step === "offer" && isNo(t)) sitting = { ...sitting, declined: true };
  }
  if (f.step === "idle") return;
  return converse(t, o);
}

/* Sarvam answers the turn. With the double-check on (Settings), Whisper reads the same recording at the same
   time as a check (see gather in lib/hear.ts for how long Toto waits for it). With it off, nothing else is called. */
const SECOND_GRACE_MS = 2500;
const MEANING_TIMEOUT_MS = 6000;
const SECOND_TIMEOUT_MS = 25000;
/* The re-read in the other language holds the turn, so it gets a short limit and the first reading stands if it runs out. */
const REREAD_TIMEOUT_MS = 5000;

async function hearBoth(rec: { blob: Blob }): Promise<{ v: Verdict; late: Promise<string> | null }> {
  const dual = getStore().S.dualHear;
  const ctl = new AbortController();
  const stopSecond = setTimeout(() => ctl.abort(), SECOND_TIMEOUT_MS);
  let answered = false;
  const firstP = listen(rec).then(readingOf, (e) => {
    console.warn("listen failed, continuing the flow without a transcript", e);
    if (e instanceof CapError && !answered) toast(e.message);
    return { text: "", sarvam: "" };
  });
  const pin = langOf() === "en" ? "en" : "hi";
  const secondP = dual ? listen2(rec, pin, ctl.signal).catch((e) => {
    console.warn("second reading failed, the turn goes unchecked", e);
    if (e instanceof CapError && !answered) toast(e.message);
    return "";
  }).finally(() => clearTimeout(stopSecond)) : Promise.resolve("");
  if (!dual) clearTimeout(stopSecond);
  const h = await gather(firstP, secondP, SECOND_GRACE_MS);
  answered = true;
  if (!dual) return { v: soloVerdict({ sarvam: h.first.sarvam, served: h.first.text }), late: null };
  let second = h.second;
  /* The voice setting is not the language being spoken. If one reading is Devanagari and the other is not, the second
     recogniser was pinned to the wrong language, so it reads once more in the other one. */
  if (!h.late && !detectFlag(h.first.text) && !detectFlag(second) && scriptsDiffer(h.first.sarvam, second)) {
    try {
      const again = await listen2(rec, pin === "en" ? "hi" : "en", AbortSignal.timeout(REREAD_TIMEOUT_MS));
      if (again) second = again;
    } catch (e) { console.warn("second reading in the other language failed, keeping the first one", e); }
  }
  return { v: judge({ sarvam: h.first.sarvam, served: h.first.text, second }), late: h.late };
}

/* A fall that only the slower engine heard is raised as soon as it arrives. */
function raiseLate(t: string, answered: string) {
  if (detectFlag(t)?.level !== "urgent" || detectFlag(answered)?.level === "urgent") return;
  const st = getStore();
  if (st.ui.tab !== "today" || st.ui.sub || st.ui.phase === "listening") { console.warn("an urgent reading came late and the person has moved on", t); return; }
  st.ui.confirm = null;
  void flowAnswer(t, { checked: false });
}

type Next = { kind: "answer"; text: string; checked: boolean } | { kind: "ask"; alts: [string, string] };

/* Where the two readings differ, a short model call decides whether the
   meaning differs too. Only then is the person asked which one they said. */
async function settle(v: Verdict): Promise<Next> {
  if (v.kind === "answer") {
    if (v.text && !v.checked) console.info("this turn was not checked; nothing from it is remembered");
    return v;
  }
  let same: boolean | null = null;
  try {
    same = parseSame(await post("chat", { system: MEANING_SYSTEM, messages: [{ role: "user", content: meaningQuestion(v.text, v.other) }] }, AbortSignal.timeout(MEANING_TIMEOUT_MS)));
    if (same === null) console.warn("meaning check gave no yes or no; asking the person");
  } catch (e) {
    console.warn("meaning check failed; asking the person", e);
  }
  return same ? { kind: "answer", text: v.text, checked: true } : { kind: "ask", alts: [v.text, v.other] };
}

/* Both listeners heard something different and the meaning differs: put the two readings on screen. */
async function askWhich(alts: [string, string]) {
  const st = getStore();
  st.ui.confirm = { alts };
  const hi = "मैंने दो तरह से सुना। आपने कौन सा कहा?", en = "I heard it two ways. Which did you say?";
  setSay(en);
  await speak(langOf() === "en" ? en : hi, voiceOf(), setPhase);
}

/* "Use sample" on the talk screen: Toto asks a fixed question and gets a fixed answer that the two
   listeners read differently, so the "which did you say" screen can be shown on cue. It takes the
   place of the recording and the two recognisers; the judge, the meaning check and what follows a
   choice are the real ones. Nothing is recorded, so nothing is uploaded or saved as a session. */
export async function talkSample() {
  const st = getStore();
  if (busy || st.ui.phase !== "idle") return;
  unlockAudio(); busy = true; st.ui.confirm = null; buzz();
  const gen = convGen, turn = ++talkTurn;
  const release = () => { if (turn === talkTurn) busy = false; };
  const sample = SAMPLE_TURN[langOf()];
  const stale = () => gen !== convGen || st.ui.tab !== "today" || !!st.ui.sub;
  try {
    st.ui.me = null; st.ui.scripted = false;
    st.S.chat.push({ role: "assistant", text: sample.question }); st.S.chat = st.S.chat.slice(-40);
    setSay(sample.question);
    if (!(await speak(sample.question, voiceOf(), setPhase)) || stale()) { release(); return; }
    setPhase("thinking");
    const v = judge({ sarvam: sample.sarvam, served: sample.sarvam, second: sample.second });
    const next = await settle(v);
    if (stale()) { release(); return; }
    setPhase("idle");
    if (next.kind === "ask") await askWhich(next.alts);
    else await flowAnswer(next.text, { checked: next.checked });
  } catch (e) {
    console.error("sample turn failed", e);
    if (gen === convGen) { setPhase("idle"); setSay("Something went wrong. One more try?"); }
  }
  release();
}

export async function talk() {
  const st = getStore();
  if (st.ui.phase === "listening" && st.ui.stopCtl) { st.ui.stopCtl.stop(); return; }
  if (busy) return;
  if (st.ui.phase === "speaking" && player) { stopSpeaking(); setPhase("idle"); return; }
  else if (st.ui.phase !== "idle") return;
  unlockAudio(); busy = true; st.ui.confirm = null; buzz();
  const gen = convGen, turn = ++talkTurn;
  const release = () => { if (turn === talkTurn) busy = false; };
  try {
    setPhase("listening");
    const rec = await record({
      tag: { kind: "talk" },
      onStop: (c) => { st.ui.stopCtl = c; },
      onLevel: (r) => { const m = document.getElementById("mic"); if (m) m.style.setProperty("--l", (1 + clamp(r * 9, 0, 0.35)).toFixed(2)); document.documentElement.style.setProperty("--l", clamp(r * 9, 0, 1).toFixed(3)); },
    });
    st.ui.stopCtl = null;
    if (rec.why === "cancel") { release(); if (gen === convGen) setPhase("idle"); return; }
    setPhase("thinking");
    if (!rec.spoke || rec.durMs < 700) { setSay("I could not hear that. Once more, slowly?"); setPhase("idle"); release(); return; }
    // The talk flow never depends on the transcript: if speech to text is slow
    // or unavailable, Toto still moves to the next line of the session.
    const { v, late } = await hearBoth(rec);
    rec.annotate?.({ heard: v.text });
    release();
    if (gen !== convGen) return;
    if (late) void late.then((t) => raiseLate(t, v.text));
    if (v.text) saveSession(measures(rec, normT(v.text).split(" ").filter(Boolean).length), { src: "talk" });
    // The person may have left the screen, or started something else, while the transcript was coming back.
    if (gen !== convGen || st.ui.tab !== "today" || st.ui.sub) return;
    const next = await settle(v);
    if (gen !== convGen || st.ui.tab !== "today" || st.ui.sub) return;
    setPhase("idle");
    if (next.kind === "ask") return askWhich(next.alts);
    await flowAnswer(next.text, { checked: next.checked });
  } catch (e) {
    console.error("talk turn failed", e);
    if (gen !== convGen) { release(); return; }
    st.ui.stopCtl = null; setPhase("idle");
    if (e instanceof CapError) setSay(e.message);
    else if (e instanceof NoKeyError)
      setSay("Voice and chat are resting. The games still work.");
    else if (isMicDenied(e))
      setSay("Please allow the mic, then we can talk.");
    else setSay("Something went wrong. One more try?");
  }
  release();
}

export function checkDone() {
  ensureToday();
  const st = getStore(); const t = st.S.today;
  if (t.turns >= 3 && t.aaah && t.read && !t.celebrated) {
    t.celebrated = true; st.S.days[dayKey()] = true; save();
    st.ui.ruffleAt = Date.now(); emit();
    setTimeout(() => { st.ui.confettiAt = Date.now(); st.ui.sheet = { kind: "celebrate" }; buzz([30, 60, 30]); emit(); }, 900);
  }
}

export function go(t: string) {
  react("hop");
  const st = getStore();
  ensureToday();
  leaveTurn();
  st.ui.confirm = null;
  const isExercise = ["oromotor", "aaah", "read", "fluency", "prosody", "loud", "breath", "melody"].includes(t);
  if (isExercise) { st.ui.sub = t; st.ui.tab = "play"; }
  else { st.ui.sub = null; st.ui.tab = t; }
  buzz(6); emit();
  if (isExercise) void speakGame(t);
  if (typeof document !== "undefined") { const app = document.getElementById("app"); if (app) app.scrollTop = 0; }
}

export async function begin(name: string) {
  const st = getStore();
  unlockAudio(); try { await getMic(); } catch { /* ignore */ }
  if (name && name.trim()) st.S.name = name.trim();
  st.S.onboarded = true; st.ui.wstep = 1; persist();
}

export function pickLang(l: "hi" | "hinglish" | "en") {
  const st = getStore(); st.S.lang = l; if (!st.S.onboarded) st.ui.wstep = 2; persist(); flowRefresh();
}

export function setDualHear(on: boolean) { const st = getStore(); st.S.dualHear = on; save(); emit(); }
export function openSettingsSheet() { const st = getStore(); st.ui.sheet = { kind: "settings" }; emit(); }
export function openStreakSheet() { const st = getStore(); react("chirp"); buzz(8); st.ui.sheet = { kind: "streak" }; emit(); }
export function closeSheet(nav?: boolean) {
  const st = getStore(); st.ui.sheet = null; emit();
  if (nav) go("today");
}
export function pickConfirm(i: number) {
  const st = getStore();
  if (!st.ui.confirm) return;
  /* The person chose what they said, so the turn counts as checked. */
  const t = st.ui.confirm.alts[i]; if (t === undefined) return;
  st.ui.confirm = null; emit(); void flowAnswer(t, { checked: true });
}
export function sayAgain() { const st = getStore(); st.ui.confirm = null; stopSpeaking(); setPhase("idle"); talk(); }
