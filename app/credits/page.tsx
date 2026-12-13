"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatReset, parseCredits, type CreditsReport } from "@/lib/credits";
import "./credits.css";

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; data: CreditsReport }
  | { kind: "error"; status: number | null; message: string };

export default function CreditsPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const reqId = useRef(0);

  const load = useCallback(async (force: boolean) => {
    const id = ++reqId.current;
    setRefreshing(true);
    let r: Response;
    try {
      r = await fetch(force ? "/api/credits/refresh" : "/api/credits", { cache: "no-store" });
    } catch {
      if (id === reqId.current) {
        setState({ kind: "error", status: null, message: "Could not reach /api/credits." });
        setRefreshing(false);
      }
      return;
    }
    if (id !== reqId.current) return;
    if (r.status === 404) {
      setState({ kind: "error", status: 404, message: "The backend /api/credits endpoint is not deployed on Modal yet." });
      setRefreshing(false);
      return;
    }
    const text = await r.text();
    if (id !== reqId.current) return;
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!r.ok) {
      const errField = body && typeof body === "object" && "error" in body ? String((body as { error: unknown }).error) : "";
      setState({ kind: "error", status: r.status, message: errField || `Backend returned HTTP ${r.status}.` });
      setRefreshing(false);
      return;
    }
    const parsed = parseCredits(body);
    if (!parsed) {
      setState({ kind: "error", status: r.status, message: "Unexpected response format from /api/credits." });
      setRefreshing(false);
      return;
    }
    setState({ kind: "ready", data: parsed });
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const sarvamBadge = (s: CreditsReport["sarvam"]["status"]) => {
    if (s === "ok") return { cls: "ok", label: "Active" };
    if (s === "exhausted") return { cls: "bad", label: "Out of credits" };
    if (s === "unknown") return { cls: "warn", label: "Unknown" };
    return { cls: "warn", label: "Error" };
  };

  return (
    <main className="cr-wrap">
      <header className="cr-head">
        <div>
          <h1>Toto credits</h1>
          <p className="cr-sub">Live Sarvam status and container quota.</p>
        </div>
        <div className="cr-actions">
          <button className="cr-btn primary" disabled={refreshing} onClick={() => void load(true)}>
            {refreshing ? "Checking..." : "Refresh"}
          </button>
          <Link className="cr-btn" href="/">
            Back
          </Link>
        </div>
      </header>

      {state.kind === "loading" && (
        <section className="cr-card">
          <p className="cr-note" style={{ marginTop: 0 }}>Checking live status...</p>
        </section>
      )}

      {state.kind === "error" && (
        <section className="cr-card">
          <div className="cr-row">
            <h2>Credits endpoint unavailable</h2>
            <span className="cr-pill warn">{state.status ? `HTTP ${state.status}` : "Offline"}</span>
          </div>
          <p className="cr-err">{state.message}</p>
          <div className="cr-foot">
            <a className="cr-btn" href="https://dashboard.sarvam.ai" target="_blank" rel="noreferrer">
              Open Sarvam Billing
            </a>
          </div>
        </section>
      )}

      {state.kind === "ready" && (
        <div className="cr-grid">
          <section className="cr-card">
            <div className="cr-row">
              <h2>Sarvam TTS &amp; STT</h2>
              <span className={`cr-pill ${sarvamBadge(state.data.sarvam.status).cls}`}>
                {sarvamBadge(state.data.sarvam.status).label}
              </span>
            </div>
            <div className="cr-stats">
              <div className="cr-stat">
                <small>Active key</small>
                <b>{state.data.sarvam.keyFingerprint}</b>
              </div>
              <div className="cr-stat">
                <small>TTS characters (this container)</small>
                <b>{state.data.sarvam.usage.ttsChars.toLocaleString()}</b>
              </div>
              <div className="cr-stat">
                <small>TTS calls</small>
                <b>{state.data.sarvam.usage.ttsCalls.toLocaleString()}</b>
              </div>
              <div className="cr-stat">
                <small>STT audio</small>
                <b>{state.data.sarvam.usage.sttSeconds.toFixed(1)} s ({state.data.sarvam.usage.sttCalls})</b>
              </div>
            </div>
            {state.data.sarvam.error && <p className="cr-err">{state.data.sarvam.error}</p>}
            <p className="cr-note">{state.data.sarvam.note}</p>
            <div className="cr-foot">
              <a className="cr-btn" href={state.data.sarvam.dashboardUrl} target="_blank" rel="noreferrer">
                Open Sarvam Billing
              </a>
              {state.data.sarvam.usage.lastOkAt && (
                <span className="cr-meta">Last OK: {state.data.sarvam.usage.lastOkAt}</span>
              )}
            </div>
          </section>

          <section className="cr-card">
            <div className="cr-row">
              <h2>Backend container daily cap</h2>
              <span className={`cr-pill ${state.data.containerQuota.remainingToday > 50 ? "ok" : "warn"}`}>
                Resets in {formatReset(state.data.containerQuota.resetsInSeconds)}
              </span>
            </div>
            <div className="cr-big">
              {state.data.containerQuota.remainingToday} / {state.data.containerQuota.dailyLimit}
            </div>
            <p className="cr-note">
              {state.data.containerQuota.usedToday} API calls used in this container window. Checking /credits does not count against this cap.
            </p>
          </section>

          <p className="cr-meta">Checked at {state.data.checkedAt}</p>
        </div>
      )}
    </main>
  );
}
