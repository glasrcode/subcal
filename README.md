# Subscriptions calendar

A spiral-bound subscription calendar (design inspired by @marten_maxxx). Tap a day to see what's due, the cost, and open the service.

- ~280 known services in `server/catalog.json` (typical US prices) plus any custom subscription.
- **AI connector**: ChatGPT, Claude and Gemini can list, add, update and remove subscriptions. Anything an AI adds is tagged with
  its name and shows up in a "found by AI" review card.
  - MCP (Streamable HTTP): `<public url>/mcp/<api key>` — tools: `list_subscriptions`, `search_catalog`, `add_subscription`,
    `update_subscription`, `remove_subscription`, `upcoming_charges`.
  - REST + OpenAPI (ChatGPT Custom GPT Actions): `<public url>/openapi.json`, `Authorization: Bearer <api key>`.
- Export recurring billing reminders as `.ics`.

## Run

```
./start.sh
```

- UI: http://localhost:8080 (no auth of its own — keep it private or behind an authenticating proxy).
- AI connector: port 8090, protected by the API key shown in the app's "Connect your AI" screen.
  Set `PUBLIC_URL` to where port 8090 is publicly reachable; otherwise `start.sh` opens a temporary Cloudflare quick tunnel.
- Data lives in `data/subcal.db` (override with `SUBCAL_DATA`).
