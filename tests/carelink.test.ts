import { describe, expect, test } from "bun:test";
import { IDENTITY_KEY } from "../lib/careTypes";
import {
  ANNOTATE_WINDOW_MS, MAX_PENDING, SNAPSHOT_DEBOUNCE_MS,
  applyPlan, buildSnapshot, createCare, parsePlan,
} from "../lib/care";
import type { CareStorage, Fetch } from "../lib/care";
import { MAX_SNAPSHOT_SESSIONS } from "../lib/careTypes";
import type { CarePlan, RecordingUpload } from "../lib/careTypes";
import { seed } from "../lib/store";
import type { S } from "../lib/store";

type Call = { url: string; method: string; headers: Record<string, string>; body: BodyInit | null | undefined };
type Reply = Response | Error;

const settle = () => new Promise<void>((r) => setImmediate(r));

function rig(opts: { replies?: (call: Call, n: number) => Reply | Promise<Reply>; storage?: CareStorage | null; state?: S } = {}) {
  let clock = 1_000_000;
  let nextId = 1;
  const pending: { id: number; at: number; fn: () => void }[] = [];
  const calls: Call[] = [];
  const warns: string[] = [];
  const state = opts.state ?? { ...seed(), onboarded: true };
  let changed = 0;
  let careRef: ReturnType<typeof createCare> | null = null;
  const fetch: Fetch = async (url, init) => {
    const call: Call = { url, method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body: init.body };
    calls.push(call);
    const reply = await (opts.replies ? opts.replies(call, calls.length) : new Response(null, { status: 204 }));
    if (reply instanceof Error) throw reply;
    return reply;
  };
  const care = createCare({
    fetch,
    storage: opts.storage === undefined ? null : opts.storage,
    now: () => clock,
    random: (n) => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = (i * 7 + 13) % 256; return b; },
    timers: {
      set: (fn, ms) => { const id = nextId++; pending.push({ id, at: clock + ms, fn }); return id; },
      clear: (h) => { const i = pending.findIndex((p) => p.id === h); if (i >= 0) pending.splice(i, 1); },
    },
    day: () => "2026-12-13",
    warn: (m) => warns.push(m),
    host: { state: () => state, changed: () => { changed++; careRef?.scheduleSnapshot(); } },
  });
  careRef = care;
  const advance = async (ms: number) => {
    const end = clock + ms;
    for (;;) {
      pending.sort((a, b) => a.at - b.at);
      const next = pending[0];
      if (!next || next.at > end) break;
      pending.shift(); clock = Math.max(clock, next.at); next.fn(); await settle();
    }
    clock = end; await settle();
  };
  return { care, calls, warns, state, advance, changedCount: () => changed, timers: pending };
}

const enabled = () => Response.json({ enabled: true });
const emptyPlan = () => Response.json({ rev: 0, rx: {}, notes: [] });
/* status + plan answered, everything else handed to `rest` */
const serve = (rest: (call: Call, n: number) => Reply | Promise<Reply>) => (call: Call, n: number): Reply | Promise<Reply> => {
  if (call.url === "/care/status") return enabled();
  if (call.url === "/care/p/plan") return emptyPlan();
  return rest(call, n);
};
const uploads = (calls: Call[]) => calls.filter((c) => c.url === "/care/p/recordings");
const blob = () => new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" });
const rec = (durMs = 3000) => ({ blob: blob(), durMs });

describe("identity", () => {
  test("a random id and a 32-byte base64url token are made once and kept in their own key", async () => {
    const mem = new Map<string, string>();
    const storage: CareStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); }, removeItem: (k) => { mem.delete(k); } };
    const a = rig({ storage }).care.identity();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.id.length).toBeGreaterThanOrEqual(16);
    expect([...mem.keys()]).toEqual([IDENTITY_KEY]);
    expect(IDENTITY_KEY).not.toBe("tota.v3");
    expect(rig({ storage }).care.identity()).toEqual(a);
  });
  test("a broken saved identity is replaced, a failing storage still works for the session", () => {
    const bad: CareStorage = { getItem: () => "not json", setItem: () => { throw new Error("full"); } };
    const r = rig({ storage: bad });
    expect(r.care.identity().token.length).toBe(43);
    expect(r.warns.length).toBe(1);
  });
});

describe("feature detection", () => {
  test("enabled:false turns everything off and drops anything queued", async () => {
    const r = rig({ replies: () => Response.json({ enabled: false }) });
    const annotate = r.care.uploadRecording(rec(), { kind: "aaah" });
    await r.care.start();
    annotate({ note: "x" });
    r.care.uploadRecording(rec(), { kind: "talk" })({});
    r.care.scheduleSnapshot();
    await r.advance(60_000);
    await r.care.pullPlan();
    r.care.flush();
    expect(r.calls.map((c) => c.url)).toEqual(["/care/status"]);
    expect(r.care.pending()).toBe(0);
    expect(r.care.isActive()).toBe(false);
    expect(r.warns.length).toBe(1);
  });
  test("a failed status call also leaves everything off, with one warning", async () => {
    const r = rig({ replies: () => new Error("offline") });
    await r.care.start();
    r.care.uploadRecording(rec(), { kind: "aaah" })({});
    await r.advance(60_000);
    expect(r.calls.length).toBe(1);
    expect(r.warns.length).toBe(1);
  });
  test("a non-200 status call leaves everything off", async () => {
    const r = rig({ replies: () => new Response("nope", { status: 502 }) });
    expect(await r.care.start()).toBe(false);
    expect(r.warns.length).toBe(1);
  });
});

describe("upload queue", () => {
  test("posts audio, meta and localDay with the identity headers", async () => {
    const r = rig({ replies: serve(() => new Response(null, { status: 201 })) });
    await r.care.start();
    const annotate = r.care.uploadRecording(rec(2500), { kind: "read", prompt: "The sun is warm" });
    annotate({ heard: "the sun is warm", note: "Matched 4 of 4 words" });
    await r.advance(0);
    const [call] = uploads(r.calls);
    expect(call.method).toBe("POST");
    expect(call.headers["x-care-id"]).toBe(r.care.identity().id);
    expect(call.headers.authorization).toBe("Bearer " + r.care.identity().token);
    const fd = call.body as FormData;
    expect((fd.get("audio") as Blob).size).toBe(3);
    expect(fd.get("localDay")).toBe("2026-12-13");
    const meta = JSON.parse(String(fd.get("meta"))) as RecordingUpload;
    expect(meta).toEqual({ kind: "read", durMs: 2500, lang: "en", prompt: "The sun is warm", heard: "the sun is warm", note: "Matched 4 of 4 words" });
    expect(r.care.pending()).toBe(0);
  });

  test("a recording waits for its note, and goes by itself when none comes", async () => {
    const r = rig({ replies: serve(() => new Response(null, { status: 201 })) });
    await r.care.start();
    r.care.uploadRecording(rec(), { kind: "talk" });
    await r.advance(ANNOTATE_WINDOW_MS - 1);
    expect(uploads(r.calls).length).toBe(0);
    await r.advance(1);
    expect(uploads(r.calls).length).toBe(1);
  });

  test("a note that arrives after the upload left is ignored, not an error", async () => {
    const r = rig({ replies: serve(() => new Response(null, { status: 201 })) });
    await r.care.start();
    const annotate = r.care.uploadRecording(rec(), { kind: "talk" });
    await r.advance(ANNOTATE_WINDOW_MS);
    annotate({ heard: "late" });
    await r.advance(10);
    expect(uploads(r.calls).length).toBe(1);
  });

  test("503 then 201: retried after a second, then done", async () => {
    const r = rig({ replies: serve(() => new Response(null, { status: uploads(r.calls).length === 1 ? 503 : 201 })) });
    await r.care.start();
    r.care.uploadRecording(rec(), { kind: "aaah" })({});
    await r.advance(0);
    expect(uploads(r.calls).length).toBe(1);
    expect(r.care.pending()).toBe(1);
    await r.advance(999);
    expect(uploads(r.calls).length).toBe(1);
    await r.advance(1);
    expect(uploads(r.calls).length).toBe(2);
    expect(r.care.pending()).toBe(0);
  });

  test("network errors back off 1, 2, 4, 8 s and the recording is dropped after four retries", async () => {
    const r = rig({ replies: serve(() => new Error("down")) });
    await r.care.start();
    r.care.uploadRecording(rec(), { kind: "aaah" })({});
    await r.advance(0);
    const counts: number[] = [];
    for (const wait of [1000, 2000, 4000, 8000]) {
      await r.advance(wait - 1); counts.push(uploads(r.calls).length);
      await r.advance(1); counts.push(uploads(r.calls).length);
    }
    expect(counts).toEqual([1, 2, 2, 3, 3, 4, 4, 5]);
    expect(r.care.pending()).toBe(0);
    expect(r.warns.some((w) => w.includes("dropped after 4 retries"))).toBe(true);
    await r.advance(60_000);
    expect(uploads(r.calls).length).toBe(5);
  });

  test("4xx answers drop the recording at once, no retry", async () => {
    for (const status of [401, 413, 400]) {
      const r = rig({ replies: serve(() => new Response(null, { status })) });
      await r.care.start();
      r.care.uploadRecording(rec(), { kind: "aaah" })({});
      await r.advance(60_000);
      expect(uploads(r.calls).length).toBe(1);
      expect(r.care.pending()).toBe(0);
      expect(r.warns.some((w) => w.includes("(" + status + ")"))).toBe(true);
    }
  });

  test("at most three uploads run at once", async () => {
    const release: (() => void)[] = [];
    let live = 0, peak = 0;
    const r = rig({
      replies: serve(() => { live++; peak = Math.max(peak, live); return new Promise<Reply>((res) => release.push(() => { live--; res(new Response(null, { status: 201 })); })); }),
    });
    await r.care.start();
    for (let i = 0; i < 7; i++) r.care.uploadRecording(rec(), { kind: "aaah" })({});
    await r.advance(0);
    expect(uploads(r.calls).length).toBe(3);
    while (release.length) { release.shift()?.(); await settle(); }
    expect(uploads(r.calls).length).toBe(7);
    expect(peak).toBe(3);
  });

  test("more than 30 waiting drops the oldest with a warning", async () => {
    const r = rig({ replies: serve(() => new Response(null, { status: 201 })) });
    await r.care.start();
    const first = r.care.uploadRecording(rec(1000), { kind: "talk" });
    for (let i = 0; i < MAX_PENDING; i++) r.care.uploadRecording(rec(2000 + i), { kind: "aaah" });
    expect(r.care.pending()).toBe(MAX_PENDING);
    expect(r.warns.filter((w) => w.includes("dropped the oldest")).length).toBe(1);
    first({ heard: "gone" });
    await r.advance(ANNOTATE_WINDOW_MS);
    const durs = uploads(r.calls).map((c) => (JSON.parse(String((c.body as FormData).get("meta"))) as RecordingUpload).durMs);
    expect(durs.length).toBe(MAX_PENDING);
    expect(durs).not.toContain(1000);
  });

  test("flush (online, tab visible) retries waiting uploads now instead of at the backoff time", async () => {
    let fail = true;
    const r = rig({ replies: serve(() => (fail ? new Error("down") : new Response(null, { status: 201 }))) });
    await r.care.start();
    r.care.uploadRecording(rec(), { kind: "aaah" })({});
    await r.advance(0);
    expect(uploads(r.calls).length).toBe(1);
    fail = false;
    r.care.flush();
    await r.advance(0);
    expect(uploads(r.calls).length).toBe(2);
    expect(r.care.pending()).toBe(0);
  });
});

describe("snapshot", () => {
  const sent = (calls: Call[]) => calls.filter((c) => c.url === "/care/p/snapshot");

  test("sends no chat text and no memory facts", () => {
    const S = seed();
    S.chat = [{ role: "user", text: "my private chat line" }];
    S.mem.push({ fact: "secret memory fact", kind: "family", src: "talk", who: "Told Toto" });
    const snap = buildSnapshot(S, 5);
    const json = JSON.stringify(snap);
    expect(json).not.toContain("my private chat line");
    expect(json).not.toContain("secret memory fact");
    expect(json).not.toContain("Daughter visited");
    expect(Object.keys(snap).sort()).toEqual(["aaahBest", "alerts", "days", "lang", "loudBest", "melodyBest", "name", "sessions", "today", "ts"]);
    expect(snap.ts).toBe(5);
  });

  test("a burst of changes is one PUT, four seconds after the last", async () => {
    const r = rig({ replies: serve(() => new Response(null, { status: 204 })) });
    await r.care.start();
    await r.advance(SNAPSHOT_DEBOUNCE_MS);
    const base = sent(r.calls).length;
    r.care.scheduleSnapshot(); await r.advance(2000); r.care.scheduleSnapshot(); await r.advance(2000); r.care.scheduleSnapshot();
    await r.advance(SNAPSHOT_DEBOUNCE_MS - 1);
    expect(sent(r.calls).length).toBe(base);
    await r.advance(1);
    expect(sent(r.calls).length).toBe(base + 1);
    const call = sent(r.calls)[base];
    expect(call.method).toBe("PUT");
    expect(call.headers.authorization.startsWith("Bearer ")).toBe(true);
    expect(JSON.parse(String(call.body))).toHaveProperty("sessions");
  });

  test("a change during a send waits for it, then goes as one trailing PUT", async () => {
    const release: (() => void)[] = [];
    const r = rig({ replies: serve(() => new Promise<Reply>((res) => release.push(() => res(new Response(null, { status: 204 }))))) });
    await r.care.start();
    await r.advance(SNAPSHOT_DEBOUNCE_MS);
    expect(sent(r.calls).length).toBe(1);
    r.care.scheduleSnapshot();
    await r.advance(SNAPSHOT_DEBOUNCE_MS);
    expect(sent(r.calls).length).toBe(1);
    release.shift()?.(); await settle();
    await r.advance(SNAPSHOT_DEBOUNCE_MS);
    expect(sent(r.calls).length).toBe(2);
    release.shift()?.(); await settle();
    await r.advance(60_000);
    expect(sent(r.calls).length).toBe(2);
  });

  test("a failed snapshot is sent again on flush", async () => {
    let fail = true;
    const r = rig({ replies: serve(() => (fail ? new Error("down") : new Response(null, { status: 204 }))) });
    await r.care.start();
    await r.advance(SNAPSHOT_DEBOUNCE_MS);
    expect(sent(r.calls).length).toBe(1);
    fail = false;
    r.care.flush();
    await r.advance(SNAPSHOT_DEBOUNCE_MS);
    expect(sent(r.calls).length).toBe(2);
  });
});

describe("plan", () => {
  const plan = (over: Partial<CarePlan> = {}): CarePlan => ({ rev: 3, rx: { aaah: false, fluency: true }, notes: [{ id: "n1", ts: 10, text: "Hum for five minutes", from: "doctor" }], ...over });

  test("applies the therapist's toggles and adds each note once as a doctor memory", () => {
    const S = seed();
    expect(applyPlan(S, plan())).toBe(true);
    expect(S.rx.aaah).toBe(false);
    expect(S.rx.fluency).toBe(true);
    expect(S.rx.read).toBe(true);
    const mine = S.mem.filter((m) => m.noteId === "n1");
    expect(mine).toEqual([{ fact: "Dr. Mehta: Hum for five minutes", kind: "health", src: "doctor", who: "Dr. Mehta", fresh: true, noteId: "n1", ts: 10 }]);
    expect(S.carePlanRev).toBe(3);
  });
  test("the same or an older revision changes nothing", () => {
    const S = seed();
    applyPlan(S, plan());
    S.rx.aaah = true;
    expect(applyPlan(S, plan())).toBe(false);
    expect(applyPlan(S, plan({ rev: 2, rx: { aaah: false } }))).toBe(false);
    expect(S.rx.aaah).toBe(true);
  });
  test("a newer revision dedupes by note id, adds new notes, removes deleted ones and leaves other memories alone", () => {
    const S = seed();
    const before = S.mem.length;
    applyPlan(S, plan({ notes: [{ id: "n1", ts: 10, text: "A", from: "doctor" }, { id: "n2", ts: 11, text: "B", from: "doctor" }] }));
    expect(S.mem.length).toBe(before + 2);
    applyPlan(S, plan({ rev: 4, notes: [{ id: "n2", ts: 11, text: "B", from: "doctor" }, { id: "n3", ts: 12, text: "C", from: "doctor" }] }));
    expect(S.mem.filter((m) => m.noteId).map((m) => m.noteId)).toEqual(["n2", "n3"]);
    expect(S.mem.length).toBe(before + 2);
    expect(S.mem.some((m) => m.fact === "Dr. Mehta: walk for 20 minutes after breakfast and speak loud and slow in exercises")).toBe(true);
  });
  test("a wiped state (Restart demo) takes the plan again", () => {
    const S = seed();
    applyPlan(S, plan());
    const fresh = seed();
    expect(fresh.carePlanRev).toBeUndefined();
    expect(applyPlan(fresh, plan())).toBe(true);
  });
  test("parsePlan rejects the wrong shape and skips malformed notes", () => {
    expect(parsePlan(null)).toBeNull();
    expect(parsePlan({ rev: "1", rx: {}, notes: [] })).toBeNull();
    expect(parsePlan({ rev: 1, rx: {}, notes: "x" })).toBeNull();
    expect(parsePlan({ rev: 2, rx: { a: true, b: "yes" }, notes: [{ id: "x", ts: 1, text: "ok" }, { id: 5 }] }))
      .toEqual({ rev: 2, rx: { a: true }, notes: [{ id: "x", ts: 1, text: "ok", from: "doctor" }] });
  });
  test("parsePlan keeps a family note's source and a cleaned name, and treats anything else as the doctor's", () => {
    const got = parsePlan({ rev: 1, rx: {}, notes: [
      { id: "f1", ts: 1, text: "Exam tomorrow", from: "family", who: " Aa\"rav\n" },
      { id: "f2", ts: 2, text: "No name", from: "family" },
      { id: "d1", ts: 3, text: "Walk", from: "nurse", who: "x" },
    ] });
    expect(got?.notes).toEqual([
      { id: "f1", ts: 1, text: "Exam tomorrow", from: "family", who: "Aa rav" },
      { id: "f2", ts: 2, text: "No name", from: "family" },
      { id: "d1", ts: 3, text: "Walk", from: "doctor" },
    ]);
  });
  test("a family note becomes a fresh family memory with the sender's name, and drops out when removed", () => {
    const S = seed();
    const before = S.mem.length;
    applyPlan(S, plan({ notes: [{ id: "f1", ts: 20, text: "Aarav's exam is tomorrow", from: "family", who: "Aarav" }, { id: "f2", ts: 21, text: "Meena visits Sunday", from: "family" }] }));
    expect(S.mem.filter((m) => m.noteId === "f1")).toEqual([{ fact: "Aarav's exam is tomorrow", kind: "family", src: "family", who: "Aarav", fresh: true, noteId: "f1", ts: 20 }]);
    expect(S.mem.find((m) => m.noteId === "f2")?.who).toBe("Family");
    applyPlan(S, plan({ rev: 4, notes: [{ id: "f2", ts: 21, text: "Meena visits Sunday", from: "family" }] }));
    expect(S.mem.some((m) => m.noteId === "f1")).toBe(false);
    expect(S.mem.length).toBe(before + 1);
  });

  test("pulling applies once, persists once, and sends one trailing snapshot, not a storm", async () => {
    let rev = 1;
    const r = rig({
      replies: (call) => {
        if (call.url === "/care/status") return enabled();
        if (call.url === "/care/p/plan") return Response.json({ rev, rx: { fluency: true }, notes: [{ id: "n1", ts: 1, text: "Slow down" }] });
        return new Response(null, { status: 204 });
      },
    });
    await r.care.start();
    expect(r.changedCount()).toBe(1);
    await r.advance(SNAPSHOT_DEBOUNCE_MS * 3);
    expect(r.calls.filter((c) => c.url === "/care/p/snapshot").length).toBe(1);
    await r.care.pullPlan();
    expect(r.changedCount()).toBe(1);
    rev = 2;
    await r.care.pullPlan();
    expect(r.changedCount()).toBe(2);
    expect(r.state.mem.filter((m) => m.noteId === "n1").length).toBe(1);
    await r.advance(SNAPSHOT_DEBOUNCE_MS * 3);
    expect(r.calls.filter((c) => c.url === "/care/p/snapshot").length).toBe(2);
  });

  test("a malformed or failing plan answer is ignored with a warning", async () => {
    const r = rig({ replies: (call) => (call.url === "/care/status" ? enabled() : call.url === "/care/p/plan" ? Response.json({ nope: 1 }) : new Response(null, { status: 204 })) });
    await r.care.start();
    expect(r.changedCount()).toBe(0);
    expect(r.warns.some((w) => w.includes("unexpected shape"))).toBe(true);
  });
});

describe("registration and erase", () => {
  const sentSnapshots = (calls: Call[]) => calls.filter((c) => c.url === "/care/p/snapshot");

  test("nothing is sent for a patient who has not finished onboarding, so a visitor never takes a slot", async () => {
    const r = rig({ state: { ...seed(), onboarded: false }, replies: serve(() => new Response(null, { status: 204 })) });
    await r.care.start();
    await r.advance(SNAPSHOT_DEBOUNCE_MS * 3);
    expect(sentSnapshots(r.calls)).toHaveLength(0);
    expect(r.calls.some((c) => c.method === "GET" && c.url === "/care/p/plan")).toBe(true);
  });

  test("a snapshot carries only the newest sessions", () => {
    const S = seed();
    S.sessions = Array.from({ length: MAX_SNAPSHOT_SESSIONS + 50 }, (_, i) => ({ d: "2026-01-01", sample: false, loud: i }));
    const snap = buildSnapshot(S, 1);
    expect(snap.sessions).toHaveLength(MAX_SNAPSHOT_SESSIONS);
    expect(snap.sessions[0]?.loud).toBe(50);
  });

  test("forget erases the patient on the server and then drops the saved identity", async () => {
    const mem = new Map<string, string>();
    const storage: CareStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); }, removeItem: (k) => { mem.delete(k); } };
    const r = rig({ storage, replies: serve(() => new Response(null, { status: 204 })) });
    await r.care.start();
    r.care.identity();
    expect(mem.has(IDENTITY_KEY)).toBe(true);
    expect(await r.care.forget()).toBe(true);
    expect(r.calls.some((c) => c.method === "DELETE" && c.url === "/care/p")).toBe(true);
    expect(mem.has(IDENTITY_KEY)).toBe(false);
  });

  test("if the erase fails the identity stays, so nothing is left behind unreachable", async () => {
    const mem = new Map<string, string>();
    const storage: CareStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); }, removeItem: (k) => { mem.delete(k); } };
    const r = rig({ storage, replies: serve((c) => (c.method === "DELETE" ? new Error("offline") : new Response(null, { status: 204 }))) });
    await r.care.start();
    expect(await r.care.forget()).toBe(false);
    expect(mem.has(IDENTITY_KEY)).toBe(true);
    expect(r.warns.some((w) => w.includes("erase failed"))).toBe(true);
  });

  test("an upload already on the wire finishes before the erase goes out, and nothing new is sent meanwhile", async () => {
    const release: (() => void)[] = [];
    const r = rig({ replies: serve((c) => (c.url === "/care/p/snapshot" ? new Promise<Reply>((res) => release.push(() => res(new Response(null, { status: 204 })))) : new Response(null, { status: 204 }))) });
    await r.care.start();
    await r.advance(SNAPSHOT_DEBOUNCE_MS);
    expect(sentSnapshots(r.calls)).toHaveLength(1);
    const erased = r.care.forget();
    await r.advance(10);
    expect(r.calls.some((c) => c.method === "DELETE")).toBe(false);
    r.care.scheduleSnapshot();
    await r.advance(SNAPSHOT_DEBOUNCE_MS);
    expect(sentSnapshots(r.calls)).toHaveLength(1);
    release[0]?.();
    expect(await erased).toBe(true);
    expect(r.calls.at(-1)?.method).toBe("DELETE");
  });
});
