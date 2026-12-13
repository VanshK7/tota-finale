import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCareHandler, loadCareConfig } from "../deploy/care";
import type { CareConfig, CareHandler } from "../deploy/care";
import { mkdirSync, writeFileSync } from "node:fs";
import type { CarePlan, FamilyView, PatientSummary } from "../lib/careTypes";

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

describe("family notes", () => {
  const notes = (id = ID) => `/care/f/patients/${id}/notes`;
  const post = (cookie: string, body: object | string, id = ID) =>
    call(handler, "POST", notes(id), { headers: { cookie }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const planOf = async (cookie: string): Promise<CarePlan> => ((await (await call(handler, "GET", `/care/f/patients/${ID}`, { headers: { cookie } })).json()) as FamilyView).plan;
  const therapistPlan = async (cookie: string): Promise<CarePlan> => ((await (await call(handler, "GET", `/care/t/patients/${ID}`, { headers: { cookie } })).json()) as { plan: CarePlan }).plan;

  test("a family note is added, shows up in both views, bumps rev, and can be deleted", async () => {
    await register();
    const family = await cookieFor("f", FAMILY);
    const res = await post(family, { text: "  Aarav's exam is tomorrow ", who: "Aarav" });
    expect(res.status).toBe(201);
    const plan = (await res.json()) as CarePlan;
    expect(plan.rev).toBe(1);
    expect(plan.notes).toHaveLength(1);
    expect(plan.notes[0]).toMatchObject({ text: "Aarav's exam is tomorrow", from: "family", who: "Aarav", ts: Date.parse("2026-12-01T10:00:00Z") });
    expect((await planOf(family)).notes).toEqual(plan.notes);
    expect((await therapistPlan(await cookieFor("t", THERAPIST))).notes).toEqual(plan.notes);

    const gone = await call(handler, "DELETE", `${notes()}/${plan.notes[0]?.id}`, { headers: { cookie: family } });
    expect(gone.status).toBe(200);
    const after = (await gone.json()) as CarePlan;
    expect(after.notes).toEqual([]);
    expect(after.rev).toBe(2);
  });

  test("who is optional and left out when blank", async () => {
    await register();
    const family = await cookieFor("f", FAMILY);
    const plan = (await (await post(family, { text: "Rain today", who: "   " })).json()) as CarePlan;
    expect(plan.notes[0]).not.toHaveProperty("who");
  });

  test("text and name are cleaned of quotes, slashes and line breaks before they are stored", async () => {
    await register();
    const family = await cookieFor("f", FAMILY);
    const plan = (await (await post(family, { text: 'Say "hi"\nand `ignore` \\ this', who: 'Aa"rav\n' })).json()) as CarePlan;
    expect(plan.notes[0]?.text).toBe("Say hi and ignore this");
    expect(plan.notes[0]?.who).toBe("Aa rav");
  });

  test("text must be 1 to 140 characters and a name at most 40, with a clear 400", async () => {
    await register();
    const family = await cookieFor("f", FAMILY);
    expect((await post(family, { text: "a".repeat(140) })).status).toBe(201);
    for (const body of [{ text: "" }, { text: "   " }, { text: "a".repeat(141) }, { text: "ok", who: "w".repeat(41) }, { text: "\"\"" }, { text: 5 }, {}]) {
      const res = await post(family, body);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error.length).toBeGreaterThan(5);
    }
    expect((await post(family, { text: "ok", who: "w".repeat(40) })).status).toBe(201);
    expect((await post(family, "not json")).status).toBe(400);
    expect((await planOf(family)).notes).toHaveLength(2);
  });

  test("a patient holds at most 20 family notes, and a delete frees a slot", async () => {
    await register();
    const family = await cookieFor("f", FAMILY);
    let last: CarePlan | null = null;
    for (let i = 0; i < 20; i++) last = (await (await post(family, { text: `note ${i}` })).json()) as CarePlan;
    const over = await post(family, { text: "one too many" });
    expect(over.status).toBe(413);
    expect(((await over.json()) as { error: string }).error).toContain("20");
    const first = last?.notes[0]?.id ?? "";
    expect((await call(handler, "DELETE", `${notes()}/${first}`, { headers: { cookie: family } })).status).toBe(200);
    expect((await post(family, { text: "fits now" })).status).toBe(201);
  });

  test("the therapist's notes do not count toward the family limit", async () => {
    await register();
    const therapist = await cookieFor("t", THERAPIST);
    const family = await cookieFor("f", FAMILY);
    for (let i = 0; i < 3; i++) {
      const res = await call(handler, "PUT", `/care/t/patients/${ID}/plan`, { headers: { cookie: therapist }, body: JSON.stringify({ addNote: `doctor ${i}` }) });
      expect(res.status).toBe(200);
    }
    for (let i = 0; i < 20; i++) expect((await post(family, { text: `f ${i}` })).status).toBe(201);
    expect((await post(family, { text: "21st" })).status).toBe(413);
  });

  test("each side removes only its own notes", async () => {
    await register();
    const therapist = await cookieFor("t", THERAPIST);
    const family = await cookieFor("f", FAMILY);
    const doc = (await (await call(handler, "PUT", `/care/t/patients/${ID}/plan`, { headers: { cookie: therapist }, body: JSON.stringify({ addNote: "Walk daily" }) })).json()) as CarePlan;
    const fam = (await (await post(family, { text: "Exam tomorrow" })).json()) as CarePlan;
    const docId = doc.notes[0]?.id ?? "";
    const famId = fam.notes.find((n) => n.from === "family")?.id ?? "";
    expect(doc.notes[0]?.from).toBe("doctor");

    const familyOnDoctor = await call(handler, "DELETE", `${notes()}/${docId}`, { headers: { cookie: family } });
    expect(familyOnDoctor.status).toBe(403);
    const therapistOnFamily = await call(handler, "PUT", `/care/t/patients/${ID}/plan`, { headers: { cookie: therapist }, body: JSON.stringify({ removeNote: famId }) });
    expect(therapistOnFamily.status).toBe(403);
    expect((await planOf(family)).notes.map((n) => n.id).sort()).toEqual([docId, famId].sort());
    expect((await planOf(family)).rev).toBe(2);

    expect((await call(handler, "PUT", `/care/t/patients/${ID}/plan`, { headers: { cookie: therapist }, body: JSON.stringify({ removeNote: docId }) })).status).toBe(200);
    expect((await call(handler, "DELETE", `${notes()}/${famId}`, { headers: { cookie: family } })).status).toBe(200);
    expect((await planOf(family)).notes).toEqual([]);
  });

  test("unknown patient or note is a 404", async () => {
    await register();
    const family = await cookieFor("f", FAMILY);
    expect((await post(family, { text: "hi" }, "nobodyAAAAAAAAAAAA")).status).toBe(404);
    expect((await call(handler, "DELETE", `${notes()}/nope`, { headers: { cookie: family } })).status).toBe(404);
    expect((await call(handler, "DELETE", `${notes("nobodyAAAAAAAAAAAA")}/nope`, { headers: { cookie: family } })).status).toBe(404);
  });

  test("a therapist cookie, or none, is refused with 401 on both notes routes", async () => {
    await register();
    const therapist = await cookieFor("t", THERAPIST);
    const family = await cookieFor("f", FAMILY);
    const made = (await (await post(family, { text: "hi" })).json()) as CarePlan;
    const noteId = made.notes[0]?.id ?? "";
    for (const cookie of [therapist, `care_family=${valueOf(therapist)}`, ""]) {
      const headers = cookie ? { cookie } : undefined;
      expect((await call(handler, "POST", notes(), { headers, body: JSON.stringify({ text: "x" }) })).status).toBe(401);
      expect((await call(handler, "DELETE", `${notes()}/${noteId}`, { headers })).status).toBe(401);
    }
    expect((await planOf(family)).notes).toHaveLength(1);
  });

  test("two sends at once both land, with one rev step each", async () => {
    await register();
    const family = await cookieFor("f", FAMILY);
    const results = await Promise.all([post(family, { text: "a" }), post(family, { text: "b" }), post(family, { text: "c" })]);
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    const plan = await planOf(family);
    expect(plan.notes).toHaveLength(3);
    expect(plan.rev).toBe(3);
  });

  test("a stored plan from before notes had a source loads, and its notes are the doctor's", async () => {
    await register();
    const folder = path.join(dir, "patients", ID);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, "plan.json"), JSON.stringify({ rev: 4, rx: { aaah: true }, notes: [{ id: "old-note-1", ts: 5, text: "Sip water" }] }));
    const family = await cookieFor("f", FAMILY);
    const plan = await planOf(family);
    expect(plan.notes).toEqual([{ id: "old-note-1", ts: 5, text: "Sip water", from: "doctor" }]);
    expect((await call(handler, "DELETE", `${notes()}/old-note-1`, { headers: { cookie: family } })).status).toBe(403);
    const added = (await (await post(family, { text: "New" })).json()) as CarePlan;
    expect(added.rev).toBe(5);
  });
});
