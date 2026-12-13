/* Voice measurements shared by Melody Voice, Voice Movement and the sustained
   "aaah". Everything here is a pure function of samples, so it is tested with
   synthetic signals. None of it is calibrated: a phone microphone's gain is
   unknown, so loudness is only ever compared with itself inside one recording,
   and every number that reaches a report is labelled approximate. */

export type Frame = { rms: number; f0: number | null };

export const rmsOf = (buf: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / Math.max(1, buf.length));
};

/* Fundamental of one short window by normalised autocorrelation, 70 to 400 Hz.
   The first strong peak wins, which avoids locking onto a harmonic. Null when the
   window is quiet or not clearly periodic. */
export function pitchOf(buf: Float32Array, sr: number, minRms = 0.015): number | null {
  if (rmsOf(buf) < minRms) return null;
  /* A phone microphone often carries a constant offset, which would bias the autocorrelation. */
  let mean = 0;
  for (let i = 0; i < buf.length; i++) mean += buf[i];
  mean /= buf.length;
  if (Math.abs(mean) > 1e-4) { const c = new Float32Array(buf.length); for (let i = 0; i < buf.length; i++) c[i] = buf[i] - mean; buf = c; }
  const minD = Math.max(2, Math.floor(sr / 400)), maxD = Math.min(Math.floor(sr / 70), (buf.length >> 1) - 1);
  if (maxD <= minD + 1) return null;
  const r = new Float64Array(maxD + 2);
  for (let d = 0; d <= maxD + 1; d++) {
    let s = 0;
    for (let i = 0; i < buf.length - d; i++) s += buf[i] * buf[i + d];
    r[d] = s;
  }
  if (r[0] <= 0) return null;
  const at = (d: number) => r[d] / r[0];
  const refine = (d: number) => {
    const a = at(d - 1), b = at(d), c = at(d + 1), den = a - 2 * b + c;
    return den === 0 ? d : d + (0.5 * (a - c)) / den;
  };
  let best = -1, bestV = 0, prev = at(minD);
  for (let d = minD + 1; d <= maxD; d++) {
    const v = at(d), nxt = at(d + 1);
    if (v > prev && v >= nxt) {
      if (v > 0.55) return sr / refine(d);
      if (v > bestV) { bestV = v; best = d; }
    }
    prev = v;
  }
  return best > 0 && bestV > 0.4 ? sr / refine(best) : null;
}

/* A recording cut into 40 ms windows, one every 20 ms,, each with its loudness and pitch. */
export function trackFrames(data: Float32Array, sr: number, minRms = 0.003): Frame[] {
  const frame = Math.round(sr * 0.04), hop = Math.round(sr * 0.02);
  const out: Frame[] = [];
  for (let i = 0; i + frame <= data.length; i += hop) {
    const w = data.subarray(i, i + frame);
    out.push({ rms: rmsOf(w), f0: pitchOf(w, sr, minRms) });
  }
  return out;
}

const percentile = (xs: number[], p: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))];
};
export const median = (xs: number[]): number => percentile(xs, 0.5);
const semis = (a: number, b: number) => 12 * Math.log2(a / b);

/* Pitch values worth trusting. A single window that jumps an octave is a tracking
   error, not a voice, so any value more than 5 semitones from the median of its
   neighbours goes, and a voiced stretch shorter than 3 windows goes too. */
export function cleanPitch(track: (number | null)[]): number[] {
  const kept: (number | null)[] = track.map((f, i) => {
    if (f == null) return null;
    const near = track.slice(Math.max(0, i - 3), i + 4).filter((x): x is number => x != null);
    return near.length >= 3 && Math.abs(semis(f, median(near))) <= 5 ? f : null;
  });
  const out: number[] = [];
  let run: number[] = [];
  const flush = () => { if (run.length >= 3) out.push(...run); run = []; };
  for (const f of kept) { if (f == null) flush(); else run.push(f); }
  flush();
  return out;
}

/* How far the voice moved, in semitones, between its lower and upper percentile.
   Zero when there is too little clean pitch to say. */
export function pitchSpan(track: (number | null)[], lo = 0.1, hi = 0.9, minFrames = 8): number {
  const f = cleanPitch(track);
  if (f.length < minFrames) return 0;
  return Math.round(semis(percentile(f, hi), Math.max(1e-6, percentile(f, lo))) * 10) / 10;
}

/* Frames that count as speech: louder than a fraction of the loudest part, never of
   the median, so a long quiet tail cannot read as a huge swing. */
export function voicedLoudness(frames: Frame[]): number[] {
  const gate = Math.max(percentile(frames.map((x) => x.rms), 0.95) * 0.12, 0.002);
  return frames.filter((x) => x.rms > gate).map((x) => x.rms);
}

/* Loudness span in dB between the lower and upper percentile of voiced frames. */
export function loudnessSpanDb(frames: Frame[], lo = 0.1, hi = 0.9, minFrames = 4): number {
  const l = voicedLoudness(frames);
  if (l.length < minFrames) return 0;
  return Math.round(20 * Math.log10(percentile(l, hi) / Math.max(1e-6, percentile(l, lo))) * 10) / 10;
}

/* Steadiness of a held sound: the spread of its loudness in dB, standard
   deviation, over the middle of the hold. Smaller is steadier. The first and last
   fifth are dropped because a voice always swells in and fades out. Null when the
   hold was too short to judge. */
export function steadinessDb(levels: number[]): number | null {
  const n = levels.length, cut = Math.floor(n * 0.2);
  const mid = levels.slice(cut, n - cut).filter((x) => x > 0);
  if (mid.length < 10) return null;
  const db = mid.map((x) => 20 * Math.log10(x));
  const mean = db.reduce((a, b) => a + b, 0) / db.length;
  const sd = Math.sqrt(db.reduce((a, b) => a + (b - mean) ** 2, 0) / db.length);
  return Math.round(sd * 10) / 10;
}
