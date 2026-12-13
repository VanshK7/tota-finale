"use client";
import { useEffect, useMemo, useRef } from "react";
import { Ic } from "@/lib/icons";
import { buildReportHtml } from "@/lib/report";
import type { PatientData } from "./usePatientData";
import { ErrorState } from "./RecordingsTab";

export default function ReportTab({ data }: { data: PatientData }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { state } = data;
  const snap = state.phase === "ready" ? state.detail.snapshot : null;
  const html = useMemo(() => (snap ? buildReportHtml({ ...snap, lang: "en" }) : ""), [snap]);

  useEffect(() => {
    const refit = () => {
      const f = frame.current;
      const doc = f?.contentDocument;
      if (f && doc) f.style.height = `${doc.documentElement.scrollHeight + 8}px`;
    };
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
  }, []);

  if (state.phase === "loading") return <div className="tp-skel" style={{ height: 520, borderRadius: 22 }} aria-busy="true" />;
  if (state.phase === "error") return <ErrorState message={state.message} onRetry={data.reload} />;
  if (!snap) {
    return (
      <div className="tp-empty roomy">
        <img src="/tota_reading.png" alt="" width={120} height={120} />
        <h2>No report yet</h2>
        <p>The weekly report is built from the patient&#39;s numbers. It appears after their phone shares a first update.</p>
      </div>
    );
  }

  function fit() {
    const doc = frame.current?.contentDocument;
    if (doc && frame.current) frame.current.style.height = `${doc.documentElement.scrollHeight + 8}px`;
  }

  return (
    <div className="tp-report">
      <div className="tp-report-bar">
        <h2>Weekly report</h2>
        <button type="button" className="tp-btn primary" onClick={() => frame.current?.contentWindow?.print()}><Ic n="doc" s={20} /><span>Print or save as PDF</span></button>
      </div>
      <iframe ref={frame} className="tp-report-frame" title="Weekly voice report" srcDoc={html} sandbox="allow-same-origin allow-modals" onLoad={fit} />
    </div>
  );
}
