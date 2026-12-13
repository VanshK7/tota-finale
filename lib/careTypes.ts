import type { Session, Today } from "./store";
import type { CareAlert } from "./safety";

export const CARE_BASE = "/care";
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
export const DEFAULT_RETENTION_DAYS = 90;
export const MAX_SNAPSHOT_SESSIONS = 1500;
export const PATIENT_ID_HEADER = "x-care-id";
export const THERAPIST_COOKIE = "care_session";
export const IDENTITY_KEY = "tota.care.v1";
export const FAMILY_COOKIE = "care_family";

export type CareRole = "therapist" | "family";
export const SESSION_COOKIES: Record<CareRole, string> = { therapist: THERAPIST_COOKIE, family: FAMILY_COOKIE };

export const REC_KINDS = ["talk", "aaah", "loud", "read", "fluency", "breath", "prosody"] as const;
export type RecKind = (typeof REC_KINDS)[number];

/* What the patient's phone sends next to the audio (multipart field "meta", JSON). */
export type RecordingUpload = {
  kind: RecKind;
  durMs: number;
  lang?: "hi" | "hinglish" | "en";
  /* Words Toto showed or asked, e.g. the sentence to read. */
  prompt?: string;
  /* What the speech engine heard. Talk turns and read-aloud only. */
  heard?: string;
  /* One human line for the therapist, e.g. "Longest aaah 7.2 s". */
  note?: string;
};

export type RecordingMeta = RecordingUpload & {
  id: string;
  ts: number;
  /* Local calendar day on the patient's phone, YYYY-MM-DD. */
  day: string;
  mime: string;
  bytes: number;
};

/* The numbers and notes the therapist page needs. No audio. Pushed whole after each change. */
export type PatientSnapshot = {
  name: string;
  lang: "hi" | "hinglish" | "en";
  ts: number;
  sessions: Session[];
  days: Record<string, boolean>;
  alerts: CareAlert[];
  today: Today;
  aaahBest: number;
  loudBest: number;
  melodyBest: number;
};

export const MAX_FAMILY_NOTE_CHARS = 140;
export const MAX_FAMILY_WHO_CHARS = 40;
export const MAX_FAMILY_NOTES = 20;

export type NoteFrom = "doctor" | "family";
export type PlanNote = { id: string; ts: number; text: string; from: NoteFrom; who?: string };

export type FamilyNoteInput = { text: string; who?: string };

/* Written by the therapist, pulled by the patient's phone. rev only ever goes up. */
export type CarePlan = {
  rev: number;
  rx: Record<string, boolean>;
  notes: PlanNote[];
};

export type PlanPatch = { rx?: Record<string, boolean>; addNote?: string; removeNote?: string };

export type PatientSummary = { id: string; name: string; lastSeen: number; recordings: number };

export type FamilyView = { id: string; snapshot: PatientSnapshot | null; plan: CarePlan };

export type PatientDetail = { id: string; snapshot: PatientSnapshot | null; plan: CarePlan; recordings: RecordingMeta[] };

/* Routes. Patient routes carry x-care-id plus "authorization: Bearer <token>".
   Therapist routes carry the care_session cookie, family routes the care_family cookie. */
export const ROUTES = {
  status: "GET /care/status",                                  // -> { enabled: boolean }
  putSnapshot: "PUT /care/p/snapshot",                         // PatientSnapshot -> 204
  postRecording: "POST /care/p/recordings",                    // multipart audio + meta -> 201 RecordingMeta
  getPlan: "GET /care/p/plan",                                 // -> CarePlan
  deleteMe: "DELETE /care/p",                                  // erases everything for this patient -> 204
  login: "POST /care/t/login",                                 // { password } -> 204 + cookie | 401 | 429
  logout: "POST /care/t/logout",                               // -> 204
  me: "GET /care/t/me",                                        // -> 204 | 401
  patients: "GET /care/t/patients",                            // -> PatientSummary[]
  patient: "GET /care/t/patients/:id",                         // -> PatientDetail
  audio: "GET /care/t/patients/:id/recordings/:rid",           // audio bytes, honours Range
  deleteRecording: "DELETE /care/t/patients/:id/recordings/:rid", // -> 204
  patchPlan: "PUT /care/t/patients/:id/plan",                  // PlanPatch -> CarePlan
  familyLogin: "POST /care/f/login",                           // { password } -> 204 + cookie | 401 | 429 | 503 when family sign-in is off
  familyLogout: "POST /care/f/logout",                         // -> 204
  familyMe: "GET /care/f/me",                                  // -> 204 | 401
  familyPatients: "GET /care/f/patients",                      // -> PatientSummary[]
  familyPatient: "GET /care/f/patients/:id",                   // -> FamilyView
  addFamilyNote: "POST /care/f/patients/:id/notes",            // FamilyNoteInput -> CarePlan | 400 | 413 past 20 notes
  removeFamilyNote: "DELETE /care/f/patients/:id/notes/:noteId", // -> CarePlan | 403 for a doctor note | 404
} as const;
