"use client";
import { useToto, streak, todayCounts } from "@/lib/store";
import { openLangSheet, openStreakSheet } from "@/lib/actions";
import { L } from "@/lib/helpers";
import { Ic } from "@/lib/icons";

/* One header for every screen. It used to live inside Today, so the greeting,
   the language and the streak vanished the moment you moved to another section.
   Opaque, with a hairline under it, so content scrolling underneath never bleeds
   into it. The height is measured by App so #app can pad itself. */
export default function TopBar() {
  const { S } = useToto();
  const h = new Date().getHours();
  const g = S.lang === "hi" ? (h < 12 ? "सुप्रभात" : h < 17 ? "नमस्ते" : "शुभ संध्या") : h < 12 ? "Good morning" : h < 17 ? "Hello" : "Good evening";
  return (
    <div className="topbar">
      <div className="hello">{g}<b>{S.name}</b></div>
      <div className="topright">
        <button className="langdot" onClick={openLangSheet} aria-expanded={false} aria-label={L("भाषा चुनिए", "Choose language", "Bhasha chuniye")}>{S.lang === "hi" ? "अ" : S.lang === "hinglish" ? "Aa" : "EN"}</button>
        <button className="streak" id="streak" data-act="streaksheet" onClick={openStreakSheet} aria-label={L("अपनी लय देखिए", "See your streak")}>
          <span className="fl"><Ic n="flame" s={19} /></span>{streak()}
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink2)" }}>
            {todayCounts()
              ? L("दिन", "days", "din")
              : L("दिन · आज बाकी", "days · today to go", "din · aaj baaki")}
          </span>
        </button>
      </div>
    </div>
  );
}
