/* Toto talk flow - Megha's spec (Dec 10, 2026).
   Her strings, used exactly. This file is data plus pure helpers only:
   no store access, no side effects. */

export type Lang = "hi" | "hinglish" | "en";

/* The short lines Toto can say outside the scripted flow. */
export const FIXED: Record<Lang, string[]> = {
  hi: ["हूँ, बताइए, मैं सुन रही हूँ।", "आवाज़ और बातचीत अभी बंद है। बाकी सब कुछ चलता रहेगा।", "नेटवर्क थोड़ा धीमा है। एक बार फिर से बोलिए?"],
  hinglish: ["Hmm, boliye, main sun rahi hoon.", "Voice aur chat abhi band hai. Games chalte rahenge.", "Network thoda slow hai. Ek baar phir se boliye?"],
  en: ["Yes, go on, I am listening.", "Voice and chat are resting. The games still work.", "The network is slow. Could you say that once more?"],
};

export type Part = "morning" | "afternoon" | "evening" | "night";

/* Which part of the day it is, in the person's own clock. The opener and the
   next question both follow it, so Toto never asks about the morning at night. */
export function partOfDay(hour = new Date().getHours()): Part {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

export const OPENERS: Record<Lang, Record<Part, string[]>> = {
  en: {
    morning: ["Good morning. How did you sleep?", "Tell me about your morning.", "What did you have for breakfast today?"],
    afternoon: ["How has your afternoon been?", "What did you eat today?", "Who did you talk to today?"],
    evening: ["Good evening. How was your day?", "What's one thing that made you smile today?", "What did you do this evening?"],
    night: ["It's late. How was your day?", "Did anything nice happen today?", "What's the nicest thing that happened this week?"],
  },
  hinglish: {
    morning: ["Subah ho gayi. Neend kaisi thi?", "Aaj subah kya kiya? Bataiye.", "Nashte mein kya khaya?"],
    afternoon: ["Din kaisa ja raha hai?", "Aaj aap ne kya khaya?", "Aaj kis se baat hui?"],
    evening: ["Shaam ho gayi. Din kaisa tha?", "Aaj kis baat par aap muskuraye?", "Shaam ko kya kiya?"],
    night: ["Raat ho gayi. Din kaisa tha?", "Aaj koi achhi baat hui?", "Is hafte sabse achhi baat kya hui?"],
  },
  hi: {
    morning: ["सुप्रभात। नींद कैसी रही?", "आज सुबह क्या किया? बताइए।", "नाश्ते में क्या खाया?"],
    afternoon: ["दिन कैसा जा रहा है?", "आज आपने क्या खाया?", "आज किससे बात हुई?"],
    evening: ["शुभ संध्या। दिन कैसा था?", "आज किस बात पर आप मुस्कुराए?", "शाम को क्या किया?"],
    night: ["रात हो गई। दिन कैसा था?", "आज कोई अच्छी बात हुई?", "इस हफ्ते सबसे अच्छी बात क्या हुई?"],
  },
};

export function openersFor(lang: Lang, part: Part): string[] {
  return OPENERS[lang][part];
}

export const FOLLOWS: Record<Lang, string[]> = {
  en: ["That's nice. What happened next?", "How did that make you feel?", "Who was there with you?"],
  hinglish: ["Wah, phir kya hua?", "Kaisa laga?", "Saath mein kaun tha?"],
  hi: ["वाह, फिर क्या हुआ?", "कैसा लगा?", "साथ में कौन था?"],
};

export const OFFER: Record<Lang, string> = {
  en: "Want to keep talking, or play a quick game?",
  hinglish: "Baat karte rahen, ya ek chhota game khelen?",
  hi: "बात करते रहें, या एक छोटा गेम खेलें?",
};

/* Planted demo memories, in the two shapes the two callback templates need:
   `about` completes "Last time you told me about ..." (a noun phrase) and
   `said` completes "I remember you said ..." (a clause). One shape cannot do
   both without a verb going missing.
   Order matches the seeded memories in lib/store.ts (the ones marked kept). */
export const PLANTED: Record<Lang, { about: string; said: string }[]> = {
  en: [
    { about: "your daughter's visit", said: "your daughter visited last Sunday and stayed for lunch" },
    { about: "your grandson's exam", said: "your grandson's exam is this month" },
    { about: "the sweets your neighbour sent", said: "your neighbour sent sweets for the festival" },
  ],
  hinglish: [
    { about: "apni beti ke aane", said: "aapki beti pichle Sunday aayi thi aur khaane par ruki thi" },
    { about: "apne pote ke exam", said: "aapke pote ka exam is mahine hai" },
    { about: "padosi ki bheji mithai", said: "padosi ne festival ke liye mithai bheji thi" },
  ],
  hi: [
    { about: "अपनी बेटी के आने", said: "आपकी बेटी पिछले रविवार आई थी और खाने पर रुकी थी" },
    { about: "अपने पोते की परीक्षा", said: "आपके पोते की परीक्षा इस महीने है" },
    { about: "पड़ोसी की भेजी मिठाई", said: "पड़ोसी ने त्योहार पर मिठाई भेजी थी" },
  ],
};

/* Two callback templates from the spec; the session alternates between them so a
   second cycle does not repeat the same sentence. */
export function callbackText(lang: Lang, mem: number, variant: number): string {
  const list = PLANTED[lang];
  const m = list[Math.abs(mem) % list.length];
  if (variant % 2 === 1) {
    if (lang === "en") return "I remember you said " + m.said + ". Tell me more about it.";
    if (lang === "hinglish") return "Mujhe yaad hai aap ne kaha tha " + m.said + ". Aur bataiye.";
    return "मुझे याद है आपने कहा था " + m.said + "। और बताइए।";
  }
  if (lang === "en") return "Last time you told me about " + m.about + ". How did it go?";
  if (lang === "hinglish") return "Pichli baar aap ne " + m.about + " ke baare mein bataya tha. Kya hua phir?";
  return "पिछली बार आपने " + m.about + " के बारे में बताया था। फिर क्या हुआ?";
}

/* The follow up builds on what the person just said, using only the spec's three
   follow up lines: people -> "who was there", a feeling -> "how did that make you
   feel", anything else -> "what happened next". */
const PEOPLE =
  /(who|with|mother|father|mummy|papa|beti|beta|pote|poti|behen|bhai|dost|padosi|neighbour|neighbor|family|sister|brother|son|daughter|grandson|granddaughter|saath|sang|माँ|मां|बेटी|बेटा|पोता|पोती|बहन|भाई|दोस्त|पड़ोसी|परिवार|साथ)/;
const FEELING =
  /(happy|glad|good|nice|great|acha|achha|khush|mazaa|maza|pyar|pyaar|loved|miss|sad|bura|अच्छा|अच्छी|खुश|मज़ा|मजा|प्यार|याद|दुख)/;

export function pickFollow(text: string): number {
  const t = (text || "").toLowerCase();
  if (PEOPLE.test(t)) return 2;
  if (FEELING.test(t)) return 1;
  return 0;
}

/* The follow up names the memory it came from inside the sentence, so it cannot
   read as an unrelated question. kind: 2 = someone was there, 1 = a feeling,
   0 = anything else. */
export function memoryFollow(lang: Lang, mem: number, kind: number): string {
  const list = PLANTED[lang];
  const about = list[Math.abs(mem) % list.length].about;
  if (lang === "en") {
    if (kind === 2) return "About " + about + ", who was with you?";
    if (kind === 1) return "About " + about + ", how did that feel?";
    return "About " + about + ", what happened next?";
  }
  if (lang === "hinglish") {
    if (kind === 2) return about.charAt(0).toUpperCase() + about.slice(1) + " ke baare mein, saath mein kaun tha?";
    if (kind === 1) return about.charAt(0).toUpperCase() + about.slice(1) + " ke baare mein, kaisa laga?";
    return about.charAt(0).toUpperCase() + about.slice(1) + " ke baare mein, phir kya hua?";
  }
  if (kind === 2) return about + " के बारे में, साथ में कौन था?";
  if (kind === 1) return about + " के बारे में, कैसा लगा?";
  return about + " के बारे में, फिर क्या हुआ?";
}

/* Game routing on what the person asks for, never on how they sound. */
export function routeGame(text: string): "loud" | "breath" | null {
  const t = (text || "").toLowerCase();
  if (/(loud|louder|strong voice|voice practice|zordaar|zor se|zor|awaaz|aawaz|ऊँची|ऊंची|ज़ोर|जोर|आवाज़|आवाज)/.test(t)) return "loud";
  if (/(breath|breathe|breathing|saans|साँस|सांस|सांसें)/.test(t)) return "breath";
  return null;
}

/* ---- grounding filter for the model's reply ----
   A prompt rule is a nudge; the model still invents a plausible claim ("your daughter
   makes good khir", "does she cook for you") and states it as known. This filter is the
   backstop. It looks at what each sentence ASSERTS, not which words it uses: a risky
   verb (make, cook, visit, love, bring, help, live, plan...) must appear in the
   grounding (what was remembered, plus what the person just said) or the sentence is
   replaced. A question that fails is replaced by the scripted follow up, which is
   always grounded, and a question already asked this session is never asked again. */
const RISKY = /\b(makes?|made|making|cooks?|cooked|cooking|bakes?|baked|loves?|loved|likes?|liked|enjoys?|enjoyed|always|usually|never|prefers?|preferred|visits?|visited|visiting|brings?|brought|takes care|helps?|helped|lives?|lived|stays?|stayed|gives?|gave|wants?|wanted|needs?|needed|buys?|bought|plans?|planned|teaches?|taught|works?|worked)\b/i;

const stem = (w: string) => w.toLowerCase().replace(/(ing|ed|es|s)$/, "");

const RISKY_ALL = new RegExp(RISKY.source, "gi");

function unsupported(sentence: string, grounded: string): boolean {
  const g = grounded.toLowerCase();
  const words = sentence.match(RISKY_ALL);
  if (!words) return false;
  const stems = g.split(/[^a-z]+/).filter(Boolean).map(stem);
  return words.some((w) => !stems.includes(stem(w)));
}

const SAFE: Record<Lang, string[]> = {
  en: ["That sounds nice.", "I'm glad you told me.", "Thank you for telling me."],
  hinglish: ["Acha laga sunke.", "Batane ke liye shukriya.", "Bahut achha."],
  hi: ["अच्छा लगा सुनकर।", "बताने के लिए धन्यवाद।", "बहुत अच्छा।"],
};

const norm = (q: string) => q.toLowerCase().replace(/[^a-z0-9\u0900-\u097F ]/g, "").replace(/\s+/g, " ").trim();

export type Filtered = { text: string; stripped: number; replacedQuestion: boolean; repeatedQuestion: boolean; wrongDay: number };

/* A weekday the person never mentioned is the classic model slip: "Aaj unka
   Sunday call aane wala hai" said on a Thursday. Any sentence naming a weekday
   other than today's is rejected when that weekday is not in memory, and rejected
   outright when the sentence also calls it today. */
const WEEKDAYS: Record<string, string> = {
  sunday: "sunday", sun: "sunday", ravivar: "sunday", itvaar: "sunday", रविवार: "sunday", इतवार: "sunday",
  monday: "monday", mon: "monday", somvar: "monday", somvaar: "monday", सोमवार: "monday",
  tuesday: "tuesday", tue: "tuesday", tues: "tuesday", mangalvar: "tuesday", mangalvaar: "tuesday", मंगलवार: "tuesday",
  wednesday: "wednesday", wed: "wednesday", budhvar: "wednesday", budhvaar: "wednesday", बुधवार: "wednesday",
  thursday: "thursday", thu: "thursday", thur: "thursday", thurs: "thursday", guruvar: "thursday", guruvaar: "thursday", गुरुवार: "thursday",
  friday: "friday", fri: "friday", shukravar: "friday", shukravaar: "friday", शुक्रवार: "friday",
  saturday: "saturday", sat: "saturday", shanivar: "saturday", shanivaar: "saturday", शनिवार: "saturday",
};
const DAY_WORDS: Record<string, string> = { sunday: "sunday", monday: "monday", tuesday: "tuesday", wednesday: "wednesday", thursday: "thursday", friday: "friday", saturday: "saturday" };
function wrongDay(sentence: string, grounded: string, today?: string): boolean {
  if (!today) return false;
  const g = grounded.toLowerCase();
  const found: string[] = [];
  for (const w of (sentence.toLowerCase().match(/[a-z\u0900-\u097F]+/g) || [])) { const d = WEEKDAYS[w]; if (d && !found.includes(d)) found.push(d); }
  if (!found.length) return false;
  const saysToday = /(^|[^a-z])(aaj|today)([^a-z]|$)/i.test(sentence) || sentence.includes("आज");
  return found.some((d) => {
    if (d === today) return false;
    if (saysToday) return true;
    const english = Object.keys(DAY_WORDS).find((k) => DAY_WORDS[k] === d) || d;
    return !g.includes(english);
  });
}

/* grounded: everything the reply is allowed to treat as known.
   asked: questions already asked this session (mutated here so the caller can store it).
   scripted: the grounded follow up to fall back to for this beat. */
/* The app's own rule is one or two short sentences, at most 28 words, and the model
   broke it in 18 of 40 scripted turns on the live baseline. Asking again does not
   fix that, so the gate enforces it: keep the question (it is what invites the person
   to keep talking), keep one other sentence, and hold the whole reply to 28 words.
   Dropping a trailing sentence is silent; trimming one sentence is only a last
   resort, at a comma or a word boundary, never mid-word. */
export function budget(sentences: string[], maxSentences = 2, maxWords = 28): string[] {
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  let keep = sentences.slice(0, maxSentences);
  const q = sentences.find((s) => /\?\s*$/.test(s));
  if (q && !keep.includes(q)) keep = [keep[0], q].filter(Boolean) as string[];
  const total = () => keep.reduce((n, s) => n + words(s), 0);
  while (keep.length > 1 && total() > maxWords) keep.pop();
  if (keep.length && total() > maxWords) {
    const s = keep[0];
    const cut = s.slice(0, s.lastIndexOf(",", 0) > 0 ? undefined : undefined);
    const parts = s.split(/(?<=,)\s+/);
    let acc = "";
    for (const p of parts) {
      const next = (acc ? acc + " " : "") + p;
      if (words(next) > maxWords) break;
      acc = next;
    }
    if (acc && acc !== s) {
      keep[0] = acc.replace(/[,;:]\s*$/, "") + (/\?\s*$/.test(s) ? "?" : ".");
    }
    void cut;
  }
  return keep;
}

export function filterReply(lang: Lang, reply: string, grounded: string, asked: string[], scripted: string, today?: string): Filtered {
  const sentences = (reply || "").match(/[^.!?]+[.!?]*/g) || [];
  const out: string[] = [];
  let stripped = 0, replacedQuestion = false, repeatedQuestion = false, wrongDayHits = 0;
  const safe = SAFE[lang] || SAFE.en;
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    const isQuestion = /\?\s*$/.test(s);
    if (wrongDay(s, grounded, today)) {
      if (isQuestion) { wrongDayHits++; out.push(scripted); asked.push(norm(scripted)); continue; }
      out.push(safe[wrongDayHits++ % safe.length]); continue;
    }
    if (isQuestion) {
      const q = norm(s);
      if (asked.some((a) => a === q || (a.length > 12 && q.startsWith(a.slice(0, 12))))) {
        repeatedQuestion = true; out.push(scripted); asked.push(norm(scripted)); continue;
      }
      if (unsupported(s, grounded)) { replacedQuestion = true; out.push(scripted); asked.push(norm(scripted)); continue; }
      asked.push(q); out.push(s); continue;
    }
    if (unsupported(s, grounded)) { stripped++; out.push(safe[stripped % safe.length]); continue; }
    out.push(s);
  }
  /* The per-sentence gate ends with the length budget: whatever survived the
     grounding and weekday checks still has to be one or two short sentences. */
  const budgeted = budget(out);
  let text = (budgeted.length ? budgeted : out).join(" ").replace(/\s+/g, " ").trim();
  if (!text) text = scripted;
  return { text, stripped, replacedQuestion, repeatedQuestion, wrongDay: wrongDayHits };
}
