import { describe, expect, test } from "bun:test";
import { compareReadings, parseSame, wordDiff, type WordDiff } from "../lib/hear";
import fixtures from "./fixtures/word-diff-backend.json";

/* Each row is [reading 1, reading 2, what the backend's Python word_diff returned
   for that pair]. The app must judge every pair exactly as the server does. */
const rows = fixtures as [string, string, WordDiff | null][];

describe("wordDiff matches the backend word_diff", () => {
  for (const [a, b, want] of rows) {
    test(`${a} | ${b}`, () => expect(wordDiff(a, b)).toEqual(want));
  }
});

describe("compareReadings", () => {
  test("nothing heard by either recogniser", () => expect(compareReadings(" ", "")).toEqual({ kind: "none" }));
  test("only the second recogniser heard something", () => expect(compareReadings("", "hello")).toEqual({ kind: "one", text: "hello" }));
  test("only Sarvam heard something", () => expect(compareReadings("hello", "")).toEqual({ kind: "one", text: "hello" }));
  test("same words with different punctuation agree, keeping Sarvam's text", () =>
    expect(compareReadings("Tell me about your morning", "Tell me about your morning.")).toEqual({ kind: "agree", text: "Tell me about your morning" }));
  test("a different name differs, Sarvam's text first", () =>
    expect(compareReadings("His name is Zishan", "His name is Disha")).toEqual({ kind: "differ", text: "His name is Zishan", other: "His name is Disha" }));
});

describe("parseSame", () => {
  test("true", () => expect(parseSame({ same: true, provider: "x" })).toBe(true));
  test("false", () => expect(parseSame({ same: false })).toBe(false));
  test("the chat route's degraded placeholder is no answer", () => expect(parseSame({ reply: "Sun liya!", degraded: true })).toBeNull());
  test("a string is no answer", () => expect(parseSame({ same: "true" })).toBeNull());
  test("a missing field is no answer", () => expect(parseSame({ reply: "same" })).toBeNull());
  test("not an object", () => expect(parseSame(null)).toBeNull());
});
