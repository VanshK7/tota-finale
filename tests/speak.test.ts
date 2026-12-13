import { beforeAll, describe, expect, test } from "bun:test";

type Phase = "speaking-wait" | "speaking" | "idle";

class FakeAudio {
  src = ""; duration = 1; onended: (() => void) | null = null; onerror: (() => void) | null = null;
  played: string[] = [];
  pause() { /* no-op */ }
  dispatchEvent() { this.onended?.(); return true; }
  play() { this.played.push(this.src); setTimeout(() => this.onended?.(), 5); return Promise.resolve(); }
}

let speak: typeof import("../lib/audio").speak;
let stopSpeaking: typeof import("../lib/audio").stopSpeaking;
let player: () => FakeAudio;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  g.window = {}; g.document = {}; g.Audio = FakeAudio;
  g.fetch = async () => ({ ok: true, json: async () => ({ "hi-IN|namaste": "/audio/a.mp3", "hi-IN|second": "/audio/b.mp3" }) });
  const a = await import("../lib/audio");
  speak = a.speak; stopSpeaking = a.stopSpeaking;
  player = () => a.player as unknown as FakeAudio;
});

const run = (text: string) => {
  const phases: Phase[] = [];
  const done = speak(text, "hi", (p) => phases.push(p));
  return { phases, done };
};

describe("speak cancellation", () => {
  test("a line that runs its course resolves true and ends idle", async () => {
    const { phases, done } = run("namaste");
    expect(await done).toBe(true);
    expect(phases).toEqual(["speaking-wait", "speaking", "idle"]);
    expect(player().played).toContain("/audio/a.mp3");
  });

  test("stopSpeaking while the line is still loading cancels it, and the phase is released", async () => {
    const before = player().played.length;
    const { phases, done } = run("namaste");
    stopSpeaking();
    expect(await done).toBe(false);
    expect(player().played.length).toBe(before);
    expect(phases.at(-1)).toBe("idle");
  });

  test("a newer line replaces an older one without the older one touching the phase", async () => {
    const first = run("namaste");
    const second = run("second");
    expect(await first.done).toBe(false);
    expect(await second.done).toBe(true);
    expect(first.phases).toEqual(["speaking-wait"]);
    expect(second.phases.at(-1)).toBe("idle");
  });
});
