import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCareHandler, loadCareConfig } from "../deploy/care";
import type { CareConfig, CareHandler } from "../deploy/care";
import { DEMO_PATIENT_ID, demoSnapshot } from "../lib/careDemo";
import type { CarePlan, FamilyView, PatientSummary } from "../lib/careTypes";
import { streakOf, weekStrip } from "../lib/days";

const THERAPIST = "therapist-pass";
const FAMILY = "family";
const NOW = Date.parse("2026-12-13T20:00:00Z");

let dir: string;

const config = (over: Partial<CareConfig> = {}): CareConfig => ({
  dataDir: dir, therapistPassword: THERAPIST, familyPassword: FAMILY, sessionSecret: null, retentionDays: 90, demo: true, now: () => NOW, log: () => undefined, ...over,
});

beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "care-demo-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function call(h: CareHandler, method: string, route: string, init: { headers?: Record<string, string>; body?: string } = {}): Promise<Response> {
  const headers = init.body !== undefined ? { "content-type": "application/json", ...init.headers } : init.headers;
  const res = await h(new Request(`http://toto.test${route}`, { method, headers, body: init.body }));
  if (res === null) throw new Error(`${route} was not handled as a care route`);
  return res;
}

async function cookie(h: CareHandler, role: "t" | "f", password: string): Promise<string> {
  const res = await call(h, "POST", `/care/${role}/login`, { body: JSON.stringify({ password }) });
  expect(res.status).toBe(204);
  return (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
}

describe("demo patient", () => {
  test("is on by default and can be turned off", () => {
    expect(loadCareConfig({}).demo).toBe(true);
    expect(loadCareConfig({ TOTA_CARE_DEMO: "0" }).demo).toBe(false);
  });

  test("family and therapist both see it, with a week of practice and today filled in", async () => {
    const h = createCareHandler(config());
    const fam = await cookie(h, "f", FAMILY);
    const list = (await (await call(h, "GET", "/care/f/patients", { headers: { cookie: fam } })).json()) as PatientSummary[];
    expect(list.map((p) => p.id)).toEqual([DEMO_PATIENT_ID]);

    const view = (await (await call(h, "GET", `/care/f/patients/${DEMO_PATIENT_ID}`, { headers: { cookie: fam } })).json()) as FamilyView;
    expect(view.snapshot?.name).toBe("Sunita Devi");
    expect(view.snapshot?.today.d).toBe("2026-12-14");
    expect(view.plan.rx).toEqual({ aaah: true, read: true, breath: true });

    const th = await cookie(h, "t", THERAPIST);
    expect((await call(h, "GET", `/care/t/patients/${DEMO_PATIENT_ID}`, { headers: { cookie: th } })).status).toBe(200);
  });

  test("is listed before real patients, so both pages open on it", async () => {
    const h = createCareHandler(config());
    const put = await call(h, "PUT", "/care/p/snapshot", {
      headers: { "x-care-id": "patientAAAAAAAAAAAA", authorization: `Bearer ${"a".repeat(40)}` },
      body: JSON.stringify({ name: "Ramesh", lang: "en", ts: 1, sessions: [], days: {}, alerts: [], today: { d: "2026-12-01", turns: 0 }, aaahBest: 0, loudBest: 0, melodyBest: 0 }),
    });
    expect(put.status).toBe(204);
    const fam = await cookie(h, "f", FAMILY);
    const list = (await (await call(h, "GET", "/care/f/patients", { headers: { cookie: fam } })).json()) as PatientSummary[];
    expect(list.map((p) => p.id)).toEqual([DEMO_PATIENT_ID, "patientAAAAAAAAAAAA"]);
  });

  test("keeps a therapist's plan changes when it refreshes", async () => {
    const h = createCareHandler(config());
    const th = await cookie(h, "t", THERAPIST);
    const put = await call(h, "PUT", `/care/t/patients/${DEMO_PATIENT_ID}/plan`, { headers: { cookie: th }, body: JSON.stringify({ rx: { loud: true } }) });
    expect(put.status).toBe(200);
    const again = createCareHandler(config());
    const fam = await cookie(again, "f", FAMILY);
    const view = (await (await call(again, "GET", `/care/f/patients/${DEMO_PATIENT_ID}`, { headers: { cookie: fam } })).json()) as FamilyView;
    expect((view.plan as CarePlan).rx.loud).toBe(true);
  });

  test("no device can write as the demo patient", async () => {
    const h = createCareHandler(config());
    const res = await call(h, "PUT", "/care/p/snapshot", {
      headers: { "x-care-id": DEMO_PATIENT_ID, authorization: `Bearer ${"b".repeat(40)}` },
      body: JSON.stringify({ name: "x", lang: "en", ts: 1, sessions: [], days: {}, alerts: [], today: { d: "2026-12-01", turns: 0 }, aaahBest: 0, loudBest: 0, melodyBest: 0 }),
    });
    expect(res.status).toBe(401);
  });

  test("is absent when turned off", async () => {
    const h = createCareHandler(config({ demo: false }));
    const fam = await cookie(h, "f", FAMILY);
    expect(await (await call(h, "GET", "/care/f/patients", { headers: { cookie: fam } })).json()).toEqual([]);
  });

  test("shows 5 of the last 7 days, a rising aaah and today's practice in India time", () => {
    const snap = demoSnapshot(NOW);
    const now = new Date("2026-12-14T12:00:00");
    expect(weekStrip(snap.days, now).filter((c) => c.on).length).toBe(5);
    expect(streakOf(snap.days, now)).toBe(3);
    const aaah = snap.sessions.map((s) => s.aaah ?? 0);
    expect(aaah[aaah.length - 1]).toBeGreaterThan(aaah[0] ?? Infinity);
    expect(snap.sessions.every((s) => !s.sample)).toBe(true);
    const urgent = snap.alerts.filter((x) => x.level === "urgent");
    expect(urgent.map((x) => x.reason)).toEqual(["a fall"]);
    expect(NOW - (urgent[0]?.ts ?? 0)).toBeLessThan(48 * 3_600_000);
  });
});
