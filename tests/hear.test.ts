import { describe, expect, test } from "bun:test";
import { gather, judge, parseSame, scriptsDiffer, soloVerdict } from "../lib/hear";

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
    ["₹500 dena hai", "$500 dena hai"], ["temperature is -5", "temperature is 5"], ["दवाई ली?", "दवाई ली।"], ["I took 1,500 mg", "I took 1.500 mg"],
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

describe("gather", () => {
  const after = <T,>(ms: number, v: T) => new Promise<T>((r) => setTimeout(() => r(v), ms));
  const heard = (text: string) => ({ text, sarvam: text });
  test("the second reading inside the grace period is used", async () => {
    const h = await gather(after(10, heard("main theek hoon")), after(40, "main theek hoon"), 100);
    expect([h.first.text, h.second, h.late]).toEqual(["main theek hoon", "main theek hoon", null]);
  });
  test("a second reading past the grace period comes back late", async () => {
    const h = await gather(after(10, heard("main theek hoon")), after(150, "main gir gayi"), 50);
    expect(h.second).toBe("");
    expect(await h.late).toBe("main gir gayi");
  });
  test("when the first engine heard nothing, the second is waited for", async () => {
    const h = await gather(after(5, heard("")), after(150, "main gir gayi"), 20);
    expect([h.second, h.late]).toEqual(["main gir gayi", null]);
  });
  test("an urgent second reading does not wait for the first engine", async () => {
    const t0 = Date.now();
    const h = await gather(after(400, heard("main theek hoon")), after(10, "main gir gayi"), 50);
    expect(Date.now() - t0).toBeLessThan(200);
    expect([h.first.text, h.second]).toEqual(["", "main gir gayi"]);
  });
  test("an urgent first reading does not wait for the second", async () => {
    const t0 = Date.now();
    const h = await gather(after(10, heard("I fell down in the bathroom")), after(400, "x"), 1000);
    expect(Date.now() - t0).toBeLessThan(200);
    expect(h.first.text).toBe("I fell down in the bathroom");
  });
});

describe("soloVerdict", () => {
  test("Sarvam alone is enough, and counts as checked so a plain fact can be remembered", () =>
    expect(soloVerdict({ sarvam: "I had fish for dinner today.", served: "I had fish for dinner today." })).toEqual({ kind: "answer", text: "I had fish for dinner today.", checked: true }));
  test("when Sarvam heard nothing, the server's own text is used but is not checked", () =>
    expect(soloVerdict({ sarvam: "", served: "hello" })).toEqual({ kind: "answer", text: "hello", checked: false }));
  test("nothing heard stays empty", () =>
    expect(soloVerdict({ sarvam: "", served: "" })).toEqual({ kind: "answer", text: "", checked: false }));
  test("a fall is still raised as the answer", () => {
    const v = soloVerdict({ sarvam: "I fell down", served: "I fell down" });
    expect(v.kind).toBe("answer");
    expect(v.text).toBe("I fell down");
  });
});

describe("scriptsDiffer", () => {
  test("English against Devanagari means the recognisers heard different languages", () => {
    expect(scriptsDiffer("I had fish for dinner today.", "आपका दिनर तोड़ा दिनर तोड़ा")).toBe(true);
    expect(scriptsDiffer("आज मैंने मछली खाई", "I had fish")).toBe(true);
  });
  test("the same script, or an empty reading, is not a difference", () => {
    expect(scriptsDiffer("I had fish", "I had fish today")).toBe(false);
    expect(scriptsDiffer("आज मैंने मछली खाई", "मैंने मछली खाई")).toBe(false);
    expect(scriptsDiffer("", "I had fish")).toBe(false);
    expect(scriptsDiffer("I had fish", "  ")).toBe(false);
  });
});
