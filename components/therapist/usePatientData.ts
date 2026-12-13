"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CarePlan, PatientDetail, PlanPatch } from "@/lib/careTypes";
import { deleteRecording, fetchPatient, putPlan, SessionExpired } from "./api";

const POLL_MS = 30000;
const FRESH_MS = 900;

export type DataState =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; detail: PatientDetail; refreshFailed: boolean };

export type PatientData = {
  state: DataState;
  freshIds: ReadonlySet<string>;
  reload: () => void;
  mutatePlan: (patch: PlanPatch) => Promise<CarePlan>;
  removeRecording: (recId: string) => Promise<void>;
};

const messageOf = (e: Error) => (e.message || "Something went wrong.");

export function usePatientData(patientId: string, onExpired: () => void): PatientData {
  const [state, setState] = useState<DataState>({ phase: "loading" });
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());
  const known = useRef<Set<string> | null>(null);
  const planBusy = useRef(0);
  const expired = useRef(onExpired);
  expired.current = onExpired;
  const live = useRef<AbortController | null>(null);

  const load = useCallback(async (initial: boolean) => {
    live.current?.abort();
    const ctl = new AbortController();
    live.current = ctl;
    try {
      const detail = await fetchPatient(patientId, ctl.signal);
      if (ctl.signal.aborted) return;
      const ids = new Set(detail.recordings.map((r) => r.id));
      if (known.current) {
        const added = [...ids].filter((id) => !known.current?.has(id));
        if (added.length) {
          setFreshIds(new Set(added));
          window.setTimeout(() => setFreshIds(new Set()), FRESH_MS);
        }
      }
      known.current = ids;
      setState((cur) => {
        const keepPlan = planBusy.current > 0 || (cur.phase === "ready" && cur.detail.plan.rev > detail.plan.rev);
        return { phase: "ready", detail: keepPlan && cur.phase === "ready" ? { ...detail, plan: cur.detail.plan } : detail, refreshFailed: false };
      });
    } catch (e) {
      if (ctl.signal.aborted) return;
      if (e instanceof SessionExpired) { expired.current(); return; }
      const message = e instanceof Error ? messageOf(e) : "Something went wrong.";
      setState((cur) => (cur.phase === "ready" && !initial ? { ...cur, refreshFailed: true } : { phase: "error", message }));
    }
  }, [patientId]);

  useEffect(() => {
    known.current = null;
    setState({ phase: "loading" });
    setFreshIds(new Set());
    void load(true);
    const tick = () => { if (document.visibilityState === "visible") void load(false); };
    const timer = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      live.current?.abort();
    };
  }, [load]);

  const reload = useCallback(() => { setState({ phase: "loading" }); void load(true); }, [load]);

  const mutatePlan = useCallback(async (patch: PlanPatch): Promise<CarePlan> => {
    planBusy.current++;
    try {
      const plan = await putPlan(patientId, patch);
      setState((cur) => (cur.phase === "ready" ? { ...cur, detail: { ...cur.detail, plan } } : cur));
      return plan;
    } catch (e) {
      if (e instanceof SessionExpired) expired.current();
      throw e;
    } finally {
      planBusy.current--;
    }
  }, [patientId]);

  const removeRecording = useCallback(async (recId: string): Promise<void> => {
    try {
      await deleteRecording(patientId, recId);
    } catch (e) {
      if (e instanceof SessionExpired) expired.current();
      throw e;
    }
    live.current?.abort();
    known.current?.delete(recId);
    setState((cur) => (cur.phase === "ready" ? { ...cur, detail: { ...cur.detail, recordings: cur.detail.recordings.filter((r) => r.id !== recId) } } : cur));
  }, [patientId]);

  return { state, freshIds, reload, mutatePlan, removeRecording };
}

