"use client";
import { useEffect, useRef } from "react";

/* Premium rendered parrot (PNG art) + live overlays: moving pupils, blink lids,
   voice-driven mouth. Coordinates are % of the 520px art. */
export default function BirdArt({ state, id, width, pose }: { state?: string; id?: string; width?: number; pose?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const move = (x: number, y: number) => {
      const el = root.current; if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (x - (r.left + r.width / 2)) / (r.width * 1.1)));
      const dy = Math.max(-1, Math.min(1, (y - (r.top + r.height * 0.2)) / (r.height * 1.3)));
      el.style.setProperty("--px", dx.toFixed(3));
      el.style.setProperty("--py", dy.toFixed(3));
    };
    const pm = (ev: PointerEvent) => move(ev.clientX, ev.clientY);
    const tm = (ev: TouchEvent) => { const t = ev.touches[0]; if (t) move(t.clientX, t.clientY); };
    window.addEventListener("pointermove", pm, { passive: true });
    window.addEventListener("touchmove", tm, { passive: true });
    return () => { window.removeEventListener("pointermove", pm); window.removeEventListener("touchmove", tm); };
  }, []);
  const p = pose || "proud";
  return (
    <div ref={root} className={"bart " + (state || "")} id={id} style={width ? { width } : undefined} role="img" aria-label="Tota the parrot">
      <img src={`/tota_${p}.png`} alt="" draggable={false} />
      {p === "proud" && <>
        <i className="ba-pup" style={{ left: "43.1%", top: "20.8%" }} />
        <i className="ba-pup" style={{ left: "64.6%", top: "17.3%" }} />
        <i className="ba-lid" style={{ left: "43.1%", top: "20.8%" }} />
        <i className="ba-lid" style={{ left: "64.6%", top: "17.3%" }} />
        <i className="ba-mouth" />
      </>}
    </div>
  );
}
