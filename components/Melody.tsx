"use client";
import { useToto, persist, buzz, save, dayKey } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go } from "@/lib/actions";
import { getMic, unlockAudio, isMicDenied } from "@/lib/audio";
import { clamp, L } from "@/lib/helpers";
import { MicSvg } from "@/lib/icons";
import BirdArt from "./BirdArt";
import { useEffect, useRef, useState } from "react";

/* Melody Voice: gentle pitch glides, inspired by SPEAK OUT!
   Say "ooo" and slide your voice from low to high, like a little siren.
   Toto rides the ladder with your voice. 3 glides, semitone range is the score. */

function pitchOf(buf: Float32Array, sr: number): number | null {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.015) return null;
  const r = (d: number) => { let s = 0; for (let i = 0; i < buf.length - d; i++) s += buf[i] * buf[i + d]; return s; };
  const r0 = r(0);
  if (r0 <= 0) return null;
  const minD = Math.floor(sr / 400), maxD = Math.min(Math.floor(sr / 70), buf.length >> 1);
  let prev = r(minD) / r0, best = -1, bestV = 0;
  for (let d = minD + 1; d < maxD; d++) {
    const v = r(d) / r0, nxt = r(d + 1) / r0;
    if (v > prev && v >= nxt) {
      if (v > 0.55) return sr / d; // first strong peak wins (avoids harmonics)
      if (v > bestV) { bestV = v; best = d; }
    }
    prev = v;
  }
  return best > 0 && bestV > 0.4 ? sr / best : null;
}

const GLIDES = 3, GLIDE_MS = 5000;

export default function Melody({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [msg, setMsg] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [pos, setPos] = useState(0.15);
  const [res, setRes] = useState<{ total: number; best: boolean } | null>(null);
  const [rec, setRec] = useState(false);
  const runRef = useRef(false);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  const play = async () => {
    if (runRef.current) return;
    runRef.current = true; unlockAudio(); buzz();
    setRec(true); setRes(null); setMsg(L("सीटी जैसी आवाज़ में ऊपर ले जाइए", "Glide up, like a little siren", "Seeti jaisi awaaz mein upar le jaiye"));
    let total = 0;
    let AC: AudioContext | null = null;
    try {
      const stream = await getMic();
      AC = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const ctx = AC;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser(); an.fftSize = 2048; src.connect(an);
      const buf = new Float32Array(an.fftSize);
      for (let g = 0; g < GLIDES; g++) {
        setRound(g + 1);
        let lo = Infinity, hi = 0;
        const t0 = Date.now();
        await new Promise<void>((done) => {
          const iv = setInterval(() => {
            an.getFloatTimeDomainData(buf);
            let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
            const rms = Math.sqrt(s / buf.length);
            document.documentElement.style.setProperty("--l", clamp(rms * 28, 0, 1).toFixed(3));
            const f = pitchOf(buf, ctx.sampleRate);
            if (f) {
              lo = Math.min(lo, f); hi = Math.max(hi, f);
              setPos(clamp((Math.log2(f / 70) / Math.log2(400 / 70)), 0.05, 1));
            }
            if (!aliveRef.current || Date.now() - t0 > GLIDE_MS) { clearInterval(iv); done(); }
          }, 66);
        });
        if (!aliveRef.current) break;
        if (lo < Infinity && hi > lo) total += Math.round(12 * Math.log2(hi / lo));
        if (g < GLIDES - 1) { setMsg(L("और एक बार", "And once more", "Aur ek baar")); await new Promise((r) => setTimeout(r, 1200)); }
      }
      try { src.disconnect(); } catch { /* already disconnected */ }
      if (!aliveRef.current) { document.documentElement.style.setProperty("--l", "0"); runRef.current = false; return; }
      const best = total > (S.melodyBest || 0);
      if (best) S.melodyBest = total;
      S.today.melody = true; persist();
      S.sessions.push({ d: dayKey(), loud: null, pace: null, pause: null, sample: false, src: "melody", melody: total });
      save();
      setRes({ total, best });
      setMsg(total >= 18 ? L("क्या सुर है!", "What a melody!", "Kya sur hai!") : total >= 9 ? L("बढ़िया ग्लाइड।", "Lovely glide.", "Badhiya glide.") : L("अच्छी शुरुआत। अगली बार थोड़ा और खींचिए।", "Good start. Stretch a little more next time.", "Achhi shuruaat. Agli baar thoda aur kheenchiye."));
      if (total >= 18) { confetti(); buzz(20); }
    } catch (e) {
      if (aliveRef.current) setMsg(isMicDenied(e) ? L("कृपया माइक की अनुमति दीजिए", "Please allow the mic", "Kripya mic ki permission dijiye")
        : L("कुछ गड़बड़ हुई, फिर टैप कीजिए", "Something went wrong, tap to retry", "Kuch gadbad hui, phir tap kijiye"));
    } finally {
      if (AC) AC.close().catch(() => {});
    }
    document.documentElement.style.setProperty("--l", "0");
    setPos(0.15); setRec(false); runRef.current = false;
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>{L("← वापस", "← Back", "← Wapas")}</button>
      <div className="sec">{L("सुर वाली आवाज़", "Melody Voice", "Sur wali awaaz")}</div>
      <div className="sub">{L(GAME_TEXT.melody.hi, GAME_TEXT.melody.en, GAME_TEXT.melody.hinglish)}</div>
      <div className="card center">
        <div className="melstage">
          <div className="meltrack" aria-hidden="true">
            <span className="melmark hi">{L("ऊँचा", "high", "ooncha")}</span>
            <span className="melmark lo">{L("नीचा", "low", "neecha")}</span>
            <div className="melfill" style={{ height: `${pos * 100}%` }} />
            <div className="meldot" style={{ bottom: `calc(${pos * 100}% - 26px)` }}>
              <BirdArt pose="stretching" width={52} />
            </div>
          </div>
          <div className="melside">
            <div className="melround">{res ? L("पूरा", "done", "poora") : rec ? L(`ग्लाइड ${round} / ${GLIDES}`, `glide ${round} of ${GLIDES}`, `glide ${round} / ${GLIDES}`) : L(`${GLIDES} ग्लाइड`, `${GLIDES} glides`, `${GLIDES} glide`)}</div>
            <div className="meldots">{Array.from({ length: GLIDES }, (_, i) => <span key={i} className={"meld" + (res || round > i ? " on" : "")} />)}</div>
            <div className="miclabel">{msg ?? L("टैप कीजिए, फिर नीचे से ऊपर ले जाइए", "Tap, then glide low to high", "Tap kijiye, phir neeche se upar le jaiye")}{res?.best ? " " + L("नया रिकॉर्ड!", "New best!", "Naya record!") : ""}</div>
            {res ? <div className="loudbest">{res.total} {L("सेमीटोन का ग्लाइड", "semitones of glide", "semitone ka glide")}</div> : S.melodyBest ? <div className="loudbest">{L("सबसे अच्छा", "Best", "Sabse achha")}: {S.melodyBest} {L("सेमीटोन", "semitones", "semitone")}</div> : null}
            <button className={"mic" + (rec ? " rec" : "")} style={{ margin: "14px auto 0" }} onClick={play} aria-label="Start melody voice">
              <span className="lvl"></span><MicSvg />
            </button>
          </div>
        </div>
      </div>
      <div className="fine" style={{ textAlign: "center", marginTop: 10 }}>{L("आवाज़ का अभ्यास, SPEAK OUT! से प्रेरित।", "Voice practice inspired by SPEAK OUT!", "Awaaz ka abhyas, SPEAK OUT! se prerit.")}</div>
    </>
  );
}
