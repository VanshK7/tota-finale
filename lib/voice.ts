/* The voice the demo ships with. One place, so the audio generator, the live
   fallback and the pool can never disagree about who is speaking. */
export const VOICE = {
  model: "bulbul:v4-flash",
  speaker: "ishita_enhi_companion",
  pace: 0.9,
};
/* Every line is held to this speaking rate, in words per minute. */
export const WPM_BAND: [number, number] = [175, 205];
export const WPM_TARGET = 190;
