"use client";
import { useToto } from "@/lib/store";
import { go, greet } from "@/lib/actions";
import { Ic } from "@/lib/icons";
import { useEffect, useRef, useCallback, useState } from "react";
import { react } from "./BirdArt";
import Landing from "./Landing";
import Today from "./Today";
import Journey from "./Journey";
import Memories from "./Memories";
import Family from "./Family";
import Aaah from "./Aaah";
import ReadAloud from "./ReadAloud";
import Melody from "./Melody";
import Loud from "./Loud";
import Breath from "./Breath";
import Fluency from "./Fluency";
import Sheets from "./Sheets";

const TABS = [
  { id: "today", icn: "sun", b: "Today" },
  { id: "play", icn: "play", b: "Games" },
  { id: "memory", icn: "heart", b: "Memories" },
  { id: "family", icn: "users", b: "Family" },
];

export default function App() {
  const { S, ui, toasts } = useToto();
  // Hydration gate: server renders seed state, a revisiting client has saved
  // state. Render the same static splash on both first passes, swap after mount.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const confettiRef = useRef<HTMLCanvasElement>(null);
  const greetedRef = useRef(false);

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

  // greeting once onboarded
  useEffect(() => {
    if (S.onboarded && ui.tab === "today" && !greetedRef.current) {
      greetedRef.current = true;
      const t = setTimeout(() => greet(), 400);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S.onboarded]);

  if (!mounted) return (
    <div id="phone" data-theme="today">
      <main id="app">
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "72vh", gap: 14 }}>
          <img src="/tota_waking.png" alt="Toto" width={120} height={120} style={{ objectFit: "contain" }} />
          <div style={{ fontWeight: 800, fontSize: 24, letterSpacing: "-0.01em" }}>Toto</div>
        </div>
      </main>
      <nav id="tabs" hidden></nav>
      <canvas id="confetti"></canvas>
    </div>
  );

  const theme = ["aaah","read","fluency","loud","breath","melody"].includes(ui.sub || "") ? "play" : ui.sub || ui.tab;
  const listeningCls = ui.phase === "listening" || ui.phase === "thinking" || ui.phase === "speaking-wait" || ui.phase === "speaking";
  const v = ui.sub || ui.tab;

  return (
    <div id="phone" data-theme={theme} className={(listeningCls ? "listening " : "") + (ui.ruffleAt ? "ruffle" : "")} key={ui.ruffleAt ? "r" + ui.ruffleAt : "nr"}>
      <main id="app">
        {!S.onboarded ? <Landing />
          : v === "today" ? <Today />
          : v === "play" ? <Journey />
          : v === "memory" ? <Memories />
          : v === "family" ? <Family />
          : v === "aaah" ? <Aaah confetti={confetti} />
          : v === "read" ? <ReadAloud confetti={confetti} />
          : v === "loud" ? <Loud confetti={confetti} />
          : v === "breath" ? <Breath confetti={confetti} />
          : v === "melody" ? <Melody confetti={confetti} />
          : <Fluency confetti={confetti} />}
      </main>
      <nav id="tabs" hidden={!S.onboarded}>
        <span className="wordmark">Toto</span>
        {TABS.map((t) => (
          <button key={t.id} className={ui.tab === t.id && !ui.sub ? "on" : ""} onClick={() => go(t.id)}>
            <Ic n={t.icn} s={22} /><b>{t.b}</b>
          </button>
        ))}
      </nav>
      <Sheets />
      <canvas id="confetti" ref={confettiRef}></canvas>
      {toasts.map((t) => (<div key={t.id} className="toast">{t.msg}</div>))}
    </div>
  );
}
