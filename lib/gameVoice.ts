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
  loud: { hi: "ज़ोर से, साफ़ बोलिए।", en: "Speak up, loud and clear.", hinglish: "Zor se, saaf boliye." },
  melody: { hi: "‘ऊ’ कहिए और आवाज़ को नीचे से ऊपर ले जाइए।", en: 'Say "ooo" and glide low to high.', hinglish: "Ooo kahiye aur awaaz ko neeche se upar le jaiye." },
  breath: { hi: "गोले के साथ साँस छोड़िए।", en: "Follow the circle and breathe out.", hinglish: "Gole ke saath saans chhodiye." },
  prosody: { hi: "एक वाक्य बोलिए। तोतो सुनती है कि आवाज़ ऊपर-नीचे होती है या एक जैसी रहती है।", en: "Say one sentence. Toto listens for whether your voice rises and falls or stays level.", hinglish: "Ek vakya boliye. Toto sunti hai ki awaaz upar-neeche hoti hai ya ek jaisi rehti hai." },
  oromotor: { hi: "जीभ, जबड़े और होंठों की कसरत। हर कसरत धीरे-धीरे, दस बार।", en: "Tongue, jaw and lip exercises. Each one slow, ten times.", hinglish: "Jeebh, jabde aur honthon ki kasrat. Har kasrat dheere, das baar." },
};

export function gamePrompt(id: string, lang: Lang): string {
  const t = (GAME_TEXT as Record<string, Record<Lang, string>>)[id];
  return t ? t[lang] : "";
}
