/* Two recognisers, one recording. Sarvam's reading is the one Toto answers;
   Whisper's is the check. Only readings with identical words count as checked
   without a model call: a word list cannot tell "50mg" from "500mg" or "no
   chest pain" from "chest pain", so any other difference goes to the meaning
   check (see MEANING_SYSTEM). */
import { detectFlag } from "./safety";

/* Marks that never change what a sentence says. A question mark, a minus sign
   or a currency symbol can, so those still count as a difference, and so does
   a point or comma before a digit (1,500 is not 1.500). */
const SOFT = /[.,](?!\d)|[!"“”।॥]/g;

function words(s: string): string {
  return s.normalize("NFKC").toLowerCase().replace(SOFT, " ").split(/\s+/).filter(Boolean).join(" ");
}

/* What one recording gave: Sarvam's reading, the text /api/listen served
   (Sarvam's, or the server's own fallback engine when Sarvam failed), and the
   second recogniser's reading. */
export type Readings = { sarvam: string; served: string; second: string };

export type Reading = { text: string; sarvam: string };
export type Heard = { first: Reading; second: string; late: Promise<string> | null };

const urgent = (t: string) => detectFlag(t)?.level === "urgent";

/* Waits for both readings. Neither promise may reject. An urgent reading from
   either engine ends the wait at once. Once the first engine has heard
   something, the second gets graceMs; if the first heard nothing, the second is
   the only reading and is waited for. A second reading still on its way comes
   back as `late`, so an urgent one can still be raised after Toto answers. */
export async function gather(firstP: Promise<Reading>, secondP: Promise<string>, graceMs: number): Promise<Heard> {
  let first: Reading = { text: "", sarvam: "" }, second = "", secondDone = false;
  let grace: ReturnType<typeof setTimeout> | undefined;
  await new Promise<void>((done) => {
    let left = 2;
    const settled = () => { if (--left === 0) done(); };
    void firstP.then((r) => {
      first = r;
      if (urgent(r.text)) return done();
      if (r.text) grace = setTimeout(done, graceMs);
      settled();
    });
    void secondP.then((t) => { second = t; secondDone = true; if (urgent(t)) return done(); settled(); });
  });
  clearTimeout(grace);
  return { first, second, late: secondDone ? null : secondP };
}

export type Verdict =
  | { kind: "answer"; text: string; checked: boolean }
  | { kind: "check"; text: string; other: string };

export function judge(r: Readings): Verdict {
  const sarvam = r.sarvam.trim(), served = r.served.trim(), second = r.second.trim();
  const both = !!sarvam && !!second;
  const agree = both && words(sarvam) === words(second);
  /* A fall or a health worry in any reading never waits behind a question,
     and an urgent one wins over a concern. */
  const flagged = [sarvam, served, second].filter(Boolean).map((t) => ({ t, f: detectFlag(t) })).filter((x) => x.f);
  const pick = flagged.find((x) => x.f?.level === "urgent") ?? flagged[0];
  if (pick) return { kind: "answer", text: pick.t, checked: agree };
  /* With Sarvam silent, the served text and the second reading both come from
     Whisper, and one engine agreeing with itself checks nothing. */
  if (!both) return { kind: "answer", text: sarvam || served || second, checked: false };
  return agree ? { kind: "answer", text: sarvam, checked: true } : { kind: "check", text: sarvam, other: second };
}

const DEVA = /[ऀ-ॿ]/;

/* True when exactly one reading is in Devanagari. The two recognisers were then listening for different
   languages (one pinned to Hindi heard English, or the other way round), and one reading is noise. */
export const scriptsDiffer = (a: string, b: string): boolean => !!a.trim() && !!b.trim() && DEVA.test(a) !== DEVA.test(b);

/* With the second recogniser off, Sarvam's reading is the only one and it is enough: it counts as checked,
   so a plainly stated fact can be remembered. Text the server took from another engine because Sarvam heard
   nothing is one unconfirmed reading from a different engine, so it stays unchecked. A fall or health worry
   still wins, as in judge. */
export function soloVerdict(r: { sarvam: string; served: string }): Verdict {
  const v = judge({ ...r, second: "" });
  return v.kind === "answer" ? { ...v, checked: !!r.sarvam.trim() } : v;
}

export const MEANING_SYSTEM =
  "Two speech recognisers transcribed the same short recording of an older person speaking Hindi, English or Hinglish. " +
  "Decide whether the two readings mean the same thing. They are the same if they differ only in spelling, script " +
  "(Devanagari or Latin letters), punctuation, vowel length, or a filler word. They differ if a name, number, amount, dose, " +
  "day, date, time, place, medicine, person or event differs; if one says yes and the other no, or one is negated and the " +
  "other is not; if a relative differs or their gender differs (dada or dadi, beta or beti); if whose it is differs (my or " +
  "your); or if a word in one reading changes what the sentence says. " +
  'If you are unsure, they differ. Reply with only this JSON: {"same": true} or {"same": false}.';

export const meaningQuestion = (a: string, b: string) => `Reading 1: ${a}\nReading 2: ${b}`;

/* The check's answer, or null when the reply is not a plain yes or no
   (the chat route answers a degraded placeholder when every model is down). */
export function parseSame(raw: unknown): boolean | null {
  if (typeof raw !== "object" || raw === null || "degraded" in raw) return null;
  const same = (raw as { same?: unknown }).same;
  return typeof same === "boolean" ? same : null;
}
