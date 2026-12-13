"use client";
import { Ic } from "@/lib/icons";
import type { CareAlert } from "@/lib/safety";
import { activeDaysThisWeek } from "@/lib/report";
import { dayKeyOf, streakOf, weekStrip } from "@/lib/days";
import { clockTime, dayLabel } from "./helpers";
import { changeOf, dailySeries, hasSample, lastValue, METRICS, sparkPaths, todayDone } from "./trends";
import type { Metric } from "./trends";
import type { PatientData } from "./usePatientData";
import { ErrorState } from "./RecordingsTab";

export default function ProgressTab({ data, now }: { data: PatientData; now: number }) {
  const { state } = data;
  if (state.phase === "loading") return <div className="tp-grid" aria-busy="true">{Array.from({ length: 4 }, (_, i) => <div key={i} className="tp-skel" style={{ height: 150, borderRadius: 22 }} />)}</div>;
  if (state.phase === "error") return <ErrorState message={state.message} onRetry={data.reload} />;
  const snap = state.detail.snapshot;
  if (!snap) {
    return (
      <div className="tp-empty roomy">
        <img src="/tota_reading.png" alt="" width={120} height={120} />
        <h2>No progress yet</h2>
        <p>Numbers appear after the patient&#39;s phone has opened Toto and shared its first update.</p>
      </div>
    );
  }
  const date = new Date(now);
  const week = weekStrip(snap.days, date);
  const streak = streakOf(snap.days, date);
  const activeDays = activeDaysThisWeek(snap.days);
  const done = todayDone(snap.today);
  const sample = hasSample(snap.sessions);
  const alerts = [...snap.alerts].sort((a, b) => b.ts - a.ts);

  return (
    <div className="tp-grid">
      <section className="tp-card wide" aria-labelledby="pg-today">
        <h2 id="pg-today" className="tp-card-title"><Ic n="sun" s={20} />{dayLabel(snap.today.d, date)}</h2>
        <div className="tp-today">
          <div>
            <div className="tp-stats">
              <Stat value={snap.today.turns} label={snap.today.turns === 1 ? "conversation" : "conversations"} />
              <Stat value={done.length} label={done.length === 1 ? "exercise done" : "exercises done"} />
              <Stat value={activeDays} label="of last 7 days active" />
            </div>
            {done.length ? <ul className="tp-tags">{done.map((d) => <li key={d}><Ic n="check" s={16} />{d}</li>)}</ul> : <p className="tp-muted">Nothing finished yet{snap.today.d === dayKeyOf(date) ? " today" : ""}.</p>}
          </div>
          <div>
            <div className="tp-week" role="img" aria-label={`${streak}-day streak. Active on ${week.filter((w) => w.on).length} of the last 7 days.`}>
              {week.map((w) => (<div key={w.key}><i className={w.on ? "on" : ""}>{w.on ? <Ic n="check" s={16} /> : null}</i>{w.letter}</div>))}
            </div>
            <p className="tp-muted"><Ic n="flame" s={18} /> {streak}-day streak. Rest days are fine.</p>
          </div>
        </div>
      </section>

      <section className="tp-card wide" aria-labelledby="pg-trends">
        <h2 id="pg-trends" className="tp-card-title"><Ic n="wave" s={20} />Voice trends{sample ? <span className="tp-chip-note">Includes sample history</span> : null}</h2>
        <div className="tp-trends">
          {METRICS.map((m) => <Trend key={m.key} metric={m.key} sessions={snap.sessions} />)}
        </div>
        <p className="tp-muted">Faded dashed lines are sample history, not the patient&#39;s own sessions. This is wellness tracking, not a diagnosis.</p>
      </section>

      <section className="tp-card wide" aria-labelledby="pg-alerts">
        <h2 id="pg-alerts" className="tp-card-title"><Ic n="alert" s={20} />Alerts</h2>
        {alerts.length === 0 ? <p className="tp-muted">No alerts. If the patient mentions a fall, chest pain, or feeling very unwell, it shows up here.</p> : (
          <ul className="tp-alerts">{alerts.map((a) => <Alert key={a.ts} alert={a} now={now} />)}</ul>
        )}
      </section>
    </div>
  );
}

const Stat = ({ value, label }: { value: number; label: string }) => (
  <div className="tp-stat"><b className="tp-num">{value}</b><span>{label}</span></div>
);

function Trend({ metric, sessions }: { metric: Metric; sessions: Parameters<typeof dailySeries>[0] }) {
  const m = METRICS.find((x) => x.key === metric);
  if (!m) return null;
  const pts = dailySeries(sessions, metric);
  const v = lastValue(pts);
  const ch = changeOf(pts, m.better);
  const g = sparkPaths(pts);
  const shown = v == null ? "–" : v.toFixed(m.dec);
  const delta = ch && ch.delta !== 0 ? `${ch.delta > 0 ? "up" : "down"} ${Math.abs(ch.delta).toFixed(m.dec)}${m.unit.trim() === "/100" ? "" : m.unit} since the day before` : "steady since the day before";
  return (
    <div className="tp-trend">
      <div className="tp-trend-head">
        <div><h3>{m.title}</h3><p>{m.sub}</p></div>
        <div className="tp-trend-val"><b className="tp-num">{shown}</b><small>{v == null ? "" : m.unit}</small></div>
      </div>
      {g.last ? (
        <svg viewBox={`0 0 ${g.w} ${g.h}`} role="img" aria-label={`${m.title}, ${pts.length} days. Latest ${shown}${m.unit}. ${ch ? delta : ""}`} className="tp-spark">
          {g.sample ? <path d={g.sample} stroke={m.color} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 6" opacity={0.5} /> : null}
          {g.real ? <path d={g.real} stroke={m.color} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : null}
          <circle cx={g.last.x} cy={g.last.y} r={4.5} fill={m.color} />
        </svg>
      ) : <p className="tp-muted tp-spark-empty">Needs two days of practice to draw a line.</p>}
      {ch ? <span className={`tp-delta ${ch.tone}`}>{ch.delta === 0 ? "Steady" : `${ch.delta > 0 ? "▲" : "▼"} ${Math.abs(ch.delta).toFixed(m.dec)}${m.unit.trim() === "/100" ? "" : m.unit}`}<span className="tp-sr"> {delta}</span></span> : null}
    </div>
  );
}

function Alert({ alert, now }: { alert: CareAlert; now: number }) {
  const urgent = alert.level === "urgent";
  const d = new Date(alert.ts);
  return (
    <li className={`tp-alert ${urgent ? "urgent" : "concern"}`}>
      <span className="tp-level">{urgent ? "Urgent" : "Worth a call"}</span>
      <div>
        <b>{alert.reason}</b>
        <q>{alert.heard}</q>
        <time dateTime={d.toISOString()}>{dayLabel(dayKeyOf(d), new Date(now))}, {clockTime(alert.ts)}</time>
      </div>
    </li>
  );
}
