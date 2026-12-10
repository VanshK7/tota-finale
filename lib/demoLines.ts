import { OFFER, FOLLOWS, PLANTED, FIXED, callbackText, memoryFollow, openersFor, partOfDay, type Lang } from "./talkflow";
import { INTRO, GAME_TEXT, type GameId } from "./gameVoice";

/* Every line a straight run through the demo can say: the talk flow from the
   opener to the offer, and the exercises. The audio generator and the warm-up
   both read this, so neither can drift from what the demo actually says. */
export function demoLines(lang: Lang): string[] {
  const out: string[] = [];
  for (const t of openersFor(lang, partOfDay())) out.push(t);
  out.push(OFFER[lang]);
  for (const t of FOLLOWS[lang]) out.push(t);
  for (let m = 0; m < PLANTED[lang].length; m++) {
    for (let v = 0; v < 2; v++) out.push(callbackText(lang, m, v));
    for (let k = 0; k < 3; k++) out.push(memoryFollow(lang, m, k));
  }
  for (const t of FIXED[lang]) out.push(t);
  out.push(INTRO[lang]);
  for (const id of Object.keys(GAME_TEXT) as GameId[]) out.push(GAME_TEXT[id][lang]);
  return Array.from(new Set(out));
}
