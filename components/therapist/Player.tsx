"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Ic } from "@/lib/icons";
import { clockDuration, nextSpeed, speedLabel } from "./helpers";

type Props = {
  src: string;
  durMs: number;
  label: string;
  active: boolean;
  onActivate: () => void;
  onFail: (failed: boolean) => void;
};

export default function Player({ src, durMs, label, active, onActivate, onFail }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [clock, setClock] = useState(0);
  const frame = useRef(0);
  const dragging = useRef(false);
  const total = Math.max(durMs / 1000, 0.1);

  const paint = useCallback((t: number) => {
    const el = range.current;
    if (!el) return;
    const clamped = Math.min(t, total);
    el.value = String(clamped);
    el.style.setProperty("--p", `${(clamped / total) * 100}%`);
  }, [total]);

  useEffect(() => {
    if (!active) { cancelAnimationFrame(frame.current); setPlaying(false); setWaiting(false); setClock(0); paint(0); return; }
    const el = audio.current;
    if (!el) return;
    el.playbackRate = speed;
    setWaiting(true);
    el.play().catch((e: Error) => {
      if (e.name === "AbortError") return;
      setWaiting(false);
      onFail(true);
    });
  }, [active]);

  useEffect(() => {
    if (!playing) return;
    const step = () => {
      const el = audio.current;
      if (el && !dragging.current) { paint(el.currentTime); setClock(el.currentTime); }
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [playing, paint]);

  useEffect(() => { paint(0); }, [paint]);

  function toggle() {
    const el = audio.current;
    if (!active || !el) { onActivate(); return; }
    if (el.paused) {
      if (el.ended) el.currentTime = 0;
      el.play().catch((e: Error) => { if (e.name !== "AbortError") onFail(true); });
    } else el.pause();
  }

  function seek(e: ChangeEvent<HTMLInputElement>) {
    const t = Number(e.target.value);
    paint(t);
    setClock(t);
    const el = audio.current;
    if (el) el.currentTime = t;
  }

  function cycle() {
    const s = nextSpeed(speed);
    setSpeed(s);
    if (audio.current) audio.current.playbackRate = s;
  }

  const showPause = playing || (active && waiting);
  return (
    <div className="tp-player">
      {active ? (
        <audio
          ref={audio} src={src} preload="none"
          onPlaying={() => { setPlaying(true); setWaiting(false); onFail(false); }}
          onPause={() => setPlaying(false)}
          onWaiting={() => setWaiting(true)}
          onEnded={() => { setPlaying(false); paint(0); setClock(0); }}
          onError={() => { setPlaying(false); setWaiting(false); onFail(true); }}
        />
      ) : null}
      <button type="button" className="tp-play" onClick={toggle} aria-label={`${showPause ? "Pause" : "Play"} ${label}`}>
        <Ic n={showPause ? "pause" : "play"} s={22} />
      </button>
      <input
        ref={range} className="tp-scrub" type="range" min={0} max={total} step={0.05} defaultValue={0}
        aria-label={`Position in ${label}`} aria-valuetext={`${clockDuration(clock)} of ${clockDuration(total)}`}
        disabled={!active} onChange={seek}
        onPointerDown={() => { dragging.current = true; }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
        onBlur={() => { dragging.current = false; }}
      />
      <span className="tp-clock tp-num" aria-hidden="true">{clockDuration(active ? clock : 0)} / {clockDuration(total)}</span>
      <button type="button" className="tp-speed" onClick={cycle} aria-label={`Speed ${speedLabel(speed)}. Change speed`}>{speedLabel(speed)}</button>
    </div>
  );
}
