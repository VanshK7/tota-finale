import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { OPENERS, partOfDay } from "../lib/talkflow";

type Phase = "speaking-wait" | "speaking" | "idle";

class FakeAudio {
  src = "";
  duration = 1;
  paused = false;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  played: string[] = [];
  pause() { this.paused = true; }
  dispatchEvent() { this.onended?.(); return true; }
  play() {
    this.paused = false;
    this.played.push(this.src);
    setTimeout(() => this.onended?.(), 5);
    return Promise.resolve();
  }
}

let speak: typeof import("../lib/audio").speak;
let stopSpeaking: typeof import("../lib/audio").stopSpeaking;
let player: () => FakeAudio;
let actions: typeof import("../lib/actions");
let store: typeof import("../lib/store");

const expectedOpener = () => OPENERS.en[partOfDay()][0];

let chatReply: {
  reply: string;
  speak: string;
  lang: string;
  mood: string;
  reaction: string;
  topic: string | null;
  memory: never[];
} = {
  reply: "Good morning, Ramesh ji. Which song would you hum today?",
  speak: "Good morning, Ramesh ji. Which song would you hum today?",
  lang: "en",
  mood: "warm",
  reaction: "engaged",
  topic: "song",
  memory: [],
};
let speakStatus = 502;

beforeAll(async () => {
  const g = globalThis as Record<string, unknown>;
  g.window = { dispatchEvent() {}, addEventListener() {}, removeEventListener() {}, location: { search: "" } };
  g.document = { getElementById: () => null, documentElement: { style: { setProperty() {} } } };
  g.Audio = FakeAudio;
  g.fetch = async (url: string) => {
    if (url.includes("/audio/manifest.json")) {
      const opener = expectedOpener();
      return {
        ok: true,
        status: 200,
        json: async () => ({
          "hi-IN|namaste": "/audio/a.mp3",
          "hi-IN|second": "/audio/b.mp3",
          ["en-IN|" + opener]: "/audio/opener-en.mp3",
        }),
      };
    }
    if (url.includes("/api/chat")) {
      return { ok: true, status: 200, json: async () => chatReply };
    }
    if (url.includes("/api/speak")) {
      if (speakStatus !== 200) {
        return { ok: false, status: speakStatus, json: async () => ({ error: "No credits available." }) };
      }
      return { ok: true, status: 200, json: async () => ({ audio: "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=" }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  store = await import("../lib/store");
  const a = await import("../lib/audio");
  speak = a.speak;
  stopSpeaking = a.stopSpeaking;
  player = () => a.player as unknown as FakeAudio;
  actions = await import("../lib/actions");
});

const realRandom = Math.random;
/* A sitting opens with a remembered thing on a random draw; these tests are about the scripted opener. */
afterEach(() => { Math.random = realRandom; });

beforeEach(() => {
  Math.random = () => 0.99;
  const st = store.getStore();
  st.S.lang = "en";
  st.S.onboarded = true;
  st.S.quiet = false;
  st.S.chat = [];
  st.ui.tab = "today";
  st.ui.sub = null;
  st.ui.say = null;
  st.ui.scripted = false;
  st.ui.scriptWhy = "";
  st.ui.phase = "idle";
  st.toasts = [];
  speakStatus = 502;
  chatReply = {
    reply: "Good morning, Ramesh ji. Which song would you hum today?",
    speak: "Good morning, Ramesh ji. Which song would you hum today?",
    lang: "en",
    mood: "warm",
    reaction: "engaged",
    topic: "song",
    memory: [],
  };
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

describe("voice fallback and audio cancellation", () => {
  test("when live /api/speak fails with 502, startTalk falls back to the static scripted clip with matching text and fallback badge", async () => {
    actions.startTalk();
    await new Promise((r) => setTimeout(r, 80));

    const st = store.getStore();
    const opener = expectedOpener();
    expect(st.ui.scripted).toBe(true);
    expect(st.ui.scriptWhy).toBe("voice unavailable");
    expect(st.ui.say).toBe(opener);
    expect(st.S.chat.at(-1)?.text).toBe(opener);
    expect(st.toasts.length).toBe(0);
    expect(player().played.at(-1)).toBe("/audio/opener-en.mp3");
  });

  test("when live /api/speak succeeds, startTalk keeps the AI line and does not show the fallback badge", async () => {
    speakStatus = 200;
    actions.startTalk();
    await new Promise((r) => setTimeout(r, 80));

    const st = store.getStore();
    expect(st.ui.scripted).toBe(false);
    expect(st.ui.scriptWhy).toBe("");
    expect(st.ui.say).toBe(chatReply.reply);
    expect(st.toasts.length).toBe(0);
    expect(player().played.at(-1)).toStartWith("data:audio/wav;base64,");
  });

  test("stopping Toto mid-speech on a live AI line does not trigger fallback", async () => {
    speakStatus = 200;
    const p = player();
    const origPlay = p.play.bind(p);
    p.play = function () {
      this.paused = false;
      this.played.push(this.src);
      return Promise.resolve();
    };
    try {
      actions.startTalk();
      await new Promise((r) => setTimeout(r, 40));
      expect(store.getStore().ui.phase).toBe("speaking");

      stopSpeaking();
      await new Promise((r) => setTimeout(r, 40));
      const st = store.getStore();
      expect(st.ui.scripted).toBe(false);
      expect(st.ui.say).toBe(chatReply.reply);
      expect(p.played.at(-1)).toStartWith("data:audio/wav;base64,");
    } finally {
      p.play = origPlay;
    }
  });

  test("browser autoplay NotAllowedError shows playback toast and does not trigger fallback", async () => {
    speakStatus = 200;
    const p = player();
    const origPlay = p.play.bind(p);
    p.play = function () {
      this.played.push(this.src);
      return Promise.reject(new DOMException("blocked", "NotAllowedError"));
    };
    try {
      actions.startTalk();
      await new Promise((r) => setTimeout(r, 60));
      const st = store.getStore();
      expect(st.ui.scripted).toBe(false);
      expect(st.ui.say).toBe(chatReply.reply);
      expect(st.toasts.some((t) => t.msg.includes("blocked"))).toBe(true);
    } finally {
      p.play = origPlay;
    }
  });

  test("when live /api/speak fails on a care turn, the care reply stays on screen and warns the user", async () => {
    chatReply = {
      reply: "I am sorry to hear that, Ramesh ji. I have flagged it for Aarav. Please rest.",
      speak: "I am sorry to hear that, Ramesh ji. I have flagged it for Aarav. Please rest.",
      lang: "en",
      mood: "gentle",
      reaction: "engaged",
      topic: null,
      memory: [],
    };
    const st = store.getStore();
    st.ui.flow = { step: "ask" };
    await actions.flowAnswer("my knee hurts a bit", { checked: true });
    await new Promise((r) => setTimeout(r, 40));

    expect(st.ui.scripted).toBe(false);
    expect(st.ui.say).toBe(chatReply.reply);
    expect(st.toasts.some((t) => t.msg.includes("couldn't speak"))).toBe(true);
  });

  test("cancelConversation stops audio that is currently playing", async () => {
    const p = player();
    const origPlay = p.play.bind(p);
    p.play = function () {
      this.paused = false;
      this.played.push(this.src);
      return Promise.resolve();
    };
    try {
      const done = speak(expectedOpener(), "en", actions.setPhase);
      await new Promise((r) => setTimeout(r, 20));
      expect(store.getStore().ui.phase).toBe("speaking");

      actions.cancelConversation();
      expect(await done).toBe(false);
      expect(p.paused).toBe(true);
      expect(store.getStore().ui.phase).toBe("idle");
    } finally {
      p.play = origPlay;
    }
  });
});
