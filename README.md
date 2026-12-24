# Subscriptions calendar

A spiral-bound calendar of everything you pay for. Tap a day to see what's due, what it costs, and open the service. ChatGPT, Claude and Gemini can connect to it and add subscriptions they find.

Runs free on Cloudflare (Workers + D1). No computer needed.

## Set up on iPhone (about 3 minutes)

1. In Safari, tap this button and sign in to Cloudflare (or create a free account):

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/glasrcode/subcal)

2. Connect your GitHub account when asked, keep the defaults, and tap **Create and deploy**.
3. When it finishes, open the link it shows (it looks like `https://subcal.<your-name>.workers.dev`).
4. Create a passcode. You'll use it to open the calendar on any device.
5. Tap the Share button → **Add to Home Screen**. It now opens like an app.

## Connect your AI

Tap the plug icon at the top left. It shows your private connector URL and step-by-step instructions for Claude, ChatGPT, Gemini (CLI) and anything that can call a REST API. Anything an AI adds is labeled with its name so you can keep or remove it.

- MCP: `https://<your-app>/mcp/<key>`
- REST: `https://<your-app>/v1/...` with `Authorization: Bearer <key>` — schema at `/openapi.json` (works with ChatGPT Custom GPT Actions)

Resetting the key in that screen disconnects every AI.

## Notes

- Your data lives in your own Cloudflare D1 database. Updating the code does not erase it.
- The catalog has 278 services with typical US prices; anything else can be added as a custom subscription.
- Forgot your passcode? In the Cloudflare dashboard open D1 → `subcal` → Console and run `DELETE FROM meta WHERE key = 'pass_hash';`, then open the app to set a new one.

## Develop

```sh
npm install
npm run dev      # http://localhost:8787
npm run deploy
```

Code: `public/` (frontend), `src/worker.js` (API, MCP server, auth), `src/catalog.json` (built by `tools/build_catalog.py`).
