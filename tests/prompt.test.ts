import { describe, expect, test } from "bun:test";
import { askThisTurn, lintReply, parseReply, systemPrompt, BadReply, type PromptIn } from "../lib/prompt";
import { EVERYDAY } from "../lib/planner";

const base: PromptIn = {
  name: "Ramesh ji", lang: "en", part: "morning",
  beat: { kind: "everyday", topic: EVERYDAY[0] },
  fact: null, heard: "I had poha", recent: [], askQuestion: true, flag: null, family: "Meena",
};

describe("systemPrompt", () => {
  test("a memory beat carries the one fact and bans quizzing", () => {
    const p = systemPrompt({ ...base, beat: { kind: "memory", idx: 0 }, fact: "Daughter visited last Sunday" });
    expect(p).toContain("Daughter visited last Sunday");
    expect(p).toContain("never say \"do you remember\"");
  });

  test("a non-memory beat never mentions any memory", () => {
    const p = systemPrompt({ ...base, fact: "Daughter visited last Sunday" });
    expect(p).not.toContain("Daughter visited");
  });

  test("question rule follows askQuestion", () => {
    expect(systemPrompt(base)).toContain("exactly ONE easy question");
    expect(systemPrompt({ ...base, askQuestion: false })).toContain("Ask NO question");
  });

  test("a safety flag names who is told", () => {
    const p = systemPrompt({ ...base, flag: { level: "concern", reason: "pain" } });
    expect(p).toContain("pain");
    expect(p).toContain("letting Meena know");
  });

  test("nothing heard is not mentioned to the person", () => {
    expect(systemPrompt({ ...base, heard: "" })).toContain("Do not mention that");
  });

  test("hinglish asks for Roman reply and Devanagari speech", () => {
    const p = systemPrompt({ ...base, lang: "hinglish" });
    expect(p).toContain("Roman letters");
    expect(p).toContain("Devanagari");
  });

  test("recent lines are listed to avoid repeats", () => {
    expect(systemPrompt({ ...base, recent: ["How was your chai?"] })).toContain("How was your chai?");
  });
});

describe("askThisTurn", () => {
  test("every third turn is a reflection, but openers and offers always ask", () => {
    const e = { kind: "everyday", topic: EVERYDAY[0] } as const;
    expect([0, 1, 2, 3, 4, 5].map((n) => askThisTurn(n, e))).toEqual([true, true, false, true, true, false]);
    expect(askThisTurn(2, { kind: "offer" })).toBe(true);
    expect(askThisTurn(2, { kind: "opener", topic: EVERYDAY[0] })).toBe(true);
  });
});

describe("parseReply", () => {
  test("accepts a good reply and fills defaults", () => {
    const r = parseReply({ reply: "Nice. What did you eat?", provider: "x" }, "en");
    expect(r.speak).toBe("Nice. What did you eat?");
    expect(r.mood).toBe("warm");
    expect(r.reaction).toBe("engaged");
    expect(r.memory).toEqual([]);
  });

  test("rejects non-objects and empty replies loudly", () => {
    expect(() => parseReply(null, "en")).toThrow(BadReply);
    expect(() => parseReply("hello", "en")).toThrow(BadReply);
    expect(() => parseReply({ reply: "  " }, "en")).toThrow(BadReply);
  });

  test("keeps only memories that have a fact and a quote, at most two", () => {
    const r = parseReply({
      reply: "ok",
      memory: [
        { fact: "Has a dog named Moti", kind: "family", quote: "mera kutta Moti", about: ["Moti"] },
        { fact: "No quote here", kind: "family" },
        "junk",
        { fact: "Likes tea", kind: "weird", quote: "chai pasand hai" },
        { fact: "Third", kind: "food", quote: "third" },
      ],
    }, "en");
    expect(r.memory.length).toBe(2);
    expect(r.memory[1].kind).toBe("other");
  });
});

describe("lintReply", () => {
  const ok = parseReply({ reply: "That sounds lovely. What did you eat?" }, "en");
  test("a clean reply passes", () => expect(lintReply(ok, "en")).toBeNull());
  test("stage directions and emoji fail", () => {
    expect(lintReply(parseReply({ reply: "Hello *flaps wings*" }, "en"), "en")).not.toBeNull();
    expect(lintReply(parseReply({ reply: "Hello 😊" }, "en"), "en")).not.toBeNull();
  });
  test("creepy phrases fail", () => {
    expect(lintReply(parseReply({ reply: "I missed you so much." }, "en"), "en")).toContain("banned");
    expect(lintReply(parseReply({ reply: "Do you remember your wedding?" }, "en"), "en")).toContain("banned");
  });
  test("script must match the language", () => {
    expect(lintReply(parseReply({ reply: "नमस्ते" }, "hinglish"), "hinglish")).not.toBeNull();
    expect(lintReply(parseReply({ reply: "Namaste" }, "hi"), "hi")).not.toBeNull();
    expect(lintReply(parseReply({ reply: "नमस्ते जी, चाय पी?" }, "hi"), "hi")).toBeNull();
  });
  test("a safety reply may not ask a question", () => {
    const q = parseReply({ reply: "I will tell Aarav. Should we ask Meera to come?" }, "en");
    expect(lintReply(q, "en", { noQuestion: true })).toContain("question");
    expect(lintReply(q, "en")).toBeNull();
  });
  test("too long fails", () => {
    expect(lintReply(parseReply({ reply: Array(60).fill("word").join(" ") }, "en"), "en")).toBe("too long");
  });
});
