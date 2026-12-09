# Toto (build A)

Toto is a friendly voice companion for older adults with Parkinson's. It turns daily
speech exercises into small games, keeps a streak, remembers little things about the
person, and gives family and the therapist a simple weekly view. It does wellness
tracking, not diagnosis. Exercise design is inspired by LSVT LOUD and SPEAK OUT!.

This is build A (laptop-first) of three parallel interfaces. The production demo
runs on Vercel with a separate Modal backend.

## Screens

- Today: tap-and-talk chat with Toto, today's plan, streak.
- Games: Wake Toto (hold one long aaah to wake the sleeping bird, 10s goal),
  Read Aloud, Name Things (fluency), Strong Voice (loudness), Melody Voice
  (pitch glides), Calm Breathing (paced 4-2-6 breathing).
- Memories: the things Toto has heard, grouped and with their source
  (heard in chat, from family, from doctor).
- Family: week view, printable therapist report, memory suggestions.
  The WhatsApp share is a preview only; it never sends anything.

## Run locally

    npm install
    npm run dev

`next.config.mjs` rewrites `/api/*` to the live Modal backend for local dev.

## Backend

The backend (Modal, Python) is not in this repo. A redacted copy ships in the
handoff archive as `backend/app.py`: the gate token and all vendor keys are read
from environment / Modal secrets, never hardcoded. It provides:

- `/api/listen` - speech to text (two engines, agreement check)
- `/api/chat` - Toto's replies (OpenCode Go chain, Sarvam fallback)
- `/api/speak` - text to speech (Sarvam bulbul:v3, voice kavya)

All API calls need the header `x-tota: <gate token>`. The web app reads it from
the `#k=` fragment in the URL and stores it in localStorage.

## House rules baked into the product

- Honest claims only: no diagnosis, sample data is labelled.
- Toto never promises to notify family or doctors; it suggests the person call
  them, and only escalates for pain, falls, injury or clearly feeling unwell.
- No emoji in the interface or in Toto's replies.
- The bird never frowns; streaks forgive rest days.
