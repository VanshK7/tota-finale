"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Ic } from "@/lib/icons";
import type { PatientSummary } from "@/lib/careTypes";
import { fetchEnabled, fetchPatients, fetchSignedIn, logout, SessionExpired } from "./api";
import { formatHash, parseHash, relativeTime, TABS } from "./helpers";
import type { TabId } from "./helpers";
import { ToastProvider, useToast } from "./Toasts";
import { usePatientData } from "./usePatientData";
import Login from "./Login";
import RecordingsTab from "./RecordingsTab";
import ProgressTab from "./ProgressTab";
import PlanTab from "./PlanTab";
import ReportTab from "./ReportTab";

type Phase = "boot" | "disabled" | "login" | "app" | "failed";

export default function TherapistApp() {
  return (
    <ToastProvider>
      <Root />
    </ToastProvider>
  );
}

function Root() {
  const [phase, setPhase] = useState<Phase>("boot");
  const [failure, setFailure] = useState("");
  const [expired, setExpired] = useState(false);

  const boot = useCallback(async () => {
    setPhase("boot");
    try {
      if (!(await fetchEnabled())) { setPhase("disabled"); return; }
      setPhase((await fetchSignedIn()) ? "app" : "login");
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Something went wrong.");
      setPhase("failed");
    }
  }, []);
  useEffect(() => { void boot(); }, [boot]);

  const onExpired = useCallback(() => { setExpired(true); setPhase("login"); }, []);

  if (phase === "boot") return <BootSkeleton />;
  if (phase === "disabled") {
    return (
      <Notice title="Recordings are not set up on this server yet" body="Ask whoever looks after Toto to turn on therapist access. Nothing is wrong with your account." />
    );
  }
  if (phase === "failed") {
    return <Notice title="Could not reach Toto" body={failure} action={{ label: "Try again", onClick: () => void boot() }} />;
  }
  if (phase === "login") return <Login expired={expired} onSignedIn={() => { setExpired(false); setPhase("app"); }} />;
  return <Console onExpired={onExpired} onSignedOut={() => { setExpired(false); setPhase("login"); }} />;
}

function BootSkeleton() {
  return (
    <div className="tp-shell" aria-busy="true" aria-label="Loading">
      <div className="tp-header"><div className="tp-skel" style={{ width: 44, height: 44, borderRadius: 14 }} /><div className="tp-skel" style={{ width: 180, height: 22 }} /></div>
      <div className="tp-skel" style={{ height: 56, borderRadius: 16, marginTop: 14 }} />
      <div className="tp-skel" style={{ height: 120, borderRadius: 22, marginTop: 14 }} />
    </div>
  );
}

function Notice({ title, body, action }: { title: string; body: string; action?: { label: string; onClick: () => void } }) {
  return (
    <main className="tp-login">
      <div className="tp-login-card">
        <img className="tp-login-toto" src="/tota_sleeping.png" alt="" width={132} height={132} />
        <h1>{title}</h1>
        <p className="tp-lede">{body}</p>
        {action ? <button type="button" className="tp-btn primary block" onClick={action.onClick}>{action.label}</button> : null}
      </div>
    </main>
  );
}

function Console({ onExpired, onSignedOut }: { onExpired: () => void; onSignedOut: () => void }) {
  const toast = useToast();
  const [patients, setPatients] = useState<PatientSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  const [now, setNow] = useState(() => Date.now());

  const loadPatients = useCallback(async () => {
    try {
      setPatients(await fetchPatients());
      setListError(null);
    } catch (e) {
      if (e instanceof SessionExpired) { onExpired(); return; }
      setListError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }, [onExpired]);

  useEffect(() => {
    void loadPatients();
    const tick = () => { setNow(Date.now()); if (document.visibilityState === "visible") void loadPatients(); };
    const id = window.setInterval(tick, 30000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [loadPatients]);

  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const patient = useMemo(() => {
    if (!patients?.length) return null;
    return patients.find((p) => p.id === route.patient) ?? patients[0];
  }, [patients, route.patient]);

  const go = useCallback((tab: TabId, patientId: string | null) => {
    const next = { tab, patient: patientId };
    window.history.replaceState(null, "", formatHash(next));
    setRoute(next);
  }, []);

  async function signOut() {
    try { await logout(); } catch (e) {
      if (!(e instanceof SessionExpired)) { toast(e instanceof Error ? e.message : "Could not sign out.", "error"); return; }
    }
    window.history.replaceState(null, "", window.location.pathname);
    onSignedOut();
  }

  if (listError && !patients) return <Notice title="Could not load your patients" body={listError} action={{ label: "Try again", onClick: () => void loadPatients() }} />;
  if (!patients) return <BootSkeleton />;

  return (
    <div className="tp-shell">
      <header className="tp-header">
        <img className="tp-mark" src="/tota_proud.png" alt="" width={44} height={44} />
        <div className="tp-who">
          <h1 className="tp-name" title={patient?.name}>{patient?.name ?? "No patients yet"}</h1>
          {patient ? <div className="tp-seen">Last seen {relativeTime(patient.lastSeen, now)}</div> : null}
        </div>
        <button type="button" className="tp-btn ghost tp-signout" onClick={() => void signOut()}>
          <Ic n="logout" s={20} /><span>Sign out</span>
        </button>
      </header>
      {patients.length > 1 && patient ? (
        <label className="tp-pick">
          <span>Patient</span>
          <select value={patient.id} onChange={(e) => go(route.tab, e.target.value)}>
            {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <Ic n="back" s={16} />
        </label>
      ) : null}
      {patient ? (
        <PatientView key={patient.id} patient={patient} tab={route.tab} onTab={(t) => go(t, patients.length > 1 ? patient.id : null)} onExpired={onExpired} now={now} />
      ) : (
        <div className="tp-empty roomy">
          <img src="/tota_sleeping.png" alt="" width={120} height={120} />
          <h2>No patients yet</h2>
          <p>A patient appears here once their phone has shared a first recording.</p>
        </div>
      )}
    </div>
  );
}

function PatientView({ patient, tab, onTab, onExpired, now }: { patient: PatientSummary; tab: TabId; onTab: (t: TabId) => void; onExpired: () => void; now: number }) {
  const data = usePatientData(patient.id, onExpired);
  const refs = useRef<Record<TabId, HTMLButtonElement | null>>({ recordings: null, progress: null, plan: null, report: null });

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = TABS.findIndex((t) => t.id === tab);
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
    if (next == null) return;
    e.preventDefault();
    const t = TABS[(next + TABS.length) % TABS.length].id;
    onTab(t);
    refs.current[t]?.focus();
  }

  return (
    <>
      <div className="tp-tabs-wrap">
        <div className="tp-tabs" role="tablist" aria-label="Patient sections" onKeyDown={onKey}>
          {TABS.map((t) => (
            <button
              key={t.id} ref={(el) => { refs.current[t.id] = el; }} type="button" role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1} className="tp-tab" onClick={() => onTab(t.id)}
            >
              <Ic n={t.icon} s={20} /><span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>
      <Panel id="recordings" tab={tab}><RecordingsTab patientId={patient.id} data={data} now={now} /></Panel>
      <Panel id="progress" tab={tab}><ProgressTab data={data} now={now} /></Panel>
      <Panel id="plan" tab={tab}><PlanTab data={data} /></Panel>
      <Panel id="report" tab={tab}>{tab === "report" ? <ReportTab data={data} /> : null}</Panel>
    </>
  );
}

function Panel({ id, tab, children }: { id: TabId; tab: TabId; children: ReactNode }) {
  return (
    <section className="tp-panel" role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={tab !== id}>
      {children}
    </section>
  );
}
