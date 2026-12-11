/* Is a transcript speech at all?

   The engines answer a silent room with fragments: "So,", a bare marker, a
   single stray word. Those must never reach the model, because whatever comes
   back is treated as something the person said.

   The rule is content, not characters: one word of four or more letters, or two
   words of two or more. Combining marks count as part of their letter, so
   Devanagari is measured the way a reader measures it rather than by code
   point. A short Hindi answer on its own ("हाँ") is real speech, so it has its
   own clause instead of being caught by the English minimum, which was the
   first cut's mistake: it threw away "हाँ", "नमस्ते" and "ठीक है". */
const UNIT = /[\p{L}\p{M}\p{N}]/gu;

/* A bare answer to a question is real speech, and a companion that treats "no"
   as silence is broken in the way people notice. These are exact matches on the
   whole transcript, so nothing but a real answer can reach them; a looser length
   rule would let "so" and "uh" through with them. */
const ANSWERS = new Set([
  "yes", "no", "yeah", "nope", "okay", "ok", "sure",
  "haan", "haan ji", "ji haan", "nahi", "nahin", "theek hai", "thik hai",
  "हाँ", "हां", "जी हाँ", "हाँ जी", "नहीं", "ठीक है", "जी",
]);

export function hasContentWord(text: string): boolean {
  const plain = text
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|<[^>]*>/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .trim();
  if (!plain) return false;
  const len = (w: string) => (w.match(UNIT) || []).length;
  const toks = plain.split(/\s+/).filter(Boolean);
  const whole = plain.replace(/\s+/g, " ").toLowerCase();
  if (ANSWERS.has(whole)) return true;
  if (toks.some((w) => len(w) >= 4)) return true;
  if (toks.filter((w) => len(w) >= 2).length >= 2) return true;
  /* A one-word Devanagari answer is speech even when short: हाँ, नहीं, ठीक. */
  return toks.length === 1 && /[\u0900-\u097F]/.test(toks[0]) && len(toks[0]) >= 2;
}

/* Do two readings of the same recording differ on a word that carries meaning?

   Punctuation, case and filler particles are not differences: a reading that
   gains or drops "ji" is the same reading. A word of four or more letters is
   content, so "Ishan" against "Pradeshal" is a difference and raises the
   question. A short answer is compared whole, because "yes" against "no" is the
   most consequential difference there is and neither word is four letters. */
export function contentDiff(a: string, b: string): boolean {
  const norm = (t: string) =>
    t
      .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|<[^>]*>/g, " ")
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w && w !== "ji");
  const A = norm(a), B = norm(b);
  if (!A.length || !B.length) return false;
  if (A.join(" ") === B.join(" ")) return false;
  const len = (w: string) => (w.match(UNIT) || []).length;
  /* Two spellings of the same word are not a disagreement. Measured on ten clean
     Hindi turns, one engine wrote रविवार and the other रविवान, अविवान or विवान:
     the same weekday, one or two characters apart, and a strict token compare
     raised the card on all ten. A difference now counts only when the closest
     word in the other reading is clearly a different word, not a different
     spelling of it. */
  const sim = (x: string, y: string) => {
    const a = Array.from(x), b = Array.from(y);
    if (!a.length || !b.length) return 0;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++)
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return 1 - prev[b.length] / Math.max(a.length, b.length);
  };
  const content = (T: string[]) => T.filter((w) => len(w) >= 4);
  /* One character apart and the same length is a spelling of one word, so
     रविवार against रविवान stays quiet. One character apart and a different
     length is a different word, so Ishan against Dishan raises the card, which is
     the name case the whole guard exists for. Beyond one character, the closest
     word has to be a genuinely different word before it counts. */
  /* One similarity floor, no length clause. The length clause was a proxy for
     "the same word spelled differently" and it broke on the commonest Devanagari
     variation there is, a dropped vowel sign: सोऊँगा against सोँगा is 0.83 similar
     and was carding only because the two are different lengths. Similarity
     measures the thing directly. At 0.80 a dropped matra or a single swapped
     letter stays quiet, while Ishan against Dishan is 0.67 and still cards, which
     is the name case the guard exists for. */
  const unlike = (w: string, v: string) => {
    /* The first letter is what tells two names apart. Dishan against Ishan is a
       single insertion, so it scores 0.83, above any floor that still lets a
       dropped vowel sign through: similarity alone cannot separate them, and that
       name case is what this guard exists for. A difference anywhere else is a
       spelling, so a dropped matra or one swapped letter stays quiet. */
    const a = Array.from(w), b = Array.from(v);
    if (a[0] !== b[0]) return true;
    return sim(w, v) < 0.8;
  };
  const unmatched = (X: string[], Y: string[]) =>
    content(X).some((w) => content(Y).every((v) => unlike(w, v)));
  if (unmatched(A, B) || unmatched(B, A)) return true;
  return A.length <= 2 && B.length <= 2;
}
