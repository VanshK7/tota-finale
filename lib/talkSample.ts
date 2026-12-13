import { OPENERS, type Lang } from "./talkflow";

export type SampleTurn = { question: string; sarvam: string; second: string };

export const SAMPLE_TURN: Record<Lang, SampleTurn> = {
  en: { question: OPENERS.en.afternoon[2], sarvam: "My daughter called today.", second: "My doctor called today." },
  hinglish: { question: OPENERS.hinglish.afternoon[2], sarvam: "Beta ne phone kiya tha.", second: "Beti ne phone kiya tha." },
  hi: { question: OPENERS.hi.afternoon[2], sarvam: "बेटे ने फ़ोन किया था।", second: "बेटी ने फ़ोन किया था।" },
};
