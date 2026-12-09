"use client";
import { useEffect, useRef, useState } from "react";
import BirdArt from "./BirdArt";

/* Toto as a real 3D parrot: hand-built and rigged in three.js (no external
   model files, no third-party assets, code is ours). Rig: root -> body ->
   head (eyes, lids, crest, jaw pivot), wing shoulders, tail. Idle breathing,
   blinks, glances; head+eyes track the pointer; tap reactions (hop, tilt,
   flap, sparkle, chirp) on the same "tota-react" bus as the 2D bird; beak
   follows the live voice level while Toto speaks. Falls back to the 2D
   BirdArt for reduced motion or when WebGL is unavailable. */

type Rig = {
  root: any; head: any; jaw: any; wingL: any; wingR: any; tail: any; body: any;
  lidL: any; lidR: any; pupilL: any; pupilR: any; crest: any;
};

const C = {
  green: 0x7cc24a, belly: 0xdcefa8, dark: 0x4d8f2f, teal: 0x2f8f6f,
  beak: 0xff8c42, cheek: 0xf6a5a5, white: 0xffffff, black: 0x22252a,
  foot: 0xe0a06a, crest: 0x5da33c,
};

function buildParrot(THREE: any): Rig {
  const root = new THREE.Group();
  const mat = (c: number, rough = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 });

  // body: upright egg
  const body = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 32), mat(C.green));
  torso.scale.set(0.92, 1.12, 0.86);
  body.add(torso);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.82, 36, 28), mat(C.belly));
  belly.position.set(0, -0.18, 0.38);
  belly.scale.set(0.78, 0.95, 0.62);
  body.add(belly);
  root.add(body);

  // feet
  const footG = new THREE.CylinderGeometry(0.34, 0.4, 0.1, 20);
  [-0.32, 0.32].forEach((x) => {
    const f = new THREE.Mesh(footG, mat(C.foot));
    f.position.set(x, -1.18, 0.12);
    body.add(f);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 10), mat(C.foot));
    leg.position.set(x, -1.02, 0.12);
    body.add(leg);
  });

  // tail: 3 feathers behind, pivot at base
  const tail = new THREE.Group();
  tail.position.set(0, -0.85, -0.62);
  for (let i = -1; i <= 1; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.15, 0.07), mat(i === 0 ? C.teal : C.dark));
    f.position.set(i * 0.2, -0.5, -0.1 - Math.abs(i) * 0.05);
    f.rotation.z = i * 0.14;
    f.rotation.x = 0.5;
    tail.add(f);
  }
  body.add(tail);

  // wings: pivot at shoulders
  const mkWing = (side: number) => {
    const w = new THREE.Group();
    w.position.set(side * 0.82, 0.42, 0.05);
    const upper = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 18), mat(C.green));
    upper.scale.set(0.42, 0.95, 0.62);
    upper.position.set(side * 0.12, -0.45, 0);
    w.add(upper);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.42, 22, 16), mat(C.teal));
    tip.scale.set(0.34, 0.8, 0.5);
    tip.position.set(side * 0.2, -1.05, 0.02);
    w.add(tip);
    w.rotation.z = side * -0.12;
    body.add(w);
    return w;
  };
  const wingL = mkWing(-1), wingR = mkWing(1);

  // head group at neck
  const head = new THREE.Group();
  head.position.set(0, 1.28, 0.08);
  body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.78, 40, 32), mat(C.green));
  skull.scale.set(1, 0.98, 0.95);
  head.add(skull);

  // crest feathers
  const crest = new THREE.Group();
  for (let i = -1; i <= 1; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.5, 8), mat(C.crest));
    f.position.set(i * 0.14, 0.78, -0.08 - Math.abs(i) * 0.04);
    f.rotation.x = -0.35;
    f.rotation.z = i * 0.22;
    crest.add(f);
  }
  head.add(crest);

  // eyes: white patch + pupil; lids for blinking
  const mkEye = (side: number) => {
    const g = new THREE.Group();
    g.position.set(side * 0.42, 0.16, 0.58);
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.21, 24, 18), mat(C.white, 0.5));
    white.scale.set(1, 1.15, 0.55);
    g.add(white);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 14), mat(C.black, 0.35));
    pupil.position.set(0, 0, 0.12);
    g.add(pupil);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 18), mat(C.green));
    lid.position.set(0, 0.1, 0.05);
    lid.scale.set(1.02, 0.02, 0.62);
    g.add(lid);
    head.add(g);
    return { g, pupil, lid };
  };
  const eyeL = mkEye(-1), eyeR = mkEye(1);

  // rosy cheeks
  [-1, 1].forEach((s) => {
    const ch = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat(C.cheek, 0.9));
    ch.position.set(s * 0.5, -0.12, 0.52);
    ch.scale.set(1, 0.75, 0.4);
    head.add(ch);
  });

  // beak: upper cone + lower jaw pivot
  const upper = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 20), mat(C.beak));
  upper.position.set(0, -0.08, 0.82);
  upper.rotation.x = Math.PI / 2 + 0.5;
  head.add(upper);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.28, 0.62);
  const lower = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.34, 18), mat(C.beak));
  lower.rotation.x = Math.PI / 2 + 0.9;
  lower.position.set(0, -0.03, 0.16);
  jaw.add(lower);
  head.add(jaw);

  return { root, head, jaw, wingL, wingR, tail, body, lidL: eyeL.lid, lidR: eyeR.lid, pupilL: eyeL.pupil, pupilR: eyeR.pupil, crest };
}

export default function Toto3D({ state, width, pose }: { state?: string; width?: number; pose?: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const reactRef = useRef<{ t: string; at: number } | null>(null);

  useEffect(() => {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) { setFailed(true); return; }
    let dead = false;
    let cleanup = () => {};
    let ac: AudioContext | null = null;
    const chirp = (soft = false) => {
      try {
        ac = ac || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        if (ac.state === "suspended") ac.resume();
        const t0 = ac.currentTime, notes = soft ? [880] : [880, 1320];
        notes.forEach((f, i) => {
          const o = ac!.createOscillator(), g = ac!.createGain();
          o.type = "sine";
          o.frequency.setValueAtTime(f, t0 + i * 0.11);
          o.frequency.exponentialRampToValueAtTime(f * 1.5, t0 + i * 0.11 + 0.09);
          g.gain.setValueAtTime(0.0001, t0 + i * 0.11);
          g.gain.exponentialRampToValueAtTime(soft ? 0.05 : 0.08, t0 + i * 0.11 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.11 + 0.12);
          o.connect(g); g.connect(ac!.destination);
          o.start(t0 + i * 0.11); o.stop(t0 + i * 0.11 + 0.14);
        });
      } catch { /* no audio */ }
    };
    const sparkle = () => {
      const el = holder.current; if (!el) return;
      for (let i = 0; i < 6; i++) {
        const s = document.createElement("i");
        s.className = "ba-spark";
        const a = (i / 6) * Math.PI * 2 + Math.random();
        s.style.setProperty("--sx", Math.cos(a) * (30 + Math.random() * 20) + "px");
        s.style.setProperty("--sy", Math.sin(a) * (30 + Math.random() * 20) - 14 + "px");
        s.style.left = "50%"; s.style.top = "32%";
        el.appendChild(s);
        setTimeout(() => s.remove(), 750);
      }
    };
    const onReact = (e: Event) => {
      const k = (e as CustomEvent).detail || "hop";
      if (k === "chirp") { chirp(); return; }
      if (k === "sparkle" || k === "celebrate") { sparkle(); chirp(k === "sparkle"); }
      reactRef.current = { t: k, at: performance.now() };
    };
    window.addEventListener("tota-react", onReact);

    (async () => {
      const THREE = await import("three");
      if (dead || !holder.current) return;
      try {
        const w = width || 260, h = Math.round(w * 1.2);
        const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(w, h);
        holder.current.appendChild(renderer.domElement);
        const scene = new THREE.Scene();
        const cam = new THREE.PerspectiveCamera(32, w / h, 0.1, 50);
        cam.position.set(0, 0.6, 6.2);
        cam.lookAt(0, 0.35, 0);
        const key = new THREE.DirectionalLight(0xfff5e6, 2.6); key.position.set(2.5, 4, 4);
        const fill = new THREE.DirectionalLight(0xcfe8ff, 1.1); fill.position.set(-3, 1.5, 2.5);
        const rim = new THREE.DirectionalLight(0xbfffd0, 1.4); rim.position.set(0, 2.5, -4);
        scene.add(key, fill, rim, new THREE.AmbientLight(0xffffff, 0.55));
        const rig = buildParrot(THREE);
        rig.root.scale.setScalar(0.86);
        scene.add(rig.root);

        // pointer tracking
        const target = { x: 0, y: 0 };
        let lastPointer = 0;
        const pm = (ev: PointerEvent) => {
          const r = holder.current!.getBoundingClientRect();
          target.x = Math.max(-1, Math.min(1, (ev.clientX - (r.left + r.width / 2)) / (r.width * 1.4)));
          target.y = Math.max(-1, Math.min(1, (ev.clientY - (r.top + r.height * 0.4)) / (r.height * 1.4)));
          lastPointer = performance.now();
        };
        window.addEventListener("pointermove", pm, { passive: true });

        let raf = 0, blinkAt = 0, glanceAt = 0, glance = { x: 0, y: 0 };
        const clock = new THREE.Clock();
        const loop = () => {
          if (dead) return;
          raf = requestAnimationFrame(loop);
          const t = clock.getElapsedTime();
          const st = stateRef.current || "";
          const sleeping = st === "sleeping";

          // breathing
          const bAmp = sleeping ? 0.014 : 0.02;
          rig.body.scale.set(1, 1 + Math.sin(t * (sleeping ? 1.4 : 2.2)) * bAmp, 1);

          // blink
          if (t > blinkAt) {
            blinkAt = t + 2.6 + Math.random() * 3.2;
            [rig.lidL, rig.lidR].forEach((lid) => { lid.userData.blink0 = t; });
          }
          [rig.lidL, rig.lidR].forEach((lid) => {
            const b0 = lid.userData.blink0 || -10;
            const p = (t - b0) / 0.22;
            const closed = sleeping ? 1 : p >= 0 && p <= 1 ? Math.sin(p * Math.PI) : 0;
            lid.scale.y = 0.02 + closed * 1.0;
          });

          // head + pupil tracking, or idle glances
          let hx = target.x, hy = target.y;
          if (performance.now() - lastPointer > 4000) {
            if (t > glanceAt) { glanceAt = t + 2.4 + Math.random() * 2.4; glance = { x: Math.random() * 1.1 - 0.55, y: Math.random() * 0.7 - 0.35 }; }
            hx = glance.x; hy = glance.y;
          }
          rig.head.rotation.y += (hx * 0.65 - rig.head.rotation.y) * 0.08;
          rig.head.rotation.x += (hy * 0.38 - rig.head.rotation.x) * 0.08;
          rig.pupilL.position.x = hx * 0.05; rig.pupilR.position.x = hx * 0.05;
          rig.pupilL.position.y = -hy * 0.04; rig.pupilR.position.y = -hy * 0.04;

          // state poses
          if (st === "listening") rig.root.rotation.x += (0.1 - rig.root.rotation.x) * 0.06;
          else rig.root.rotation.x += (0 - rig.root.rotation.x) * 0.06;
          if (st === "thinking") rig.head.rotation.z += (0.28 - rig.head.rotation.z) * 0.06;
          else rig.head.rotation.z += (0 - rig.head.rotation.z) * 0.06;

          // beak: Toto's real voice level (the --talk var the audio loop sets)
          let jawOpen = 0;
          if (st === "speaking") {
            const tl = parseFloat(document.documentElement.style.getPropertyValue("--talk") || "0") || 0;
            jawOpen = Math.min(0.7, tl * 0.85 + Math.sin(t * 16) * 0.05);
          }
          rig.jaw.rotation.x += (jawOpen - rig.jaw.rotation.x) * 0.35;

          // crest sway, tail sway
          rig.crest.rotation.x = Math.sin(t * 1.8) * 0.06 - (st === "listening" ? 0.18 : 0);
          rig.tail.rotation.x = Math.sin(t * 1.5) * 0.05;

          // reactions
          const rc = reactRef.current;
          if (rc) {
            const p = Math.min(1, (performance.now() - rc.at) / 620);
            const ease = Math.sin(p * Math.PI);
            if (rc.t === "hop" || rc.t === "celebrate") rig.root.position.y = ease * 0.34;
            else if (rc.t === "tilt") rig.root.rotation.z = ease * 0.3;
            else if (rc.t === "flap") { rig.wingL.rotation.z = -0.12 - ease * 1.1; rig.wingR.rotation.z = 0.12 + ease * 1.1; }
            else if (rc.t === "sparkle") { /* DOM sparkles handled by wrapper */ rig.root.position.y = ease * 0.16; }
            if (p >= 1) { reactRef.current = null; rig.root.position.y = 0; rig.root.rotation.z = 0; rig.wingL.rotation.z = -0.12; rig.wingR.rotation.z = 0.12; }
          } else if (st === "happy") {
            rig.root.position.y = Math.abs(Math.sin(t * 4)) * 0.08;
          }

          renderer.render(scene, cam);
        };
        loop();
        cleanup = () => {
          cancelAnimationFrame(raf);
          window.removeEventListener("pointermove", pm);
          renderer.dispose();
          scene.traverse((o: any) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
          renderer.domElement.remove();
        };
      } catch { setFailed(true); }
    })();
    return () => { dead = true; window.removeEventListener("tota-react", onReact); cleanup(); };
  }, []);

  const tap = () => {
    window.dispatchEvent(new CustomEvent("tota-react", { detail: ["hop", "tilt", "flap", "sparkle", "chirp"][Math.floor(Math.random() * 5)] }));
  };

  const reduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (failed || reduced) return <BirdArt state={state} width={width} pose={pose} />;
  const w = width || 260;
  return <div ref={holder} className="toto3d" style={{ width: w, height: Math.round(w * 1.2) }} role="img" aria-label="Toto the parrot" onPointerDown={tap} />;
}
