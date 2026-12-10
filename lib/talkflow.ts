/* Toto talk flow - Megha's spec (Dec 10, 2026).
   Her strings, used exactly. This file is data plus pure helpers only:
   no store access, no side effects. */

export type Lang = "hi" | "hinglish" | "en";

export const OPENERS: Record<Lang, string[]> = {
  en: [
    "Tell me about your morning.",
    "What did you eat today?",
    "What's one thing that made you smile today?",
    "Who did you talk to today?",
    "What's the nicest thing that happened this week?",
    "If you could go anywhere this weekend, where would you go?",
    "Tell me a festival memory you love.",
    "Tell me about a place you love.",
  ],
  hinglish: [
    "Aaj subah kya kiya? Bataiye.",
    "Aaj aap ne kya khaya?",
    "Aaj kis baat par aap muskuraye?",
    "Aaj kis se baat hui?",
    "Is hafte sabse achhi baat kya hui?",
    "Weekend par kahin ja saken to kahan jaana chahenge?",
    "Koi favourite festival ki yaad bataiye.",
    "Koi favourite jagah bataiye.",
  ],
  hi: [
    "आज सुबह क्या किया? बताइए।",
    "आज आपने क्या खाया?",
    "आज किस बात पर आप मुस्कुराए?",
    "आज किससे बात हुई?",
    "इस हफ्ते सबसे अच्छी बात क्या हुई?",
    "वीकेंड पर कहीं जा सकें तो कहाँ जाना चाहेंगे?",
    "कोई पसंदीदा त्योहार की याद बताइए।",
    "कोई पसंदीदा जगह बताइए।",
  ],
};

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

/* Game routing on what the person asks for, never on how they sound. */
export function routeGame(text: string): "loud" | "breath" | null {
  const t = (text || "").toLowerCase();
  if (/(loud|louder|strong voice|voice practice|zordaar|zor se|zor|awaaz|aawaz|ऊँची|ऊंची|ज़ोर|जोर|आवाज़|आवाज)/.test(t)) return "loud";
  if (/(breath|breathe|breathing|saans|साँस|सांस|सांसें)/.test(t)) return "breath";
  return null;
}
