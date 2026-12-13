import { describe, expect, test } from "bun:test";
import { detectFlag, makeAlert, whoToTell } from "../lib/safety";

describe("detectFlag", () => {
  test.each([
    ["I fell down in the bathroom", "urgent"],
    ["Main gir gaya tha subah", "urgent"],
    ["मैं गिर गई थी", "urgent"],
    ["seene mein dard ho raha hai", "urgent"],
    ["I have chest pain", "urgent"],
    ["saans nahi aa rahi", "urgent"],
    ["मरना चाहता हूँ", "urgent"],
    ["my knee has pain today", "concern"],
    ["sir mein dard hai", "concern"],
    ["mujhe chakkar aa rahe hain", "concern"],
    ["तबीयत खराब है", "concern"],
    ["I feel very sad today", "concern"],
  ])("%s -> %s", (text, level) => {
    expect(detectFlag(text)?.level).toBe(level);
  });

  test.each([
    "I was painting the window all morning",
    "I fell asleep on the sofa after lunch",
    "my fellow walker brought sweets",
    "it was a lovely day, I walked in the garden",
    "can you help me remember a song",
    "Aaj subah nashte mein poha khaya",
    "आज मैंने चाय पी",
    "",
  ])("no flag: %s", (text) => {
    expect(detectFlag(text)).toBeNull();
  });

  test("urgent beats concern when both appear", () => {
    expect(detectFlag("I fell down and there is pain")?.level).toBe("urgent");
  });
});

describe("alerts", () => {
  test("urgent tells family and doctor, concern tells family only", () => {
    expect(whoToTell("urgent", "Meena", "Dr. Mehta")).toEqual(["Meena", "Dr. Mehta"]);
    expect(whoToTell("concern", "Meena", "Dr. Mehta")).toEqual(["Meena"]);
  });
  test("the alert is marked as not sent and keeps the heard words short", () => {
    const a = makeAlert({ level: "urgent", reason: "a fall" }, "x".repeat(500), ["Meena"], 5);
    expect(a.sent).toBe(false);
    expect(a.heard.length).toBe(160);
    expect(a.ts).toBe(5);
  });
});
