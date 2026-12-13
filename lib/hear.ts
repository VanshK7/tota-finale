/* Two recognisers, one recording. Sarvam's reading is the one Toto answers;
   Whisper's is the check. The word comparison is a port of word_diff in the
   backend (tota-backend app.py), so the app and the server agree on what
   counts as the same sentence. When the words differ, the meaning check
   decides whether the difference matters (see MEANING_SYSTEM). */

const FUNC = new Set(`
a an the and or but of to in on at for with from by as is was were be been am are
it its this that these those i you he she they we me my your his her their our us them
so then just very really well oh ah hmm yes yeah no ok okay um uh
और या लेकिन कि जो तो भी ही का की के को में से ने पर है हैं था थे थी हूँ हूं हो गया गई
मैं हम आप तुम वह वो यह ये एक आ ओ
`.split(/\s+/).filter(Boolean));

const NUKTA = "़";
const PUNCT_OR_SYMBOL = /[\p{P}\p{S}]/gu;
const MARK = /[\p{Mn}\p{Mc}]/u;

export function contentWords(s: string): string[] {
  const t = s.normalize("NFKC").toLowerCase().split(NUKTA).join("").replace(PUNCT_OR_SYMBOL, " ");
  return t.split(/\s+/).filter((w) => w && !FUNC.has(w));
}

/* A word's consonants: Devanagari vowel signs and other combining marks removed. */
function skeleton(w: string): string {
  return [...w].filter((c) => !(c >= "ऀ" && c <= "ॾ" && MARK.test(c))).join("");
}

type Block = [number, number, number];

/* Python's difflib.SequenceMatcher without junk handling (autojunk only applies
   to sequences of 200 or more items, far beyond one spoken sentence). */
function longestMatch<T>(a: T[], b: T[], alo: number, ahi: number, blo: number, bhi: number): Block {
  let bi = alo, bj = blo, bk = 0;
  let prev = new Map<number, number>();
  for (let i = alo; i < ahi; i++) {
    const cur = new Map<number, number>();
    for (let j = blo; j < bhi; j++) {
      if (a[i] !== b[j]) continue;
      const k = (prev.get(j - 1) ?? 0) + 1;
      cur.set(j, k);
      if (k > bk) { bi = i - k + 1; bj = j - k + 1; bk = k; }
    }
    prev = cur;
  }
  return [bi, bj, bk];
}

function matchingBlocks<T>(a: T[], b: T[]): Block[] {
  const out: Block[] = [];
  const queue: [number, number, number, number][] = [[0, a.length, 0, b.length]];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop()!;
    const m = longestMatch(a, b, alo, ahi, blo, bhi);
    const [i, j, k] = m;
    if (!k) continue;
    out.push(m);
    if (alo < i && blo < j) queue.push([alo, i, blo, j]);
    if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
  }
  out.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const merged: Block[] = [];
  for (const blk of out) {
    const last = merged[merged.length - 1];
    if (last && last[0] + last[2] === blk[0] && last[1] + last[2] === blk[1]) last[2] += blk[2];
    else merged.push([...blk]);
  }
  merged.push([a.length, b.length, 0]);
  return merged;
}

type Op = ["equal" | "replace" | "delete" | "insert", number, number, number, number];

function opcodes<T>(a: T[], b: T[]): Op[] {
  const ops: Op[] = [];
  let i = 0, j = 0;
  for (const [ai, bj, size] of matchingBlocks(a, b)) {
    if (i < ai && j < bj) ops.push(["replace", i, ai, j, bj]);
    else if (i < ai) ops.push(["delete", i, ai, j, bj]);
    else if (j < bj) ops.push(["insert", i, ai, j, bj]);
    if (size) ops.push(["equal", ai, ai + size, bj, bj + size]);
    i = ai + size; j = bj + size;
  }
  return ops;
}

export function ratio(x: string, y: string): number {
  const a = [...x], b = [...y];
  if (!a.length && !b.length) return 1;
  const m = matchingBlocks(a, b).reduce((n, blk) => n + blk[2], 0);
  return (2 * m) / (a.length + b.length);
}

export type WordDiff = { subs: [string, string][]; dropped: string[]; added: string[] };

/* Null when the two readings carry the same words; otherwise what differs. */
export function wordDiff(x: string, y: string): WordDiff | null {
  const a = contentWords(x), b = contentWords(y);
  const d: WordDiff = { subs: [], dropped: [], added: [] };
  for (const [op, i1, i2, j1, j2] of opcodes(a, b)) {
    if (op === "equal") continue;
    if (op === "replace" && i2 - i1 === j2 - j1) {
      for (let k = 0; k < i2 - i1; k++) {
        const p = a[i1 + k], q = b[j1 + k];
        if (skeleton(p) === skeleton(q) || ratio(p, q) >= 0.85) continue;
        d.subs.push([p, q]);
      }
    } else if (op === "delete") d.dropped.push(...a.slice(i1, i2));
    else if (op === "insert") d.added.push(...b.slice(j1, j2));
    else { d.dropped.push(...a.slice(i1, i2)); d.added.push(...b.slice(j1, j2)); }
  }
  return d.subs.length || d.dropped.length || d.added.length ? d : null;
}

/* What the two readings of one recording let Toto do with it.
   - "one": only one recogniser heard anything, so the text is unchecked.
   - "agree": both heard the same words.
   - "differ": the words differ; the meaning check decides. */
export type Hearing =
  | { kind: "none" }
  | { kind: "one"; text: string }
  | { kind: "agree"; text: string }
  | { kind: "differ"; text: string; other: string };

export function compareReadings(sarvam: string, second: string): Hearing {
  const a = sarvam.trim(), b = second.trim();
  if (!a && !b) return { kind: "none" };
  if (!a || !b) return { kind: "one", text: a || b };
  return wordDiff(a, b) ? { kind: "differ", text: a, other: b } : { kind: "agree", text: a };
}

export const MEANING_SYSTEM =
  "Two speech recognisers transcribed the same short recording of an older person speaking Hindi, English or Hinglish. " +
  "Decide whether the two readings mean the same thing. They are the same if they differ only in spelling, script " +
  "(Devanagari or Latin letters), punctuation, vowel length, or a filler word. They differ if a name, number, day, date, " +
  "time, place, medicine, person or event differs, or if a word in one reading changes what the sentence says. " +
  'If you are unsure, they differ. Reply with only this JSON: {"same": true} or {"same": false}.';

export const meaningQuestion = (a: string, b: string) => `Reading 1: ${a}\nReading 2: ${b}`;

/* The check's answer, or null when the reply is not a plain yes or no
   (the chat route answers a degraded placeholder when every model is down). */
export function parseSame(raw: unknown): boolean | null {
  if (typeof raw !== "object" || raw === null || "degraded" in raw) return null;
  const same = (raw as { same?: unknown }).same;
  return typeof same === "boolean" ? same : null;
}
