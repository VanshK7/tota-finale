# Confirm guard: ask before composing when the second pass moves

Status: designed and agreed, not built. The card it needs already exists.

## Why

Measured through `/api/listen2` on 2026-12-11, the confident-wrong turns are
single-word substitutions in an otherwise correct sentence:

- English at 5 dB: "My grandson's name is **Dishan**."
- Hindi at 20 dB: "मेरी बेटी **रगिवार** को आई थी" (one wrong weekday word).

Both would be written into memory as fact. Neither is catchable from audio level
in the browser: the 0 dB clip measures a 17 dB margin through the mic chain.

## Signal

`listen2` reports `agree` and `dist` as the distance between the `first` text we
send and its own reading (see KNOWN-DEFECTS.md). So the guard needs two calls:

1. `listen2(rec, "", lang)` for the transcript, taking `.gemini`.
2. `listen2(rec, heard, lang)` for the second opinion.

`agree: true` and `dist: 0` means answer straight away, no confirmation. That is
the common case and it must stay fast.

## When it disagrees

`agree: false` with `dist` above the threshold asks the person to confirm before
any reply is composed, not after. The card carries both readings from `alts` so
one tap settles it, and the choice is recorded in `S.picks`.

## What already exists

- `st.ui.confirm = { text, alts, agree, engines, diff }` renders the card.
- `confirmLater()` in `lib/actions.ts` already builds that object from a second
  `listen2` call, but runs un-awaited *after* the reply is composed.
- Speaking over the card records the disagreement as left open in `S.picks`.

## The change

Await the second call before `turn(heard)` and, when it disagrees, set
`st.ui.confirm` and stop the turn there. The tap resumes the turn with the chosen
text. Everything else (reply, TTS, memory) stays as it is.

Cost: one extra call per turn, about 0.3 to 1.7 s measured.
