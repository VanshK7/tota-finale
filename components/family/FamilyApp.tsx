"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ic } from "@/lib/icons";
import { IDENTITY_KEY } from "@/lib/careTypes";
import type { CarePlan, FamilyView, PatientSummary } from "@/lib/careTypes";
import { t } from "@/lib/lang";
import type { Lang } from "@/lib/lang";
import { CareHttpError, fetchEnabled, SessionExpired } from "@/components/therapist/api";
import Login from "@/components/therapist/Login";
import type { LoginCopy } from "@/components/therapist/Login";
import { familyLogin, familyLogout, familyMe, familyPatients, familyView } from "./api";
import { aaahRow, ago, firstName, heroOf, notesFrom, planItems, strengthRow, weekOf } from "./model";
import type { Direction, VoiceRow } from "./model";
import TellToto from "./TellToto";

const REFRESH_MS = 60_000;

type Phase = "boot" | "off" | "login" | "app" | "failed";

const LOGIN_COPY: LoginCopy = {
  title: "Toto family",
  lede: "Sign in to see how your family member is doing.",
  expiredLede: "Your session ended. Sign in to carry on.",
};

export default function FamilyApp() {
  const [phase, setPhase] = useState<Phase>("boot");
  const [failure, setFailure] = useState("");
  const [expired, setExpired] = useState(false);

  const boot = useCallback(async () => {
    setPhase("boot");
    try {
      if (!(await fetchEnabled())) { setPhase("off"); return; }
      await familyMe();
      setPhase("app");
    } catch (e) {
      if (e instanceof SessionExpired) { setPhase("login"); return; }
      if (e instanceof CareHttpError && e.status === 503) { setPhase("off"); return; }
      setFailure(e instanceof Error ? e.message : "Something went wrong.");
      setPhase("failed");
    }
  }, []);
  useEffect(() => { void boot(); }, [boot]);

  if (phase === "boot") return <Skeleton />;
  if (phase === "off") return <Notice title="Family sign-in is off on this server" body="Ask whoever looks after Toto to turn it on. Nothing is wrong with your phone." />;
  if (phase === "failed") return <Notice title="Could not reach Toto" body={failure} action={{ label: "Try again", onClick: () => void boot() }} />;
  if (phase === "login") return <Login expired={expired} copy={LOGIN_COPY} signIn={familyLogin} onSignedIn={() => { setExpired(false); setPhase("app"); }} />;
  return <Home onExpired={() => { setExpired(true); setPhase("login"); }} onSignedOut={() => { setExpired(false); setPhase("login"); }} onOff={() => setPhase("off")} />;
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

function Skeleton() {
  return (
    <div className="fm-shell" aria-busy="true" aria-label="Loading">
      <div className="fm-top"><span className="fm-skel" style={{ width: 70, height: 20 }} /></div>
      <div className="fm-cols">
        <div className="fm-col">
          <div className="fm-skel fm-card-skel" style={{ height: 190 }} />
          <div className="fm-skel fm-card-skel" style={{ height: 150 }} />
        </div>
        <div className="fm-col">
          <div className="fm-skel fm-card-skel" style={{ height: 210 }} />
          <div className="fm-skel fm-card-skel" style={{ height: 160 }} />
        </div>
      </div>
    </div>
  );
}

function ownPatientId(): string | null {
  try {
    const raw = window.localStorage.getItem(IDENTITY_KEY);
    const parsed: { id?: string } | null = raw ? JSON.parse(raw) : null;
    return typeof parsed?.id === "string" ? parsed.id : null;
  } catch {
    return null;
  }
}

function pickPatient(list: PatientSummary[], chosen: string | null): PatientSummary | null {
  if (!list.length) return null;
  const own = ownPatientId();
  return list.find((p) => p.id === chosen) ?? list.find((p) => p.id === own) ?? list[0];
}

function useVisibleTick(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => { if (document.visibilityState === "visible") setNow(Date.now()); };
    const id = window.setInterval(tick, ms);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [ms]);
  return now;
}

type Loaded = { list: PatientSummary[]; view: FamilyView | null };

function Home({ onExpired, onSignedOut, onOff }: { onExpired: () => void; onSignedOut: () => void; onOff: () => void }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useVisibleTick(REFRESH_MS);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const list = await familyPatients();
      const who = pickPatient(list, chosen);
      const view = who ? await familyView(who.id) : null;
      if (ticket !== latest.current) return;
      setData({ list, view });
      setError(null);
    } catch (e) {
      if (ticket !== latest.current) return;
      if (e instanceof SessionExpired) { onExpired(); return; }
      if (e instanceof CareHttpError && e.status === 503) { onOff(); return; }
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
  }, [chosen, onExpired, onOff]);

  useEffect(() => { void load(); }, [load, now]);

  const setPlan = useCallback((id: string, plan: CarePlan) => {
    setData((d) => (d?.view?.id === id ? { ...d, view: { ...d.view, plan } } : d));
    void load();
  }, [load]);

  async function signOut() {
    try { await familyLogout(); } catch (e) {
      if (!(e instanceof SessionExpired)) { setError(e instanceof Error ? e.message : "Could not sign out."); return; }
    }
    onSignedOut();
  }

  if (error && !data) return <Notice title="Could not load how everyone is doing" body={error} action={{ label: "Try again", onClick: () => void load() }} />;
  if (!data) return <Skeleton />;

  const { list, view } = data;
  const snap = view?.snapshot ?? null;
  const lang: Lang = snap?.lang ?? "en";
  const current = view ? list.find((p) => p.id === view.id) ?? null : null;

  return (
    <div className="fm-shell">
      <header className="fm-top">
        <a className="fm-back" href="/"><Ic n="back" s={18} /><span>Toto</span></a>
        <button type="button" className="fm-quiet" onClick={() => void signOut()}>{t(lang, "साइन आउट", "Sign out", "Sign out")}</button>
      </header>
      {error ? <p className="fm-error" role="alert">{error}</p> : null}
      {list.length > 1 && current ? (
        <label className="fm-pick">
          <span>{t(lang, "कौन", "Showing", "Kaun")}</span>
          <select value={chosen ?? current.id} onChange={(e) => setChosen(e.target.value)}>
            {list.map((p) => <option key={p.id} value={p.id}>{p.name} · {ago(lang, p.lastSeen, now)}</option>)}
          </select>
          <Ic n="back" s={16} />
        </label>
      ) : null}
      {view === null ? (
        <Empty lang={lang} title={t(lang, "अभी कोई नहीं जुड़ा है", "Nobody has joined yet", "Abhi koi nahi juda hai")} body={t(lang, "जब किसी के फ़ोन पर तोतो खुलेगा, वे यहाँ दिखेंगे।", "Once Toto is opened on a phone, they will show up here.", "Jab kisi ke phone par Toto khulega, woh yahan dikhenge.")} />
      ) : snap === null ? (
        <Empty lang={lang} title={current?.name ?? ""} body={t(lang, "उनके फ़ोन ने अभी कुछ नहीं भेजा है। उनके फ़ोन पर एक बार तोतो खोलिए, तब यहाँ दिखेगा।", "Their phone hasn't sent anything yet. Open Toto on their phone once and it will appear here.", "Unke phone ne abhi kuch nahi bheja hai. Unke phone par ek baar Toto kholiye, tab yahan dikhega.")} />
      ) : (
        <Dashboard key={view.id} view={view} snap={snap} lang={lang} nowMs={now} onPlan={setPlan} onExpired={onExpired} />
      )}
    </div>
  );
}

function Empty({ lang, title, body }: { lang: Lang; title: string; body: string }) {
  return (
    <section className="fm-empty" aria-live="polite" data-lang={lang}>
      <img src="/tota_sleeping.png" alt="" width={120} height={120} />
      {title ? <h1>{title}</h1> : null}
      <p>{body}</p>
    </section>
  );
}

const ARROW: Record<Direction, string> = { up: "▲", same: "●", down: "▼" };

type DashboardProps = { view: FamilyView; snap: NonNullable<FamilyView["snapshot"]>; lang: Lang; nowMs: number; onPlan: (id: string, plan: CarePlan) => void; onExpired: () => void };

function Dashboard({ view, snap, lang, nowMs, onPlan, onExpired }: DashboardProps) {
  const now = new Date(nowMs);
  const hero = heroOf(lang, snap, view.plan, now);
  const week = weekOf(lang, snap, now);
  const rows = [aaahRow(lang, snap, now), strengthRow(lang, snap, now)];
  const plan = planItems(lang, snap, view.plan, now);
  const first = firstName(snap.name);
  const doctorNotes = notesFrom(view.plan, "doctor");
  const when = ago(lang, snap.ts, nowMs);

  return (
    <div className="fm-cols">
      <div className="fm-col">
        <section className={`fm-card fm-hero ${hero.tone}`} style={{ "--i": 0 } as React.CSSProperties} aria-labelledby="fm-hero">
          <div className="fm-id">
            <img className="fm-mark" src="/tota_proud.png" alt="" width={48} height={48} />
            <div>
              <h1 id="fm-hero">{first || t(lang, "आपका अपना", "Your family member", "Aapka apna")}</h1>
              <p className="fm-seen">{t(lang, `तोतो के साथ आख़िरी बार ${when}`, `Last with Toto ${when}`, `Toto ke saath aakhri baar ${when}`)}</p>
            </div>
          </div>
          <p className="fm-headline" role="status">{hero.tone === "urgent" ? <Ic n="alert" s={22} /> : null}{hero.headline}</p>
          {hero.quote ? <blockquote className="fm-quote">“{hero.quote}”</blockquote> : null}
          {hero.watch ? <p className="fm-watch">{hero.watch}</p> : null}
        </section>

        <section className="fm-card" style={{ "--i": 1 } as React.CSSProperties} aria-labelledby="fm-week">
          <h2 id="fm-week">{t(lang, "यह हफ़्ता", "This week", "Yeh week")}</h2>
          <p className="fm-big">
            <b>{week.days}</b> {t(lang, "/ 7 दिन", "of 7 days", "/ 7 din")}
            {week.streak > 0 ? <span className="fm-streak"><Ic n="flame" s={16} />{t(lang, `${week.streak} दिन लगातार`, `${week.streak}-day streak`, `${week.streak} din lagatar`)}</span> : null}
          </p>
          <div className="fm-week" role="img" aria-label={t(lang, `7 में से ${week.days} दिन अभ्यास हुआ`, `Practised on ${week.days} of the last 7 days`, `Pichhle 7 mein se ${week.days} din practice hui`)}>
            {week.cells.map((c) => (
              <div key={c.key} className={c.today ? "today" : undefined}>
                <i className={c.on ? "on" : ""}>{c.on ? <Ic n="check" s={16} /> : null}</i>
                <span>{c.label}</span>
              </div>
            ))}
          </div>
          <p className="fm-note">{t(lang, "आराम के दिन भी ठीक हैं।", "Rest days are fine.", "Rest days bhi theek hain.")}</p>
        </section>
      </div>

      <div className="fm-col">
        <section className="fm-card" style={{ "--i": 2 } as React.CSSProperties} aria-labelledby="fm-voice">
          <h2 id="fm-voice">{t(lang, "उनकी आवाज़", "Their voice", "Unki awaaz")}</h2>
          <ul className="fm-rows">
            {rows.map((r, i) => <VoiceItem key={i} row={r} />)}
          </ul>
        </section>

        <section className="fm-card" style={{ "--i": 3 } as React.CSSProperties} aria-labelledby="fm-plan">
          <h2 id="fm-plan">{t(lang, "डॉक्टर की योजना", "The doctor's plan", "Doctor ka plan")}</h2>
          {plan.length ? (
            <ul className="fm-plan">
              {plan.map((p) => (
                <li key={p.id} className={p.done ? "done" : undefined}>
                  <i aria-hidden="true">{p.done ? <Ic n="check" s={16} /> : null}</i>
                  <span>{p.name}</span>
                  <small>{p.done ? t(lang, "आज हो गया", "Done today", "Aaj ho gaya") : ""}</small>
                </li>
              ))}
            </ul>
          ) : <p className="fm-note">{t(lang, "डॉक्टर ने अभी कोई कसरत नहीं चुनी है।", "The doctor hasn't picked any exercises yet.", "Doctor ne abhi koi exercise nahi chuni hai.")}</p>}
          {doctorNotes.length ? (
            <ul className="fm-notes">
              {doctorNotes.map((n) => <li key={n.id}>{n.text}</li>)}
            </ul>
          ) : null}
        </section>

        <TellToto patientId={view.id} first={first} lang={lang} nowMs={nowMs} notes={notesFrom(view.plan, "family")} index={4} onPlan={onPlan} onExpired={onExpired} />
      </div>
    </div>
  );
}

function VoiceItem({ row }: { row: VoiceRow }) {
  return (
    <li className="fm-voice-row">
      <div>
        <p className="fm-row-head">{row.headline}</p>
        {row.detail ? <p className={`fm-row-detail ${row.direction ?? "none"}`}>{row.direction ? <span aria-hidden="true">{ARROW[row.direction]}</span> : null}{row.detail}</p> : null}
      </div>
      {row.spark?.last ? (
        <svg viewBox={`0 0 ${row.spark.w} ${row.spark.h}`} className="fm-spark" aria-hidden="true">
          <path d={row.spark.real} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={row.spark.last.x} cy={row.spark.last.y} r={4.5} fill="currentColor" />
        </svg>
      ) : null}
    </li>
  );
}
