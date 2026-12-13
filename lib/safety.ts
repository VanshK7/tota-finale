/* Red flags in what the person says. Pure: words in, a level out.

   This runs in code on every transcript, before the model is asked anything, so
   a model that misses it or is offline cannot make Toto miss a fall.
   "urgent" = stop chatting now. "concern" = stay warm and tell the family.
   It is a keyword net, not a diagnosis: it can miss things and it can fire on
   a sentence about someone else, which is why the alert says what was heard. */

export type Level = "urgent" | "concern";
export type Flag = { level: Level; reason: string };

/* A phrase must start and end on a word edge, so "pain" does not fire inside
   "painting". \b does not work for Devanagari, hence the letter-or-mark class. */
const edge = "[^\\p{L}\\p{M}]";
const starts = (words: string[]) => new RegExp("(?:^|" + edge + ")(?:" + words.join("|") + ")(?:$|" + edge + ")", "iu");

const URGENT: { reason: string; re: RegExp }[] = [
  { reason: "a fall", re: starts(["fell down", "fallen down", "i fell over", "gir gaya", "gir gayi", "gir gaye", "gir pada", "gir padi", "गिर गया", "गिर गयी", "गिर गई", "गिर पड़ा", "गिर पड़ी", "गिर गए"]) },
  { reason: "chest pain or trouble breathing", re: starts(["chest pain", "chest hurts", "seene mein dard", "seene me dard", "chhati mein dard", "chhati me dard", "saans nahi", "saans phool", "can't breathe", "cannot breathe", "short of breath", "सीने में दर्द", "छाती में दर्द", "सांस नहीं", "साँस नहीं", "सांस फूल"]) },
  { reason: "feeling faint or unconscious", re: starts(["faint", "fainted", "blacked out", "behosh", "बेहोश", "होश नहीं"]) },
  { reason: "words about not wanting to live", re: starts(["want to die", "wish i was dead", "end my life", "marna chahta", "marna chahti", "jeena nahi", "jine ka mann nahi", "मरना चाहता", "मरना चाहती", "जीना नहीं", "जीने का मन नहीं"]) },
  { reason: "a call for help", re: starts(["bachao", "madad karo", "बचाओ", "मदद करो"]) },
];

const CONCERN: { reason: string; re: RegExp }[] = [
  { reason: "pain", re: starts(["pain", "pains", "painful", "hurts", "hurting", "dard", "dukh raha", "दर्द", "दुख रहा"]) },
  { reason: "dizziness", re: starts(["dizzy", "giddy", "chakkar", "चक्कर"]) },
  { reason: "feeling unwell", re: starts(["not well", "feel sick", "feeling sick", "unwell", "tabiyat kharab", "tabiyat theek nahi", "bimar", "bimari", "तबीयत खराब", "तबीयत ठीक नहीं", "बीमार"]) },
  { reason: "a low mood", re: starts(["very sad", "so lonely", "feel lonely", "feeling lonely", "akela", "akeli", "bahut udaas", "bahut udas", "अकेला", "अकेली", "बहुत उदास"]) },
  { reason: "confusion", re: starts(["confused", "forgot where", "cannot remember", "can't remember", "bhool gaya", "bhool gayi", "भूल गया", "भूल गयी", "भूल गई"]) },
  { reason: "a fall or tripping", re: starts(["tripped", "slipped", "phisal", "लड़खड़ा", "फिसल"]) },
];

export function detectFlag(text: string): Flag | null {
  const t = (text || "").toLowerCase().normalize("NFKC");
  for (const f of URGENT) if (f.re.test(t)) return { level: "urgent", reason: f.reason };
  for (const f of CONCERN) if (f.re.test(t)) return { level: "concern", reason: f.reason };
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

export const URGENT_LINES = {
  en: "I'm here with you. Please sit down safely and call someone close to you now. I'm letting your family and your doctor know.",
  hinglish: "Main aapke saath hoon. Aaram se baith jaiye aur abhi kisi apne ko phone kijiye. Main aapke parivaar aur doctor ko bata rahi hoon.",
  hi: "मैं आपके साथ हूँ। आराम से बैठ जाइए और अभी किसी अपने को फ़ोन कीजिए। मैं आपके परिवार और डॉक्टर को बता रही हूँ।",
} as const;
