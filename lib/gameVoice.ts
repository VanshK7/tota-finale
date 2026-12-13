import type { Lang } from "./talkflow";

/* The exercise lines Toto says out loud. One source for the screen and for the
   voice, so the spoken prompt can never drift from the written one. */
export type GameId = "aaah" | "read" | "fluency" | "loud" | "melody" | "breath" | "oromotor" | "prosody";

export const INTRO: Record<Lang, string> = {
  hi: "अच्छा, गेम खेलते हैं?",
  hinglish: "Achha, game khelte hain?",
  en: "Good, let's play a game.",
};

export const GAME_TEXT: Record<GameId, Record<Lang, string>> = {
  aaah: { hi: "एक लंबी, ज़ोरदार \"आआआ\" से तोतो जाग जाते हैं।", en: "One long, loud \"aaah\" wakes Toto.", hinglish: "Ek lambi, zordaar \"aaah\" se Toto jaag jaate hain." },
  read: { hi: "यह वाक्य ज़ोर से, धीरे-धीरे पढ़िए।", en: "Read this sentence out loud, nice and slow.", hinglish: "Yeh vakya zor se, dheere-dheere padhiye." },
  fluency: { hi: "बीस सेकंड में जितने नाम याद आएँ, बोलिए।", en: "Say as many as come to mind in 20 seconds.", hinglish: "Bees second mein jitne naam yaad aayein, boliye." },
  loud: { hi: "ज़ोर से, थोड़ा और स्पष्ट बोलिए।", en: "Speak up, loud and clear.", hinglish: "Zor se, thoda aur achhe se boliye." },
  melody: { hi: "‘ऊ’ कहिए और आवाज़ को नीचे से ऊपर ले जाइए।", en: 'Say "ooo" and glide low to high.', hinglish: "Ooo kahiye aur awaaz ko neeche se upar le jaiye." },
  oromotor: { hi: "जीभ, जबड़े और होंठों की छोटी कसरत।", en: "Gentle tongue, jaw and lip moves.", hinglish: "Jeebh, jabde aur honth ki chhoti kasrat." },
  prosody: { hi: "एक वाक्य बोलिए, आवाज़ को ऊपर-नीचे चलने दीजिए।", en: "Say one sentence and let your voice rise and fall.", hinglish: "Ek vakya boliye, awaaz ko upar-neeche chalne dijiye." },
  breath: { hi: "गोले के साथ साँस छोड़िए।", en: "Follow the circle and breathe out.", hinglish: "Gole ke saath saans chhodiye." },
};

export function gamePrompt(id: string, lang: Lang): string {
  const t = (GAME_TEXT as Record<string, Record<Lang, string>>)[id];
  return t ? t[lang] : "";
}
