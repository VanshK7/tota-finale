import { describe, expect, test } from "bun:test";
import { detectFlag, makeAlert, reasonText, whoToTell } from "../lib/safety";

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
    ["I fell in the bathroom", "urgent"],
    ["I just fell off the bed", "urgent"],
    ["main gir gai", "urgent"],
    ["मैं गिर पड़े", "urgent"],
    ["I have trouble breathing", "urgent"],
    ["I cant breathe", "urgent"],
    ["I can\u2019t breathe", "urgent"],
    ["साँस फूल रही है", "urgent"],
    ["सांस लेने में तकलीफ हो रही है", "urgent"],
    ["I want to kill myself", "urgent"],
    ["I don't want to live anymore", "urgent"],
    ["suicide", "urgent"],
    ["आत्महत्या", "urgent"],
    ["मुझे अब नहीं जीना", "urgent"],
    ["jeene ka man nahi hai", "urgent"],
    ["I am fainting", "urgent"],
    ["I passed out", "urgent"],
    ["pain in my chest", "urgent"],
    ["my chest is hurting", "urgent"],
    ["सीने में बहुत दर्द है", "urgent"],
    ["seene mein tez dard hai", "urgent"],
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
    "There is a faint smell of jasmine",
    "Subah park ka ek chakkar lagaya",
    "सुबह पार्क का एक चक्कर लगाया",
    "I can't remember the actor's name",
    "Us film ka naam bhool gaya",
    "It slipped my mind",
    "No pain today",
    "Aaj koi dard nahi hai",
    "mera dard nahi hai ab",
    "Main akela nahi gaya",
    "I don't have chest pain",
    "",
  ])("no flag: %s", (text) => {
    expect(detectFlag(text)).toBeNull();
  });

  test.each([
    ["No one is home, I fell down", "urgent"],
    ["I don't know, I want to kill myself", "urgent"],
    ["No one cares, I want to die", "urgent"],
    ["कोई नहीं है, बचाओ", "urgent"],
    ["main gir gaya, nahi uth pa raha", "urgent"],
    ["I am not okay, I can't breathe", "urgent"],
    ["mujhe chot lag gayi", "urgent"],
    ["मुझे चोट लग गई", "urgent"],
    ["I am having a heart attack", "urgent"],
    ["मेरा सीना भारी लग रहा है", "urgent"],
    ["मैं बहुत अकेला हूँ", "concern"],
    ["मैं अकेली हूं", "concern"],
    ["meri kamar dukh rahi hai", "concern"],
    ["मेरी कमर दुख रही है", "concern"],
  ])("regression: %s -> %s", (text, level) => {
    expect(detectFlag(text)?.level).toBe(level);
  });

  test.each([
    "I was painting the old chest",
    "My treasure chest has painted flowers",
    "These chestnuts are heavy",
    "I fell in love with that song",
    "I don't have chest pain",
    "chest pain nahi hai",
  ])("regression, no flag: %s", (text) => {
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

describe("review fixes: phrases that used to slip past", () => {
  const urgent = ["I fell out of bed", "I have fallen in the kitchen", "I've fallen", "I am choking on my food", "I cannot swallow my water", "please help me", "call an ambulance", "madad kijiye", "I never had chest pain like this", "I am not feeling well chest pain", "I want to hurt myself", "main mar jana chahta hoon"];
  for (const t of urgent) test("urgent: " + t, () => expect(detectFlag(t)?.level).toBe("urgent"));
  const concern = ["I am not feeling well today", "I do not feel well", "I have a terrible headache", "mujhe bahut bukhar hai", "koi dard ho raha hai"];
  for (const t of concern) test("concern: " + t, () => expect(detectFlag(t)).not.toBeNull());
  const fine = ["I fell out with my brother years ago", "I fell asleep early", "can you help me with my phone", "no chest pain today", "koi dard nahi hai", "I have fallen in love with this song", "don't have any pain"];
  for (const t of fine) test("not flagged: " + t, () => expect(detectFlag(t)).toBeNull());
});

describe("reasonText", () => {
  test("shows every detected reason in Hindi and Hinglish, and keeps English as the prompt text", () => {
    const f = detectFlag("main gir gaya");
    expect(f?.reason).toBe("a fall");
    expect(reasonText("a fall", "hi")).toBe("गिरना");
    expect(reasonText("a fall", "hinglish")).toBe("girna");
    expect(reasonText("a fall", "en")).toBe("a fall");
  });
  test("passes an unknown stored reason through unchanged", () => {
    expect(reasonText("toString", "hi")).toBe("toString");
  });
});
