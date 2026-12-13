import { describe, expect, test } from "bun:test";
import { EVERYDAY, freshSitting, planBeat, recordBeat, MEMORY_GAP_TURNS, type Beat, type Ledger, type MemCand, type Part, type Sitting } from "../lib/planner";

const mems: MemCand[] = [
  { key: "daughter", idx: 0 },
  { key: "grandson", idx: 1 },
  { key: "sweets", idx: 2 },
];

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function run(turns: number, seed: number, day = "2026-12-13", part: Part = "morning", startLedger: Ledger = {}, pool: MemCand[] = mems) {
  const rand = lcg(seed);
  let sitting: Sitting = freshSitting();
  let ledger = startLedger;
  const beats: Beat[] = [];
  for (let n = 0; n < turns; n++) {
    const b = planBeat({ part, day, heard: n > 0, mems: pool, ledger, sitting, rand });
    beats.push(b);
    ({ sitting, ledger } = recordBeat(b, pool, day, sitting, ledger));
  }
  return { beats, ledger, sitting };
}

describe("planBeat", () => {
  test("the first beat is light small talk for the time of day, never a deep topic", () => {
    for (const part of ["morning", "afternoon", "evening", "night"] as const) {
      for (let seed = 1; seed <= 60; seed++) {
        const b = run(1, seed, "2026-12-13", part, {}, []).beats[0];
        expect(b.kind).toBe("opener");
        if (b.kind === "opener") {
          expect(b.topic.parts).toContain(part);
          expect(b.topic.light).toBe(true);
        }
      }
    }
  });

  test("a sitting can open with a remembered thing, and then greets first", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) kinds.add(run(1, seed * 40503, "2026-12-13", "morning", {}, [{ key: "daughter visited", idx: 0 }]).beats[0].kind);
    expect(kinds).toEqual(new Set(["opener", "memory"]));
  });

  test("deeper topics still come up after the opener", () => {
    const deep = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      run(12, seed, "2026-12-13", "morning").beats.forEach((b) => { if (b.kind === "everyday" && !b.topic.light) deep.add(b.topic.key); });
    }
    expect(deep.size).toBeGreaterThan(3);
  });

  test("never two memory beats in a row, across many sittings", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { beats } = run(20, seed);
      for (let n = 1; n < beats.length; n++) expect(beats[n].kind === "memory" && beats[n - 1].kind === "memory").toBe(false);
    }
  });

  test("memories are rationed: a gap between any two, and none repeats in a sitting", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { beats } = run(24, seed);
      const seen: number[] = [];
      let lastAt = -99;
      beats.forEach((b, n) => {
        if (b.kind !== "memory") return;
        seen.push(b.idx);
        expect(n - lastAt).toBeGreaterThan(MEMORY_GAP_TURNS - 1);
        lastAt = n;
      });
      expect(new Set(seen).size).toBe(seen.length);
    }
  });

  test("a memory already asked today is not asked again today", () => {
    const ledger: Ledger = { daughter: { day: "2026-12-13", n: 1 }, grandson: { day: "2026-12-13", n: 1 }, sweets: { day: "2026-12-13", n: 1 } };
    for (let seed = 1; seed <= 100; seed++) {
      const { beats } = run(20, seed, "2026-12-13", "morning", ledger);
      expect(beats.some((b) => b.kind === "memory")).toBe(false);
    }
  });

  test("a memory not asked for days can come back tomorrow", () => {
    const ledger: Ledger = { daughter: { day: "2026-12-10", n: 3 }, grandson: { day: "2026-12-10", n: 3 }, sweets: { day: "2026-12-10", n: 3 } };
    let any = false;
    for (let seed = 1; seed <= 100 && !any; seed++) any = run(12, seed, "2026-12-13", "morning", ledger).beats.some((b) => b.kind === "memory");
    expect(any).toBe(true);
  });

  test("no follow-up when nothing was heard", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rand = lcg(seed);
      const sitting: Sitting = { ...freshSitting(), turn: 1, kinds: ["opener"], keys: ["breakfast"] };
      const b = planBeat({ part: "morning", day: "2026-12-13", heard: false, mems, ledger: {}, sitting, rand });
      expect(b.kind).not.toBe("followup");
    }
  });

  test("never three follow-ups in a row", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { beats } = run(24, seed);
      for (let n = 2; n < beats.length; n++) expect(beats[n].kind === "followup" && beats[n - 1].kind === "followup" && beats[n - 2].kind === "followup").toBe(false);
    }
  });

  test("an exercise is offered after a few turns, spaced out, at most twice", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { beats } = run(24, seed);
      const at = beats.map((b, n) => (b.kind === "offer" ? n : -1)).filter((n) => n >= 0);
      expect(at.length).toBeGreaterThan(0);
      expect(at.length).toBeLessThanOrEqual(2);
      expect(at[0]).toBeGreaterThanOrEqual(3);
      for (let n = 1; n < at.length; n++) expect(at[n] - at[n - 1]).toBeGreaterThanOrEqual(6);
    }
  });

  test("once the person says no, no more offers this sitting", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rand = lcg(seed);
      let sitting: Sitting = { ...freshSitting(), declined: true };
      let ledger: Ledger = {};
      for (let n = 0; n < 20; n++) {
        const b = planBeat({ part: "morning", day: "2026-12-13", heard: n > 0, mems, ledger, sitting, rand });
        expect(b.kind).not.toBe("offer");
        ({ sitting, ledger } = recordBeat(b, mems, "2026-12-13", sitting, ledger));
      }
    }
  });

  test("everyday topics do not repeat within a sitting", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const { beats } = run(14, seed, "2026-12-13", "morning");
      const keys = beats.flatMap((b) => (b.kind === "opener" || b.kind === "everyday" ? [b.topic.key] : []));
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  test("the mix over many turns is mostly everyday, with memories and follow-ups both present", () => {
    const count = { everyday: 0, memory: 0, followup: 0 };
    for (let seed = 1; seed <= 300; seed++) {
      run(12, seed).beats.forEach((b) => { if (b.kind === "everyday" || b.kind === "opener") count.everyday++; else if (b.kind === "memory") count.memory++; else if (b.kind === "followup") count.followup++; });
    }
    const total = count.everyday + count.memory + count.followup;
    expect(count.everyday / total).toBeGreaterThan(0.35);
    expect(count.memory / total).toBeGreaterThan(0.12);
    expect(count.followup / total).toBeGreaterThan(0.12);
  });

  test("with no memories, the planner still asks everyday questions", () => {
    const rand = lcg(7);
    let sitting = freshSitting(); let ledger: Ledger = {};
    for (let n = 0; n < 12; n++) {
      const b = planBeat({ part: "evening", day: "2026-12-13", heard: true, mems: [], ledger, sitting, rand });
      expect(b.kind).not.toBe("memory");
      ({ sitting, ledger } = recordBeat(b, [], "2026-12-13", sitting, ledger));
    }
  });

  test("every part of the day has at least four topics to choose from", () => {
    for (const p of ["morning", "afternoon", "evening", "night"] as const) {
      expect(EVERYDAY.filter((x) => x.parts.includes(p)).length).toBeGreaterThanOrEqual(4);
    }
  });
});
