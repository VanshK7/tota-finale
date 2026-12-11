# Known defects

## Batch `/api/listen` throws away a good transcript when the second engine fails

Observed on 2026-12-11, on the live deployment, measured from the public URL.

The batch listen handler calls Sarvam and Gemini for the same clip. When the
Sarvam call raises, the response comes back with `sarvam_error` set, **both**
engine slots empty, `no_speech: true` and `agree: false`, even though Gemini
had a usable transcript. The client therefore treats a real sentence as silence
and plays the could-not-hear line.

Evidence:
- Failing calls return in ~1.0 to 1.2 s; good calls take ~2.5 s and come back
  with `single_engine: "gemini"` filled. A discarded Gemini result is exactly
  what that shape looks like.
- `dur` is decoded correctly in the failures (3.00, 6.70), so the audio and the
  container are fine.
- The failure rate climbs with use: 3 of 6, then 8 of 10, then 18 of 18, then
  3 of 3 after a 70 s pause. It does not recover with idle time.
- `/api/chat` on the same backend answers normally in the same minute, so the
  backend and the gate key are up; only the listen handler fails.
- The realtime path (`/api/wstoken` + `/ws/stt`) is healthy in the same minute,
  with a clean Hindi final.

Status: the Modal source for the listen handler is not in any repository we can
read, so the early-return is a hypothesis, not a confirmed line of code. Until
it is fixed, streaming STT is the default path and this batch route is a
fallback only. Any client that depends on the batch path for a live demo should
assume a dead turn whenever `sarvam_error` appears.

## Local dev runs cannot reach the backend without `TOTA_GATE_TOKEN`

`app/api/[[...path]]/route.ts` proxies with `x-tota: $TOTA_GATE_TOKEN` and
answers 503 when the variable is missing. A local dev server without it fails
every call, and the app renders that as a backend problem, which is how an hour
was lost on 2026-12-11 chasing a phantom outage. The proxy now logs a loud line
when the variable is missing. The value is an encrypted Vercel env var and
cannot be read back out, so local runs need it supplied by hand or should be
verified on a preview deployment, which inherits the project env.
