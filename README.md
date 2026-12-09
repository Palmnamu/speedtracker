# SPEEDTRACKER v1.1

A Spidey-Tracker-inspired public IRL stream & verified sighting radar for IShowSpeed, built with **zero external npm dependencies** on Node 24 (`node:http` + built-in `node:sqlite`) and **Cloudflare Workers + D1 SQLite**.

- **Live Deployment:** `https://whereisspeed.pages.dev`
- **Next Sprint Plan:** See [`SPRINT_6_PLAN.md`](./SPRINT_6_PLAN.md) (Bilingual `中文 / EN` + Dual-Language Map + China-Friendly Assets)

## Features
- **Live Multi-Source Telemetry:** Auto-scans IShowSpeed Official YouTube (`/live` + RSS), Live Speedy, Speedy Boykins, and Google News RSS with zero API keys.
- **Confidence-Tiered Dark Radar Map:** Distinct visual styles for High (`85–100%`), Medium (`55–84%`), and Low (`<55%`) credibility pins, hover confidence meters, live filter slider, and legend toggles.
- **Route Replay Scrubber:** Smoothly steps chronologically through Speed's confirmed stops (`1x` / `2x`).
- **Draggable & Free-Resizable Live/Clips Player:** Pre-checks YouTube embeddability via `/api/embed-check` so restricted VODs fall back cleanly without broken error boxes.
- **Real-Time SSE Live Push (`GET /api/events`):** Instant multi-client updates for new sightings, confirmations, and live-status transitions.
- **Asia Tour Watchlist + Discord/Slack Webhooks:** Per-country arrival alerts, browser desktop notifications, and SSRF-protected webhooks.
- **Built-In Safety & Anti-Spam Guardrails:** Blocks private locations (hotels, home addresses, plates, flights), district-blurs community pins (~1.5 km), deduplicates confirmations in SQLite, and enforces sliding-window rate limits.

## Run Locally
```bash
npm start
# Open http://127.0.0.1:3456
```

## Run Full Automated Integration + Headless Browser E2E Suite
```bash
npm test
```

## Deploy

### Cloudflare Workers + D1 ($0/month, always-on, permanent SQLite — Recommended!)
1. Log in to Cloudflare:
   ```bash
   npx wrangler login
   ```
2. Create the D1 SQLite database and copy the returned `database_id` into `wrangler.jsonc`:
   ```bash
   npx wrangler d1 create speedtracker-db
   ```
3. Initialize schema & seed all 27 sightings into D1:
   ```bash
   npx wrangler d1 execute speedtracker-db --remote --file=schema.sql
   npx wrangler d1 execute speedtracker-db --remote --file=seed.sql
   ```
4. Deploy live:
   ```bash
   npx wrangler deploy
   ```
5. *(Optional)* Set an admin moderation key:
   ```bash
   npx wrangler secret put ADMIN_TOKEN
   ```
6. Attach your custom domain (`speedtracker.live`) in Cloudflare Dashboard → **Workers & Pages → speedtracker → Settings → Domains & Routes**.

### Fly.io (with persistent SQLite volume)
```bash
fly launch --no-deploy
fly volumes create speedtracker_data --size 1 --region sin
fly deploy
```

### Render
Push `speedtracker/` to a repo and connect it via **New → Blueprint** using `render.yaml`.

### Docker
```bash
docker build -t speedtracker .
docker run -p 3456:3456 -v speedtracker_data:/var/lib/speedtracker speedtracker
```
