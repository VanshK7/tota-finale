import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCareHandler, loadCareConfig } from "../deploy/care";
import type { CareConfig, CareHandler } from "../deploy/care";
import type { FamilyView, PatientSummary } from "../lib/careTypes";

const THERAPIST = "therapist-pass";
const FAMILY = "family";
const ID = "patientAAAAAAAAAAAA";
const TOKEN = "a".repeat(40);

let dir: string;
let handler: CareHandler;

const config = (over: Partial<CareConfig> = {}): CareConfig => ({
  dataDir: dir, therapistPassword: THERAPIST, familyPassword: FAMILY, sessionSecret: null, retentionDays: 90, now: () => Date.parse("2026-12-01T10:00:00Z"), log: () => undefined, ...over,
});

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "family-test-"));
  handler = createCareHandler(config());
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function call(h: CareHandler, method: string, route: string, init: { headers?: Record<string, string>; body?: string } = {}): Promise<Response> {
  const headers = init.body !== undefined ? { "content-type": "application/json", ...init.headers } : init.headers;
  const res = await h(new Request(`http://toto.test${route}`, { method, headers, body: init.body }));
  if (res === null) throw new Error(`${route} was not handled as a care route`);
  return res;
}

const loginAs = (role: "t" | "f", password: string, headers: Record<string, string> = {}, h: CareHandler = handler) =>
  call(h, "POST", `/care/${role}/login`, { headers, body: JSON.stringify({ password }) });

async function cookieFor(role: "t" | "f", password: string): Promise<string> {
  const res = await loginAs(role, password);
  expect(res.status).toBe(204);
  return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

const valueOf = (cookie: string) => cookie.slice(cookie.indexOf("=") + 1);

async function register(): Promise<void> {
  const res = await call(handler, "PUT", "/care/p/snapshot", {
    headers: { "x-care-id": ID, authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ name: "Sunita", lang: "hinglish", ts: 1, sessions: [], days: {}, alerts: [], today: { d: "2026-12-01", turns: 1 }, aaahBest: 0, loudBest: 0, melodyBest: 0 }),
  });
  expect(res.status).toBe(204);
}

describe("family sign-in", () => {
  test("the right password opens a hardened family cookie, a wrong one does not", async () => {
    const ok = await loginAs("f", FAMILY);
    expect(ok.status).toBe(204);
    const set = ok.headers.get("set-cookie") ?? "";
    expect(set).toContain("care_family=");
    expect(set).toContain("HttpOnly");
    expect(set).toContain("SameSite=Strict");
    const bad = await loginAs("f", "nope");
    expect(bad.status).toBe(401);
    expect(bad.headers.get("set-cookie")).toBeNull();
  });

  test("five wrong passwords lock that address out, other addresses still get in", async () => {
    const ip = { "x-forwarded-for": "9.9.9.9" };
    for (let i = 0; i < 5; i++) expect((await loginAs("f", "bad", ip)).status).toBe(401);
    const locked = await loginAs("f", FAMILY, ip);
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await loginAs("f", FAMILY, { "x-forwarded-for": "8.8.8.8" })).status).toBe(204);
  });

  test("failed family logins do not lock the therapist out", async () => {
    const ip = { "x-forwarded-for": "9.9.9.9" };
    for (let i = 0; i < 5; i++) await loginAs("f", "bad", ip);
    expect((await loginAs("t", THERAPIST, ip)).status).toBe(204);
  });

  test("a signed-in family member can list patients and read one view with no recordings", async () => {
    await register();
    const cookie = await cookieFor("f", FAMILY);
    expect((await call(handler, "GET", "/care/f/me", { headers: { cookie } })).status).toBe(204);
    const list: PatientSummary[] = await (await call(handler, "GET", "/care/f/patients", { headers: { cookie } })).json();
    expect(list.map((p) => p.id)).toEqual([ID]);
    const view: FamilyView = await (await call(handler, "GET", `/care/f/patients/${ID}`, { headers: { cookie } })).json();
    expect(view.snapshot?.name).toBe("Sunita");
    expect(Object.keys(view).sort()).toEqual(["id", "plan", "snapshot"]);
    expect((await call(handler, "GET", `/care/f/patients/${ID}/recordings/${ID}`, { headers: { cookie } })).status).toBe(404);
  });

  test("logout clears the family cookie", async () => {
    const res = await call(handler, "POST", "/care/f/logout");
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toContain("care_family=;");
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});

describe("roles cannot cross", () => {
  test("a family session is refused on every therapist route, even under the therapist cookie name", async () => {
    await register();
    const family = valueOf(await cookieFor("f", FAMILY));
    const asTherapist = `care_session=${family}`;
    for (const [m, p] of [["GET", "/care/t/me"], ["GET", "/care/t/patients"], ["GET", `/care/t/patients/${ID}`], ["PUT", `/care/t/patients/${ID}/plan`]] as const) {
      expect((await call(handler, m, p, { headers: { cookie: asTherapist }, body: m === "PUT" ? JSON.stringify({ addNote: "x" }) : undefined })).status).toBe(401);
    }
  });

  test("a therapist session is refused on every family route, even under the family cookie name", async () => {
    await register();
    const therapist = valueOf(await cookieFor("t", THERAPIST));
    const asFamily = `care_family=${therapist}`;
    for (const p of ["/care/f/me", "/care/f/patients", `/care/f/patients/${ID}`]) {
      expect((await call(handler, "GET", p, { headers: { cookie: asFamily } })).status).toBe(401);
    }
  });

  test("each role still works with its own cookie when both are held at once", async () => {
    const both = `${await cookieFor("t", THERAPIST)}; ${await cookieFor("f", FAMILY)}`;
    expect((await call(handler, "GET", "/care/t/me", { headers: { cookie: both } })).status).toBe(204);
    expect((await call(handler, "GET", "/care/f/me", { headers: { cookie: both } })).status).toBe(204);
  });

  test("routes need a cookie at all", async () => {
    expect((await call(handler, "GET", "/care/f/me")).status).toBe(401);
    expect((await call(handler, "GET", "/care/f/patients", { headers: { cookie: "care_family=family.1999999999999.bogus" } })).status).toBe(401);
  });
});

describe("family password config", () => {
  test("unset: the server starts, family routes say 503, the therapist still signs in", async () => {
    const off = createCareHandler(config({ familyPassword: null }));
    for (const [m, p] of [["POST", "/care/f/login"], ["GET", "/care/f/me"], ["GET", "/care/f/patients"]] as const) {
      const res = await call(off, m, p, { body: m === "POST" ? JSON.stringify({ password: FAMILY }) : undefined });
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe("Family sign-in is off on this server.");
    }
    expect((await loginAs("t", THERAPIST, {}, off)).status).toBe(204);
  });

  test("shorter than six characters counts as unset and does not throw", async () => {
    const lines: string[] = [];
    const off = createCareHandler(config({ familyPassword: "short", log: (l) => lines.push(l) }));
    expect((await loginAs("f", "short", {}, off)).status).toBe(503);
    expect(lines.some((l) => l.includes("TOTA_FAMILY_PASSWORD"))).toBe(true);
  });

  test("six characters is enough, and the therapist minimum stays eight", () => {
    expect(() => createCareHandler(config({ familyPassword: "sixsix" }))).not.toThrow();
    expect(() => createCareHandler(config({ therapistPassword: "seven77" }))).toThrow();
  });

  test("TOTA_FAMILY_PASSWORD is read from the environment", () => {
    expect(loadCareConfig({ TOTA_FAMILY_PASSWORD: "family" }).familyPassword).toBe("family");
    expect(loadCareConfig({}).familyPassword).toBeNull();
  });
});
