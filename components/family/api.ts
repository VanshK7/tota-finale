import { CARE_BASE } from "@/lib/careTypes";
import type { FamilyView, PatientSummary } from "@/lib/careTypes";
import { call, jsonOf, signIn } from "@/components/therapist/api";

const F = `${CARE_BASE}/f`;

export const familyLogin = (password: string) => signIn(F, password);

export async function familyLogout(): Promise<void> {
  await call(`${F}/logout`, { method: "POST" });
}

export async function familyMe(): Promise<void> {
  await call(`${F}/me`);
}

export async function familyPatients(): Promise<PatientSummary[]> {
  return jsonOf<PatientSummary[]>(await call(`${F}/patients`));
}

export async function familyView(id: string): Promise<FamilyView> {
  return jsonOf<FamilyView>(await call(`${F}/patients/${encodeURIComponent(id)}`));
}
