"use client";
import { useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Ic } from "@/lib/icons";
import type { CarePlan, PlanNote, PlanPatch } from "@/lib/careTypes";
import { dayKeyOf } from "@/lib/days";
import { applyRx, clockTime, dayLabel, EXERCISES, NOTE_LIMIT, notePatch, readingOf, removeNotePatch, rxPatch } from "./helpers";
import type { PatientData } from "./usePatientData";
import { ErrorState } from "./RecordingsTab";
import { useToast } from "./Toasts";

export default function PlanTab({ data }: { data: PatientData }) {
  const { state } = data;
  if (state.phase === "loading") return <div className="tp-grid" aria-busy="true"><div className="tp-skel" style={{ height: 520, borderRadius: 22 }} /><div className="tp-skel" style={{ height: 260, borderRadius: 22 }} /></div>;
  if (state.phase === "error") return <ErrorState message={state.message} onRetry={data.reload} />;
  return <Plan plan={state.detail.plan} mutate={data.mutatePlan} />;
}

function Plan({ plan, mutate }: { plan: CarePlan; mutate: (p: PlanPatch) => Promise<CarePlan> }) {
  const toast = useToast();
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});
  const shown = applyRx(plan, { rx: optimistic });

  async function toggle(key: string, title: string) {
    const next = !readingOf(shown, key);
    setOptimistic((o) => ({ ...o, [key]: next }));
    try {
      await mutate(rxPatch(key, next));
    } catch (e) {
      toast(`${title} could not be changed. ${e instanceof Error ? e.message : ""}`.trim(), "error");
    } finally {
      setOptimistic((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key)));
    }
  }

  return (
    <div className="tp-grid plan">
      <section className="tp-card" aria-labelledby="plan-ex">
        <h2 id="plan-ex" className="tp-card-title"><Ic n="heart" s={20} />Daily exercises</h2>
        <p className="tp-muted">Turn one on and Toto adds it to the patient&#39;s goals as a game.</p>
        <ul className="tp-ex-list">
          {EXERCISES.map((x) => {
            const on = readingOf(shown, x.key);
            return (
              <li key={x.key} className="tp-ex">
                <span className="tp-ex-ic"><Ic n={x.icon} s={21} /></span>
                <label htmlFor={`rx-${x.key}`}><b>{x.title}</b><span>{x.sub}</span></label>
                <button id={`rx-${x.key}`} type="button" role="switch" aria-checked={on} className="tp-toggle-btn" onClick={() => void toggle(x.key, x.title)}>
                  <span className="tp-sr">{on ? "On" : "Off"}</span><i />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <Notes notes={plan.notes.filter((n) => n.from === "doctor")} mutate={mutate} />
      <FamilyNotes notes={plan.notes.filter((n) => n.from === "family")} />
      <p className="tp-muted tp-sync wide"><Ic n="clock" s={18} /> Changes reach the patient&#39;s phone the next time it opens Toto.</p>
    </div>
  );
}

function FamilyNotes({ notes }: { notes: PlanNote[] }) {
  if (notes.length === 0) return null;
  return (
    <section className="tp-card" aria-labelledby="plan-family">
      <h2 id="plan-family" className="tp-card-title"><Ic n="heart" s={20} />Family notes</h2>
      <p className="tp-muted">Left for Toto by the family. Only they can remove them.</p>
      <ul className="tp-notes">
        {notes.map((n) => {
          const d = new Date(n.ts);
          return (
            <li key={n.id} className="tp-noteitem">
              <p>{n.text}</p>
              <div className="tp-noteitem-foot">
                <span className="tp-muted">{n.who ? `From family · ${n.who}` : "From family"}</span>
                <time dateTime={d.toISOString()}>{dayLabel(dayKeyOf(d), new Date())}, {clockTime(n.ts)}</time>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Notes({ notes, mutate }: { notes: PlanNote[]; mutate: (p: PlanPatch) => Promise<CarePlan> }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const patch = notePatch(text);
  const left = NOTE_LIMIT - text.length;

  async function add(e?: FormEvent) {
    e?.preventDefault();
    if (!patch || adding) return;
    setAdding(true);
    try {
      await mutate(patch);
      setText("");
      toast("Note saved");
    } catch (err) {
      toast(`The note was not saved. ${err instanceof Error ? err.message : ""}`.trim(), "error");
    } finally {
      setAdding(false);
    }
  }

  async function remove(id: string) {
    setRemoving(id);
    try {
      await mutate(removeNotePatch(id));
    } catch (err) {
      toast(`The note was not removed. ${err instanceof Error ? err.message : ""}`.trim(), "error");
    } finally {
      setRemoving(null);
      setConfirmId(null);
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void add();
  }

  return (
    <section className="tp-card" aria-labelledby="plan-notes">
      <h2 id="plan-notes" className="tp-card-title"><Ic n="clip" s={20} />Doctor&#39;s notes</h2>
      <p className="tp-muted">Shown to the patient&#39;s family and kept in Toto&#39;s care summary.</p>
      <form className="tp-composer" onSubmit={(e) => void add(e)}>
        <label className="tp-sr" htmlFor="note-text">New note</label>
        <textarea id="note-text" className="tp-input" rows={3} maxLength={NOTE_LIMIT} value={text} placeholder="e.g. hum for 10 minutes every morning" onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
        <div className="tp-composer-row">
          <span className={`tp-count tp-num${left <= 20 ? " low" : ""}`} aria-live="polite">{left} left</span>
          <button type="submit" className="tp-btn primary" disabled={!patch || adding}>{adding ? "Adding…" : "Add note"}</button>
        </div>
      </form>
      {notes.length === 0 ? <p className="tp-muted tp-none">No notes yet.</p> : (
        <ul className="tp-notes">
          {notes.map((n) => {
            const d = new Date(n.ts);
            return (
              <li key={n.id} className="tp-noteitem">
                <p>{n.text}</p>
                <div className="tp-noteitem-foot">
                  <time dateTime={d.toISOString()}>{dayLabel(dayKeyOf(d), new Date())}, {clockTime(n.ts)}</time>
                  {confirmId === n.id ? (
                    <span className="tp-confirm inline">
                      <button type="button" className="tp-btn ghost" onClick={() => setConfirmId(null)} autoFocus>Keep</button>
                      <button type="button" className="tp-btn danger" disabled={removing === n.id} onClick={() => void remove(n.id)}>{removing === n.id ? "Removing…" : "Remove"}</button>
                    </span>
                  ) : (
                    <button type="button" className="tp-btn ghost danger-text" onClick={() => setConfirmId(n.id)} aria-label={`Remove note: ${n.text}`}><Ic n="trash" s={18} /><span>Remove</span></button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
