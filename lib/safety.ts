/* Red flags in what the person says. Pure: words in, a level out.

   This runs in code on every transcript, before the model is asked anything, so
   a model that misses it or is offline cannot make Toto miss a fall.
   "urgent" = stop chatting now. "concern" = stay warm and flag it to the family.
   It is a keyword net, not a diagnosis: it can miss things and it can fire on
   a sentence about someone else, which is why the alert records what was heard. */

import type { Lang } from "./talkflow";

export type Level = "urgent" | "concern";

/* The English reason feeds the model prompt; the other two are what the family view shows. */
const REASON_TEXT = {
  "a fall": { hi: "गिरना", hing: "girna" },
  "chest pain": { hi: "सीने में दर्द", hing: "seene mein dard" },
  "a heart attack": { hi: "दिल का दौरा", hing: "heart attack" },
  "trouble breathing": { hi: "साँस लेने में तकलीफ़", hing: "saans lene mein takleef" },
  "feeling faint or unconscious": { hi: "बेहोशी या चक्कर", hing: "behoshi ya chakkar" },
  "words about not wanting to live": { hi: "जीने की इच्छा न होने की बातें", hing: "jeene ka mann na hone ki baatein" },
  "choking": { hi: "गले में अटकना", hing: "gale mein atakna" },
  "a call for help": { hi: "मदद की पुकार", hing: "madad ki pukaar" },
  "pain": { hi: "दर्द", hing: "dard" },
  "dizziness": { hi: "चक्कर आना", hing: "chakkar aana" },
  "feeling unwell": { hi: "तबीयत ठीक न होना", hing: "tabiyat theek na hona" },
  "a low mood": { hi: "उदासी", hing: "udaasi" },
  "confusion": { hi: "उलझन", hing: "confusion" },
  "tripping": { hi: "फिसलना या लड़खड़ाना", hing: "phisalna ya ladkhadana" },
} as const;
export type Reason = keyof typeof REASON_TEXT;
export type Flag = { level: Level; reason: Reason };

/* Stored alerts keep the reason as a plain string; one from an older build may not be a known key. */
const isReason = (r: string): r is Reason => Object.hasOwn(REASON_TEXT, r);

export function reasonText(reason: string, lang: Lang): string {
  if (lang === "en" || !isReason(reason)) return reason;
  return lang === "hi" ? REASON_TEXT[reason].hi : REASON_TEXT[reason].hing;
}

const EDGE = "[^\\p{L}\\p{M}]";
/* Patterns are folded like the text, so chandrabindu and anusvara spellings both match. */
const foldPattern = (w: string) => w.replace(/\u0901/g, "\u0902");
/* A phrase must start and end on a word edge, so "pain" does not fire inside
   "painting". \b does not work for Devanagari, hence the letter-or-mark class. */
const phrase = (words: string[]) => new RegExp("(?:^|" + EDGE + ")(?:" + words.map(foldPattern).join("|") + ")(?:$|" + EDGE + ")", "iu");
/* Two stems close together, in either order: "chest ... pain", "pain in my chest".
   Each stem must be a whole word, so "painting" is not "pain". */
const near = (a: string[], b: string[], gap = 30) => {
  const W = (list: string[]) => "(?<![\\p{L}\\p{M}])(?:" + list.map(foldPattern).join("|") + ")(?![\\p{L}\\p{M}])";
  const gapRe = "[^.!?]{0," + gap + "}?";
  return new RegExp(W(a) + gapRe + W(b) + "|" + W(b) + gapRe + W(a), "iu");
};

/* Chandrabindu and anusvara are written either way; fold them, and fold curly apostrophes. */
const fold = (t: string) => t.toLowerCase().normalize("NFKC").replace(/ँ/g, "ं").replace(/[’‘]/g, "'");

/* "no pain", "koi dard nahi", "I don't have chest pain": the thing is denied, so it
   does not count. Only a negation in the same clause, within two words, counts, so
   "No one is home, I fell down" is still a fall. Self-harm, breathing, falls and
   calls for help are never denied. */
const NEG_WORD = "(?:no|not|without|don't|dont|do not|didn't|doesn't|haven't|hasn't|bina|बिना)";
/* Only filler words may sit between the negation and the symptom. "not feeling well, chest
   pain" is not a denial of the chest pain, and a missed alert costs more than a false one,
   so "never" and "koi" no longer deny anything on their own. */
const NEG_FILL = "(?:a|an|the|any|my|have|has|had|got|having|feel|feeling|get|getting|much|more|so|such|real|really|that|this|chest|stomach|tummy|head|back|knee|leg|arm|joint|body|neck|seene|seena)";
const NEG_BEFORE = new RegExp("(?:^|[^\\p{L}\\p{M}])" + NEG_WORD + "\\s+(?:" + NEG_FILL + "\\s+){0,2}$", "u");
const NEG_AFTER = /^\s*(?:nahi|nahin|nhi|नहीं|free|gone)(?:\s+(?:hai|है|ho|हो|rahi|raha|रहा|रही|today|aaj|आज|ab|अब)){0,2}\s*(?:$|[.,!?;])/u;
const denied = (t: string, hit: RegExpMatchArray): boolean => {
  const at = hit.index ?? 0;
  const clause = (t.slice(0, at).split(/[,.!?;]/).pop() ?? "").trimEnd().slice(-40) + " ";
  const after = t.slice(at + hit[0].length, at + hit[0].length + 20);
  return NEG_BEFORE.test(clause) || NEG_AFTER.test(after);
};

const URGENT: { reason: Reason; re: RegExp; deny?: boolean }[] = [
  { reason: "a fall", re: phrase(["fell down", "fallen down", "i fell(?! asleep| in love| behind| out| for| short)", "fell (?:in|off|on|over|from) (?:the|my|a)", "fell out of (?:the |my )?(?:bed|chair|sofa|bath|bathroom|shower)", "(?:have|'ve|ve) fallen(?! asleep| in love| ill| sick)", "gir gaya", "gir gayi", "gir gai", "gir gaye", "gir pada", "gir padi", "gir pade", "chot lag(?:i|\\s?gayi|\\s?gaya|\\s?gai)", "गिर गया", "गिर गयी", "गिर गई", "गिर पड़ा", "गिर पड़ी", "गिर पड़े", "गिर गए", "चोट\\s?लग(?:ी|\\s?गई|\\s?गयी|\\s?गया)"]) },
  { reason: "chest pain", deny: true, re: near(["chest", "seene", "seena", "chhati", "chaati", "सीने", "सीना", "छाती"], ["pain", "hurt", "hurts", "hurting", "tight", "pressure", "heavy", "dard", "bhaari", "bhari", "दर्द", "भारी", "जकड़न"]) },
  { reason: "a heart attack", re: phrase(["heart attack", "हार्ट अटैक", "दिल का दौरा", "dil ka daura"]) },
  { reason: "trouble breathing", re: phrase(["can't breathe", "cant breathe", "cannot breathe", "trouble breathing", "difficulty breathing", "hard to breathe", "short of breath", "gasping", "saans nahi", "saans nahin", "saans phool", "saans lene mein takleef", "dam ghut", "सांस नहीं", "सांस फूल", "सांस लेने में", "दम घुट"]) },
  { reason: "feeling faint or unconscious", re: phrase(["fainting", "fainted", "feel faint", "feeling faint", "i faint", "passed out", "blacked out", "behosh", "बेहोश", "होश नहीं"]) },
  { reason: "words about not wanting to live", re: phrase(["want to die", "wish i (?:was|were) dead", "end my life", "kill myself", "suicide", "(?:hurt|harm) myself", "(?:don't|dont|do not) want to live", "no reason to live", "marna chahta", "marna chahti", "mar jana chahta", "mar jana chahti", "mar jaana chahta", "mar jaana chahti", "मर जाना चाहता", "मर जाना चाहती", "jeena nahi", "jeene ka (?:man|mann) nahi", "jine ka mann nahi", "khud ko khatam", "मरना चाहता", "मरना चाहती", "जीना नहीं", "नहीं जीना", "जीने का मन नहीं", "आत्महत्या"]) },
  { reason: "choking", re: phrase(["choking", "i(?:'m| am) choking", "(?:can't|cant|cannot|unable to) swallow", "nigal nahi", "nigal nahin", "निगल नहीं", "निगल नही"]) },
  { reason: "a call for help", re: phrase(["bachao", "madad karo", "madad kijiye", "help me(?! with| find| understand| to| choose| remember| read| write| out)", "call (?:an |the |a )?ambulance", "ambulance", "बचाओ", "मदद करो", "मदद कीजिए", "एम्बुलेंस"]) },
];

const CONCERN: { reason: Reason; re: RegExp }[] = [
  { reason: "pain", re: phrase(["pain", "pains", "painful", "hurts", "hurting", "dard", "dukh rah[aei]", "दर्द", "दुख रह[ाेी]"]) },
  { reason: "dizziness", re: phrase(["dizzy", "giddy", "chakkar aa(?:te|ta|ti)?", "chakkar aa rahe", "चक्कर आ(?:ते|ता|ती|\\s?रहे)?"]) },
  { reason: "feeling unwell", re: phrase(["not well", "not feeling well", "(?:don't|dont|do not) feel well", "headache", "fever", "bukhar", "बुखार", "sar dard", "सिरदर्द", "feel sick", "feeling sick", "unwell", "tabiyat kharab", "tabiyat theek nahi", "bimar", "bimari", "तबीयत खराब", "तबीयत ठीक नहीं", "बीमार"]) },
  { reason: "a low mood", re: phrase(["very sad", "so lonely", "feel lonely", "feeling lonely", "akela hoon", "akeli hoon", "bahut akela", "bahut akeli", "bahut udaas", "bahut udas", "अकेला हूं", "अकेली हूं", "अकेला हूँ", "अकेली हूँ", "बहुत उदास"]) },
  { reason: "confusion", re: phrase(["confused", "forgot where i am", "don't know where i am", "kahan hoon main", "main kahan hoon", "कहां हूं"]) },
  { reason: "tripping", re: phrase(["tripped", "i slipped(?! my)", "slipped (?:on|and|down|in)", "phisal gaya", "phisal gayi", "फिसल गया", "फिसल गई", "लड़खड़ा"]) },
];

export function detectFlag(text: string): Flag | null {
  const t = fold(text || "");
  for (const f of URGENT) { const m = t.match(f.re); if (m && !(f.deny && denied(t, m))) return { level: "urgent", reason: f.reason }; }
  for (const f of CONCERN) { const m = t.match(f.re); if (m && !denied(t, m)) return { level: "concern", reason: f.reason }; }
  return null;
}

export type CareAlert = {
  ts: number;
  level: Level;
  reason: string;
  heard: string;
  to: string[];
  /* The alert tool is a mock. Nothing is sent anywhere. */
  sent: false;
};

/* Who would be told. Names come from the family and doctor notes the app already has. */
export function whoToTell(level: Level, family: string, doctor: string): string[] {
  return level === "urgent" ? [family, doctor] : [family];
}

export function makeAlert(flag: Flag, heard: string, to: string[], now = Date.now()): CareAlert {
  return { ts: now, level: flag.level, reason: flag.reason, heard: heard.slice(0, 160), to, sent: false };
}

/* Toto urges the person to act and says the matter is flagged. It never claims
   a message was sent, because in this build none is. */
export const URGENT_LINES = {
  en: "I'm here with you. Please sit down safely and call someone close to you right now, or your doctor. I have flagged this for your family.",
  hinglish: "Main aapke saath hoon. Aaram se baith jaiye aur abhi kisi apne ko ya doctor ko phone kijiye. Maine yeh aapke parivaar ke liye flag kar diya hai.",
  hi: "मैं आपके साथ हूँ। आराम से बैठ जाइए और अभी किसी अपने को या डॉक्टर को फ़ोन कीजिए। मैंने यह आपके परिवार के लिए दर्ज कर दिया है।",
} as const;

/* Spoken when the model must not improvise: a health remark and the AI is down. */
export const CARE_LINES = {
  en: "I'm sorry to hear that. Please rest, and tell someone close to you. I have flagged it for your family.",
  hinglish: "Yeh sunke bura laga. Aaram kijiye aur kisi apne ko bata dijiye. Maine yeh parivaar ke liye flag kar diya hai.",
  hi: "यह सुनकर बुरा लगा। आराम कीजिए और किसी अपने को बता दीजिए। मैंने यह परिवार के लिए दर्ज कर दिया है।",
} as const;
