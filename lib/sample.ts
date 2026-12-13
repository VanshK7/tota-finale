"use client";

/* Recorded voice clips that stand in for the microphone, so an exercise can be shown
   without anyone performing it. A clip plays through a MediaStream, the same shape
   getMic() returns, so the level meter, pitch tracking and recorder read it exactly
   as they read a live voice. Nothing downstream knows the difference. */

export type SampleName = "aaah" | "melody";
export const SAMPLE_URL: Record<SampleName, string> = { aaah: "/samples/aaah.mp3", melody: "/samples/melody.mp3" };

/* record() calibrates its noise floor on the first 600 ms, so a clip that is already
   voiced there would read as the room. The clip starts after that. */
export const SAMPLE_LEAD_MS = 800;

export type Sample = {
  stream: MediaStream;
  durMs: number;
  /* Start the clip after leadMs. maxMs cuts it short. Plays through the speakers too. */
  play: (leadMs: number, maxMs?: number) => void;
  stop: () => void;
  close: () => void;
};

const fetched = new Map<SampleName, ArrayBuffer>();

/* Call from the tap itself: the AudioContext is made and resumed before the first await,
   which is what iOS and Safari need to let it run. */
export async function openSample(name: SampleName): Promise<Sample> {
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctor();
  ctx.resume().catch((e) => console.warn("audio resume failed", e));
  try {
    let bytes = fetched.get(name);
    if (!bytes) {
      const r = await fetch(SAMPLE_URL[name]);
      if (!r.ok) throw new Error("sample " + name + " " + r.status);
      bytes = await r.arrayBuffer();
      fetched.set(name, bytes);
    }
    // decodeAudioData detaches the buffer it is given, so each open decodes a copy.
    const buffer = await ctx.decodeAudioData(bytes.slice(0));
    const dest = ctx.createMediaStreamDestination();
    let current: AudioBufferSourceNode | null = null;
    const stop = () => {
      if (!current) return;
      try { current.stop(); } catch { /* never started or already ended */ }
      current.disconnect();
      current = null;
    };
    return {
      stream: dest.stream,
      durMs: Math.round(buffer.duration * 1000),
      play: (leadMs, maxMs) => {
        stop();
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(dest);
        src.connect(ctx.destination);
        const at = ctx.currentTime + leadMs / 1000;
        src.start(at);
        if (maxMs !== undefined) src.stop(at + maxMs / 1000);
        current = src;
      },
      stop,
      close: () => { stop(); ctx.close().catch(() => undefined); },
    };
  } catch (e) {
    ctx.close().catch(() => undefined);
    throw e;
  }
}
