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
