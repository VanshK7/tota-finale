export type ExId = "talk" | "oromotor" | "aaah" | "melody" | "read" | "fluency" | "prosody" | "loud" | "breath";

/* One name per exercise, the same on the games list, the Today plan, each exercise screen and the family page. */
const EX_NAMES: Record<ExId, string> = {
  talk: "Talk",
  oromotor: "Mouth warm-up",
  aaah: "Wake Toto",
  melody: "Melody voice",
  read: "Read aloud",
  fluency: "Name things",
  prosody: "Voice movement",
  loud: "Strong voice",
  breath: "Calm breathing",
};
export const exName = (id: ExId): string => EX_NAMES[id];
export const weekdayLetter = (weekday: number): string => "SMTWTFS"[weekday];
