"use client";
import { useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Ic } from "@/lib/icons";
import { MAX_FAMILY_NOTES, MAX_FAMILY_NOTE_CHARS, MAX_FAMILY_WHO_CHARS } from "@/lib/careTypes";
import type { CarePlan, PlanNote } from "@/lib/careTypes";
import { SessionExpired } from "@/components/therapist/api";
import { addFamilyNote, removeFamilyNote } from "./api";
import { ago } from "./model";

const FROM_KEY = "tota.family.from";
const COUNTER_FROM = 20;

function savedFrom(): string {
  try { return window.localStorage.getItem(FROM_KEY) ?? ""; } catch { return ""; }
}

function rememberFrom(name: string): void {
  try { window.localStorage.setItem(FROM_KEY, name); } catch {}
}

type Props = {
  patientId: string;
  first: string;
  nowMs: number;
  notes: PlanNote[];
  index: number;
  onPlan: (id: string, plan: CarePlan) => void;
  onExpired: () => void;
};

export default function TellToto({ patientId, first, nowMs, notes, index, onPlan, onExpired }: Props) {
  const [text, setText] = useState("");
  const [from, setFrom] = useState(savedFrom);
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const inFlight = useRef(false);

  const name = first || "their";
  const full = notes.length >= MAX_FAMILY_NOTES;
  const trimmed = text.trim();
  const left = MAX_FAMILY_NOTE_CHARS - text.length;

  function fail(e: unknown, fallback: string) {
    if (e instanceof SessionExpired) { onExpired(); return; }
    setError(e instanceof Error && e.message ? e.message : fallback);
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (!trimmed || inFlight.current || full) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const who = from.trim();
      onPlan(patientId, await addFamilyNote(patientId, who ? { text: trimmed, who } : { text: trimmed }));
      rememberFrom(who);
      setText("");
      setSent(true);
    } catch (err) {
      fail(err, "The note was not sent.");
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  async function remove(id: string) {
    setRemoving(id);
    setError(null);
    setSent(false);
    try {
      onPlan(patientId, await removeFamilyNote(patientId, id));
    } catch (err) {
      fail(err, "The note was not removed.");
    } finally {
      setRemoving(null);
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
  }

  return (
    <section className="fm-card" style={{ "--i": index } as React.CSSProperties} aria-labelledby="fm-tell">
      <h2 id="fm-tell">Tell Toto</h2>
      <p className="fm-tell-lede">
        {`Something Toto can bring up with ${name} in a chat.`}
      </p>
      <form className="fm-tell" onSubmit={(e) => void send(e)}>
        <label className="fm-sr" htmlFor="fm-tell-text">Note for Toto</label>
        <textarea
          id="fm-tell-text" className="fm-field" rows={2} maxLength={MAX_FAMILY_NOTE_CHARS} value={text} disabled={full}
          placeholder="Aarav's exam is tomorrow"
          onChange={(e) => { setText(e.target.value); setSent(false); }} onKeyDown={onKey}
        />
        <div className="fm-tell-row">
          <label className="fm-sr" htmlFor="fm-tell-from">From</label>
          <input
            id="fm-tell-from" className="fm-field fm-from" type="text" autoComplete="given-name" maxLength={MAX_FAMILY_WHO_CHARS} value={from}
            placeholder="Your name" onChange={(e) => setFrom(e.target.value)}
          />
          {left <= COUNTER_FROM ? <span className={`fm-count${left <= 5 ? " low" : ""}`} aria-live="polite">{left}</span> : null}
          <button type="submit" className="fm-send" disabled={!trimmed || sending || full}>
            {sending ? "Sending…" : "Send"}
          </button>
        </div>
      </form>
      {full ? (
        <p className="fm-tell-msg">{`You have ${MAX_FAMILY_NOTES} notes in. Remove one to add another.`}</p>
      ) : null}
      {error ? <p className="fm-tell-msg bad" role="alert">{error}</p> : null}
      {sent && !error ? (
        <p className="fm-tell-msg ok" role="status">
          {`Sent. ${name === "their" ? "Their" : `${name}'s`} phone picks this up the next time Toto is opened, or within about 5 minutes if it is open now. After that Toto can bring it up in a chat.`}
        </p>
      ) : null}
      <h3 className="fm-sub">Notes from the family</h3>
      {notes.length === 0 ? (
        <p className="fm-note">No notes yet.</p>
      ) : (
        <ul className="fm-sent">
          {notes.map((n) => (
            <li key={n.id}>
              <div>
                <p>{n.text}</p>
                <small>{n.who ? `${n.who} · ` : ""}{ago(n.ts, nowMs)}</small>
              </div>
              <button type="button" className="fm-remove" disabled={removing === n.id} onClick={() => void remove(n.id)} aria-label={`Remove note: ${n.text}`}>
                {removing === n.id ? <span>Removing…</span> : <><Ic n="trash" s={18} /><span>Remove</span></>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
