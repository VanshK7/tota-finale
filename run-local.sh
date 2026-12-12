#!/usr/bin/env bash
# Start Toto on this laptop. One command:  TOTA_GATE_TOKEN=... ./run-local.sh
set -euo pipefail
cd "$(dirname "$0")"

if [ -z "${TOTA_GATE_TOKEN:-}" ]; then
  echo "TOTA_GATE_TOKEN is not set. That key is what lets the app reach the voice backend."
  echo "Get it from the Vercel project (tota-finale, Settings, Environment Variables) or from Instinct, then run:"
  echo "  TOTA_GATE_TOKEN=your-key ./run-local.sh"
  exit 1
fi

NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "This needs Node 18.17 or newer (20 is best). You have: $(node -v 2>/dev/null || echo 'none')"
  exit 1
fi

PORT="${PORT:-3000}"
echo "Node $(node -v). Installing packages, then building. First run takes a few minutes."
npm ci --no-audit --no-fund
npm run build
echo
echo "Toto is starting on http://localhost:${PORT}"
echo "Keep this window open while you use it. Ctrl-C stops it."
TOTA_GATE_TOKEN="$TOTA_GATE_TOKEN" npm run start -- -p "$PORT"
