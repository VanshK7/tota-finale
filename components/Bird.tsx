"use client";
import { useEffect, useRef } from "react";

/* Toto: layered SVG parrot. Reacts to phase (listening/thinking/speaking/happy/sleeping),
   voice level (--l on :root while recording), speech level (--talk on :root while TTS plays),
   pointer (eyes follow), and taps. */
export default function Bird({ state, id, width }: { state?: string; id?: string; width?: number }) {
  const eyeL = useRef<SVGGElement>(null);
  const eyeR = useRef<SVGGElement>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const move = (x: number, y: number) => {
      const el = root.current; if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height * 0.32;
      const dx = Math.max(-1, Math.min(1, (x - cx) / (r.width * 1.1)));
      const dy = Math.max(-1, Math.min(1, (y - cy) / (r.height * 1.4)));
      for (const e of [eyeL.current, eyeR.current]) if (e) e.style.transform = `translate(${dx * 4}px, ${dy * 3.2}px)`;
    };
    const pm = (ev: PointerEvent) => move(ev.clientX, ev.clientY);
    const tm = (ev: TouchEvent) => { const t = ev.touches[0]; if (t) move(t.clientX, t.clientY); };
    window.addEventListener("pointermove", pm, { passive: true });
    window.addEventListener("touchmove", tm, { passive: true });
    return () => { window.removeEventListener("pointermove", pm); window.removeEventListener("touchmove", tm); };
  }, []);

  const st = state || "";
  return (
    <div ref={root} className={"bbird " + st} id={id} style={width ? { width } : undefined} role="img" aria-label="Toto the parrot">
      <svg viewBox="0 0 240 260" width="100%" height="100%">
        <defs>
          <linearGradient id="bb-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7CC95B" /><stop offset="1" stopColor="#3F9C3C" />
          </linearGradient>
          <linearGradient id="bb-wing" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#55B04A" /><stop offset="1" stopColor="#2F7D33" />
          </linearGradient>
          <linearGradient id="bb-beak" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FF9E4F" /><stop offset="1" stopColor="#F1701F" />
          </linearGradient>
        </defs>
        {/* tail */}
        <g className="bb-tail">
          <path d="M96 226 C 84 248, 74 252, 62 250 C 74 240, 80 230, 88 212 Z" fill="#2F7D33" />
          <path d="M120 232 C 116 254, 108 258, 96 258 C 106 246, 108 234, 110 218 Z" fill="#3F9C3C" />
          <path d="M144 226 C 156 248, 166 252, 178 250 C 166 240, 160 230, 152 212 Z" fill="#2F7D33" />
        </g>
        {/* feet */}
        <ellipse cx="100" cy="238" rx="12" ry="6" fill="#F1701F" />
        <ellipse cx="140" cy="238" rx="12" ry="6" fill="#F1701F" />
        {/* body (breathing) */}
        <g className="bb-bodyg">
          <ellipse cx="120" cy="168" rx="66" ry="70" fill="url(#bb-body)" />
          <ellipse cx="120" cy="186" rx="40" ry="48" fill="#EAF6D8" />
          {/* wing */}
          <g className="bb-wing">
            <path d="M150 128 C 196 140, 202 196, 168 224 C 178 190, 172 156, 146 140 Z" fill="url(#bb-wing)" />
            <path d="M154 150 C 186 162, 188 198, 170 214 C 176 188, 170 166, 152 156 Z" fill="#2F7D33" opacity=".55" />
          </g>
        </g>
        {/* head (tilts, turns) */}
        <g className="bb-head">
          <g className="bb-crest">
            <path d="M104 40 C 100 26, 104 18, 110 16 C 112 26, 112 32, 112 40 Z" fill="#3F9C3C" />
            <path d="M118 36 C 116 20, 122 12, 128 12 C 128 24, 127 30, 126 38 Z" fill="#55B04A" />
            <path d="M132 40 C 134 26, 140 20, 146 20 C 144 30, 141 36, 138 42 Z" fill="#3F9C3C" />
          </g>
          <circle cx="120" cy="84" r="48" fill="url(#bb-body)" />
          <ellipse cx="120" cy="98" rx="34" ry="26" fill="#EAF6D8" opacity=".85" />
          {/* eyes */}
          <g className="bb-eye bb-eyel"><circle cx="100" cy="76" r="11.5" fill="#fff" /><g ref={eyeL} className="bb-pupil"><circle cx="100" cy="77" r="5" fill="#242424" /><circle cx="101.8" cy="75" r="1.8" fill="#fff" /></g></g>
          <g className="bb-eye bb-eyer"><circle cx="140" cy="76" r="11.5" fill="#fff" /><g ref={eyeR} className="bb-pupil"><circle cx="140" cy="77" r="5" fill="#242424" /><circle cx="141.8" cy="75" r="1.8" fill="#fff" /></g></g>
          {/* cheeks */}
          <circle cx="88" cy="98" r="8" fill="#FF8A70" opacity=".5" />
          <circle cx="152" cy="98" r="8" fill="#FF8A70" opacity=".5" />
          {/* beak: upper fixed, lower opens with speech */}
          <path d="M104 92 C 108 84, 132 84, 136 92 C 138 100, 130 108, 120 110 C 110 108, 102 100, 104 92 Z" fill="url(#bb-beak)" />
          <g className="bb-beaklow">
            <path d="M110 108 C 114 116, 126 116, 130 108 C 128 118, 124 122, 120 122 C 116 122, 112 118, 110 108 Z" fill="#E05E10" />
          </g>
        </g>
      </svg>
    </div>
  );
}
