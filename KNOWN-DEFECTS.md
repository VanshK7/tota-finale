# Known defects

## Batch `/api/listen` fails and reports Sarvam's error instead of Gemini's

Observed on 2026-12-11, on the live deployment, measured from the public URL.

`POST /api/listen` returns `text: ""`, both engine slots empty, `no_speech: true`,
`agree: false` and `sarvam_error` set, for audio that other endpoints transcribe
correctly. The client therefore treats a real sentence as silence and plays the
could-not-hear line.

Measured facts:
- Failing calls return in ~1.0 to 1.2 s; the calls that do succeed take ~2.5 s
  and come back with `single_engine: "gemini"` filled.
- `dur` is decoded correctly in the failures (3.00, 6.70), so the audio and the
  container are fine.
- The failure rate climbs with use and does not recover with idle time: 3 of 6,
  then 8 of 10, then 18 of 18, then 3 of 3 after a 70 s pause.
- It is not a Gemini quota problem. Seconds after a failed `/api/listen`,
  `POST /api/listen2` with the same clip returned the exact sentence with
  `engine: "whisper"`, `agree: true`, `dist: 0.0`, word counts 7 and 7, in 306 ms.
  Gemini transcribed it exactly and the second engine (Whisper, not Sarvam)
  agreed.
- `/api/chat` answers normally in the same minute, so the backend and the gate
  key are up.

Reading: the failure is specific to the `/api/listen` handler, and `gemini` being
empty there means Gemini was never called on that path or its result was
discarded before it reached the response. The response carries only Sarvam's
error, so the Gemini-side code cannot be read from outside the handler; that
needs the Modal logs.

Consequence for the demo: the working two-engine path today is `/api/listen2`
(Gemini plus Whisper, with `agree` and `dist` already reported), not the Sarvam
path. Streaming STT is the default for a turn; `/api/listen` is a fallback only,
and any client that depends on it should assume a dead turn whenever
`sarvam_error` appears.

## Local dev runs cannot reach the backend without `TOTA_GATE_TOKEN`

`app/api/[[...path]]/route.ts` proxies with `x-tota: $TOTA_GATE_TOKEN` and
answers 503 when the variable is missing. A local dev server without it fails
every call, and the app renders that as a backend problem, which is how an hour
was lost on 2026-12-11 chasing a phantom outage. The proxy now logs a loud line
when the variable is missing. The value is an encrypted Vercel env var and
cannot be read back out, so local runs need it supplied by hand or should be
verified on a preview deployment, which inherits the project env.

## Transcription ladder

A turn tries these in order and stops at the first real transcript:

1. `/api/listen2` (Gemini plus a second engine), used as the primary path.
2. `/api/listen`, the old single-engine handler, kept only as a fallback.
3. Streaming STT, which sits above all of this behind `toto.stt = "1"`.
4. The could-not-hear line. Nothing is sent to the model.

## What `listen2`'s `agree` and `dist` actually measure

Measured on 2026-12-11 with three calls on the same clean clip:

| `first` sent | result |
| --- | --- |
| the exact sentence | `agree: true`, `dist: 0.0`, words 7 vs 7 |
| four nonsense words | `agree: false`, `dist: 0.707`, 4 words dropped, 7 added |
| omitted | `agree: false`, `dist: 1.0` |

So `dist` is the distance between the text we send as `first` and the endpoint's
own reading, not a comparison of two independent engines. That matters for any
confirm guard built on it: the signal is only meaningful when the app sends the
transcript it actually used. Sending an empty `first` and taking `.gemini` as the
transcript is fine for transcription, but its `agree`/`dist` say nothing and must
not be used to decide whether to confirm.

The endpoint also reports `engine: "whisper"`, so a second engine is involved
somewhere in the handler; which of the two readings is compared could not be
established from outside, and needs the source.
