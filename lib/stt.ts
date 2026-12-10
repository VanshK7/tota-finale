/* Realtime speech to text (P0 item 2), client side.

   The old path recorded a clip, uploaded it, and waited 3 to 8.7 s for a
   transcript. This streams 16 kHz linear16 audio straight from an AudioWorklet
   into the backend's /ws/stt socket, which relays it to Sarvam, so partials
   arrive while the person is still talking and the final lands ~370 ms after the
   last chunk.

   Two things it has to get right:
   - The Sarvam key never reaches the browser. The client asks the gated
     /api/wstoken for a 120 second ticket and opens the socket with it.
   - A WebSocket cannot go through the Vercel proxy, so the socket connects to the
     Modal host directly. WSS_HOST is public, not a secret.
   Not wired into the mic path yet: this module is staged so the integration is a
   small change once it is tested in the app. */

import { getMic } from "./audio";

export const WSS_HOST = "vanshkharidia7--tota-finale-web-in.ap-south.modal.run";

/* One frame every 100 ms: small enough that the server's VAD reacts promptly,
   large enough that the socket is not chatty. */
const FRAME_MS = 100;
const SAMPLE_RATE = 16000;

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1600); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor("toto-tap", Tap);`;

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function toInt16(f32: Float32Array): Uint8Array {
  const out = new Uint8Array(f32.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < f32.length; i++) {
    const v = Math.max(-1, Math.min(1, f32[i]));
    view.setInt16(i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return out;
}

export type Stt = {
  /* Resolves with the final transcript, or "" if the socket failed. */
  done: Promise<string>;
  /* Ask for the turn to end now: the client's own silence detection already
     decided the person stopped, so this is what keeps the 2800 ms tolerance from
     costing 2800 ms of waiting. */
  stop: () => void;
};

export async function startSTT(
  lang: string,
  onPartial: (text: string) => void,
  onFinal?: (text: string) => void,
): Promise<Stt> {
  /* The ticket request can hit a container that predates the route during a
     deploy, which answers 405, so it is retried rather than treated as fatal. */
  let ticket = "";
  for (let attempt = 0; attempt < 4 && !ticket; attempt++) {
    try {
      const r = await fetch("/api/wstoken", { method: "POST" });
      if (r.ok) ticket = ((await r.json()) as { t?: string }).t || "";
    } catch { /* retry */ }
    if (!ticket) await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
  }

  /* One mic for the whole app. lib/audio caches the stream getMic() returns and
     the recorder uses the same one, so a turn never holds two getUserMedia
     handles on the same device. Never stop its tracks here: the recorder is
     still using them. */
  const stream = await getMic();
  const ac = new AudioContext({ sampleRate: SAMPLE_RATE });
  const src = ac.createMediaStreamSource(stream);
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
  await ac.audioWorklet.addModule(url);
  const tap = new AudioWorkletNode(ac, "toto-tap");
  src.connect(tap);

  let ws: WebSocket | null = null;
  let closed = false;
  let resolveDone: (t: string) => void = () => {};
  const done = new Promise<string>((res) => { resolveDone = res; });

  const cleanup = () => {
    if (closed) return;
    closed = true;
    try { tap.disconnect(); } catch { /* ignore */ }
    try { src.disconnect(); } catch { /* ignore */ }
    try { ac.close(); } catch { /* ignore */ }
    URL.revokeObjectURL(url);
    try { ws?.close(); } catch { /* ignore */ }
  };

  const stop = () => {
    try { ws?.send(JSON.stringify({ event: "end" })); } catch { /* ignore */ }
  };

  if (!ticket || typeof WebSocket === "undefined") {
    cleanup();
    resolveDone("");
    return { done, stop: () => {} };
  }

  ws = new WebSocket(`wss://${WSS_HOST}/ws/stt?t=${encodeURIComponent(ticket)}&lang=${encodeURIComponent(lang)}`);
  ws.onmessage = (ev) => {
    let m: { event?: string; type?: string; text?: string } = {};
    try { m = JSON.parse(String(ev.data)); } catch { return; }
    const kind = m.event || m.type;
    if (kind === "transcript.partial" && m.text) onPartial(m.text);
    else if (kind === "transcript.final") {
      const text = m.text || "";
      onFinal?.(text);
      cleanup();
      resolveDone(text);
    } else if (kind === "error") {
      cleanup();
      resolveDone("");
    }
  };
  ws.onerror = () => { cleanup(); resolveDone(""); };
  ws.onclose = () => { if (!closed) { cleanup(); resolveDone(""); } };

  let pending: Uint8Array[] = [];
  tap.port.onmessage = (ev) => {
    const f32 = ev.data as Float32Array;
    pending.push(toInt16(f32));
    if (ws && ws.readyState === WebSocket.OPEN) {
      for (const p of pending) ws.send(JSON.stringify({ event: "audio_input", audio: b64(p) }));
      pending = [];
    }
  };
  ws.onopen = () => {
    for (const p of pending) ws!.send(JSON.stringify({ event: "audio_input", audio: b64(p) }));
    pending = [];
  };

  /* A stuck socket must not hold the turn forever. */
  setTimeout(() => { if (!closed) { cleanup(); resolveDone(""); } }, 60000);
  return { done, stop };
}
