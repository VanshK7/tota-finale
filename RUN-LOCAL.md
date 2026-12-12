# Run Toto on this laptop

A backup path for the demo, not the main one. The live site is tota-finale.vercel.app.

## What you need
- Node 18.17 or newer (20 or 22 is best). Nothing else.
- Internet: the voice backend is remote, so the laptop must be online.
- The demo gate key, `TOTA_GATE_TOKEN`. It is not in this folder on purpose, because it is a secret.

## One command
    TOTA_GATE_TOKEN=your-key ./run-local.sh

Then open http://localhost:3000 and allow the microphone when the browser asks.

First run: it installs packages and builds, a few minutes. Later runs on the same machine still rebuild, about half a minute.

Stop it with Ctrl-C in the same window.
