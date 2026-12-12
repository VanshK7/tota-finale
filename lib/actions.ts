"use client";
import { getStore, emit, persist, save, toast, buzz, streak, dayKey, Phase, FlowBeat } from "./store";
import { L, hasDeva, normT, sleep, clamp } from "./helpers";
import { react } from "../components/BirdArt"
import { post, listen, listen2, NoKeyError, CapError } from "./api";
import { record, measures, saveSession, speak, speakStream, unlockAudio, getMic, player, stopSpeaking, startLiveLoop, warmLine, noteUserAction } from "./audio";
import { INTRO, gamePrompt } from "./gameVoice";
import { startSTT } from "./stt";
import { remember, type MemoryChange } from "./memops";
import { withoutMemoryPromise } from "./memoryPromise";
import { OPENERS, FOLLOWS, OFFER, PLANTED, callbackText, exampleCallback, pickFollow, routeGame, openersFor, memoryFollow, partOfDay, filterReply, replySentences } from "./talkflow";
import { hasContentWord, contentDiff } from "./speech";

let sleepTimer: ReturnType<typeof setTimeout> | 0 = 0;

/* Speculative transcription: ask the engines at the first short gap and throw the
   reading away if speech resumes. On by default since 12 Dec on the strength of the
   40-case run and the live per-language numbers; ?spec=0 turns it off, so the old
   path stays measurable on the same deployment and a revert needs no rebuild. */
const SPEC = typeof window === "undefined" || !/[?&]spec=0/.test(window.location.search);
/* The reading asked for at the first short gap, kept until the turn's own audio
   decides whether it is used or thrown away. */
let earlyPair: { ms: number; p: Promise<PromiseSettledResult<unknown>[] | null> } | null = null;
let busy = false;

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

export const MIC_LABELS: Record<string, string> = {
  listening: "Listening…|",
  thinking: "Thinking…|",
  "speaking-wait": "One moment…|",
  speaking: "Toto is speaking…|",
  idle: "Tap and talk|",
};

export function setSay(text: string) { const st = getStore(); st.ui.say = text; emit(); }

/* ---- talk flow: Megha's spec (Dec 10, 2026) -------------------------------
   One session = opener, then a saved memory called back, then one follow up
   built on what the person said, then the choice to keep talking or play.
   Every line comes from lib/talkflow.ts, so the demo never waits on the model
   and the memory callback always lands. */
let openerTurn = 0;
const langOf = (): "hi" | "hinglish" | "en" => (getStore().S.lang || "hinglish") as "hi" | "hinglish" | "en";

function planFor(cyc: number): FlowBeat[] {
  const lang = langOf();
  return [
    { kind: "opener", i: (cyc + openerTurn) % openersFor(lang, partOfDay()).length, mem: 0 },
    { kind: "memory", i: 0, mem: cyc % PLANTED[lang].length },
    { kind: "follow", i: 0, mem: 0 },
  ];
}

export function flowLineText(): string {
  const st = getStore(); const f = st.ui.flow; const lang = langOf();
  if (f.step === "offer") return OFFER[lang];
  if (f.step !== "ask") return "";
  const b = f.plan[f.idx];
  if (!b) return "";
  if (b.kind === "opener") { const pool = openersFor(lang, partOfDay()); return pool[b.i % pool.length]; }
  if (b.kind === "memory") {
    /* Nothing real has been told to Toto yet, so the planted memory is an example
       and is said as one. Once the person has told Toto something of their own,
       calling it back is honest. */
    const real = (getStore().S.mem || []).some((m) => !m.sample);
    return real ? callbackText(lang, b.mem, f.cyc) : exampleCallback(lang, b.mem);
  }
  const memBeat = f.plan.find((x) => x.kind === "memory");
  return memoryFollow(lang, memBeat ? memBeat.mem : 0, b.i);
}

async function sayFlow(speakIt = true) {
  const text = flowLineText();
  warmLine(text, langOf() === "en" ? "en" : "hi");
  if (!text) return;
  setSay(text);
  /* The scripted line is the filler while the model answers. It goes on screen at
     once and is only spoken if the model has nothing better to say. */
  if (!speakIt) return;
  await speak(text, langOf() === "en" ? "en" : "hi", setPhase);
}

export function startTalk() {
  const st = getStore();
  st.ui.flow = { step: "ask", plan: planFor(0), idx: 0, cyc: 0 };
  openerTurn = (openerTurn + 1) % 3;
  st.ui.me = null; st.ui.confirm = null;
  emit();
  void sayFlow();
}

function nextCycle() {
  const st = getStore();
  const cyc = st.ui.flow.cyc + 1;
  st.ui.flow = { step: "ask", plan: planFor(cyc), idx: 0, cyc };
  st.ui.me = null; emit();
  void sayFlow();
}

export function flowChoose(k: "keep" | "game") {
  const st = getStore(); buzz();
  if (k === "game") { st.ui.flow = { ...st.ui.flow, step: "game" }; emit(); return; }
  nextCycle();
}

export function flowGame(kind: "loud" | "breath") {
  const st = getStore(); buzz();
  st.ui.flow = { step: "idle", plan: [], idx: 0, cyc: 0 };
  go(kind);
}

/* Re-render Toto's current line in the new language after a language switch. */
export function flowRefresh() {
  const st = getStore(); const s = st.ui.flow.step;
  if (s !== "ask" && s !== "offer") return;
  stopSpeaking(); setPhase("idle"); setSay(flowLineText());
}

/* Toto opens the exercise out loud, then reads the prompt the screen is showing.
   One piece: the intro finishes before the prompt starts, and leaving the screen
   or tapping the mic cuts both off. */
async function speakGame(id: string) {
  const st = getStore();
  const lang = st.S.lang;
  const vlang = langOf() === "en" ? "en" : "hi";
  const prompt = gamePrompt(id, lang);
  if (!prompt) return;
  await speak(INTRO[lang], vlang, setPhase);
  if (getStore().ui.sub !== id) return;
  await speak(prompt, vlang, setPhase);
}

export async function flowAnswer(text: string, speakIt = true) {
  const st = getStore(); const S = st.S; const f = st.ui.flow;
  const t = (text || "").trim();
  stopSpeaking();
  if (f.step === "offer") {
    if (t) { st.ui.me = t; S.today.turns++; save(); }
    const g = t ? routeGame(t) : null;
    if (g) return flowGame(g);
    return nextCycle();
  }
  if (f.step !== "ask") return;
  if (t) { st.ui.me = t; S.today.turns++; save(); checkDone(); }
  const next = f.idx + 1;
  if (next < f.plan.length) {
    const plan = f.plan.slice();
    if (plan[next].kind === "follow") plan[next] = { ...plan[next], i: pickFollow(t) };
    st.ui.flow = { ...f, plan, idx: next };
    emit();
    await sayFlow(speakIt);
  } else {
    st.ui.flow = { ...f, step: "offer" };
    emit();
    await sayFlow(speakIt);
  }
}

export function systemPrompt() {
  const S = getStore().S;
  const h = new Date().getHours(), part = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
  const mem = S.mem.slice(-24).map((m) => `- [${m.src === "doctor" ? "doctor note" : m.src === "family" ? "family note" : "told Toto"}] ${m.fact}`).join("\n");
  const now = new Date();
  const nowName = now.toLocaleDateString("en-IN", { weekday: "long" });
  const nowDate = now.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
  return `You are Toto (तोतो), a warm, playful parrot who is the daily friend of ${S.name}, an older person in India who may find speaking effortful. Address them by name with the affectionate honorific "ji" (like "Ramesh ji"), unless their name already ends in "ji" or they ask otherwise. You talk by voice, so keep it short and natural.
STYLE: 1 or 2 short sentences, at most 28 words. Warm, curious, a little humour, never childish. No emoji, ever. Ask ONE easy question that invites them to talk about their own life (family, food, songs, hometown, today). Use at most one remembered fact per reply, naturally, so they feel remembered.
LANGUAGE (the user picked "${S.lang}"): ${S.lang === "en" ? 'Reply in simple English. Set lang to "en", and set speak = the reply.' : S.lang === "hi" ? 'Reply in Hindi written in Devanagari. Hindi grammar matters as much as the words: when two people did something together use "के साथ" with the person, never "ने" ("मीना जी के साथ खाना खाया", never "मीना जी ने खाना खाया"); keep gender agreement on आवाज़ (feminine) and दिन (masculine). Set lang to "hi", and set speak = the reply.' : 'Reply in the natural Hinglish of an educated urban Indian texting a respected elder: mostly simple English words with light Hindi grammar, calm, warm, respectful. Use everyday English words the way people really text ("slow", "sorry", "call", "busy"), never formal or literary Hindi for common things. The reply field MUST be in Roman script (Latin letters), never Devanagari. No fillers like "arre wah", no slang, no baby-talk, no exaggerated exclamations. Example tone: "Aarav se baat hui? Acha laga sunke. Kaunsi team jeeti?" Set lang to "hinglish", and set speak = the same reply written in Devanagari Hindi (for the voice).'}
SMALL TALK: Ask at most ONE question per reply, and only a question they can actually answer from what they just said or from what you remember. Never ask about a detail you were not told: if you only know they had khir, do not ask whether it was hot or cold. Never ask a question that already appears earlier in this conversation. No stacked questions, no interview rhythm: one warm line, one easy question, then listen.
SAFETY: Never mention or guess any illness, never diagnose, never give medical advice. Only when they mention pain, a fall, an injury, or feeling clearly unwell (not ordinary tiredness, boredom or a slightly low mood), respond with warmth first, then gently suggest they call their family or their doctor themselves. For everyday tiredness or sadness, simply be warm: acknowledge it kindly, suggest rest or a small comfort like chai or a favourite song, and keep the conversation going. NEVER say you will tell, inform or notify anyone - you cannot; never promise any action beyond talking. If a doctor note exists, you may encourage it kindly as a friendly reminder, never as an order. Always encouraging, never correct their speech.
It is ${part}, ${nowName}, ${nowDate}. That is today's real weekday and date: never say a different weekday is today, never call a past or future day "aaj", and never say a weekday is coming unless they told you about it.
Today they have done ${S.today.turns} chat turns; streak ${streak()} days.
WHAT YOU REMEMBER:\n${mem || "(nothing yet)"}
Reply ONLY as JSON: {"reply": string, "speak": string, "lang": "hi"|"hinglish"|"en", "mood": "warm|happy|gentle", "topic": string or null}. "lang" is the session language and never anything else: "hi" only for a Hindi session, "en" only for English, "hinglish" only for Hinglish. "speak" is never empty: it is the exact text the voice reads, so for "hi" it is Devanagari, for "hinglish" it is Devanagari even though "reply" is Roman, and for "en" it is the English reply. "topic" = the main thing the user talked about this turn, as a 1-3 word lowercase English noun phrase (like "cricket" or "morning walk"), null if nothing specific.
If the user message is "[START]", greet them for this ${part} by name and mention one remembered thing.`;
}

export async function turn(userText: string, opts: { start?: boolean; replace?: boolean; silent?: boolean } = {}): Promise<string | null> {
  const { start = false, replace = false, silent = false } = opts;
  const st = getStore(); const S = st.S;
  setPhase("thinking");
  /* `replace` is the person's correction of a misheard sentence: the wrong reading
     is swapped out of the transcript instead of a second user turn being added, so
     Toto is not left holding two versions of the same thing. */
  let memory: MemoryTurn | undefined;
  let base = S.chat.slice(-12);
  if (replace && base.length && base[base.length - 1].role === "user") base = base.slice(0, -1);
  const hist = base.map((m) => ({ role: m.role, content: m.text }));
  const msgs = start ? [{ role: "user", content: "[START]" }] : [...hist, { role: "user", content: userText }];
  if (!start) {
    if (replace) {
      /* Swap the misheard sentence for the chosen one. The scripted talk flow never
         sends the person's words to the model, so there may be no user turn to swap:
         then the chosen sentence has to be added, or the transcript keeps only the
         reply and loses what the person actually said. */
      let swapped = false;
      for (let k = S.chat.length - 1; k >= 0; k--) if (S.chat[k].role === "user") { S.chat[k] = { role: "user", text: userText }; swapped = true; break; }
      if (!swapped) S.chat.push({ role: "user", text: userText });
    } else { S.chat.push({ role: "user", text: userText }); S.today.turns++; }
    st.ui.me = userText;
    memory = enqueueMemory(userText);
  }
  let j: { reply?: string; speak?: string; lang?: string; mood?: string; topic?: string | null };
  try { j = await post("chat", { system: systemPrompt(), messages: msgs }); }
  catch (e) {
    if (start) {
      const hh = new Date().getHours(), prt = hh < 12 ? "morning" : hh < 17 ? "afternoon" : "evening";
      setSay(L(
        (prt === "morning" ? "सुप्रभात" : "नमस्ते") + " " + S.name + "! आपको देखकर अच्छा लगा।",
        "Good " + prt + ", " + S.name + "! It's good to see you.",
        "Good " + prt + ", " + S.name + "! Aapko dekh ke acha laga."));
      setPhase("idle"); return null;
    }
    if (silent) { setPhase("idle"); return null; }
    setSay(e instanceof CapError ? e.message
      : e instanceof NoKeyError
      ? L("आवाज़ और बातचीत अभी बंद है। बाकी सब कुछ चलता रहेगा।", "Voice and chat are resting. The games still work.", "Voice aur chat abhi band hai. Games chalte rahenge.")
      : L("नेटवर्क थोड़ा धीमा है। एक बार फिर से बोलिए?", "The network is slow. Could you say that once more?", "Network thoda slow hai. Ek baar phir se boliye?"));
    setPhase("idle"); return null;
  }
  let reply = (j.reply || "").trim();
  let speakT = (j.speak || "").trim();
  // Empty or degraded upstream output is an outage, not a rejected good reply.
  if (!reply || (j as { degraded?: boolean }).degraded) {
    lastVoice = null;
    setPhase("idle");
    return null;
  }
  if (S.lang === "hinglish" && hasDeva(reply)) {
    if (speakT && !hasDeva(speakT)) { const t = reply; reply = speakT; speakT = t; }
    else reply = "";
  }
  if (S.lang === "en" && hasDeva(reply)) reply = "";
  // Do not delay the reply while an extraction is pending. If the write lands
  // later, its existing save toast confirms it, without promising ahead of time.
  if (!memory?.committed || memory.canceled) {
    const safeReply = withoutMemoryPromise(reply), safeVoice = withoutMemoryPromise(speakT);
    if (safeReply !== reply || safeVoice !== speakT) {
      // Reuse the filtered display if the independent voice and display diverge.
      // Otherwise the two channels could make different claims.
      if (safeReply !== reply && safeVoice === speakT) speakT = "";
      else speakT = safeVoice;
      reply = safeReply;
      console.log("[toto] uncommitted memory promise filtered");
    }
  }
  const grounded = S.mem.slice(-24).map((m) => m.fact).join(" . ") + " . " + (userText || "");
  const ui = st.ui as unknown as { asked?: string[] };
  const todayName = new Date().toLocaleDateString("en-US", { weekday: "long" }).toLowerCase();
  const f = filterReply(reply, grounded, ui.asked || (ui.asked = []), todayName);
  if (!f.text) {
    lastVoice = null;
    if (!silent) setSay("");
    setPhase("idle");
    return ""; // A valid but rejected answer must not enter the outage ladder.
  }
  const voiceParts = replySentences(speakT);
  const keptWhole = f.indices.length === f.count;
  if (!keptWhole) {
    // Never speak text dropped in the display. Without reliable alignment,
    // speaking the selected display text is safer than reviving a dropped topic.
    speakT = "";
  } else if (!voiceParts.length) speakT = "";
  reply = f.text;
  lastVoice = voiceOf((speakT || reply).trim() || reply);
  S.chat.push({ role: "assistant", text: reply });
  save(); checkDone();
  if (j.topic) S.lastTopic = String(j.topic).toLowerCase().slice(0, 30);
  if (silent) { setPhase("idle"); return reply; }
  setSay(reply);
  if (j.mood === "happy") { setPhase("happy"); await sleep(900); }
  const v = lastVoice || voiceOf(reply);
  /* Streamed, so the first sentence is heard while the rest is still being made. */
  await speakStream(v.text, v.lang, setPhase);
  return reply;
}

/* The voice has to match the script it is given: Roman text read by a Hindi voice
   is gibberish, so a missing Devanagari line falls back to the reply in English. */
function voiceOf(text: string): { text: string; lang: "hi" | "en" } {
  return { text, lang: hasDeva(text) ? "hi" : "en" };
}
let lastVoice: { text: string; lang: "hi" | "en" } | null = null;

let turnSeq = 0;
/* Serialize memory writes so a correction sees the preceding fact even if
   the speaker starts the next turn before the extraction comes back. */
let memoryQueue = Promise.resolve();
type MemoryTurn = { canceled: boolean; committed: boolean; change?: MemoryChange };
let latestMemory: MemoryTurn | undefined;
function enqueueMemory(said: string) {
  const state: MemoryTurn = { canceled: false, committed: false };
  latestMemory = state;
  memoryQueue = memoryQueue.then(async () => {
    if (state.canceled) return;
    const st = getStore();
    const change = await remember(said, () => st.S.mem);
    if (state.canceled || !change) return;
    const i = change.before ? st.S.mem.indexOf(change.before) : -1;
    if (change.before && i === -1) return;
    if (!change.before && st.S.mem.some((m) => m.fact === change.after.fact)) return;
    st.S.mem = i < 0 ? [...st.S.mem, change.after] : st.S.mem.map((m, j) => j === i ? change.after : m);
    state.change = change;
    state.committed = persist();
    console.log("[mem2] " + (change.before ? "applied replace" : "applied add"));
    toast(change.before
      ? L("तोतो ने याद ठीक की", "Toto updated a memory", "Toto ne yaad update ki")
      : L("तोतो इसे याद रखेगी", "Toto saved a memory", "Toto ne yaad save ki"));
  }).catch(() => { /* A failed extraction must not interrupt the chat. */ });
  return state;
}
const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

/* Two engines, one clip. When they genuinely disagree the person picks, which is
   the whole research demo; when they agree, or the second engine is unavailable,
   there is nothing to ask and no card. It is only ever a second opinion on a
   sentence Toto has already answered. */
/* The old post-hoc check is gone on purpose. It asked for a second reading
   after the reply had already been composed, which is exactly the wrong order
   when the disputed word is a name: the reply has already treated the guess as
   fact. The check now happens inside talk(), before anything is composed. */

export async function talk() {
  const st = getStore();
  if (busy) return;
  if (st.ui.phase === "listening" && st.ui.stopCtl) { st.ui.stopCtl.stop(); return; }
  if (st.ui.phase === "speaking" && player) { stopSpeaking(); setPhase("idle"); return; }
  else if (st.ui.phase !== "idle") return;
  unlockAudio(); busy = true;
  /* Speaking over the card is an answer of a sort: the disagreement is recorded
     as left open rather than silently dropped. */
  if (st.ui.confirm) {
    st.S.picks = [...(st.S.picks || []), { first: st.ui.confirm.text, chosen: "", alts: st.ui.confirm.alts, ts: Date.now() }];
    save();
  }
  st.ui.confirm = null; buzz();
  try {
    setPhase("listening");
    /* Streaming is the default path. The old record-and-upload path is kept as
       the explicit fallback, one line away on the day with no deploy needed. */
    /* Streaming stays behind its flag: the upload transport is fine, only one
       endpoint was broken, so the default path is upload -> listen2. Set
       toto.stt to "1" to stream instead. */
    earlyPair = null;
    const useStt = (() => { try { return localStorage.getItem("toto.stt") === "1"; } catch { return false; } })();
    let stt: Awaited<ReturnType<typeof startSTT>> | null = null;
    if (useStt) {
      try {
        stt = await startSTT(langOf() === "en" ? "en-IN" : "hi-IN", (partial) => { st.ui.me = partial; emit(); });
      } catch { stt = null; }
    }
    let listeningSaid = false;
    const rec = await record({
      onStop: (c) => { st.ui.stopCtl = c; },
      onLevel: (r, _thr, _voiced, el) => {
        const m = document.getElementById("mic");
        if (m) m.style.setProperty("--l", (1 + clamp(r * 9, 0, 0.35)).toFixed(2));
        document.documentElement.style.setProperty("--l", clamp(r * 9, 0, 1).toFixed(3));
        /* A room with a television in it can keep the mic busy without ever
           giving a turn, and the screen then sits on the previous line for half a
           minute, which reads as frozen. After eight seconds of listening with
           nothing yet, say so once. It is a state, not a claim. */
        if (el > 8000 && !listeningSaid) {
          listeningSaid = true;
          setSay(L("सुन रही हूँ…", "I am listening…", "Sun rahi hoon…"));
        }
      },
      earlyMs: SPEC ? 700 : 0,
      onEarly: (b, ms) => {
        if (!SPEC || earlyPair) return;
        const er = { blob: b, durMs: ms } as unknown as Parameters<typeof listen>[0];
        earlyPair = { ms, p: withTimeout(Promise.allSettled([listen(er), listen2(er, "", langOf())]), 12000) };
        console.log("[spec] early pair fired at " + ms + "ms bytes=" + b.size);
      },
    });
    st.ui.stopCtl = null; setPhase("thinking");
    console.log("[turn] rec why=" + rec.why + " dur=" + rec.durMs + " spoke=" + rec.spoke);
    /* Say something the instant the mic closes, so the wait for the transcript
       never reads as dead air. The reply replaces this line when it arrives. */
    setSay(L("सुन लिया, एक पल…", "Heard you, one moment…", "Sun liya, ek pal…"));
    if (!rec.spoke || rec.durMs < 700) { setSay(L("मैं सुन नहीं पाई। फिर से बोलिए, आराम से।", "I could not hear that. Once more, slowly?", "Main sun nahi payi. Ek baar phir, aaram se?")); setPhase("idle"); busy = false; return; }
    // The talk flow never depends on the transcript: if speech to text is slow
    // or unavailable, Toto still moves to the next line of the session.
    let heard = "";
    let other = "";
    let noSpeech = false;
    try {
      /* The mic has closed, so the turn ends here: send the end event instead of
         waiting out the server's silence window, and take the final transcript.
         Anything short of a clean transcript falls back to the upload path. */
      console.log("[turn] stt " + (stt ? "open" : "none") + " at " + Math.round(performance.now()));
      if (stt) {
        const tStt = performance.now();
        stt.stop(); heard = await stt.done;
        console.log("[turn] stt done in " + Math.round(performance.now() - tStt) + "ms text=" + heard.length);
      }
      console.log("[turn] ladder at " + Math.round(performance.now()));
      /* Transcription ladder, in order. listen2 is the healthy path: it returns
         its own reading and is the only endpoint that reports a second engine.
         listen is the old single-engine handler, which is failing on the live
         backend whenever Sarvam errors. Streaming sits above this block behind
         toto.stt. Nothing sits below it, so a dead turn ends on the
         could-not-hear line rather than on silence. */
      /* Both handlers on the same recording, in parallel so a turn does not pay
         double latency. listen2 is the transcription we use; listen is the
         second opinion. Two calls to one handler can only agree with itself, so
         the comparison has to be across handlers. */
      if (!heard) {
        /* Both handlers get twelve seconds, together, and then the turn gives up.
           A hung engine must never leave the screen thinking until the backend's
           own 60 s: on a stage that reads as a broken product. */
        /* If the microphone closed on the silence window rather than on the person
           speaking again, the speculative pair already holds this turn's reading
           and the wait is only what is left of it. */
        const ep = earlyPair as { ms: number; p: Promise<PromiseSettledResult<unknown>[] | null> } | null;
        /* Used only when the person did not speak again after the speculative stop.
           That is the whole safety condition: a turn that resumed is decided by its
           full audio, so a mid-sentence pause can never be answered as a half
           sentence. */
        /* Two conditions, because "did not resume" alone is not a guard for the
           person this app is for: halting speech with long pauses is the normal
           case, and a second phrase can land quietly enough to stay under the
           voiced threshold. So the early reading is used only when the tail after
           the speculative stop is silent by energy as well as by frame count. The
           wall-clock gap cannot be the test: the trailing-silence window alone is
           2800 ms, so every ordinary turn shows a gap near 2100 ms after the early
           stop. Measured instead from the early stop to the last voiced frame, the
           allowed remainder is zero. */
        const tailPeak = rec.tailPeak || 0;
        const quietTail = (rec.tailVoicedMs || 0) === 0 && tailPeak < rec.thr * 1.25;
        const useEarly = ep && !rec.resumedAfterEarly && quietTail ? ep : null;
        if (useEarly) console.log("[spec] using early pair gap=" + (rec.durMs - useEarly.ms) + " tailPeak=" + tailPeak.toFixed(4) + " thr=" + rec.thr.toFixed(4));
        else if (ep) console.log("[spec] discarded early pair resumed=" + rec.resumedAfterEarly + " tailVoiced=" + (rec.tailVoicedMs || 0) + " tailPeak=" + tailPeak.toFixed(4) + " thr=" + rec.thr.toFixed(4));
        const pair = useEarly ? await useEarly.p
          : await withTimeout(Promise.allSettled([listen(rec), listen2(rec, "", langOf())]), 12000);
        if (!pair) {
          setSay(L("नेटवर्क थोड़ा धीमा है। एक बार फिर से बोलिए?", "The network is slow. Could you say that once more?", "Network thoda slow hai. Ek baar phir se boliye?"));
          setPhase("idle"); busy = false; return;
        }
        const [a, b] = pair;
        const bTxt = b.status === "fulfilled" ? ((b.value as { gemini?: string; text?: string })?.gemini || (b.value as { text?: string })?.text || "") : "";
        const aTxt = a.status === "fulfilled" ? ((a.value as { text?: string })?.text || "") : "";
        /* Which reading the turn uses when the two do not disagree on a real
           word. Indic script is the strength of the first handler and the
           weakness of the second, and twenty pairs on one clean Hindi clip showed
           it: the first returned रविवार every time, the second returned रविवान,
           अविवान and विवान, and the turn was preferring the second. A spelling
           variant is the same word, so the reading from the first handler wins and
           the memory is written from it. A genuine difference still cards below,
           and a single reading is used whichever handler produced it, because the
           second one is the quiet-speech rescue. */
        const bothRead = Boolean(aTxt && bTxt);
        const indic = /[\u0900-\u097F]/.test(aTxt || bTxt);
        const differ = bothRead && contentDiff(aTxt, bTxt);
        /* Which engine has the authority depends on the script, because the two
           are not equally good at both. In Indic script the first handler is
           authoritative: measured correct at every level down to 0 dB while the
           second wrote पॉइंट मेंट for अपॉइंटमेंट, सोँगा for सोऊँगा and सुप्रबाद for
           सुप्रभात. Those are not ambiguity, they are one engine being worse at
           the language, and asking the person to adjudicate our engine choice
           punishes them for it, so in Indic script its disagreement raises no card
           and the turn reads the first handler's text. In Latin script the second
           handler is the stronger one, so a disagreement there is worth asking
           about and still cards. A single reading is used whichever handler
           produced it, which keeps the second handler as the quiet-speech rescue. */
        if (indic) { heard = aTxt || bTxt; other = ""; }
        else { heard = bothRead ? bTxt : aTxt || bTxt; other = differ ? aTxt : ""; }
        noSpeech = a.status === "fulfilled" ? Boolean((a.value as { no_speech?: boolean })?.no_speech) : false;
      }
      const words = normT(heard).split(" ").filter(Boolean).length;
      const m = measures(rec, words); saveSession(m, { src: "talk" });
      st.ui.lastMeasure = m;
    } catch { /* ignore */ }
    /* A clip the engines could not read is not speech. Empty, a bracketed marker
       like "[static]", or the server's own no-speech flag all mean the room was
       talking, not the person, so nothing is sent to the model. */
    const read = hasContentWord(heard);
    if (noSpeech || !read) {
      setSay(L("मैं सुन नहीं पाई। फिर से बोलिए, आराम से।", "I could not hear that. Once more, slowly?", "Main sun nahi payi. Ek baar phir, aaram se."));
      setPhase("idle"); busy = false; return;
    }
    /* Ask before composing, not after. Two handlers reading the same recording
       differently is the one honest signal we have that a name or a day may be
       wrong, and a reply built on the wrong reading is worse than a question. If
       the second handler is missing or empty there is no comparison to make, and
       no card is manufactured out of a single engine. */
    if (heard && other && contentDiff(heard, other)) {
      /* The card is the only thing claiming a reading while the question is
         open. A "you said" bubble above it would assert one of the two answers
         the person is being asked to choose between. */
      st.ui.me = null;
      st.ui.confirm = {
        text: heard, alts: [heard, other], agree: false,
        engines: { sarvam: other, gemini: heard },
        diff: { subs: [], dropped: [], added: [] },
      };
      setSay(""); setPhase("idle"); busy = false; emit();
      return;
    }
    busy = false; setPhase("idle");
    /* The flow moves on now so the next beat is ready either way, but its line is
       neither shown nor spoken while the model is in flight. The person sees the
       thinking dots and a short "Hmm", so two different replies can never land in
       one turn. The scripted line is spoken only when the model fails, times out
       or is rejected by the grounding filter. */
    const mine = ++turnSeq;
    const advance = flowAnswer(heard, false);
    setSay(L("हम्म…", "Hmm…", "Hmm…"));
    setPhase("thinking");
    const said = heard ? await withTimeout(turn(heard, { silent: true }), 8000) : null;
    await advance;
    if (mine !== turnSeq) return;
    if (said === "") { setSay(""); setPhase("idle"); }
    else if (said) {
      const v = lastVoice || voiceOf(said);
      setSay(said);
      await speakStream(v.text, v.lang, setPhase);
    } else {
      /* The model did not answer: it failed, or it ran past the eight second cap,
         or the grounding filter rejected it. A scripted line covers that, but only
         when the flow has one ready, and between beats it does not. Then the ack
         above was left on screen for good, so a person saw "Hmm…" and nothing
         else: one turn in five on the live build, which on a stage reads as the
         product stopping dead. The slow-network line is the honest thing to say
         and it is the same line the turn uses when the network itself is slow. */
      const line = flowLineText() || L("नेटवर्क थोड़ा धीमा है। एक बार फिर से बोलिए?", "The network is slow. Could you say that once more?", "Network thoda slow hai. Ek baar phir se boliye?");
      setSay(line);
      await speak(line, langOf() === "en" ? "en" : "hi", setPhase);
    }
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
  noteUserAction();
  react("hop");
  const st = getStore();
  stopSpeaking(); setPhase("idle");
  const isExercise = ["aaah", "read", "fluency", "loud", "breath", "melody"].includes(t);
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
export function langCycle() {
  const st = getStore();
  st.S.lang = ({ hi: "hinglish", hinglish: "en", en: "hi" } as const)[st.S.lang] || "hinglish";
  persist(); flowRefresh();
  toast(({ hi: "हिन्दी", hinglish: "Hinglish", en: "English" } as const)[st.S.lang]);
}

/* One tap used to cycle the language, so a stray tap mid-demo changed every word on
   the screen. The dot opens the same three-row choice onboarding uses, and nothing
   changes until a row is picked. */
export function openLangSheet() { const st = getStore(); st.ui.sheet = { kind: "lang" }; emit(); }
export function openStreakSheet() { const st = getStore(); react("chirp"); buzz(8); st.ui.sheet = { kind: "streak" }; emit(); }
export function closeSheet(nav?: boolean) {
  const st = getStore(); st.ui.sheet = null; emit();
  if (nav) go("today");
}
export function pickConfirm(i: number) {
  const st = getStore();
  const c = st.ui.confirm;
  if (!c) return;
  const chosen = c.alts[i];
  if (!chosen) return;
  st.ui.confirm = null;
  /* After a tap the bubble shows the tapped reading, which is the only reading
     on screen from that moment on. */
  st.ui.me = chosen;
  /* A fact pulled from a sentence the person says was misheard must not stay in
     the memory book, so everything this turn remembered is dropped and the turn
     runs again from the reading the person picked. */
  if (latestMemory) {
    latestMemory.canceled = true;
    const change = latestMemory.change;
    if (change) st.S.mem = st.S.mem.flatMap((m) => m === change.after ? (change.before ? [change.before] : []) : [m]);
  }
  st.S.picks = [...(st.S.picks || []), { first: c.text, chosen, alts: c.alts, ts: Date.now() }];
  save(); emit();
  toast(L("ठीक है, वही मान लिया।", "Got it, that is what you said.", "Theek hai, wahi maan liya."));
  void turn(chosen, { replace: true });
}
export function sayAgain() { const st = getStore(); st.ui.confirm = null; emit(); talk(); }
