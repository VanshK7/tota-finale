/* Devanagari to Roman, for Hinglish mode only.
   Vansh's rule: Hinglish on screen is always Roman, never Devanagari. The two
   engines hand back Devanagari whatever language was asked for, so the confirm
   card transliterates the reading it shows when the app is in Hinglish.
   One or two words at a time, so a small table and a curated list of the words
   that matter beats a full transliteration library. */

const CONS: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n",
  "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
  "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
  "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "ळ": "l", "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f", "य़": "y",
};

const VOW: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri",
  "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ॲ": "a",
};

const MATRA: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e",
};

const MARKS: Record<string, string> = { "ं": "n", "ँ": "n", "ः": "h" };

/* Words whose plain transliteration reads wrong or ugly to a Hinglish eye. */
const KNOWN: Record<string, string> = {
  "मैंने": "maine", "वाक": "vaak",
  /* The demo line and the sentences around it: a plain table writes ठंडा as
     "thndaa" and जूस as "joos", which a Hinglish reader would notice. */
  "ठंडा": "thanda", "जूस": "juice", "पिया": "piya", "पीया": "piya", "सुबह": "subah",
  "बाद": "baad", "के": "ke", "बेटी": "beti", "आई": "aayi", "थी": "thi", "और": "aur",
  "खाया": "khaya", "चावल": "chaawal", "दही": "dahi", "रोज़": "roz", "थोड़ा": "thoda",
  "नींद": "neend", "अच्छी": "achhi", "आती": "aati", "है": "hai", "क्या": "kya",
  "फिर": "phir", "हुआ": "hua",
  /* Everyday words that a plain table makes ugly: करना as "karana", चाहिए as
     "chaahie", में as "men". Curated so a sentence the person actually says reads
     the way a Hinglish speaker would write it. */
  "करना": "karna", "करनी": "karni", "चाहिए": "chahiye", "इससे": "isse", "में": "mein",
  "बनाए": "banaye", "भी": "bhi", "पढ़ा": "padha", "स्कूल": "school", "थोड़ी": "thodi",
  "जीता": "jeeta", "हूँ": "hoon", "रहा": "raha", "रही": "rahi", "जा": "ja", "ने": "ne",
  "का": "ka", "की": "ki", "को": "ko", "से": "se", "पर": "par", "मैं": "main", "हम": "hum",
  "आप": "aap", "बहुत": "bahut", "अच्छा": "achha", "ठीक": "theek", "घर": "ghar",
  "पानी": "paani", "चाय": "chai", "खाना": "khana", "दवाई": "dawai", "साथ": "saath",
  "आज": "aaj", "कल": "kal", "रात": "raat", "दिन": "din", "समय": "samay", "लोग": "log", "वाप": "vaap", "आपके": "aapke", "आपकी": "aapki", "आपका": "aapka",
  "श्रम": "shram", "शरम": "sharam", "दाल": "daal", "गडाल": "gadaal",
  "प्राइज़": "prize", "प्राइस": "price", "अखबार": "akhbaar", "आखबार": "aakhbaar",
  "ऑफिस": "office", "आफिस": "aafis", "नाश्ते": "naashte", "नाश्टे": "naashte",
  "पुणे": "pune", "पूने": "poone", "बैठ": "baith", "बैट": "bait", "खीर": "kheer", "खेर": "kher",
};

function one(word: string): string {
  if (!/[\u0900-\u097F]/.test(word)) return word;
  const bare = word.replace(/[\u200d\u200c]/g, "").replace(/[.,!?;:"'।]/g, "");
  if (KNOWN[bare]) return word.replace(bare, KNOWN[bare]);
  let out = "";
  for (let i = 0; i < word.length; i++) {
    const c = word[i];
    const next = word[i + 1] || "";
    if (c === "\u094D") continue; // virama: the consonant carries no vowel
    if (MATRA[c]) { out += MATRA[c]; continue; }
    if (MARKS[c]) {
      /* A nasal mark in front of a nasal consonant is carried by that consonant:
         "main" + "ne", not "mainn" + "e". */
      if ((c === "\u0902" || c === "\u0901") && next && "नमणञङ".includes(next)) continue;
      out += MARKS[c];
      continue;
    }
    if (c === "\u093C") continue; // nukta, already folded into the consonant above
    if (next === "\u093C" && "कखगजडढफय".includes(c)) {
      /* ड + ़ is the same letter as the precomposed ड़: थोड़ी is thori. */
      const withNukta = { "क": "q", "ख": "kh", "ग": "g", "ज": "z", "ड": "r", "ढ": "rh", "फ": "f", "य": "y" }[c];
      out += withNukta;
      i++; // skip the nukta itself
      if (!MATRA[word[i + 1] || ""] && (word[i + 1] || "") !== "\u094D" && (word[i + 1] || "") !== "") out += "a";
      continue;
    }
    if (CONS[c]) {
      out += CONS[c];
      /* An inherent "a" unless a matra or virama follows, or the word ends here. */
      if (!MATRA[next] && next !== "\u094D" && next !== "" && !MARKS[next]) out += "a";
      continue;
    }
    if (VOW[c]) { out += VOW[c]; continue; }
    out += c;
  }
  /* Hinglish does not mark vowel length at the end of a word: खाना is khana, not
     khaanaa, and पोती is poti, not potee. Words in the curated table skip this. */
  return out.replace(/aa$/, "a").replace(/ee$/, "i").replace(/oo$/, "u");
}

export function toRoman(text: string): string {
  /* The danda is a full stop. Left in place it renders as a bar that reads like a
     stray letter at the end of a word, so it becomes a period. */
  return text.split(/(\s+)/).map((t) => (t.trim() ? one(t) : t)).join("").replace(/\u0964/g, ".");
}
