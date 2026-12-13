"use client";
import { memo, useMemo, useState } from "react";
import { Ic } from "@/lib/icons";
import { REC_KINDS } from "@/lib/careTypes";
import type { RecKind, RecordingMeta } from "@/lib/careTypes";
import { audioUrl } from "./api";
import { clockTime, countByKind, downloadName, filterByKind, groupByDay, KIND_META, kindLabel, spokenDuration } from "./helpers";
import type { PatientData } from "./usePatientData";
import Player from "./Player";
import { useToast } from "./Toasts";

type Props = { patientId: string; data: PatientData; now: number };

export default function RecordingsTab({ patientId, data, now }: Props) {
  const [kind, setKind] = useState<RecKind | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const { state } = data;
  const recs = state.phase === "ready" ? state.detail.recordings : null;
  const counts = useMemo(() => (recs ? countByKind(recs) : null), [recs]);
  const groups = useMemo(() => (recs ? groupByDay(filterByKind(recs, kind), new Date(now)) : []), [recs, kind, now]);

  if (state.phase === "loading") return <RecordingsSkeleton />;
  if (state.phase === "error") return <ErrorState message={state.message} onRetry={data.reload} />;
  if (!recs || !counts) return null;
  if (recs.length === 0) {
    return (
      <div className="tp-empty roomy">
        <img src="/tota_reading.png" alt="" width={120} height={120} />
        <h2>No recordings yet</h2>
        <p>They appear here as soon as the patient does an exercise.</p>
      </div>
    );
  }

  const visible = filterByKind(recs, kind).length;
  return (
    <div className="tp-rec-layout">
      <nav className="tp-filters" aria-label="Filter recordings by kind">
        <button type="button" className="tp-chip" aria-pressed={kind === null} onClick={() => setKind(null)}>
          <span>All</span><b className="tp-num">{recs.length}</b>
        </button>
        {REC_KINDS.filter((k) => counts[k] > 0 || k === kind).map((k) => (
          <button key={k} type="button" className="tp-chip" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>
            <Ic n={KIND_META[k].icon} s={18} /><span>{kindLabel(k)}</span><b className="tp-num">{counts[k]}</b>
          </button>
        ))}
      </nav>
      <div className="tp-rec-list">
        {state.refreshFailed ? <div className="tp-banner" role="status">Could not refresh just now. Showing what was loaded. It will try again shortly.</div> : null}
        {visible === 0 ? (
          <div className="tp-empty"><p>No {kind ? kindLabel(kind).toLowerCase() : ""} recordings yet.</p></div>
        ) : null}
        {groups.map((g) => (
          <section key={g.day} className="tp-day" aria-label={g.label}>
            <h2 className="tp-day-title">{g.label}<span className="tp-num">{g.items.length}</span></h2>
            <ul className="tp-rows">
              {g.items.map((r) => (
                <li key={r.id}>
                  <Row
                    rec={r} patientId={patientId} fresh={data.freshIds.has(r.id)} active={playingId === r.id}
                    onActivate={setPlayingId} onDelete={data.removeRecording}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

type RowProps = {
  rec: RecordingMeta; patientId: string; fresh: boolean; active: boolean;
  onActivate: (id: string) => void; onDelete: (id: string) => Promise<void>;
};

const Row = memo(function Row({ rec, patientId, fresh, active, onActivate, onDelete }: RowProps) {
  const toast = useToast();
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const src = audioUrl(patientId, rec.id);
  const label = `${kindLabel(rec.kind)} at ${clockTime(rec.ts)}`;

  async function remove() {
    setDeleting(true);
    try {
      await onDelete(rec.id);
      toast("Recording deleted");
    } catch (e) {
      setDeleting(false);
      toast(e instanceof Error ? e.message : "Could not delete the recording.", "error");
    }
  }

  return (
    <article className={`tp-rec${fresh ? " fresh" : ""}${active ? " active" : ""}`} aria-busy={deleting}>
      <header className="tp-rec-head">
        <span className={`tp-kind k-${rec.kind}`}><Ic n={KIND_META[rec.kind].icon} s={20} /></span>
        <div className="tp-rec-title">
          <h3>{kindLabel(rec.kind)}</h3>
          <p><time dateTime={new Date(rec.ts).toISOString()}>{clockTime(rec.ts)}</time><span aria-hidden="true"> · </span>{spokenDuration(rec.durMs)}</p>
        </div>
      </header>
      {rec.note ? <p className="tp-note-line">{rec.note}</p> : null}
      {rec.prompt ? <p className="tp-quote"><span>Sentence</span>{rec.prompt}</p> : null}
      {rec.heard ? <p className="tp-quote heard"><span>Heard</span>{rec.heard}</p> : null}
      <Player src={src} durMs={rec.durMs} label={label} active={active} onActivate={() => { setFailed(false); onActivate(rec.id); }} onFail={setFailed} />
      {failed ? (
        <p className="tp-problem" role="alert">
          This recording could not be played here. It may not be a format this browser understands.{" "}
          <a href={src} download={downloadName(rec)}>Download it instead</a>
        </p>
      ) : null}
      <div className="tp-rec-actions">
        {confirming ? (
          <div className="tp-confirm" role="group" aria-label={`Delete ${label}?`}>
            <span>Delete this recording for good?</span>
            <button type="button" className="tp-btn ghost" onClick={() => setConfirming(false)} disabled={deleting} autoFocus>Keep</button>
            <button type="button" className="tp-btn danger" onClick={() => void remove()} disabled={deleting}>{deleting ? "Deleting…" : "Delete"}</button>
          </div>
        ) : (
          <>
            <a className="tp-btn ghost" href={src} download={downloadName(rec)} aria-label={`Download ${label}`}><Ic n="download" s={20} /><span>Download</span></a>
            <button type="button" className="tp-btn ghost danger-text" onClick={() => setConfirming(true)} aria-label={`Delete ${label}`}><Ic n="trash" s={20} /><span>Delete</span></button>
          </>
        )}
      </div>
    </article>
  );
});

function RecordingsSkeleton() {
  return (
    <div className="tp-rec-layout" aria-busy="true" aria-label="Loading recordings">
      <div className="tp-filters">{Array.from({ length: 4 }, (_, i) => <div key={i} className="tp-skel tp-chip-skel" />)}</div>
      <div className="tp-rec-list">
        <div className="tp-skel" style={{ width: 90, height: 20, margin: "4px 0 10px" }} />
        {Array.from({ length: 3 }, (_, i) => <div key={i} className="tp-skel tp-rec-skel" />)}
      </div>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="tp-empty roomy" role="alert">
      <img src="/tota_sleeping.png" alt="" width={120} height={120} />
      <h2>Could not load this</h2>
      <p>{message}</p>
      <button type="button" className="tp-btn primary" onClick={onRetry}><Ic n="refresh" s={20} /><span>Try again</span></button>
    </div>
  );
}
