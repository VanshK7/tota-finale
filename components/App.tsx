"use client";
import { useToto, getStore, emit, ensureToday } from "@/lib/store";
import { go } from "@/lib/actions";
import { Ic } from "@/lib/icons";
import { L } from "@/lib/helpers";
import { useEffect, useRef, useCallback, useState } from "react";
import { react } from "./BirdArt";
import Landing from "./Landing";
import Today from "./Today";
import Journey from "./Journey";
import Memories from "./Memories";
import Aaah from "./Aaah";
import ReadAloud from "./ReadAloud";
import Melody from "./Melody";
import Loud from "./Loud";
import Breath from "./Breath";
import Oromotor from "./Oromotor";
import Prosody from "./Prosody";
import Fluency from "./Fluency";
import Sheets from "./Sheets";

type Label = { icn: string; hi: string; en: string; hing: string };
const TABS = [
  { id: "today", icn: "sun", hi: "आज", en: "Today", hing: "Aaj" },
  { id: "play", icn: "play", hi: "खेल", en: "Games", hing: "Games" },
  { id: "memory", icn: "heart", hi: "यादें", en: "Memories", hing: "Yaadein" },
];
const PAGES: (Label & { href: string })[] = [
  { href: "/family", icn: "users", hi: "परिवार", en: "Family", hing: "Family" },
  { href: "/therapist", icn: "clip", hi: "थेरेपिस्ट", en: "Therapist", hing: "Therapist" },
];
const tabLabel = (t: Label) => L(t.hi, t.en, t.hing);

export default function App() {
  const { S, ui, toasts } = useToto();
  const navOpen = ui.navOpen;
  const setNavOpen = (v: boolean | ((o: boolean) => boolean)) => { const st = getStore(); st.ui.navOpen = typeof v === "function" ? v(st.ui.navOpen) : v; emit(); };
  useEffect(() => {
    if (!navOpen) return;
    const t = setTimeout(() => setNavOpen(false), 4500);
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", k);
    return () => { clearTimeout(t); window.removeEventListener("keydown", k); };
  }, [navOpen, ui.tab]);
  // Hydration gate: server renders seed state, a revisiting client has saved
  // state. Render the same static splash on both first passes, swap after mount.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const confettiRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const onShow = () => { if (!document.hidden) ensureToday(); };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  // Toto's celebratory ruffle plays for a moment. The class toggles; the tree is not re-keyed.
  const [ruffling, setRuffling] = useState(false);
  useEffect(() => {
    if (!ui.ruffleAt) return;
    setRuffling(true);
    const t = setTimeout(() => setRuffling(false), 1300);
    return () => clearTimeout(t);
  }, [ui.ruffleAt]);

  const confetti = useCallback(() => {
    react("celebrate");
    const c = confettiRef.current; if (!c) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    c.width = c.clientWidth * 2; c.height = c.clientHeight * 2;
    const cols = ["#1F6B4A", "#E8A33D", "#C25E3C", "#7FA88F", "#E8C87A"];
    const ps = Array.from({ length: 140 }, () => ({
      x: c.width / 2 + (Math.random() - 0.5) * 200, y: c.height * 0.55,
      vx: (Math.random() - 0.5) * 26, vy: -Math.random() * 30 - 8,
      s: 8 + Math.random() * 12, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      c: cols[(Math.random() * cols.length) | 0],
    }));
    let f = 0;
    (function step() {
      ctx.clearRect(0, 0, c.width, c.height);
      ps.forEach((p) => {
        p.x += p.vx; p.y += p.vy; p.vy += 0.9; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      });
      if (++f < 110) requestAnimationFrame(step); else ctx.clearRect(0, 0, c.width, c.height);
    })();
  }, []);

  // fire confetti when the store flags it
  const lastConfetti = useRef(0);
  useEffect(() => {
    if (ui.confettiAt > lastConfetti.current) { lastConfetti.current = ui.confettiAt; confetti(); }
  }, [ui.confettiAt, confetti]);

  // Toto's opening line is the talk session's opener (Today starts it on mount)


  if (!mounted) return (
    <div id="phone" data-theme="today">
      <main id="app">
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "72vh", gap: 14 }}>
          <img src="/tota_proud.png" alt="Toto" width={120} height={120} style={{ objectFit: "contain" }} />
          <div style={{ fontWeight: 800, fontSize: 24, letterSpacing: "-0.01em" }}>Toto</div>
        </div>
      </main>
      <nav id="tabs" hidden></nav>
      <canvas id="confetti"></canvas>
    </div>
  );

  const theme = ["aaah","read","fluency","loud","breath","melody","oromotor","prosody"].includes(ui.sub || "") ? "play" : ui.sub || ui.tab;
  const cur = TABS.find((t) => t.id === (ui.sub ? "play" : ui.tab)) || TABS[0];
  const listeningCls = ui.phase === "listening" || ui.phase === "thinking" || ui.phase === "speaking-wait" || ui.phase === "speaking";
  const v = ui.sub || ui.tab;

  return (
    <div id="phone" data-theme={theme} className={(listeningCls ? "listening " : "") + (ruffling ? "ruffle" : "")}>
      <main id="app">
        {!S.onboarded ? <Landing />
          : v === "today" ? <Today />
          : v === "play" ? <Journey />
          : v === "memory" ? <Memories />
          : v === "aaah" ? <Aaah confetti={confetti} />
          : v === "read" ? <ReadAloud confetti={confetti} />
          : v === "loud" ? <Loud confetti={confetti} />
          : v === "oromotor" ? <Oromotor confetti={confetti} />
          : v === "prosody" ? <Prosody confetti={confetti} />
          : v === "breath" ? <Breath confetti={confetti} />
          : v === "melody" ? <Melody confetti={confetti} />
          : <Fluency confetti={confetti} />}
      </main>
      <nav id="tabs" className={navOpen ? "open" : ""} hidden={!S.onboarded} aria-label={L("हिस्से", "Sections", "Hisse")}>
        <span className="wordmark">Toto</span>
        <button className="navpill" aria-expanded={navOpen} aria-controls="navitems" aria-label={navOpen ? L("मेन्यू बंद कीजिए", "Close menu", "Menu band kijiye") : L("मेन्यू खोलिए, अभी ", "Open menu, currently ", "Menu kholiye, abhi ") + tabLabel(cur)} onClick={() => setNavOpen((o) => !o)}>
          <Ic n={cur.icn} s={20} /><b>{tabLabel(cur)}</b><span className="chev">▾</span>
        </button>
        <div className="navitems" id="navitems">
          {TABS.map((t) => (
            <button key={t.id} className={ui.tab === t.id && !ui.sub ? "on" : ""} onClick={() => { setNavOpen(false); go(t.id); }}>
              <Ic n={t.icn} s={22} /><b>{tabLabel(t)}</b>
            </button>
          ))}
          {PAGES.map((p) => (
            <a key={p.href} href={p.href} onClick={() => setNavOpen(false)}>
              <Ic n={p.icn} s={22} /><b>{tabLabel(p)}</b>
            </a>
          ))}
        </div>
      </nav>
      <Sheets />
      <canvas id="confetti" ref={confettiRef}></canvas>
      {toasts.map((t) => (<div key={t.id} className="toast">{t.msg}</div>))}
    </div>
  );
}
