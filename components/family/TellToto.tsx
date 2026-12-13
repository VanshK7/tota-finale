"use client";
import { useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Ic } from "@/lib/icons";
import { MAX_FAMILY_NOTES, MAX_FAMILY_NOTE_CHARS, MAX_FAMILY_WHO_CHARS } from "@/lib/careTypes";
import type { CarePlan, PlanNote } from "@/lib/careTypes";
import { t } from "@/lib/lang";
import type { Lang } from "@/lib/lang";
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
  lang: Lang;
  nowMs: number;
  notes: PlanNote[];
  index: number;
  onPlan: (id: string, plan: CarePlan) => void;
  onExpired: () => void;
};

export default function TellToto({ patientId, first, lang, nowMs, notes, index, onPlan, onExpired }: Props) {
  const [text, setText] = useState("");
  const [from, setFrom] = useState(savedFrom);
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const inFlight = useRef(false);

  const name = first || t(lang, "उनके", "their", "unke");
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
      fail(err, t(lang, "नोट नहीं भेजा जा सका।", "The note was not sent.", "Note nahi bheja ja saka."));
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
      fail(err, t(lang, "नोट हटाया नहीं जा सका।", "The note was not removed.", "Note hataya nahi ja saka."));
    } finally {
      setRemoving(null);
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
  }

  return (
    <section className="fm-card" style={{ "--i": index } as React.CSSProperties} aria-labelledby="fm-tell">
      <h2 id="fm-tell">{t(lang, "तोतो को बताइए", "Tell Toto", "Toto ko batayein")}</h2>
      <p className="fm-tell-lede">
        {t(lang, `कुछ ऐसा जो तोतो ${name} से बातचीत में छेड़ सकता है।`, `Something Toto can bring up with ${name} in a chat.`, `Kuch aisa jo Toto ${name} se baat mein utha sakta hai.`)}
      </p>
      <form className="fm-tell" onSubmit={(e) => void send(e)}>
        <label className="fm-sr" htmlFor="fm-tell-text">{t(lang, "तोतो के लिए नोट", "Note for Toto", "Toto ke liye note")}</label>
        <textarea
          id="fm-tell-text" className="fm-field" rows={2} maxLength={MAX_FAMILY_NOTE_CHARS} value={text} disabled={full}
          placeholder={t(lang, "आरव की परीक्षा कल है", "Aarav's exam is tomorrow", "Aarav ka exam kal hai")}
          onChange={(e) => { setText(e.target.value); setSent(false); }} onKeyDown={onKey}
        />
        <div className="fm-tell-row">
          <label className="fm-sr" htmlFor="fm-tell-from">{t(lang, "आपका नाम", "From", "Aapka naam")}</label>
          <input
            id="fm-tell-from" className="fm-field fm-from" type="text" autoComplete="given-name" maxLength={MAX_FAMILY_WHO_CHARS} value={from}
            placeholder={t(lang, "आपका नाम", "Your name", "Aapka naam")} onChange={(e) => setFrom(e.target.value)}
          />
          {left <= COUNTER_FROM ? <span className={`fm-count${left <= 5 ? " low" : ""}`} aria-live="polite">{left}</span> : null}
          <button type="submit" className="fm-send" disabled={!trimmed || sending || full}>
            {sending ? t(lang, "भेज रहे हैं…", "Sending…", "Bhej rahe hain…") : t(lang, "भेजें", "Send", "Bhejein")}
          </button>
        </div>
      </form>
      {full ? (
        <p className="fm-tell-msg">{t(lang, `${MAX_FAMILY_NOTES} नोट हो गए। नया जोड़ने के लिए एक हटाइए।`, `You have ${MAX_FAMILY_NOTES} notes in. Remove one to add another.`, `${MAX_FAMILY_NOTES} note ho gaye. Naya jodne ke liye ek hataiye.`)}</p>
      ) : null}
      {error ? <p className="fm-tell-msg bad" role="alert">{error}</p> : null}
      {sent && !error ? (
        <p className="fm-tell-msg ok" role="status">
          {t(lang,
            `भेज दिया। ${name} के फ़ोन पर तोतो अगली बार खुलने पर यह पहुँचेगा, या खुला हो तो करीब 5 मिनट में। उसके बाद तोतो इसे बातचीत में छेड़ सकता है।`,
            `Sent. ${name === "their" ? "Their" : `${name}'s`} phone picks this up the next time Toto is opened, or within about 5 minutes if it is open now. After that Toto can bring it up in a chat.`,
            `Bhej diya. ${name} ke phone par yeh Toto agli baar khulne par pahunchega, ya khula ho toh lagbhag 5 minute mein. Uske baad Toto ise baat mein utha sakta hai.`)}
        </p>
      ) : null}
      <h3 className="fm-sub">{t(lang, "आपके भेजे नोट", "Notes from the family", "Aapke bheje note")}</h3>
      {notes.length === 0 ? (
        <p className="fm-note">{t(lang, "अभी कोई नोट नहीं।", "No notes yet.", "Abhi koi note nahi.")}</p>
      ) : (
        <ul className="fm-sent">
          {notes.map((n) => (
            <li key={n.id}>
              <div>
                <p>{n.text}</p>
                <small>{n.who ? `${n.who} · ` : ""}{ago(lang, n.ts, nowMs)}</small>
              </div>
              <button type="button" className="fm-remove" disabled={removing === n.id} onClick={() => void remove(n.id)} aria-label={t(lang, `हटाएँ: ${n.text}`, `Remove note: ${n.text}`, `Hataiye: ${n.text}`)}>
                {removing === n.id ? <span>{t(lang, "हटा रहे हैं…", "Removing…", "Hata rahe hain…")}</span> : <><Ic n="trash" s={18} /><span>{t(lang, "हटाएँ", "Remove", "Hataiye")}</span></>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
