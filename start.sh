#!/usr/bin/env bash
# Starts the app (UI :8080, AI connector :8090) and, unless PUBLIC_URL is set, a temporary
# Cloudflare quick tunnel so ChatGPT / Claude / Gemini can reach the AI connector.
set -euo pipefail
cd "$(dirname "$0")"
[ -d .venv ] || { python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt; }
mkdir -p data
if [ -z "${PUBLIC_URL:-}" ] && command -v cloudflared >/dev/null; then
  rm -f data/public_url
  cloudflared tunnel --no-autoupdate --url "http://localhost:${AI_PORT:-8090}" > data/tunnel.log 2>&1 &
  for _ in $(seq 30); do
    url=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' data/tunnel.log | head -1 || true)
    [ -n "$url" ] && { echo "$url" > data/public_url; echo "AI connector public URL: $url"; break; }
    sleep 1
  done
fi
cd server && exec ../.venv/bin/python app.py
