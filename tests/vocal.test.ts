import { describe, expect, test } from "bun:test";
import { pitchOf, trackFrames, pitchSpan, loudnessSpanDb, cleanPitch, steadinessDb } from "../lib/vocal";

const SR = 16000;
/* A voice-like tone: a few harmonics, optional glide and loudness curve. */
function tone(secs: number, f0: (t: number) => number, amp: (t: number) => number = () => 0.3): Float32Array {
  const n = Math.round(secs * SR), out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    phase += (2 * Math.PI * f0(t)) / SR;
    out[i] = amp(t) * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase)) / 1.75;
  }
  return out;
}

describe("pitchOf", () => {
  test("finds the fundamental within a semitone", () => {
    for (const f of [110, 180, 260]) {
      const w = tone(0.04, () => f);
      const got = pitchOf(w, SR)!;
      expect(Math.abs(12 * Math.log2(got / f))).toBeLessThan(0.5);
    }
  });
  test("silence and noise give no pitch", () => {
    expect(pitchOf(new Float32Array(640), SR)).toBeNull();
    const noise = Float32Array.from({ length: 640 }, () => (Math.random() * 2 - 1) * 0.3);
    expect(pitchOf(noise, SR)).toBeNull();
  });
});

describe("pitchSpan", () => {
  test("a flat voice moves almost nothing", () => {
    const f = trackFrames(tone(3, () => 150), SR).map((x) => x.f0);
    expect(pitchSpan(f)).toBeLessThan(1);
  });
  test("a glide over one octave reads about 9 to 12 semitones", () => {
    const f = trackFrames(tone(3, (t) => 120 * 2 ** (t / 3)), SR).map((x) => x.f0);
    const s = pitchSpan(f);
    expect(s).toBeGreaterThan(8);
    expect(s).toBeLessThan(12.5);
  });
  test("one octave-error window does not inflate the span", () => {
    const f = trackFrames(tone(3, () => 150), SR).map((x) => x.f0);
    f[20] = 300; f[21] = 75;
    expect(pitchSpan(f)).toBeLessThan(1);
  });
  test("too little voiced audio reads as zero, not as a guess", () => {
    expect(pitchSpan([150, 151, null, null, 150])).toBe(0);
  });
  test("cleanPitch drops a lone voiced window", () => {
    expect(cleanPitch([null, 150, null, null, 150, 151, 150, 151, null])).toEqual([150, 151, 150, 151]);
  });
});

describe("loudnessSpanDb", () => {
  test("steady loudness is a small span, a swell is a large one", () => {
    const steady = loudnessSpanDb(trackFrames(tone(3, () => 150, () => 0.3), SR));
    const swell = loudnessSpanDb(trackFrames(tone(3, () => 150, (t) => 0.05 + 0.3 * (t / 3)), SR));
    expect(steady).toBeLessThan(2);
    expect(swell).toBeGreaterThan(8);
  });
  test("a long silent tail does not count as a swing", () => {
    const talk = tone(1.5, () => 150), tail = new Float32Array(SR * 4);
    const all = new Float32Array(talk.length + tail.length); all.set(talk); all.set(tail, talk.length);
    expect(loudnessSpanDb(trackFrames(all, SR))).toBeLessThan(2);
  });
});

describe("steadinessDb", () => {
  test("a held level is steadier than a wobbling one", () => {
    const flat = Array.from({ length: 80 }, () => 0.2);
    const wob = Array.from({ length: 80 }, (_, i) => 0.2 * (1 + 0.5 * Math.sin(i / 2)));
    expect(steadinessDb(flat)!).toBeLessThan(0.5);
    expect(steadinessDb(wob)!).toBeGreaterThan(steadinessDb(flat)!);
  });
  test("ignores the swell in and the fade out", () => {
    const hold = Array.from({ length: 100 }, (_, i) => (i < 15 ? 0.02 + i * 0.012 : i > 85 ? 0.2 - (i - 85) * 0.012 : 0.2));
    expect(steadinessDb(hold)!).toBeLessThan(1);
  });
  test("a very short hold is not judged", () => {
    expect(steadinessDb([0.2, 0.2, 0.2])).toBeNull();
  });
});
