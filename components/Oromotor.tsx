"use client";
import { useState } from "react";
import { useToto, persist, buzz } from "@/lib/store";
import { GAME_TEXT } from "@/lib/gameVoice";
import { go } from "@/lib/actions";
import BirdArt from "./BirdArt";
import Skip from "./Skip";

/* Tongue, jaw and lip warm-ups: the oromotor part of speech practice, next to
   voice and melody. No microphone on purpose. These moves cannot be measured from
   sound without guessing, and the app must never claim it saw something it did
   not, so the person taps when each move is done. Today is marked done once the
   whole set has been walked through. */
type Move = { text: string; why: string };
const MOVES: Move[] = [
  {
    text: "Stick your tongue out, then pull it back in. Ten times.",
    why: "Tongue movement helps keep speech clear.",
  },
  {
    text: "Move your tongue to the right corner, then the left. Ten times.",
    why: "The muscles at the sides of the tongue stay in use.",
  },
  {
    text: "Press your tongue up against the roof of your mouth, then let go. Ten times.",
    why: "That push is used in both speaking and swallowing.",
  },
  {
    text: "Open your mouth slowly and close it. Ten times.",
    why: "The jaw stays open and loose.",
  },
  {
    text: "Round your lips as if saying ‘oo’, then spread them as if saying ‘ee’. Ten times.",
    why: "The lips give the voice its shape.",
  },
];

export default function Oromotor({ confetti }: { confetti: () => void }) {
  const { S } = useToto();
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  const m = MOVES[i];
  const last = i + 1 === MOVES.length;

  const next = () => {
    buzz();
    if (!last) { setI(i + 1); return; }
    setDone(true);
    S.today.oromotor = true;
    persist(); confetti();
  };

  return (
    <>
      <button className="back" onClick={() => go("play")}>← Back</button>
      <div className="sec">Mouth warm-up</div>
      <div className="sub">{GAME_TEXT.oromotor.en}</div>
      <div className="card center">
        <BirdArt pose={done ? "proud" : "stretching"} width={110} />
        {!done ? (
          <>
            <div className="dots7" style={{ justifyContent: "center", marginTop: 6 }} aria-label={`${i + 1} / ${MOVES.length}`}>
              {MOVES.map((_, k) => <span key={k} className={"d7" + (k < i ? " on" : "")} />)}
            </div>
            <div className="movetext" key={i}>{m.text}</div>
            <div className="fine">{m.why}</div>
            <button className="btn green big" style={{ marginTop: 16, minWidth: 220 }} onClick={next}>
              {last ? "All done" : "Done, next one"}
            </button>
          </>
        ) : (
          <>
            <div className="movetext">Well done. Your mouth is warmed up.</div>
            <div className="fine">A little every day keeps the muscles in use.</div>
            <button className="btn green big" style={{ marginTop: 16, minWidth: 220 }} onClick={() => go("play")}>Done</button>
          </>
        )}
      </div>
      <Skip from="oromotor" done={done} />
    </>
  );
}
