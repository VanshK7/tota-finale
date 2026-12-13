import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCareHandler, createCareHandlerFromEnv, loadCareConfig, purgeExpired } from "../deploy/care";
import type { CareConfig, CareHandler } from "../deploy/care";
import { MAX_AUDIO_BYTES, MAX_SNAPSHOT_SESSIONS } from "../lib/careTypes";
import type { CarePlan, PatientDetail, PatientSummary, RecordingMeta } from "../lib/careTypes";

const DAY = 24 * 60 * 60 * 1000;
const PASSWORD = "demo-password";
const ID_A = "patientAAAAAAAAAAAA";
const ID_B = "patientBBBBBBBBBBBB";
const TOKEN_A = "a".repeat(40);
const TOKEN_B = "b".repeat(40);

let dir: string;
let clock: { t: number };
let handler: CareHandler;

function config(over: Partial<CareConfig> = {}): CareConfig {
  return { dataDir: dir, therapistPassword: PASSWORD, sessionSecret: null, retentionDays: 90, now: () => clock.t, log: () => undefined, ...over };
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "care-test-"));
  clock = { t: Date.parse("2026-12-01T10:00:00Z") };
  handler = createCareHandler(config());
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function call(h: CareHandler, method: string, route: string, init: { headers?: Record<string, string>; body?: BodyInit } = {}): Promise<Response> {
  const headers = typeof init.body === "string" ? { "content-type": "application/json", ...init.headers } : init.headers;
  const res = await h(new Request(`http://toto.test${route}`, { method, headers, body: init.body }));
  if (res === null) throw new Error(`${route} was not handled as a care route`);
  return res;
}

const patientHeaders = (id = ID_A, token = TOKEN_A): Record<string, string> => ({ "x-care-id": id, authorization: `Bearer ${token}` });

async function therapistCookie(h: CareHandler = handler, headers: Record<string, string> = {}): Promise<string> {
  const res = await call(h, "POST", "/care/t/login", { headers, body: JSON.stringify({ password: PASSWORD }) });
  expect(res.status).toBe(204);
  const set = res.headers.get("set-cookie") ?? "";
  return set.split(";")[0] ?? "";
}

function sampleBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = (i * 7 + 3) % 256;
  b.set([0x1a, 0x45, 0xdf, 0xa3].slice(0, n));
  return b;
}

function uploadForm(bytes: Uint8Array, opts: { mime?: string; meta?: object | string; localDay?: string } = {}): FormData {
  const form = new FormData();
  form.append("audio", new Blob([bytes], { type: opts.mime ?? "audio/webm;codecs=opus" }), "take.webm");
  const meta = opts.meta ?? { kind: "aaah", durMs: 5200, note: "Longest aaah 5.2 s" };
  form.append("meta", typeof meta === "string" ? meta : JSON.stringify(meta));
  if (opts.localDay !== undefined) form.append("localDay", opts.localDay);
  return form;
}

async function upload(bytes = sampleBytes(100), opts: Parameters<typeof uploadForm>[1] = {}, headers = patientHeaders()): Promise<Response> {
  return call(handler, "POST", "/care/p/recordings", { headers, body: uploadForm(bytes, opts) });
}

const register = (id = ID_A, token = TOKEN_A, name = "Sunita") => call(handler, "PUT", "/care/p/snapshot", { headers: patientHeaders(id, token), body: JSON.stringify(snapshot(name)) });

const snapshot = (name = "Sunita") => ({
  name, lang: "hi", ts: 1, sessions: [{ d: "2026-11-30", loud: 60, aaah: 7.1, sample: false }], days: { "2026-11-30": true },
  alerts: [], today: { d: "2026-12-01", turns: 2 }, aaahBest: 7.1, loudBest: 60, melodyBest: 0,
});

describe("feature switch and config", () => {
  test("without a data dir or password the feature is off", async () => {
    for (const cfg of [config({ dataDir: null }), config({ therapistPassword: null })]) {
      const off = createCareHandler(cfg);
      const status = await call(off, "GET", "/care/status");
      expect(status.status).toBe(200);
      expect(await status.json()).toEqual({ enabled: false });
      for (const [m, p] of [["POST", "/care/p/recordings"], ["GET", "/care/t/patients"], ["POST", "/care/t/login"], ["GET", "/care/nope"]] as const) {
        const res = await call(off, m, p);
        expect(res.status).toBe(503);
        expect(typeof (await res.json()).error).toBe("string");
      }
    }
  });

  test("routes outside /care are not handled, on or off", async () => {
    const off = createCareHandler(config({ dataDir: null }));
    for (const h of [handler, off]) {
      expect(await h(new Request("http://toto.test/api/talk"))).toBeNull();
      expect(await h(new Request("http://toto.test/careful"))).toBeNull();
      expect(await h(new Request("http://toto.test/care"))).toBeNull();
    }
  });

  test("status reports enabled when configured", async () => {
    expect(await (await call(handler, "GET", "/care/status")).json()).toEqual({ enabled: true });
  });

  test("loadCareConfig treats empty values as unset and rejects a bad retention", () => {
    expect(loadCareConfig({ TOTA_DATA_DIR: "", TOTA_THERAPIST_PASSWORD: "" })).toMatchObject({ dataDir: null, therapistPassword: null, retentionDays: 90 });
    expect(loadCareConfig({ TOTA_DATA_DIR: "/d", TOTA_THERAPIST_PASSWORD: "p", TOTA_RETENTION_DAYS: "30" })).toMatchObject({ dataDir: "/d", retentionDays: 30 });
    expect(() => loadCareConfig({ TOTA_RETENTION_DAYS: "soon" })).toThrow();
    expect(() => loadCareConfig({ TOTA_RETENTION_DAYS: "0" })).toThrow();
  });

  test("a generated session secret is persisted in the data dir; a short one is refused", () => {
    expect(readFileSync(path.join(dir, "session-secret"), "utf8").length).toBeGreaterThanOrEqual(32);
    writeFileSync(path.join(dir, "session-secret"), "");
    expect(() => createCareHandler(config())).toThrow();
    expect(() => createCareHandler(config({ sessionSecret: "short" }))).toThrow();
  });
});

describe("therapist auth", () => {
  test("login sets a hardened cookie; Secure only behind https", async () => {
    const plain = await call(handler, "POST", "/care/t/login", { body: JSON.stringify({ password: PASSWORD }) });
    const c1 = plain.headers.get("set-cookie") ?? "";
    expect(c1).toContain("care_session=");
    for (const flag of ["HttpOnly", "SameSite=Strict", "Path=/care", "Max-Age=43200"]) expect(c1).toContain(flag);
    expect(c1).not.toContain("Secure");
    const tls = await call(handler, "POST", "/care/t/login", { headers: { "x-forwarded-proto": "https" }, body: JSON.stringify({ password: PASSWORD }) });
    expect(tls.headers.get("set-cookie")).toContain("Secure");
  });

  test("wrong password is 401 and sets no cookie", async () => {
    const res = await call(handler, "POST", "/care/t/login", { body: JSON.stringify({ password: "nope" }) });
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await call(handler, "POST", "/care/t/login", { body: "not json" })).status).toBe(400);
  });

  test("five wrong passwords per IP lock that IP out for ten minutes", async () => {
    const ip = { "x-forwarded-for": "9.9.9.9, 10.0.0.1" };
    for (let i = 0; i < 5; i++) expect((await call(handler, "POST", "/care/t/login", { headers: ip, body: JSON.stringify({ password: "bad" }) })).status).toBe(401);
    const locked = await call(handler, "POST", "/care/t/login", { headers: ip, body: JSON.stringify({ password: PASSWORD }) });
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await call(handler, "POST", "/care/t/login", { headers: { "x-forwarded-for": "8.8.8.8" }, body: JSON.stringify({ password: PASSWORD }) })).status).toBe(204);
    clock.t += 10 * 60 * 1000 + 1000;
    expect((await call(handler, "POST", "/care/t/login", { headers: ip, body: JSON.stringify({ password: PASSWORD }) })).status).toBe(204);
  });

  test("every /care/t route except login needs a valid, unexpired, untampered cookie", async () => {
    const routes: Array<[string, string]> = [["GET", "/care/t/me"], ["GET", "/care/t/patients"], ["GET", `/care/t/patients/${ID_A}`], ["PUT", `/care/t/patients/${ID_A}/plan`]];
    for (const [m, p] of routes) expect((await call(handler, m, p)).status).toBe(401);
    expect((await call(handler, "GET", "/care/t/me", { headers: { cookie: "care_session=1999999999999.bogus" } })).status).toBe(401);
    const cookie = await therapistCookie();
    expect((await call(handler, "GET", "/care/t/me", { headers: { cookie } })).status).toBe(204);
    const tampered = cookie.replace(/\.(\d)/, (_, d: string) => `.${d === "9" ? "8" : "9"}`);
    expect((await call(handler, "GET", "/care/t/me", { headers: { cookie: tampered } })).status).toBe(401);
    clock.t += 13 * 60 * 60 * 1000;
    expect((await call(handler, "GET", "/care/t/me", { headers: { cookie } })).status).toBe(401);
  });

  test("logout clears the cookie", async () => {
    const res = await call(handler, "POST", "/care/t/logout");
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});

describe("patient auth", () => {
  test("first token registers the id; a second token is rejected", async () => {
    expect((await register(ID_A, TOKEN_A)).status).toBe(204);
    expect((await call(handler, "GET", "/care/p/plan", { headers: patientHeaders(ID_A, TOKEN_B) })).status).toBe(401);
    expect((await call(handler, "GET", "/care/p/plan", { headers: patientHeaders(ID_A, TOKEN_A) })).status).toBe(200);
    expect((await register(ID_B, TOKEN_B)).status).toBe(204);
  });

  test("two simultaneous first requests: exactly one token wins", async () => {
    const [r1, r2] = await Promise.all([register(ID_A, TOKEN_A), register(ID_A, TOKEN_B)]);
    expect([r1.status, r2.status].sort()).toEqual([204, 401]);
  });

  test("missing, short or malformed credentials are refused", async () => {
    expect((await call(handler, "GET", "/care/p/plan")).status).toBe(400);
    expect((await call(handler, "GET", "/care/p/plan", { headers: patientHeaders(ID_A, "short") })).status).toBe(401);
    expect((await call(handler, "GET", "/care/p/plan", { headers: { "x-care-id": ID_A } })).status).toBe(401);
  });

  test("the token itself is never stored", async () => {
    await register();
    const profile = readFileSync(path.join(dir, "patients", ID_A, "profile.json"), "utf8");
    expect(profile).not.toContain(TOKEN_A);
    expect(profile).toContain("tokenHash");
  });
});

describe("recordings", () => {
  test("upload, list, then fetch the same bytes", async () => {
    const bytes = sampleBytes(4096);
    const res = await upload(bytes, { localDay: "2026-12-01" });
    expect(res.status).toBe(201);
    const meta: RecordingMeta = await res.json();
    expect(meta).toMatchObject({ kind: "aaah", durMs: 5200, mime: "audio/webm", bytes: 4096, day: "2026-12-01", ts: clock.t });
    const cookie = await therapistCookie();
    const list: PatientSummary[] = await (await call(handler, "GET", "/care/t/patients", { headers: { cookie } })).json();
    expect(list).toEqual([{ id: ID_A, name: "Unnamed", lastSeen: clock.t, recordings: 1 }]);
    const detail: PatientDetail = await (await call(handler, "GET", `/care/t/patients/${ID_A}`, { headers: { cookie } })).json();
    expect(detail.recordings).toEqual([meta]);
    expect(detail.snapshot).toBeNull();
    const audio = await call(handler, "GET", `/care/t/patients/${ID_A}/recordings/${meta.id}`, { headers: { cookie } });
    expect(audio.status).toBe(200);
    expect(audio.headers.get("content-type")).toBe("audio/webm");
    expect(audio.headers.get("accept-ranges")).toBe("bytes");
    expect(audio.headers.get("content-disposition")).toBe("inline");
    expect(audio.headers.get("cache-control")).toBe("private, no-store");
    expect(new Uint8Array(await audio.arrayBuffer())).toEqual(bytes);
  });

  test("newest first, and the day falls back to server time for a bad localDay", async () => {
    const a: RecordingMeta = await (await upload(sampleBytes(10), { localDay: "2026-02-30" })).json();
    clock.t += 1000;
    const b: RecordingMeta = await (await upload(sampleBytes(10), { localDay: "2000-01-01" })).json();
    expect(a.day).toBe("2026-12-01");
    expect(b.day).toBe("2026-12-01");
    const cookie = await therapistCookie();
    const detail: PatientDetail = await (await call(handler, "GET", `/care/t/patients/${ID_A}`, { headers: { cookie } })).json();
    expect(detail.recordings.map((r) => r.id)).toEqual([b.id, a.id]);
  });

  test("an upload needs patient auth, a known kind, an allowed type and a real file", async () => {
    expect((await upload(sampleBytes(10), {}, {})).status).toBe(400);
    expect((await upload(sampleBytes(10), { meta: { kind: "shout", durMs: 1 } })).status).toBe(400);
    expect((await upload(sampleBytes(10), { meta: { kind: "talk", durMs: -5 } })).status).toBe(400);
    expect((await upload(sampleBytes(10), { meta: { kind: "talk", durMs: 5, note: "x".repeat(301) } })).status).toBe(400);
    expect((await upload(sampleBytes(10), { meta: "{nope" })).status).toBe(400);
    expect((await upload(new TextEncoder().encode("<script>alert(1)</script>"), { mime: "text/html" })).status).toBe(415);
    expect((await upload(new Uint8Array(0))).status).toBe(400);
    const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20, 0, 0, 0, 0]);
    const asMp4: RecordingMeta = await (await upload(mp4, { mime: "application/octet-stream" })).json();
    expect(asMp4.mime).toBe("audio/mp4");
    const ogg: RecordingMeta = await (await upload(new TextEncoder().encode("OggS\0\u0002 more bytes"), { mime: "audio/webm" })).json();
    expect(ogg.mime).toBe("audio/ogg");
  });

  test("a recording over the size cap is 413, whether the body or the file is what is too big", async () => {
    expect((await upload(new Uint8Array(MAX_AUDIO_BYTES + 1))).status).toBe(413);
    expect((await upload(new Uint8Array(MAX_AUDIO_BYTES + 400 * 1024))).status).toBe(413);
    expect((await upload(sampleBytes(MAX_AUDIO_BYTES))).status).toBe(201);
  });

  test("the 500 recording quota and the 2 GB quota reject with a clear 413", async () => {
    await register();
    const rec = path.join(dir, "patients", ID_A, "rec");
    mkdirSync(rec, { recursive: true });
    for (let i = 0; i < 500; i++) {
      const id = `seed${String(i).padStart(16, "0")}`;
      writeFileSync(path.join(rec, `${id}.json`), JSON.stringify({ id, kind: "talk", durMs: 1, ts: i, day: "2026-12-01", mime: "audio/webm", bytes: 1 }));
      writeFileSync(path.join(rec, `${id}.bin`), "x");
    }
    const full = await upload();
    expect(full.status).toBe(413);
    expect((await full.json()).error).toContain("500");
    rmSync(rec, { recursive: true });
    mkdirSync(rec);
    const id = "seedHUGEseedHUGE0000";
    writeFileSync(path.join(rec, `${id}.json`), JSON.stringify({ id, kind: "talk", durMs: 1, ts: 1, day: "2026-12-01", mime: "audio/webm", bytes: 2 * 1024 ** 3 - 50 }));
    const heavy = await upload(sampleBytes(100));
    expect(heavy.status).toBe(413);
    expect((await heavy.json()).error).toContain("2 GB");
  });

  test("Range: bounded, open-ended and suffix ranges give 206; past the end gives 416", async () => {
    const bytes = sampleBytes(100);
    const meta: RecordingMeta = await (await upload(bytes)).json();
    const cookie = await therapistCookie();
    const get = (range: string) => call(handler, "GET", `/care/t/patients/${ID_A}/recordings/${meta.id}`, { headers: { cookie, range } });
    const cases: Array<[string, number, number]> = [["bytes=10-19", 10, 19], ["bytes=90-", 90, 99], ["bytes=-5", 95, 99], ["bytes=0-0", 0, 0], ["bytes=50-9999", 50, 99], ["bytes=-500", 0, 99]];
    for (const [range, from, to] of cases) {
      const res = await get(range);
      expect(res.status).toBe(206);
      expect(res.headers.get("content-range")).toBe(`bytes ${from}-${to}/100`);
      expect(res.headers.get("content-length")).toBe(String(to - from + 1));
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes.slice(from, to + 1));
    }
    const past = await get("bytes=100-");
    expect(past.status).toBe(416);
    expect(past.headers.get("content-range")).toBe("bytes */100");
    expect((await get("bytes=0-1,5-6")).status).toBe(200);
    const head = await call(handler, "HEAD", `/care/t/patients/${ID_A}/recordings/${meta.id}`, { headers: { cookie } });
    expect(head.headers.get("content-length")).toBe("100");
  });

  test("therapist can delete one recording; both files go", async () => {
    const meta: RecordingMeta = await (await upload()).json();
    const rec = path.join(dir, "patients", ID_A, "rec");
    expect(readdirSync(rec).sort()).toEqual([`${meta.id}.bin`, `${meta.id}.json`]);
    const cookie = await therapistCookie();
    expect((await call(handler, "DELETE", `/care/t/patients/${ID_A}/recordings/${meta.id}`)).status).toBe(401);
    expect((await call(handler, "DELETE", `/care/t/patients/${ID_A}/recordings/${meta.id}`, { headers: { cookie } })).status).toBe(204);
    expect(readdirSync(rec)).toEqual([]);
    expect((await call(handler, "GET", `/care/t/patients/${ID_A}/recordings/${meta.id}`, { headers: { cookie } })).status).toBe(404);
    expect((await call(handler, "DELETE", `/care/t/patients/${ID_A}/recordings/${meta.id}`, { headers: { cookie } })).status).toBe(404);
  });
});

describe("path safety", () => {
  test("ids that could escape the data dir are rejected everywhere", async () => {
    const cookie = await therapistCookie();
    for (const bad of ["../../etc/passwd", "..%2F..%2Fsecret", "short", "a".repeat(65), "has space aaaaaaaaaaaa", "dots....dots....dots"]) {
      const res = await call(handler, "GET", "/care/p/plan", { headers: { "x-care-id": bad, authorization: `Bearer ${TOKEN_A}` } });
      expect(res.status).toBe(400);
    }
    for (const bad of ["..%2F..%2Fsecret", "..%5C..%5Cwin", "%2e%2e%2f%2e%2e%2fx", "dots....dots....dots"]) {
      expect((await call(handler, "GET", `/care/t/patients/${bad}`, { headers: { cookie } })).status).toBe(400);
      expect((await call(handler, "GET", `/care/t/patients/${ID_A}/recordings/${bad}`, { headers: { cookie } })).status).toBe(400);
      expect((await call(handler, "DELETE", `/care/t/patients/${ID_A}/recordings/${bad}`, { headers: { cookie } })).status).toBe(400);
    }
    expect(readdirSync(dir).sort()).toEqual(["patients", "session-secret"]);
    expect(readdirSync(path.join(dir, "patients"))).toEqual([]);
  });
});

describe("snapshot and plan", () => {
  test("a snapshot is stored and its name shows in the list; junk is 400, huge is 413", async () => {
    const put = (body: string) => call(handler, "PUT", "/care/p/snapshot", { headers: patientHeaders(), body });
    expect((await put(JSON.stringify(snapshot()))).status).toBe(204);
    expect((await put("{}")).status).toBe(400);
    expect((await put("[1,2]")).status).toBe(400);
    expect((await put(JSON.stringify({ ...snapshot(), sessions: [{ d: 5 }] }))).status).toBe(400);
    expect((await put(JSON.stringify({ ...snapshot(), lang: "fr" }))).status).toBe(400);
    expect((await put(JSON.stringify({ ...snapshot(), name: "x".repeat(2 * 1024 * 1024) }))).status).toBe(413);
    const cookie = await therapistCookie();
    const list: PatientSummary[] = await (await call(handler, "GET", "/care/t/patients", { headers: { cookie } })).json();
    expect(list[0]?.name).toBe("Sunita");
    const detail: PatientDetail = await (await call(handler, "GET", `/care/t/patients/${ID_A}`, { headers: { cookie } })).json();
    expect(detail.snapshot?.aaahBest).toBe(7.1);
    await call(handler, "PUT", "/care/p/snapshot", { headers: patientHeaders(), body: JSON.stringify(snapshot("Ramesh")) });
    const again: PatientSummary[] = await (await call(handler, "GET", "/care/t/patients", { headers: { cookie } })).json();
    expect(again[0]?.name).toBe("Ramesh");
  });

  test("plan patches merge rx, add and remove notes, and bump rev; the patient sees them", async () => {
    await register();
    const empty: CarePlan = await (await call(handler, "GET", "/care/p/plan", { headers: patientHeaders() })).json();
    expect(empty).toEqual({ rev: 0, rx: {}, notes: [] });
    const cookie = await therapistCookie();
    const patch = (body: object) => call(handler, "PUT", `/care/t/patients/${ID_A}/plan`, { headers: { cookie }, body: JSON.stringify(body) });
    const one: CarePlan = await (await patch({ rx: { aaah: true, loud: false }, addNote: "  Well done this week " })).json();
    expect(one.rev).toBe(1);
    expect(one.rx).toEqual({ aaah: true, loud: false });
    expect(one.notes).toHaveLength(1);
    expect(one.notes[0]?.text).toBe("Well done this week");
    const two: CarePlan = await (await patch({ rx: { loud: true }, removeNote: one.notes[0]?.id })).json();
    expect(two).toEqual({ rev: 2, rx: { aaah: true, loud: true }, notes: [] });
    const seen: CarePlan = await (await call(handler, "GET", "/care/p/plan", { headers: patientHeaders() })).json();
    expect(seen).toEqual(two);
    expect((await patch({})).status).toBe(400);
    expect((await patch({ rx: { "bad key": true } })).status).toBe(400);
    expect((await patch({ rx: { aaah: "yes" } })).status).toBe(400);
    expect((await call(handler, "PUT", `/care/t/patients/${ID_B}/plan`, { headers: { cookie }, body: JSON.stringify({ addNote: "x" }) })).status).toBe(404);
  });

  test("concurrent plan patches are not lost", async () => {
    await register();
    const cookie = await therapistCookie();
    await Promise.all(Array.from({ length: 8 }, (_, i) => call(handler, "PUT", `/care/t/patients/${ID_A}/plan`, { headers: { cookie }, body: JSON.stringify({ addNote: `n${i}` }) })));
    const plan: CarePlan = await (await call(handler, "GET", "/care/p/plan", { headers: patientHeaders() })).json();
    expect(plan.rev).toBe(8);
    expect(plan.notes).toHaveLength(8);
  });
});

describe("erasure, retention and restart", () => {
  test("DELETE /care/p erases the whole patient directory", async () => {
    await upload();
    await call(handler, "PUT", "/care/p/snapshot", { headers: patientHeaders(), body: JSON.stringify(snapshot()) });
    expect(existsSync(path.join(dir, "patients", ID_A))).toBe(true);
    expect((await call(handler, "DELETE", "/care/p", { headers: patientHeaders(ID_A, TOKEN_B) })).status).toBe(401);
    expect((await call(handler, "DELETE", "/care/p", { headers: patientHeaders() })).status).toBe(204);
    expect(existsSync(path.join(dir, "patients", ID_A))).toBe(false);
    const cookie = await therapistCookie();
    expect(await (await call(handler, "GET", "/care/t/patients", { headers: { cookie } })).json()).toEqual([]);
  });

  test("retention purges old recordings, keeps new ones, and sweeps stale orphans", async () => {
    const old: RecordingMeta = await (await upload()).json();
    clock.t += 60 * DAY;
    const mid: RecordingMeta = await (await upload()).json();
    clock.t += 31 * DAY;
    const fresh: RecordingMeta = await (await upload()).json();
    const rec = path.join(dir, "patients", ID_A, "rec");
    const orphan = path.join(rec, "ORPHANORPHANORPHAN0.bin");
    writeFileSync(orphan, "x");
    const longAgo = new Date(clock.t - 2 * 60 * 60 * 1000);
    utimesSync(orphan, longAgo, longAgo);
    const lines: string[] = [];
    const purged = await purgeExpired({ dataDir: dir, retentionDays: 90, now: () => clock.t, log: (l) => lines.push(l) });
    expect(purged).toBe(1);
    expect(lines).toHaveLength(1);
    expect(readdirSync(rec).sort()).toEqual([`${fresh.id}.bin`, `${fresh.id}.json`, `${mid.id}.bin`, `${mid.id}.json`].sort());
    expect(readdirSync(rec)).not.toContain(`${old.id}.bin`);
    expect(existsSync(orphan)).toBe(false);
  });

  test("a handler created on a fresh start purges expired recordings by itself", async () => {
    await upload();
    clock.t += 100 * DAY;
    const lines: string[] = [];
    createCareHandler(config({ log: (l) => lines.push(l) }));
    for (let i = 0; i < 200 && !lines.some((l) => l.includes("purged")); i++) await new Promise((r) => setTimeout(r, 25));
    expect(lines.some((l) => l.includes("purged 1"))).toBe(true);
    expect(existsSync(path.join(dir, "patients", ID_A))).toBe(false);
  });

  test("everything survives a restart: new handler, same dir, same secret", async () => {
    const bytes = sampleBytes(777);
    const meta: RecordingMeta = await (await upload(bytes)).json();
    await call(handler, "PUT", "/care/p/snapshot", { headers: patientHeaders(), body: JSON.stringify(snapshot()) });
    const cookie = await therapistCookie();
    const restarted = createCareHandler(config());
    expect((await call(restarted, "GET", "/care/t/me", { headers: { cookie } })).status).toBe(204);
    const detail: PatientDetail = await (await call(restarted, "GET", `/care/t/patients/${ID_A}`, { headers: { cookie } })).json();
    expect(detail.recordings).toEqual([meta]);
    expect(detail.snapshot?.name).toBe("Sunita");
    const audio = await call(restarted, "GET", `/care/t/patients/${ID_A}/recordings/${meta.id}`, { headers: { cookie } });
    expect(new Uint8Array(await audio.arrayBuffer())).toEqual(bytes);
    expect((await call(restarted, "GET", "/care/p/plan", { headers: patientHeaders(ID_A, TOKEN_B) })).status).toBe(401);
    expect((await call(restarted, "GET", "/care/p/plan", { headers: patientHeaders() })).status).toBe(200);
  });

  test("no temp files are left behind after writes", async () => {
    await upload();
    await call(handler, "PUT", "/care/p/snapshot", { headers: patientHeaders(), body: JSON.stringify(snapshot()) });
    const all = [...readdirSync(path.join(dir, "patients", ID_A)), ...readdirSync(path.join(dir, "patients", ID_A, "rec"))];
    expect(all.filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });
});

describe("hardening", () => {
  const login = (h: CareHandler, ip: string, password = "wrong-password-1") => call(h, "POST", "/care/t/login", { headers: { "x-forwarded-for": ip }, body: JSON.stringify({ password }) });
  const patientDir = (id = ID_A) => path.join(dir, "patients", id);

  test("asking for a plan never creates a patient", async () => {
    const res = await call(handler, "GET", "/care/p/plan", { headers: patientHeaders() });
    expect(await res.json()).toEqual({ rev: 0, rx: {}, notes: [] });
    expect(existsSync(patientDir())).toBe(false);
  });

  test("a snapshot or recording that fails validation does not create a patient", async () => {
    expect((await call(handler, "PUT", "/care/p/snapshot", { headers: patientHeaders(), body: JSON.stringify({ name: 1 }) })).status).toBe(400);
    expect((await upload(sampleBytes(10), { meta: "{}" })).status).toBe(400);
    expect(existsSync(patientDir())).toBe(false);
  });

  test("a snapshot with more than the allowed number of sessions is refused", async () => {
    const big = { ...snapshot(), sessions: Array.from({ length: MAX_SNAPSHOT_SESSIONS + 1 }, () => ({ d: "2026-11-30", sample: false })) };
    expect((await call(handler, "PUT", "/care/p/snapshot", { headers: patientHeaders(), body: JSON.stringify(big) })).status).toBe(400);
  });

  test("a snapshot keeps only the known fields and the list reads the name from the profile", async () => {
    const res = await call(handler, "PUT", "/care/p/snapshot", { headers: patientHeaders(), body: JSON.stringify({ ...snapshot("Gita"), extra: "x".repeat(5000) }) });
    expect(res.status).toBe(204);
    expect(readFileSync(path.join(patientDir(), "snapshot.json"), "utf8")).not.toContain("xxxx");
    const list: PatientSummary[] = await (await call(handler, "GET", "/care/t/patients", { headers: { cookie: await therapistCookie() } })).json();
    expect(list[0]?.name).toBe("Gita");
  });

  test("one address may register 20 patients an hour, then waits; another address is unaffected", async () => {
    const reg = (i: number, ip: string) => call(handler, "PUT", "/care/p/snapshot", { headers: { ...patientHeaders(`patient${String(i).padStart(10, "0")}`), "x-forwarded-for": ip }, body: JSON.stringify(snapshot()) });
    for (let i = 0; i < 20; i++) expect((await reg(i, "5.5.5.5")).status).toBe(204);
    const blocked = await reg(20, "5.5.5.5");
    expect(blocked.status).toBe(429);
    expect(existsSync(patientDir("patient0000000020"))).toBe(false);
    expect((await reg(20, "6.6.6.6")).status).toBe(204);
    clock.t += 61 * 60 * 1000;
    expect((await reg(21, "5.5.5.5")).status).toBe(204);
  });

  test("the login limit follows the address the proxy appended, not one the client typed", async () => {
    for (let i = 0; i < 5; i++) expect((await login(handler, `${i}.0.0.1, 1.1.1.1`)).status).toBe(401);
    expect((await login(handler, "9.9.9.9, 1.1.1.1", PASSWORD)).status).toBe(429);
  });

  test("a flood of wrong passwords from many addresses locks every address out for ten minutes", async () => {
    for (let i = 0; i < 100; i++) await login(handler, `10.0.${Math.floor(i / 200)}.${i}`);
    expect((await login(handler, "77.7.7.7", PASSWORD)).status).toBe(429);
    clock.t += 11 * 60 * 1000;
    expect((await login(handler, "77.7.7.7", PASSWORD)).status).toBe(204);
  });

  test("login only takes application/json", async () => {
    const res = await call(handler, "POST", "/care/t/login", { headers: { "content-type": "text/plain" }, body: JSON.stringify({ password: PASSWORD }) });
    expect(res.status).toBe(415);
  });

  test("changing the password ends every earlier session", async () => {
    const cookie = await therapistCookie();
    const next = createCareHandler(config({ therapistPassword: "another-password" }));
    expect((await call(next, "GET", "/care/t/me", { headers: { cookie } })).status).toBe(401);
  });

  test("a short therapist password stops the care server from starting", () => {
    expect(() => createCareHandler(config({ therapistPassword: "short" }))).toThrow(/at least 8/);
  });

  test("a bad care setting is logged and leaves the patient app up with the link off", async () => {
    const lines: string[] = [];
    const h = createCareHandlerFromEnv({ TOTA_DATA_DIR: dir, TOTA_THERAPIST_PASSWORD: PASSWORD, TOTA_RETENTION_DAYS: "abc" }, (l) => lines.push(l));
    expect(lines.some((l) => l.includes("NOT STARTED") && l.includes("TOTA_RETENTION_DAYS"))).toBe(true);
    expect(await (await call(h, "GET", "/care/status")).json()).toEqual({ enabled: false });
    const noSecret = createCareHandlerFromEnv({ TOTA_DATA_DIR: dir, TOTA_THERAPIST_PASSWORD: PASSWORD, TOTA_SESSION_SECRET: "short" }, () => undefined);
    expect(await (await call(noSecret, "GET", "/care/status")).json()).toEqual({ enabled: false });
  });

  test("only four recordings are accepted at once; the rest are told to retry", async () => {
    await register();
    const results = await Promise.all(Array.from({ length: 8 }, () => upload(sampleBytes(50))));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 201, 201, 503, 503, 503, 503]);
    expect(results.find((r) => r.status === 503)?.headers.get("retry-after")).toBe("5");
    expect((await upload(sampleBytes(50))).status).toBe(201);
  });

  test("a server-wide byte limit refuses new recordings until some are deleted", async () => {
    const small = createCareHandler(config({ maxTotalBytes: 150 }));
    const send = (bytes: Uint8Array) => call(small, "POST", "/care/p/recordings", { headers: patientHeaders(), body: uploadForm(bytes) });
    const first: RecordingMeta = await (await send(sampleBytes(100))).json();
    expect((await send(sampleBytes(100))).status).toBe(507);
    const cookie = await therapistCookie(small);
    expect((await call(small, "DELETE", `/care/t/patients/${ID_A}/recordings/${first.id}`, { headers: { cookie } })).status).toBe(204);
    expect((await send(sampleBytes(100))).status).toBe(201);
  });

  test("a patient who has been silent for the retention period and has no recordings is removed", async () => {
    await register(ID_A, TOKEN_A);
    clock.t += 50 * DAY;
    await register(ID_B, TOKEN_B);
    clock.t += 50 * DAY;
    await purgeExpired({ dataDir: dir, retentionDays: 90, now: () => clock.t, log: () => undefined });
    expect(existsSync(patientDir(ID_A))).toBe(false);
    expect(existsSync(patientDir(ID_B))).toBe(true);
  });
});
