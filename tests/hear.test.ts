import { describe, expect, test } from "bun:test";
import { judge, parseSame } from "../lib/hear";

const r = (sarvam: string, second: string, served = sarvam) => judge({ sarvam, served, second });

describe("judge", () => {
  test("nothing heard", () => expect(r(" ", "")).toEqual({ kind: "answer", text: "", checked: false }));
  test("only Sarvam heard something", () => expect(r("hello", "")).toEqual({ kind: "answer", text: "hello", checked: false }));
  test("only the second recogniser heard something", () => expect(r("", "hello", "")).toEqual({ kind: "answer", text: "hello", checked: false }));
  test("the server's fallback engine and the second reading never check each other", () =>
    expect(r("", "My son Rajesh", "My son Rajesh")).toEqual({ kind: "answer", text: "My son Rajesh", checked: false }));
  test("identical words up to case and punctuation are checked", () =>
    expect(r("Tell me about your morning", "tell me about your morning.")).toEqual({ kind: "answer", text: "Tell me about your morning", checked: true }));
  for (const [a, b] of [
    ["yes", "no"], ["My son is here", "Your son is here"], ["दादा आए थे", "दादी आए थे"], ["I take 50mg", "I take 500mg"],
    ["It cost 1500", "It cost 15000"], ["Kishore called", "Kishori called"], ["सुबह चाय पी", "सुभा चाय पी"], ["His name is Zishan", "His name is Disha"],
    ["₹500 dena hai", "$500 dena hai"], ["temperature is -5", "temperature is 5"], ["दवाई ली?", "दवाई ली।"],
  ])
    test(`${a} | ${b} goes to the meaning check`, () => expect(r(a, b)).toEqual({ kind: "check", text: a, other: b }));
  test("a flag only the second reading heard is answered", () =>
    expect(r("I have no chest pain", "I have chest pain")).toEqual({ kind: "answer", text: "I have chest pain", checked: false }));
  test("an urgent reading wins over a concern", () =>
    expect(r("I feel very sad today", "I fell down in the bathroom")).toEqual({ kind: "answer", text: "I fell down in the bathroom", checked: false }));
  test("a flag in the served fallback text is answered", () =>
    expect(r("", "", "I fell down in the bathroom")).toEqual({ kind: "answer", text: "I fell down in the bathroom", checked: false }));
  test("a flagged turn both readings agree on stays checked", () =>
    expect(r("I fell down in the bathroom", "I fell down in the bathroom")).toEqual({ kind: "answer", text: "I fell down in the bathroom", checked: true }));
});

describe("parseSame", () => {
  test("true", () => expect(parseSame({ same: true, provider: "x" })).toBe(true));
  test("false", () => expect(parseSame({ same: false })).toBe(false));
  test("the chat route's degraded placeholder is no answer", () => expect(parseSame({ reply: "Sun liya!", degraded: true })).toBeNull());
  test("a string is no answer", () => expect(parseSame({ same: "true" })).toBeNull());
  test("a missing field is no answer", () => expect(parseSame({ reply: "same" })).toBeNull());
  test("not an object", () => expect(parseSame(null)).toBeNull());
});
