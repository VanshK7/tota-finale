# Toto build A - what changed since the Dec 8 v7 package

Build A is new since that package, so this covers the whole build as it stands
on Dec 9 (git main at 806b206).

## The app

- Renamed to Toto (bird included). English-first interface with a language
  toggle; Toto himself speaks Hindi or Hinglish and addresses the person
  respectfully ("Ramesh ji").
- Laptop-first layout; the phone layout still works.

## What's in it

- Tap-and-talk chat with Toto on the Today screen, plus a type-instead option.
- Six games: Wake Toto (hold one long aaah to wake the sleeping bird and make
  him fly; 10 seconds is the daily goal), Read Aloud, Name Things, Strong
  Voice, Melody Voice, Calm Breathing. Strong Voice and Melody Voice say
  plainly that they are inspired by LSVT LOUD and SPEAK OUT!.
- The bird mirrors your voice live: his beak and posture follow how loud you
  are while you speak.
- Memory book: things Toto heard, grouped by topic, each marked with where it
  came from (chat, family, doctor). New memories can be added from the Family
  screen.
- Family view with a printable weekly therapist report (trends, honest
  footer, sample data labelled). The WhatsApp share to family is a preview
  only; it never sends.
- Streak with rest-day forgiveness, and a celebration when the day's plan is
  done.

## Backend

- Chat: OpenCode Go endpoint with glm-5.3-flash, falling back to
  deepseek-v4.1-flash, then Sarvam 105b.
- Speech out: Sarvam bulbul:v3, voice kavya. Speech in: saarika:v2.5, with a
  two-engine agreement check; when the engines disagree, the person picks what
  they said from a card instead of Toto guessing.
- Toto never promises to notify family or doctors; he suggests calling them,
  and only escalates for pain, falls, injury or clearly feeling unwell.
  Everyday tiredness gets warmth, not alarms. No emoji in his replies.

## Fixes along the way

- Hydration mismatch on repeat visits (React #418/#423) fixed with a
  mounted-gate splash.
- Restart demo now actually resets: it clears saved state and reloads.
- Short aaah tries under one second reset the bird and timer instead of
  leaving a half-finished state.

## Not included in this handoff

- The demo access key (the #k= fragment). The live page loads without it but
  voice and chat need it; it should reach Megha's side only through Vansh.
- Vendor API keys. The backend reads them from environment secrets.
