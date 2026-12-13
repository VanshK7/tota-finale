import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, open, readdir, readFile, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_RETENTION_DAYS,
  MAX_AUDIO_BYTES,
  MAX_FAMILY_NOTES,
  MAX_FAMILY_NOTE_CHARS,
  MAX_FAMILY_WHO_CHARS,
  MAX_SNAPSHOT_SESSIONS,
  PATIENT_ID_HEADER,
  REC_KINDS,
  SESSION_COOKIES,
} from "../lib/careTypes";
import { DEMO_PATIENT_ID, demoPlan, demoSnapshot } from "../lib/careDemo";
import { clean } from "../lib/prompt";
import type {
  CarePlan,
  CareRole,
  FamilyNoteInput,
  FamilyView,
  PatientDetail,
  PatientSnapshot,
  PatientSummary,
  PlanNote,
  PlanPatch,
  RecKind,
  RecordingMeta,
  RecordingUpload,
} from "../lib/careTypes";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

export type CareConfig = {
  dataDir: string | null;
  therapistPassword: string | null;
  familyPassword?: string | null;
  demo?: boolean;
  sessionSecret: string | null;
  retentionDays: number;
  maxTotalBytes?: number;
  now?: () => number;
  log?: (line: string) => void;
};

export type CareHandler = (req: Request) => Promise<Response | null>;

const ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const NOTE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PLAN_KEY_RE = /^[A-Za-z0-9_-]{1,40}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_MIME = new Set(["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav"]);
const LANGS = ["hi", "hinglish", "en"];

const MAX_RECORDINGS = 500;
const MAX_PATIENT_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_PATIENTS = 1000;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024 * 1024;
const MAX_UPLOADS_AT_ONCE = 4;
const MIN_PASSWORD = 8;
const MIN_FAMILY_PASSWORD = 6;
const MAX_SNAPSHOT_BYTES = 1024 * 1024;
const MAX_JSON_BYTES = 16 * 1024;
const MAX_LOGIN_BYTES = 4 * 1024;
const MULTIPART_OVERHEAD = 256 * 1024;
const MAX_DUR_MS = 60 * 60 * 1000;
const MAX_NOTES = 200;
const MAX_RX_KEYS = 50;
const MAX_NOTE_CHARS = 1000;
const MIN_TOKEN = 32;
const MAX_TOKEN = 512;

const SESSION_MS = 12 * 60 * 60 * 1000;
const DEMO_REFRESH_MS = 60 * 1000;
const DEMO_TOKEN_HASH = "no-device";
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_MAX_FAILURES_ALL = 100;
const REGISTER_WINDOW_MS = 60 * 60 * 1000;
const REGISTER_MAX_PER_IP = 20;
const REGISTER_MAX_ALL = 200;
const LAST_SEEN_STEP_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_TMP_MS = 60 * 60 * 1000;

export function loadCareConfig(env: Readonly<Record<string, string | undefined>>): CareConfig {
  const set = (v: string | undefined): string | null => (v === undefined || v === "" ? null : v);
  const days = set(env.TOTA_RETENTION_DAYS);
  let retentionDays = DEFAULT_RETENTION_DAYS;
  if (days !== null) {
    retentionDays = Number(days);
    if (!Number.isInteger(retentionDays) || retentionDays < 1) {
      throw new Error(`TOTA_RETENTION_DAYS must be a whole number of days, got "${days}"`);
    }
  }
  return {
    dataDir: set(env.TOTA_DATA_DIR),
    therapistPassword: set(env.TOTA_THERAPIST_PASSWORD),
    familyPassword: set(env.TOTA_FAMILY_PASSWORD),
    sessionSecret: set(env.TOTA_SESSION_SECRET),
    retentionDays,
    demo: env.TOTA_CARE_DEMO !== "0",
  };
}

function json(status: number, body: object, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
}
const fail = (status: number, error: string, headers?: Record<string, string>) => json(status, { error }, headers);
const noContent = (headers?: Record<string, string>) => new Response(null, { status: 204, headers: { "cache-control": "no-store", ...headers } });

function parseJson(text: string): Json | undefined {
  try {
    const v: Json = JSON.parse(text);
    return v;
  } catch {
    return undefined;
  }
}
const isObj = (v: Json | undefined): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: Json | undefined): v is number => typeof v === "number" && Number.isFinite(v);
const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

function isMissing(e: Error | NodeJS.ErrnoException): boolean {
  return "code" in e && e.code === "ENOENT";
}

async function readJsonFile(file: string): Promise<Json | null> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (e) {
    if (e instanceof Error && isMissing(e)) return null;
    throw e;
  }
  const v = parseJson(text);
  if (v === undefined) throw new Error(`corrupt JSON in ${path.basename(file)}`);
  return v;
}

async function writeAtomic(file: string, data: string | Uint8Array): Promise<void> {
  const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(tmp, data, { mode: 0o600 });
    await rename(tmp, file);
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
}

async function readBody(req: Request, limit: number): Promise<Buffer | null> {
  if (Number(req.headers.get("content-length") ?? "0") > limit) return null;
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const locks = new Map<string, Promise<void>>();
async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  let release: () => void = () => {};
  const mine = new Promise<void>((r) => {
    release = r;
  });
  const tail = prev.then(() => mine);
  locks.set(key, tail);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === tail) locks.delete(key);
  }
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const isStr = (v: Json | undefined, max: number): v is string => typeof v === "string" && v.length <= max;

function isSession(v: Json): boolean {
  if (!isObj(v) || typeof v.d !== "string" || typeof v.sample !== "boolean") return false;
  for (const k of ["loud", "pace", "pause", "aaah", "melody", "breathHeard", "breathLongest", "aaahSteady", "prosodySemi", "prosodyDb"]) {
    const x = v[k];
    if (x !== undefined && x !== null && !isNum(x)) return false;
  }
  return true;
}

function isAlert(v: Json): boolean {
  return isObj(v) && isNum(v.ts) && typeof v.level === "string" && typeof v.reason === "string" && typeof v.heard === "string" && Array.isArray(v.to) && v.to.every((t) => typeof t === "string");
}

function isSnapshot(v: Json | undefined): v is Json & PatientSnapshot {
  if (!isObj(v)) return false;
  if (!isStr(v.name, 200) || typeof v.lang !== "string" || !LANGS.includes(v.lang) || !isNum(v.ts)) return false;
  if (!Array.isArray(v.sessions) || v.sessions.length > MAX_SNAPSHOT_SESSIONS || !v.sessions.every(isSession)) return false;
  if (!isObj(v.days) || !Object.values(v.days).every((d) => typeof d === "boolean")) return false;
  if (!Array.isArray(v.alerts) || !v.alerts.every(isAlert)) return false;
  const t = v.today;
  if (!isObj(t) || typeof t.d !== "string" || !isNum(t.turns)) return false;
  return isNum(v.aaahBest) && isNum(v.loudBest) && isNum(v.melodyBest);
}

function isRecKind(v: string): v is RecKind {
  return (REC_KINDS as readonly string[]).includes(v);
}

function isMeta(v: Json | undefined): v is Json & RecordingMeta {
  return isObj(v) && typeof v.id === "string" && ID_RE.test(v.id) && isNum(v.ts) && typeof v.day === "string" && typeof v.mime === "string" && isNum(v.bytes) && typeof v.kind === "string" && isRecKind(v.kind) && isNum(v.durMs);
}

function parseUpload(text: string): RecordingUpload | string {
  const v = parseJson(text);
  if (!isObj(v)) return "meta must be a JSON object";
  if (typeof v.kind !== "string" || !isRecKind(v.kind)) return `meta.kind must be one of ${REC_KINDS.join(", ")}`;
  if (!isNum(v.durMs) || v.durMs < 0 || v.durMs > MAX_DUR_MS) return "meta.durMs must be a number of milliseconds up to one hour";
  const out: RecordingUpload = { kind: v.kind, durMs: Math.round(v.durMs) };
  if (v.lang !== undefined) {
    if (v.lang !== "hi" && v.lang !== "hinglish" && v.lang !== "en") return "meta.lang must be hi, hinglish or en";
    out.lang = v.lang;
  }
  for (const [k, cap] of [["prompt", 500], ["heard", 1000], ["note", 300]] as const) {
    const x = v[k];
    if (x === undefined) continue;
    if (!isStr(x, cap)) return `meta.${k} must be a string up to ${cap} characters`;
    out[k] = x;
  }
  return out;
}

/* Bun's multipart parser drops each part's own Content-Type and guesses one from the
   file name, so the container is read from the first bytes instead. */
function sniffAudio(b: Uint8Array): string | null {
  const at = (o: number, text: string) => [...text].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
  if (at(0, "OggS")) return "audio/ogg";
  if (at(0, "RIFF") && at(8, "WAVE")) return "audio/wav";
  if (at(4, "ftyp")) return "audio/mp4";
  if (at(0, "ID3") || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0)) return "audio/mpeg";
  return null;
}

function pickDay(localDay: string | null, t: number): string {
  if (localDay !== null && DAY_RE.test(localDay)) {
    const ms = Date.parse(`${localDay}T00:00:00Z`);
    if (Number.isFinite(ms) && isoDay(ms) === localDay && Math.abs(ms - Date.parse(`${isoDay(t)}T00:00:00Z`)) <= 2 * DAY_MS) return localDay;
  }
  return isoDay(t);
}

type RangeChoice = { kind: "full" } | { kind: "partial"; start: number; end: number } | { kind: "unsatisfiable" };

function chooseRange(header: string | null, size: number): RangeChoice {
  const m = header === null ? null : /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return { kind: "full" };
  if (m[1] === "") {
    const n = Number(m[2]);
    if (n === 0) return { kind: "unsatisfiable" };
    return { kind: "partial", start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(m[1]);
  if (m[2] !== "" && Number(m[2]) < start) return { kind: "full" };
  if (start >= size) return { kind: "unsatisfiable" };
  return { kind: "partial", start, end: m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1) };
}

type Profile = { tokenHash: string; createdAt: number; lastSeen: number; name?: string };

function isProfile(v: Json | null): v is Json & Profile {
  return isObj(v) && typeof v.tokenHash === "string" && isNum(v.createdAt) && isNum(v.lastSeen) && (v.name === undefined || typeof v.name === "string");
}

function isPlan(v: Json | null): v is Json & CarePlan {
  return isObj(v) && isNum(v.rev) && isObj(v.rx) && Object.values(v.rx).every((x) => typeof x === "boolean") && Array.isArray(v.notes) && v.notes.every(isStoredNote);
}

function isStoredNote(n: Json): boolean {
  return isObj(n) && typeof n.id === "string" && isNum(n.ts) && typeof n.text === "string"
    && (n.from === undefined || n.from === "doctor" || n.from === "family") && (n.who === undefined || typeof n.who === "string");
}

const withSource = (plan: CarePlan): CarePlan => ({ ...plan, notes: plan.notes.map((n) => ({ ...n, from: n.from ?? "doctor" })) });

function windowLimiter(windowMs: number, perKey: number, global: number, now: () => number) {
  const byKey = new Map<string, number[]>();
  let all: number[] = [];
  const live = (list: number[]) => {
    const t = now();
    return list.filter((x) => t - x < windowMs);
  };
  return {
    retryAfterMs(key: string): number {
      const t = now();
      all = live(all);
      const mine = live(byKey.get(key) ?? []);
      if (mine.length === 0) byKey.delete(key);
      else byKey.set(key, mine);
      const waits = [0];
      if (mine.length >= perKey) waits.push((mine[0] ?? t) + windowMs - t);
      if (all.length >= global) waits.push((all[0] ?? t) + windowMs - t);
      return Math.max(...waits);
    },
    record(key: string): void {
      const t = now();
      if (byKey.size > 1000) for (const [k, v] of byKey) if (live(v).length === 0) byKey.delete(k);
      byKey.set(key, [...live(byKey.get(key) ?? []), t]);
      all.push(t);
    },
    clear(key: string): void {
      byKey.delete(key);
    },
  };
}

function createStore(dataDir: string) {
  const root = path.resolve(dataDir);
  const patientsRoot = path.join(root, "patients");

  const dirOf = (id: string): string => {
    if (!ID_RE.test(id)) throw new Error("invalid patient id");
    const dir = path.join(patientsRoot, id);
    if (path.dirname(dir) !== patientsRoot) throw new Error("patient path escaped the data dir");
    return dir;
  };
  const recDir = (id: string) => path.join(dirOf(id), "rec");
  const recFile = (id: string, rid: string, ext: "bin" | "json"): string => {
    if (!ID_RE.test(rid)) throw new Error("invalid recording id");
    return path.join(recDir(id), `${rid}.${ext}`);
  };
  const lockKey = (id: string) => `${root}|${id}`;

  async function readProfile(id: string): Promise<Profile | null> {
    const v = await readJsonFile(path.join(dirOf(id), "profile.json"));
    if (v === null) return null;
    if (!isProfile(v)) throw new Error(`corrupt profile for patient ${id}`);
    return v;
  }
  const writeProfile = (id: string, p: Profile) => writeAtomic(path.join(dirOf(id), "profile.json"), JSON.stringify(p));

  async function readSnapshot(id: string): Promise<PatientSnapshot | null> {
    const v = await readJsonFile(path.join(dirOf(id), "snapshot.json"));
    if (v === null) return null;
    if (!isSnapshot(v)) throw new Error(`corrupt snapshot for patient ${id}`);
    return v;
  }

  async function readPlan(id: string): Promise<CarePlan> {
    const v = await readJsonFile(path.join(dirOf(id), "plan.json"));
    if (v === null) return { rev: 0, rx: {}, notes: [] };
    if (!isPlan(v)) throw new Error(`corrupt plan for patient ${id}`);
    return withSource(v);
  }

  async function readMeta(id: string, rid: string): Promise<RecordingMeta | null> {
    const v = await readJsonFile(recFile(id, rid, "json"));
    if (v === null) return null;
    if (!isMeta(v)) throw new Error(`corrupt recording meta ${rid}`);
    return v;
  }

  async function metaNames(id: string): Promise<string[]> {
    let names: string[];
    try {
      names = await readdir(recDir(id));
    } catch (e) {
      if (e instanceof Error && isMissing(e)) return [];
      throw e;
    }
    return names.filter((n) => n.endsWith(".json") && ID_RE.test(n.slice(0, -5)));
  }

  async function listRecordings(id: string): Promise<RecordingMeta[]> {
    const metas = await Promise.all((await metaNames(id)).map((n) => readMeta(id, n.slice(0, -5))));
    return metas.filter((m): m is RecordingMeta => m !== null).sort((a, b) => b.ts - a.ts);
  }

  async function patientIds(): Promise<string[]> {
    let names: string[];
    try {
      names = await readdir(patientsRoot);
    } catch (e) {
      if (e instanceof Error && isMissing(e)) return [];
      throw e;
    }
    return names.filter((n) => ID_RE.test(n));
  }

  return { root, patientsRoot, dirOf, recDir, recFile, lockKey, readProfile, writeProfile, readSnapshot, readPlan, readMeta, metaNames, listRecordings, patientIds };
}

type Store = ReturnType<typeof createStore>;

async function removeRecording(store: Store, id: string, rid: string): Promise<void> {
  await rm(store.recFile(id, rid, "json"), { force: true });
  await rm(store.recFile(id, rid, "bin"), { force: true });
}

export async function purgeExpired(config: Pick<CareConfig, "dataDir" | "retentionDays" | "now" | "log">): Promise<number> {
  if (config.dataDir === null) throw new Error("purgeExpired needs a data dir");
  const store = createStore(config.dataDir);
  const t = (config.now ?? Date.now)();
  const cutoff = t - config.retentionDays * DAY_MS;
  let purged = 0;
  for (const id of await store.patientIds()) {
    purged += await withLock(store.lockKey(id), async () => {
      let n = 0;
      for (const m of await store.listRecordings(id)) {
        if (m.ts < cutoff) {
          await removeRecording(store, id, m.id);
          n++;
        }
      }
      const known = new Set((await store.metaNames(id)).map((x) => x.slice(0, -5)));
      for (const name of await readdir(store.recDir(id)).catch(() => [])) {
        const file = path.join(store.recDir(id), name);
        const orphanBin = name.endsWith(".bin") && !known.has(name.slice(0, -4));
        if (!orphanBin && !name.endsWith(".tmp")) continue;
        const st = await stat(file).catch(() => null);
        if (st && t - st.mtimeMs > STALE_TMP_MS) await unlink(file).catch(() => undefined);
      }
      const profile = await store.readProfile(id).catch((e: Error) => {
        (config.log ?? console.log)(`care: skipped patient ${id.slice(0, 4)}…: ${e.message}`);
        return null;
      });
      if (profile !== null && profile.lastSeen < cutoff && known.size === 0) await rm(store.dirOf(id), { recursive: true, force: true });
      return n;
    });
  }
  (config.log ?? console.log)(`care: purged ${purged} recording(s) older than ${config.retentionDays} days`);
  return purged;
}

function relPath(req: Request): string | null {
  const p = new URL(req.url).pathname;
  return p.startsWith("/care/") ? p.slice("/care".length) : null;
}

function offHandler(log: (line: string) => void): CareHandler {
  log("care: off (set TOTA_DATA_DIR and TOTA_THERAPIST_PASSWORD to turn on)");
  return async (req) => {
    const p = relPath(req);
    if (p === null) return null;
    if (req.method === "GET" && p === "/status") return json(200, { enabled: false });
    return fail(503, "Care features are switched off on this server: set TOTA_DATA_DIR and TOTA_THERAPIST_PASSWORD.");
  };
}

const MIN_SECRET = 32;

function checkSecret(secret: string, where: string): string {
  if (secret.length < MIN_SECRET) throw new Error(`${where} must be at least ${MIN_SECRET} characters`);
  return secret;
}

function resolveSecret(config: CareConfig, dataDir: string): string {
  if (config.sessionSecret !== null) return checkSecret(config.sessionSecret, "TOTA_SESSION_SECRET");
  const file = path.join(dataDir, "session-secret");
  try {
    return checkSecret(readFileSync(file, "utf8").trim(), file);
  } catch (e) {
    if (!(e instanceof Error) || !isMissing(e)) throw e;
  }
  const fresh = randomBytes(32).toString("hex");
  try {
    writeFileSync(file, fresh, { flag: "wx", mode: 0o600 });
    return fresh;
  } catch (e) {
    if (e instanceof Error && "code" in e && e.code === "EEXIST") return checkSecret(readFileSync(file, "utf8").trim(), file);
    throw e;
  }
}

export function createCareHandlerFromEnv(env: Readonly<Record<string, string | undefined>>, log: (line: string) => void = (line) => console.error(line)): CareHandler {
  try {
    return createCareHandler({ ...loadCareConfig(env), log });
  } catch (e) {
    log(`care: NOT STARTED, the therapist link is off: ${e instanceof Error ? e.message : "unknown error"}`);
    return offHandler(log);
  }
}

export function createCareHandler(config: CareConfig): CareHandler {
  const { dataDir, therapistPassword } = config;
  const log = config.log ?? ((line: string) => console.log(line));
  if (dataDir === null || therapistPassword === null) return offHandler(log);
  if (therapistPassword.length < MIN_PASSWORD) throw new Error(`TOTA_THERAPIST_PASSWORD must be at least ${MIN_PASSWORD} characters`);

  const now = config.now ?? Date.now;
  mkdirSync(path.join(path.resolve(dataDir), "patients"), { recursive: true, mode: 0o700 });
  const secret = resolveSecret(config, path.resolve(dataDir));
  const store = createStore(dataDir);

  const totalLock = `${store.root}|total`;
  let totalBytes: number | null = null;
  const invalidateTotal = () =>
    withLock(totalLock, async () => {
      totalBytes = null;
    });

  const purge = () => purgeExpired({ dataDir, retentionDays: config.retentionDays, now: config.now, log }).then((n) => (n > 0 ? invalidateTotal() : undefined), (e: Error) => log(`care: purge failed: ${e.message}`));
  void purge();
  setInterval(purge, DAY_MS).unref();

  const seedDemo = () => withLock(store.lockKey(DEMO_PATIENT_ID), async () => {
    const t = now();
    const snapshot = demoSnapshot(t);
    await mkdir(store.recDir(DEMO_PATIENT_ID), { recursive: true, mode: 0o700 });
    const before = await store.readProfile(DEMO_PATIENT_ID);
    if (before !== null && before.tokenHash !== DEMO_TOKEN_HASH) { log(`care: ${DEMO_PATIENT_ID} belongs to a real device, not seeding the demo`); return; }
    await store.writeProfile(DEMO_PATIENT_ID, { tokenHash: DEMO_TOKEN_HASH, createdAt: before?.createdAt ?? t, lastSeen: snapshot.ts, name: snapshot.name });
    await writeAtomic(path.join(store.dirOf(DEMO_PATIENT_ID), "snapshot.json"), JSON.stringify(snapshot));
    if ((await store.readPlan(DEMO_PATIENT_ID)).rev === 0) await writeAtomic(path.join(store.dirOf(DEMO_PATIENT_ID), "plan.json"), JSON.stringify(demoPlan(t)));
  }).catch((e: Error) => log(`care: demo patient refresh failed: ${e.message}`));
  const demoReady = config.demo ? seedDemo() : Promise.resolve();
  if (config.demo) setInterval(seedDemo, DEMO_REFRESH_MS).unref();

  const therapist: string = therapistPassword;
  const familyPassword = config.familyPassword ?? null;
  const family = familyPassword !== null && familyPassword.length >= MIN_FAMILY_PASSWORD ? familyPassword : null;
  if (familyPassword !== null && family === null) log(`care: family sign-in is off, TOTA_FAMILY_PASSWORD must be at least ${MIN_FAMILY_PASSWORD} characters`);
  const mac = (role: CareRole, password: string, body: string) => createHmac("sha256", secret).update(`v3.${role}.${sha256Hex(password)}.${body}`).digest("base64url");

  function sessionValid(req: Request, role: CareRole, password: string): boolean {
    const raw = req.headers.get("cookie");
    if (!raw) return false;
    for (const part of raw.split(";")) {
      const eq = part.indexOf("=");
      if (eq < 0 || part.slice(0, eq).trim() !== SESSION_COOKIES[role]) continue;
      const value = part.slice(eq + 1).trim();
      const dot = value.lastIndexOf(".");
      const body = value.slice(0, dot);
      const [tokenRole, exp] = body.split(".");
      if (dot < 0 || tokenRole !== role || !/^\d{10,16}$/.test(exp ?? "")) return false;
      return safeEqual(value.slice(dot + 1), mac(role, password, body)) && Number(exp) > now();
    }
    return false;
  }

  const isHttps = (req: Request) => req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() === "https" || new URL(req.url).protocol === "https:";

  function cookie(req: Request, role: CareRole, value: string, maxAgeSec: number): string {
    return `${SESSION_COOKIES[role]}=${value}; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Strict; Path=/care${isHttps(req) ? "; Secure" : ""}`;
  }

  /* The proxy in front appends the address it saw, so the last entry is the one a client cannot forge. */
  const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";

  const logins: Record<CareRole, ReturnType<typeof windowLimiter>> = {
    therapist: windowLimiter(LOGIN_WINDOW_MS, LOGIN_MAX_FAILURES, LOGIN_MAX_FAILURES_ALL, now),
    family: windowLimiter(LOGIN_WINDOW_MS, LOGIN_MAX_FAILURES, LOGIN_MAX_FAILURES_ALL, now),
  };
  const registrations = windowLimiter(REGISTER_WINDOW_MS, REGISTER_MAX_PER_IP, REGISTER_MAX_ALL, now);

  async function login(req: Request, role: CareRole, password: string): Promise<Response> {
    const ip = clientIp(req);
    const wait = logins[role].retryAfterMs(ip);
    if (wait > 0) return fail(429, "Too many wrong passwords. Try again later.", { "retry-after": String(Math.ceil(wait / 1000)) });
    if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return fail(415, "Send application/json.");
    const body = await readBody(req, MAX_LOGIN_BYTES);
    if (body === null) return fail(413, "Request too large.");
    const v = parseJson(body.toString("utf8"));
    if (!isObj(v) || typeof v.password !== "string") return fail(400, "Send {\"password\": \"...\"}.");
    if (!safeEqual(v.password, password)) {
      logins[role].record(ip);
      return fail(401, "Wrong password.");
    }
    logins[role].clear(ip);
    const exp = `${role}.${now() + SESSION_MS}`;
    return noContent({ "set-cookie": cookie(req, role, `${exp}.${mac(role, password, exp)}`, SESSION_MS / 1000) });
  }

  const registerLock = `${store.root}|register`;
  let uploadsRunning = 0;

  async function usedBytes(): Promise<number> {
    if (totalBytes !== null) return totalBytes;
    let sum = 0;
    for (const id of await store.patientIds()) for (const m of await store.listRecordings(id)) sum += m.bytes;
    totalBytes = sum;
    return sum;
  }

  function credentials(req: Request): { id: string; hash: string } | Response {
    const id = req.headers.get(PATIENT_ID_HEADER);
    if (id === null || !ID_RE.test(id)) return fail(400, `${PATIENT_ID_HEADER} must be 16 to 64 letters, digits, - or _.`);
    const auth = req.headers.get("authorization") ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (token.length < MIN_TOKEN || token.length > MAX_TOKEN) return fail(401, `Send "Authorization: Bearer <token>" with a token of at least ${MIN_TOKEN} characters.`);
    return { id, hash: sha256Hex(token) };
  }

  async function verify(id: string, profile: Profile, hash: string): Promise<string | Response> {
    if (!safeEqual(profile.tokenHash, hash)) return fail(401, "This patient id is registered to a different device token.");
    const t = now();
    if (t - profile.lastSeen > LAST_SEEN_STEP_MS) await store.writeProfile(id, { ...profile, lastSeen: t });
    return id;
  }

  async function authPatient(req: Request): Promise<string | Response | null> {
    const who = credentials(req);
    if (who instanceof Response) return who;
    return withLock(store.lockKey(who.id), async () => {
      const profile = await store.readProfile(who.id);
      return profile === null ? null : verify(who.id, profile, who.hash);
    });
  }

  async function registrationClosed(req: Request): Promise<Response | null> {
    if ((await store.patientIds()).length >= MAX_PATIENTS) return fail(503, "This server has reached its patient limit.");
    const wait = registrations.retryAfterMs(clientIp(req));
    return wait > 0 ? fail(429, "Too many new patients from this address. Try again later.", { "retry-after": String(Math.ceil(wait / 1000)) }) : null;
  }

  async function registerPatient(req: Request): Promise<string | Response> {
    const who = credentials(req);
    if (who instanceof Response) return who;
    return withLock(store.lockKey(who.id), async () => {
      const profile = await store.readProfile(who.id);
      if (profile !== null) return verify(who.id, profile, who.hash);
      return withLock(registerLock, async () => {
        const closed = await registrationClosed(req);
        if (closed !== null) return closed;
        const t = now();
        await mkdir(store.recDir(who.id), { recursive: true, mode: 0o700 });
        try {
          await store.writeProfile(who.id, { tokenHash: who.hash, createdAt: t, lastSeen: t });
        } catch (e) {
          await rm(store.dirOf(who.id), { recursive: true, force: true });
          throw e;
        }
        registrations.record(clientIp(req));
        return who.id;
      });
    });
  }

  async function putSnapshot(req: Request): Promise<Response> {
    const known = await authPatient(req);
    if (known instanceof Response) return known;
    const body = await readBody(req, MAX_SNAPSHOT_BYTES);
    if (body === null) return fail(413, "Snapshot is larger than 1 MB.");
    const v = parseJson(body.toString("utf8"));
    if (!isSnapshot(v)) return fail(400, "Body is not a valid patient snapshot.");
    const id = known ?? (await registerPatient(req));
    if (id instanceof Response) return id;
    const clean: PatientSnapshot = {
      name: v.name, lang: v.lang, ts: v.ts, sessions: v.sessions, days: v.days, alerts: v.alerts, today: v.today,
      aaahBest: v.aaahBest, loudBest: v.loudBest, melodyBest: v.melodyBest,
    };
    return withLock(store.lockKey(id), async () => {
      const profile = await store.readProfile(id);
      if (profile === null) return fail(404, "No such patient.");
      await writeAtomic(path.join(store.dirOf(id), "snapshot.json"), JSON.stringify(clean));
      const name = clean.name.trim();
      if (profile.name !== name) await store.writeProfile(id, { ...profile, name });
      return noContent();
    });
  }

  async function postRecording(req: Request): Promise<Response> {
    const known = await authPatient(req);
    if (known instanceof Response) return known;
    if (known === null) {
      const closed = await registrationClosed(req);
      if (closed !== null) return closed;
    }
    if (uploadsRunning >= MAX_UPLOADS_AT_ONCE) return fail(503, "Busy with other recordings. Try again in a moment.", { "retry-after": "5" });
    uploadsRunning++;
    try {
      return await receiveRecording(req, known);
    } finally {
      uploadsRunning--;
    }
  }

  async function receiveRecording(req: Request, known: string | null): Promise<Response> {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) return fail(400, "Send multipart/form-data with fields audio and meta.");
    const body = await readBody(req, MAX_AUDIO_BYTES + MULTIPART_OVERHEAD);
    if (body === null) return fail(413, `Recording is larger than ${MAX_AUDIO_BYTES / (1024 * 1024)} MB.`);
    let form: FormData;
    try {
      form = await new Response(body, { headers: { "content-type": contentType } }).formData();
    } catch {
      return fail(400, "Could not read the multipart body.");
    }
    const file = form.get("audio");
    const metaText = form.get("meta");
    if (!(file instanceof File)) return fail(400, "Field audio must be a file.");
    if (typeof metaText !== "string") return fail(400, "Field meta must be a JSON string.");
    const upload = parseUpload(metaText);
    if (typeof upload === "string") return fail(400, upload);
    if (file.size === 0) return fail(400, "The audio file is empty.");
    if (file.size > MAX_AUDIO_BYTES) return fail(413, `Recording is larger than ${MAX_AUDIO_BYTES / (1024 * 1024)} MB.`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const declared = (file.type.split(";")[0] ?? "").trim().toLowerCase();
    const mime = sniffAudio(bytes) ?? (ALLOWED_MIME.has(declared) ? declared : null);
    if (mime === null) return fail(415, `Not recognised as audio (declared "${declared || "none"}"). Accepted: ${[...ALLOWED_MIME].join(", ")}.`);
    const localDay = form.get("localDay");
    const id = known ?? (await registerPatient(req));
    if (id instanceof Response) return id;

    return withLock(store.lockKey(id), async () => {
      const existing = await store.listRecordings(id);
      if (existing.length >= MAX_RECORDINGS) return fail(413, `Storage full: at most ${MAX_RECORDINGS} recordings per patient. Ask the therapist to delete some.`);
      if (existing.reduce((sum, m) => sum + m.bytes, 0) + bytes.byteLength > MAX_PATIENT_BYTES) return fail(413, "Storage full: this patient has used its 2 GB of recordings. Ask the therapist to delete some.");
      if ((await store.readProfile(id)) === null) return fail(404, "No such patient.");
      const reserved = await withLock(totalLock, async () => {
        const used = await usedBytes();
        if (used + bytes.byteLength > (config.maxTotalBytes ?? MAX_TOTAL_BYTES)) return false;
        totalBytes = used + bytes.byteLength;
        return true;
      });
      if (!reserved) return fail(507, "The server has run out of room for recordings.");
      const t = now();
      const meta: RecordingMeta = { ...upload, id: randomBytes(16).toString("base64url"), ts: t, day: pickDay(typeof localDay === "string" ? localDay : null, t), mime, bytes: bytes.byteLength };
      try {
        await writeAtomic(store.recFile(id, meta.id, "bin"), bytes);
        await writeAtomic(store.recFile(id, meta.id, "json"), JSON.stringify(meta));
      } catch (e) {
        await invalidateTotal();
        throw e;
      }
      return json(201, meta);
    });
  }

  async function getPlanForPatient(req: Request): Promise<Response> {
    const auth = await authPatient(req);
    if (auth instanceof Response) return auth;
    return json(200, auth === null ? { rev: 0, rx: {}, notes: [] } : await store.readPlan(auth));
  }

  async function deleteMe(req: Request): Promise<Response> {
    const auth = await authPatient(req);
    if (auth instanceof Response) return auth;
    if (auth !== null) {
      await withLock(store.lockKey(auth), () => rm(store.dirOf(auth), { recursive: true, force: true }));
      await invalidateTotal();
    }
    return noContent();
  }

  async function listPatients(): Promise<Response> {
    const out: PatientSummary[] = [];
    for (const id of await store.patientIds()) {
      const profile = await store.readProfile(id);
      if (profile === null) continue;
      const name = profile.name?.trim() || (await store.readSnapshot(id))?.name.trim() || "Unnamed";
      out.push({ id, name, lastSeen: profile.lastSeen, recordings: (await store.metaNames(id)).length });
    }
    out.sort((a, b) => Number(b.id === DEMO_PATIENT_ID) - Number(a.id === DEMO_PATIENT_ID) || b.lastSeen - a.lastSeen);
    return json(200, out);
  }

  async function patientDetail(id: string): Promise<Response> {
    if ((await store.readProfile(id)) === null) return fail(404, "No such patient.");
    const detail: PatientDetail = { id, snapshot: await store.readSnapshot(id), plan: await store.readPlan(id), recordings: await store.listRecordings(id) };
    return json(200, detail);
  }

  async function familyView(id: string): Promise<Response> {
    if ((await store.readProfile(id)) === null) return fail(404, "No such patient.");
    const view: FamilyView = { id, snapshot: await store.readSnapshot(id), plan: await store.readPlan(id) };
    return json(200, view);
  }

  async function sendAudio(req: Request, id: string, rid: string): Promise<Response> {
    const meta = await store.readMeta(id, rid);
    if (meta === null) return fail(404, "No such recording.");
    const file = store.recFile(id, rid, "bin");
    const size = (await stat(file)).size;
    const base = { "content-type": meta.mime, "accept-ranges": "bytes", "content-disposition": "inline", "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
    const choice = chooseRange(req.headers.get("range"), size);
    if (choice.kind === "unsatisfiable") return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${size}` } });
    const [start, end] = choice.kind === "partial" ? [choice.start, choice.end] : [0, size - 1];
    const length = end - start + 1;
    const headers = choice.kind === "partial" ? { ...base, "content-length": String(length), "content-range": `bytes ${start}-${end}/${size}` } : { ...base, "content-length": String(length) };
    const status = choice.kind === "partial" ? 206 : 200;
    if (req.method === "HEAD") return new Response(null, { status, headers });
    const fh = await open(file, "r");
    try {
      const buf = Buffer.alloc(length);
      const { bytesRead } = await fh.read(buf, 0, length, start);
      return new Response(buf.subarray(0, bytesRead), { status, headers });
    } finally {
      await fh.close();
    }
  }

  async function deleteRecording(id: string, rid: string): Promise<Response> {
    return withLock(store.lockKey(id), async () => {
      if ((await store.readMeta(id, rid)) === null) return fail(404, "No such recording.");
      try {
        await removeRecording(store, id, rid);
      } finally {
        await invalidateTotal();
      }
      return noContent();
    });
  }

  function parsePatch(v: Json | undefined): PlanPatch | string {
    if (!isObj(v)) return "Body must be a JSON object.";
    const patch: PlanPatch = {};
    if (v.rx !== undefined) {
      if (!isObj(v.rx) || Object.keys(v.rx).length > MAX_RX_KEYS) return `rx must be an object of at most ${MAX_RX_KEYS} yes/no flags.`;
      const rx: Record<string, boolean> = {};
      for (const [k, x] of Object.entries(v.rx)) {
        if (!PLAN_KEY_RE.test(k) || typeof x !== "boolean") return "rx keys must be short names and values true or false.";
        rx[k] = x;
      }
      patch.rx = rx;
    }
    if (v.addNote !== undefined) {
      if (typeof v.addNote !== "string" || v.addNote.trim() === "" || v.addNote.length > MAX_NOTE_CHARS) return `addNote must be 1 to ${MAX_NOTE_CHARS} characters.`;
      patch.addNote = v.addNote.trim();
    }
    if (v.removeNote !== undefined) {
      if (typeof v.removeNote !== "string" || v.removeNote.length > 64) return "removeNote must be a note id.";
      patch.removeNote = v.removeNote;
    }
    return patch.rx === undefined && patch.addNote === undefined && patch.removeNote === undefined ? "Nothing to change: send rx, addNote or removeNote." : patch;
  }

  async function patchPlan(req: Request, id: string): Promise<Response> {
    const body = await readBody(req, MAX_JSON_BYTES);
    if (body === null) return fail(413, "Request too large.");
    const patch = parsePatch(parseJson(body.toString("utf8")));
    if (typeof patch === "string") return fail(400, patch);
    return withLock(store.lockKey(id), async () => {
      if ((await store.readProfile(id)) === null) return fail(404, "No such patient.");
      const plan = await store.readPlan(id);
      let notes = plan.notes;
      if (patch.removeNote !== undefined) {
        if (notes.some((n) => n.id === patch.removeNote && n.from === "family")) return fail(403, "That note is from the family. Only they can remove it.");
        notes = notes.filter((n) => n.id !== patch.removeNote);
      }
      if (patch.addNote !== undefined) {
        if (notes.length >= MAX_NOTES) return fail(413, `A plan holds at most ${MAX_NOTES} notes.`);
        const note: PlanNote = { id: randomBytes(9).toString("base64url"), ts: now(), text: patch.addNote, from: "doctor" };
        notes = [...notes, note];
      }
      const next: CarePlan = { rev: plan.rev + 1, rx: { ...plan.rx, ...patch.rx }, notes };
      await writeAtomic(path.join(store.dirOf(id), "plan.json"), JSON.stringify(next));
      return json(200, next);
    });
  }

  function parseFamilyNote(v: Json | undefined): FamilyNoteInput | string {
    if (!isObj(v)) return "Body must be a JSON object.";
    if (typeof v.text !== "string") return "text must be a string.";
    const text = v.text.trim();
    if (text === "" || text.length > MAX_FAMILY_NOTE_CHARS) return `text must be 1 to ${MAX_FAMILY_NOTE_CHARS} characters.`;
    const cleanText = clean(text, MAX_FAMILY_NOTE_CHARS);
    if (cleanText === "") return "text must hold some words.";
    if (v.who === undefined) return { text: cleanText };
    if (typeof v.who !== "string") return "who must be a string.";
    if (v.who.trim().length > MAX_FAMILY_WHO_CHARS) return `who must be at most ${MAX_FAMILY_WHO_CHARS} characters.`;
    const who = clean(v.who, MAX_FAMILY_WHO_CHARS);
    return who === "" ? { text: cleanText } : { text: cleanText, who };
  }

  async function addFamilyNote(req: Request, id: string): Promise<Response> {
    const body = await readBody(req, MAX_JSON_BYTES);
    if (body === null) return fail(413, "Request too large.");
    const input = parseFamilyNote(parseJson(body.toString("utf8")));
    if (typeof input === "string") return fail(400, input);
    return withLock(store.lockKey(id), async () => {
      if ((await store.readProfile(id)) === null) return fail(404, "No such patient.");
      const plan = await store.readPlan(id);
      if (plan.notes.filter((n) => n.from === "family").length >= MAX_FAMILY_NOTES) return fail(413, `A patient holds at most ${MAX_FAMILY_NOTES} family notes. Remove one first.`);
      if (plan.notes.length >= MAX_NOTES) return fail(413, `A plan holds at most ${MAX_NOTES} notes.`);
      const note: PlanNote = { id: randomBytes(9).toString("base64url"), ts: now(), text: input.text, from: "family", ...(input.who === undefined ? {} : { who: input.who }) };
      const next: CarePlan = { ...plan, rev: plan.rev + 1, notes: [...plan.notes, note] };
      await writeAtomic(path.join(store.dirOf(id), "plan.json"), JSON.stringify(next));
      return json(201, next);
    });
  }

  async function removeFamilyNote(id: string, noteId: string): Promise<Response> {
    return withLock(store.lockKey(id), async () => {
      if ((await store.readProfile(id)) === null) return fail(404, "No such patient.");
      const plan = await store.readPlan(id);
      const note = plan.notes.find((n) => n.id === noteId);
      if (!note) return fail(404, "No such note.");
      if (note.from !== "family") return fail(403, "That note is from the doctor. Only they can remove it.");
      const next: CarePlan = { ...plan, rev: plan.rev + 1, notes: plan.notes.filter((n) => n.id !== noteId) };
      await writeAtomic(path.join(store.dirOf(id), "plan.json"), JSON.stringify(next));
      return json(200, next);
    });
  }

  async function route(req: Request, p: string): Promise<Response> {
    const parts = p.slice(1).split("/");
    const m = req.method;
    const [a, b, c, d, e] = parts;
    const is = (n: number) => parts.length === n;
    const wrongMethod = () => fail(405, "Method not allowed.");

    if (a === "status" && is(1)) return m === "GET" ? json(200, { enabled: true }) : wrongMethod();

    if (a === "p") {
      if (is(1)) return m === "DELETE" ? deleteMe(req) : wrongMethod();
      if (is(2) && b === "snapshot") return m === "PUT" ? putSnapshot(req) : wrongMethod();
      if (is(2) && b === "recordings") return m === "POST" ? postRecording(req) : wrongMethod();
      if (is(2) && b === "plan") return m === "GET" ? getPlanForPatient(req) : wrongMethod();
      return fail(404, "Not found.");
    }

    if (a === "t" || a === "f") await demoReady;

    if (a === "t") {
      if (b === "login" && is(2)) return m === "POST" ? login(req, "therapist", therapist) : wrongMethod();
      if (b === "logout" && is(2)) return m === "POST" ? noContent({ "set-cookie": cookie(req, "therapist", "", 0) }) : wrongMethod();
      if (!sessionValid(req, "therapist", therapist)) return fail(401, "Sign in first.");
      if (b === "me" && is(2)) return m === "GET" ? noContent() : wrongMethod();
      if (b === "patients" && is(2)) return m === "GET" ? listPatients() : wrongMethod();
      if (b === "patients" && c !== undefined) {
        if (!ID_RE.test(c)) return fail(400, "Malformed patient id.");
        if (is(3)) return m === "GET" ? patientDetail(c) : wrongMethod();
        if (d === "plan" && is(4)) return m === "PUT" ? patchPlan(req, c) : wrongMethod();
        if (d === "recordings" && e !== undefined && is(5)) {
          if (!ID_RE.test(e)) return fail(400, "Malformed recording id.");
          if (m === "GET" || m === "HEAD") return sendAudio(req, c, e);
          return m === "DELETE" ? deleteRecording(c, e) : wrongMethod();
        }
      }
    }

    if (a === "f") {
      if (family === null) return fail(503, "Family sign-in is off on this server.");
      if (b === "login" && is(2)) return m === "POST" ? login(req, "family", family) : wrongMethod();
      if (b === "logout" && is(2)) return m === "POST" ? noContent({ "set-cookie": cookie(req, "family", "", 0) }) : wrongMethod();
      if (!sessionValid(req, "family", family)) return fail(401, "Sign in first.");
      if (b === "me" && is(2)) return m === "GET" ? noContent() : wrongMethod();
      if (b === "patients" && is(2)) return m === "GET" ? listPatients() : wrongMethod();
      if (b === "patients" && c !== undefined) {
        if (!ID_RE.test(c)) return fail(400, "Malformed patient id.");
        if (is(3)) return m === "GET" ? familyView(c) : wrongMethod();
        if (d === "notes" && is(4)) return m === "POST" ? addFamilyNote(req, c) : wrongMethod();
        if (d === "notes" && e !== undefined && is(5)) {
          if (!NOTE_ID_RE.test(e)) return fail(400, "Malformed note id.");
          return m === "DELETE" ? removeFamilyNote(c, e) : wrongMethod();
        }
      }
    }
    return fail(404, "Not found.");
  }

  return async (req) => {
    const p = relPath(req);
    if (p === null) return null;
    try {
      return await route(req, p);
    } catch (e) {
      log(`care: ${req.method} ${p.replace(/[A-Za-z0-9_-]{16,}/g, ":id")} failed: ${e instanceof Error ? e.message : "unknown error"}`);
      return fail(500, "The care server hit an error.");
    }
  };
}
