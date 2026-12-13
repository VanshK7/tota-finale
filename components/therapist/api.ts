import { CARE_BASE } from "@/lib/careTypes";
import type { CarePlan, PatientDetail, PatientSummary, PlanPatch } from "@/lib/careTypes";
import { retryAfterSeconds } from "./helpers";

export class SessionExpired extends Error {
  constructor() { super("Your session has ended."); this.name = "SessionExpired"; }
}

export class CareHttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.name = "CareHttpError"; this.status = status; }
}

export class NetworkDown extends Error {
  constructor() { super("Could not reach the server. Check the connection and try again."); this.name = "NetworkDown"; }
}

const T = `${CARE_BASE}/t`;

export async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: "same-origin", cache: "no-store", ...init });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new NetworkDown();
  }
  if (res.status === 401) throw new SessionExpired();
  if (!res.ok) throw new CareHttpError(res.status, await serverMessage(res));
  return res;
}

async function serverMessage(res: Response): Promise<string> {
  try {
    const body: { error?: string } = await res.json();
    if (typeof body.error === "string" && body.error) return body.error;
  } catch {}
  return `The server answered ${res.status}.`;
}

export async function jsonOf<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

export const audioUrl = (patientId: string, recId: string): string =>
  `${T}/patients/${encodeURIComponent(patientId)}/recordings/${encodeURIComponent(recId)}`;

export async function fetchEnabled(): Promise<boolean> {
  const res = await call(`${CARE_BASE}/status`);
  return (await jsonOf<{ enabled: boolean }>(res)).enabled;
}

export async function fetchSignedIn(): Promise<boolean> {
  try {
    await call(`${T}/me`);
    return true;
  } catch (e) {
    if (e instanceof SessionExpired) return false;
    throw e;
  }
}

export type LoginResult = { ok: true } | { ok: false; reason: "wrong" } | { ok: false; reason: "limited"; retryAfter: number };

export async function signIn(base: string, password: string): Promise<LoginResult> {
  let res: Response;
  try {
    res = await fetch(`${base}/login`, {
      method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }),
    });
  } catch {
    throw new NetworkDown();
  }
  if (res.status === 204 || res.ok) return { ok: true };
  if (res.status === 401) return { ok: false, reason: "wrong" };
  if (res.status === 429) return { ok: false, reason: "limited", retryAfter: retryAfterSeconds(res.headers.get("retry-after")) };
  throw new CareHttpError(res.status, `The server answered ${res.status}.`);
}

export const login = (password: string): Promise<LoginResult> => signIn(T, password);

export async function logout(): Promise<void> {
  await call(`${T}/logout`, { method: "POST" });
}

export async function fetchPatients(): Promise<PatientSummary[]> {
  return jsonOf<PatientSummary[]>(await call(`${T}/patients`));
}

export async function fetchPatient(id: string, signal?: AbortSignal): Promise<PatientDetail> {
  return jsonOf<PatientDetail>(await call(`${T}/patients/${encodeURIComponent(id)}`, { signal }));
}

export async function deleteRecording(patientId: string, recId: string): Promise<void> {
  await call(audioUrl(patientId, recId), { method: "DELETE" });
}

export async function putPlan(patientId: string, patch: PlanPatch): Promise<CarePlan> {
  return jsonOf<CarePlan>(await call(`${T}/patients/${encodeURIComponent(patientId)}/plan`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(patch),
  }));
}
