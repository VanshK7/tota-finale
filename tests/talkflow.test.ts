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
