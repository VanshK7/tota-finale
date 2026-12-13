import { describe, expect, test } from "bun:test";
import { routeGame, pickFollow, PLANTED, PLANTED_TOPIC } from "../lib/talkflow";

describe("routeGame", () => {
  test("routes a real ask for a loud voice", () => {
    expect(routeGame("let's do the strong voice one")).toBe("loud");
    expect(routeGame("speak louder")).toBe("loud");
    expect(routeGame("zor se bolna hai")).toBe("loud");
  });
  test("does not fire inside other words", () => {
    expect(routeGame("I want to read aloud")).toBeNull();
    expect(routeGame("it is cloudy today")).toBeNull();
  });
  test("routes breathing", () => {
    expect(routeGame("some breathing please")).toBe("breath");
    expect(routeGame("saans wala")).toBe("breath");
  });
  test("keeps talking when nothing matches", () => {
    expect(routeGame("")).toBeNull();
    expect(routeGame("let us keep chatting")).toBeNull();
  });
});

describe("pickFollow", () => {
  test("people, feelings, anything else", () => {
    expect(pickFollow("my son came over")).toBe(2);
    expect(pickFollow("I felt so happy")).toBe(1);
    expect(pickFollow("we ate poha")).toBe(0);
  });
  test("a word that merely contains a keyword is not a match", () => {
    expect(pickFollow("it was a good reason")).toBe(1);
    expect(pickFollow("the season changed")).toBe(0);
  });
});

test("every planted memory has a family-message topic", () => {
  for (const l of ["hi", "hinglish", "en"] as const) expect(PLANTED_TOPIC.length).toBe(PLANTED[l].length);
});

import { isNo, isYes, scriptedLine } from "../lib/talkflow";
import { EVERYDAY } from "../lib/planner";

describe("yes and no", () => {
  test("whole words only", () => {
    expect(isNo("no thanks")).toBe(true);
    expect(isNo("abhi nahi")).toBe(true);
    expect(isNo("मुझे अभी नहीं करना")).toBe(true);
    expect(isNo("I do it now")).toBe(false);
    expect(isNo("nothing special")).toBe(false);
    expect(isYes("haan chalo")).toBe(true);
    expect(isYes("okay sure")).toBe(true);
    expect(isYes("oktober")).toBe(false);
  });
});

describe("scriptedLine", () => {
  const topic = EVERYDAY[0];
  test("an opener is a line for the time of day", () => {
    expect(scriptedLine({ kind: "opener", topic }, "en", "morning", 0, "", null).length).toBeGreaterThan(5);
  });
  test("a planted memory gets its callback, a family-typed one gets a plain follow-up", () => {
    expect(scriptedLine({ kind: "memory", idx: 0 }, "en", "morning", 0, "", "Daughter visited last Sunday and stayed for lunch")).toContain("daughter's visit");
    expect(scriptedLine({ kind: "memory", idx: 4 }, "en", "morning", 0, "", "Has a dog named Moti")).not.toContain("Moti");
  });
  test("a sitting opening on a family-typed memory falls back to light small talk, not a mid-chat follow-up", () => {
    const line = scriptedLine({ kind: "memory", idx: 4 }, "en", "morning", 0, "", "Has a dog named Moti");
    expect(line).toBe("Good morning. How did you sleep?");
    expect(scriptedLine({ kind: "memory", idx: 4 }, "en", "morning", 2, "", "Has a dog named Moti")).not.toBe(line);
  });
  test("an offer is the spec line", () => {
    expect(scriptedLine({ kind: "offer" }, "en", "evening", 3, "", null)).toBe("Want to keep talking, or play a quick game?");
  });
});
