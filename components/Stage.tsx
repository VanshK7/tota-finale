"use client";
import { useTota, buzz } from "@/lib/store";
import { useState } from "react";
import BirdArt from "./BirdArt";

export default function Stage({ pose }: { pose?: string }) {
  const { ui } = useTota();
  const [pet, setPet] = useState(0);
  const p = pose || ui.pose;
  const hour = typeof window !== "undefined" ? new Date().getHours() : 12;
  const night = hour >= 21 || hour < 6;
  const st =
    ui.phase === "listening" ? "listening" :
    ui.phase === "thinking" || ui.phase === "speaking-wait" ? "thinking" :
    ui.phase === "speaking" ? "speaking" :
    ui.phase === "happy" ? "happy" :
    night && (pose || ui.pose) === "sleeping" ? "sleeping" : "";
  return (
    <div className={"stage " + st} id="stage">
      <div className="glow"></div>
      <div className="rings"></div>
      <div className="dots"><i></i><i></i><i></i></div>
      <span
        className={"tota-wrap" + (pet ? " pet" : "")}
        key={pet}
        onClick={() => { setPet((x) => x + 1); buzz(8); }}
      >
        <BirdArt id="tota" state={st} pose={p} />
      </span>
    </div>
  );
}
