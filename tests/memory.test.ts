import { describe, expect, test } from "bun:test";
import { candidates, fromChat, grounded, isSensitive, peopleGraph, type MemLike } from "../lib/memory";

const mem = (o: Partial<MemLike> & { fact: string }): MemLike => ({ kind: "family", src: "family", who: "x", ...o });

describe("grounded", () => {
  test("a quote from what was said passes", () => {
    expect(grounded("mera kutta Moti", "haan mera kutta Moti bahut pyara hai")).toBe(true);
  });
  test("a paraphrase or invented quote fails", () => {
    expect(grounded("he owns a golden retriever", "I like tea in the morning")).toBe(false);
  });
  test("a one-word quote is not enough", () => {
    expect(grounded("Moti", "Moti")).toBe(false);
  });
});

describe("isSensitive", () => {
  test.each(["His wife died last year", "meri patni guzar gayi", "पिताजी का निधन हो गया", "took a loan from the bank", "went to the hospital"])("%s", (t) => {
    expect(isSensitive(t)).toBe(true);
  });
  test.each(["Likes poha for breakfast", "Daughter Meena calls on Sunday", "मुझे चाय पसंद है", "my fellow walker"])("%s is fine", (t) => {
    expect(isSensitive(t)).toBe(false);
  });
});

describe("fromChat", () => {
  const found = [{ fact: "Has a dog named Moti", kind: "family", quote: "mera kutta Moti", about: ["Moti"] }];
  test("adds a grounded memory, ready to be used", () => {
    const out = fromChat(found, "mera kutta Moti sone gaya", [], 9);
    expect(out.length).toBe(1);
    expect(out[0].kept).toBe(true);
    expect(out[0].src).toBe("talk");
    expect(out[0].about).toEqual(["Moti"]);
  });
  test("drops a memory whose quote was not said", () => {
    expect(fromChat(found, "I had tea", [], 9)).toEqual([]);
  });
  test("drops a near duplicate of something already known", () => {
    expect(fromChat(found, "mera kutta Moti", [mem({ fact: "Has a dog named Moti" })], 9)).toEqual([]);
  });
  test("pain or a fall is never stored as a memory", () => {
    const out = fromChat([{ fact: "Has been having a lot of knee pain", kind: "other", quote: "my knee has been paining a lot", about: [] }], "my knee has been paining a lot, dard bahut hai", [], 9);
    expect(out).toEqual([]);
  });
  test("a sensitive memory is stored but never kept for use", () => {
    const out = fromChat([{ fact: "Wife passed away last year", kind: "family", quote: "meri wife passed away last year", about: [] }], "meri wife passed away last year", [], 9);
    expect(out[0].sensitive).toBe(true);
    expect(out[0].kept).toBe(false);
    expect(candidates(out)).toEqual([]);
  });
});

describe("candidates", () => {
  test("family notes and kept chat memories qualify; doctor, health and sensitive do not", () => {
    const list: MemLike[] = [
      mem({ fact: "Loves Kishore Kumar songs" }),
      mem({ fact: "Dr. Mehta: walk daily", src: "doctor", kind: "health" }),
      mem({ fact: "Daughter visited", src: "talk", kept: true }),
      mem({ fact: "Told about a thing", src: "talk" }),
      mem({ fact: "Husband died in 2010", src: "family" }),
      mem({ fact: "Takes a pill at 8", kind: "health" }),
    ];
    expect(candidates(list).map((c) => c.idx)).toEqual([0, 2]);
  });
});

describe("peopleGraph", () => {
  test("counts mentions per person and skips sensitive memories", () => {
    const g = peopleGraph([
      mem({ fact: "Aarav studies in Bengaluru", about: ["Aarav"] }),
      mem({ fact: "Aarav has an exam", about: ["aarav", "Meena"] }),
      mem({ fact: "Meena's fight", about: ["Meena"], sensitive: true }),
    ]);
    expect(g[0]).toMatchObject({ name: "Aarav", count: 2 });
    expect(g.find((p) => p.name === "Meena")?.count).toBe(1);
  });
});
