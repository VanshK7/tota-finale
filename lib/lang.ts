/* The three languages Toto speaks, and copy that takes the language as an argument
   instead of reading the patient's store. */

export type Lang = "hi" | "hinglish" | "en";

export const t = (lang: Lang, hi: string, en: string, hing: string): string => (lang === "hi" ? hi : lang === "hinglish" ? hing : en);

const DEVA_DAYS = ["र", "सो", "मं", "बु", "गु", "शु", "श"];
export const weekdayLetter = (lang: Lang, weekday: number): string => (lang === "hi" ? DEVA_DAYS[weekday] : "SMTWTFS"[weekday]);

export type ExId = "talk" | "oromotor" | "aaah" | "melody" | "read" | "fluency" | "prosody" | "loud" | "breath";

/* One name per exercise, the same on the games list, the Today plan, each exercise screen and the family page. */
const EX_NAMES: Record<ExId, [string, string, string]> = {
  talk: ["बातचीत", "Talk", "Baat-cheet"],
  oromotor: ["मुँह की कसरत", "Mouth warm-up", "Muh ki kasrat"],
  aaah: ["तोतो को जगाइए", "Wake Toto", "Toto ko jagaiye"],
  melody: ["सुर वाली आवाज़", "Melody voice", "Sur wali awaaz"],
  read: ["पढ़कर सुनाइए", "Read aloud", "Padhkar sunaiye"],
  fluency: ["चीज़ों के नाम", "Name things", "Cheezon ke naam"],
  prosody: ["आवाज़ की चाल", "Voice movement", "Awaaz ki chaal"],
  loud: ["ज़ोर की आवाज़", "Strong voice", "Zor ki awaaz"],
  breath: ["शांत साँस", "Calm breathing", "Shaant saans"],
};
export const exNameIn = (lang: Lang, id: ExId): string => t(lang, ...EX_NAMES[id]);
export const isExId = (k: string): k is ExId => Object.hasOwn(EX_NAMES, k);
