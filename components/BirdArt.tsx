"use client";
import { useEffect, useRef } from "react";

/* Premium rendered parrot (PNG art) + live overlays: moving pupils, blink lids,
   voice-driven mouth. Alive everywhere: idle glances and an occasional soft
   chirp, varied tap reactions (hop, tilt, flap, sparkle, chirp), a hover perk,
   and reactions to app moments via the "tota-react" window event.
   Respects prefers-reduced-motion: no idle motion or sparkle, taps still chirp. */

export const react = (kind: string) => {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("tota-react", { detail: kind }));
};

const REACTIONS = ["hop", "tilt", "flap", "sparkle", "chirp"];

/* Eye centres (% of the art) per pose. Sleeping keeps its closed eyes as drawn;
   stretching/journey-size birds are too small for pupils to read.
   The old "waking" art had heavy lids that read as a wink, so it is gone. */
const EYES: Record<string, [number, number][]> = {
  proud: [[43.1, 20.8], [64.6, 17.3]],
  flying: [[50.0, 25.5], [69.7, 34.0]],
  reading: [[42.5, 25.7], [65.1, 31.6]],
};
/* Blink lids only where the painted pupil sits at the eye centre (proud, flying);
   the reading pupil sits low-right of the eyeball, so a lid anchored there would mis-cover. */
const LIDS = new Set(["proud", "flying", "reading"]);
/* The reading pose's painted pupil sits low and right of its eyeball, so its lid
   is anchored up and left of the pupil instead of on top of it. */
const LID_SHIFT: Record<string, [number, number]> = { reading: [-0.9, -2.3] };

export default function BirdArt({ state, id, width, pose }: { state?: string; id?: string; width?: number; pose?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const lastReact = useRef("");
  const reactAt = useRef(0);
  const acRef = useRef<AudioContext | null>(null);
  const interacted = useRef(false);

  const chirp = (soft = false) => {
    try {
      acRef.current = acRef.current || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const ac = acRef.current; if (ac.state === "suspended") ac.resume();
      const t0 = ac.currentTime, notes = soft ? [880] : [880, 1320];
      notes.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(f, t0 + i * 0.11);
        o.frequency.exponentialRampToValueAtTime(f * 1.5, t0 + i * 0.11 + 0.09);
        g.gain.setValueAtTime(0.0001, t0 + i * 0.11);
        g.gain.exponentialRampToValueAtTime(soft ? 0.05 : 0.08, t0 + i * 0.11 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.11 + 0.12);
        o.connect(g); g.connect(ac.destination);
        o.start(t0 + i * 0.11); o.stop(t0 + i * 0.11 + 0.14);
      });
    } catch { /* no audio */ }
  };

  const sparkle = () => {
    const el = root.current; if (!el) return;
    for (let i = 0; i < 6; i++) {
      const s = document.createElement("i");
      s.className = "ba-spark";
      const a = (i / 6) * Math.PI * 2 + Math.random();
      s.style.setProperty("--sx", Math.cos(a) * (26 + Math.random() * 18) + "px");
      s.style.setProperty("--sy", Math.sin(a) * (26 + Math.random() * 18) - 12 + "px");
      s.style.left = "46%"; s.style.top = "30%";
      el.appendChild(s);
      setTimeout(() => s.remove(), 750);
    }
  };

  const doReact = (kind: string) => {
    const el = root.current; if (!el) return;
    const now = Date.now();
    if (now - reactAt.current < 700) return;
    reactAt.current = now;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (kind === "chirp") { chirp(); return; }
    if (kind === "sparkle") { if (!reduced) sparkle(); chirp(true); return; }
    if (reduced) return;
    if (kind === "celebrate") { sparkle(); chirp(); el.classList.add("react-hop"); setTimeout(() => el.classList.remove("react-hop"), 620); return; }
    el.classList.add("react-" + kind);
    setTimeout(() => el.classList.remove("react-" + kind), 620);
  };

  const tap = () => {
    interacted.current = true;
    const pool = REACTIONS.filter((r) => r !== lastReact.current);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    lastReact.current = pick;
    doReact(pick);
  };

  useEffect(() => {
    const el = root.current; if (!el) return;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Pointer follow is a laptop affordance only: touch input and a speaking Toto are
    // both excluded, so the eyes never wander while Toto is talking.
    const finePointer = !(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    // The speaking class lives on the phone stage, not always on this element, so ask the
    // whole document before letting the eyes wander mid-sentence.
    const isSpeaking = () => !!document.querySelector(".speaking");
    const move = (x: number, y: number) => {
      if (!finePointer) return;
      if (isSpeaking()) return;
      const r = el.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (x - (r.left + r.width / 2)) / (r.width * 1.1)));
      const dy = Math.max(-1, Math.min(1, (y - (r.top + r.height * 0.2)) / (r.height * 1.3)));
      el.style.setProperty("--px", dx.toFixed(3));
      el.style.setProperty("--py", dy.toFixed(3));
      lastPointer.current = Date.now();
    };
    const pm = (ev: PointerEvent) => { if (ev.pointerType === "touch") return; move(ev.clientX, ev.clientY); };
    const mark = () => { interacted.current = true; };
    if (!reduced) {
      window.addEventListener("pointermove", pm, { passive: true });
    }
    window.addEventListener("pointerdown", mark, { passive: true });
    // idle glances: Toto looks around when nobody is pointing at anything
    let glance: ReturnType<typeof setInterval> | null = null;
    if (!reduced) glance = setInterval(() => {
      if (document.hidden || !finePointer || Date.now() - lastPointer.current < 4000) return;
      if (isSpeaking()) return;
      el.style.setProperty("--px", (Math.random() * 1.2 - 0.6).toFixed(3));
      el.style.setProperty("--py", (Math.random() * 0.8 - 0.4).toFixed(3));
    }, 3200);
    // occasional slow head tilt / weight shift when idle, visible and untouched
    let look: ReturnType<typeof setInterval> | null = null;
    if (!reduced) look = setInterval(() => {
      if (document.hidden || Date.now() - lastPointer.current < 8000) return;
      if (/listening|thinking|speaking|happy|sleeping|ba-look/.test(el.className)) return;
      el.classList.add("ba-look");
      setTimeout(() => el.classList.remove("ba-look"), 1500);
    }, 11000);
    // occasional soft chirp when idle and the tab is visible
    const chirpTimer = setInterval(() => {
      if (document.hidden || !interacted.current) return;
      if (Math.random() < 0.5) chirp(true);
    }, 40000);
    const onReact = (e: Event) => doReact((e as CustomEvent).detail || "hop");
    window.addEventListener("tota-react", onReact);
    return () => {
      if (!reduced) {
        window.removeEventListener("pointermove", pm);
      }
      window.removeEventListener("pointerdown", mark);
      window.removeEventListener("tota-react", onReact);
      if (glance) clearInterval(glance);
      if (look) clearInterval(look);
      clearInterval(chirpTimer);
    };
  }, []);

  const lastPointer = useRef(0);
  const p = pose || "proud";
  const eyes = EYES[p];
  return (
    <div ref={root} className={"bart pose-" + (pose || "proud") + " " + (state || "")} id={id} style={width ? { width } : undefined} role="img" aria-label="Toto the parrot" onPointerDown={tap}>
      <img src={`/tota_${p}.webp`} alt="" draggable={false} />
      {eyes && eyes.map(([x, y], i) => <i key={"p" + i} className="ba-pup" style={{ left: x + "%", top: y + "%" }} />)}
      {eyes && LIDS.has(p) && eyes.map(([x, y], i) => {
        const [dx, dy] = LID_SHIFT[p] || [0, 0];
        return <i key={"l" + i} className="ba-lid" style={{ left: (x + dx) + "%", top: (y + dy) + "%" }} />;
      })}
      {p === "proud" && <i className="ba-mouth" />}
    </div>
  );
}
