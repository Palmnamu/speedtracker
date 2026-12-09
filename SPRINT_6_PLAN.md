# Sprint 6 Plan — Bilingual `中文 / EN`, Dual-Language Map & Bilibili Support

**Target Version:** `v1.2.0`  
**Live URL:** `https://whereisspeed.pages.dev` (Cloudflare Pages + D1 SQLite)

## Field-Test Findings (Mainland China Android, No VPN)
- ✅ `https://whereisspeed.pages.dev` app shell, API & D1 SQLite load directly without VPN.
- ❌ Map failed to render without VPN (`unpkg.com` Leaflet CDN and/or `tile.openstreetmap.org` blocked on mainland networks).
- ⚠️ **Remaining real gaps:**
  1. Map tiles & Leaflet must load 100% same-origin from `whereisspeed.pages.dev` so mainland Android renders the map cleanly without VPN.
  2. Site UI & sightings are English-only while OSM map labels are Chinese.
  3. YouTube embeds do not play without VPN; Speed's official Chinese account is **Bilibili (`ishowspeedsui`)** (no official Douyin or Xiaohongshu), while YouTube remains his primary real-time livestream platform.

---

## Deliverables

### 1. Same-Origin Map Tile Proxy + Self-Hosted Leaflet (Fixes No-VPN Map Rendering)
- Self-host Leaflet `1.9.4` CSS & JS inside `public/vendor/` (zero `unpkg.com` CDN dependency).
- Remove blocked `fonts.googleapis.com` and use crisp native system font stacks (`PingFang SC`, `Hiragino Sans GB`, `Microsoft YaHei`, `SF Mono`, `ui-monospace`).
- Add edge-cached same-origin tile endpoint `GET /api/tiles/{lang}/{z}/{x}/{y}` (24h Cloudflare `caches.default` + browser cache) serving:
  - **`zh` (`中文`):** Native Chinese-labeled OSM tiles (with automatic Esri fallback).
  - **`en` (`EN`):** English-labeled Esri World Street Map tiles.

### 2. Full Bilingual `中文 / EN` UI (`中 / EN` Toggle)
- Auto-detect browser language (`zh*` → `中文`, else `EN`), persisted in `localStorage`.
- Translate all UI chrome, tabs, filters, confidence badges, 13 Asia Tour countries, Replay controls, Report Sighting modal, safety notices, tooltips, and all 27 seeded tour stops + short pin aliases.

### 3. Dual-Language Map Tiles (Synced to Selected Language)
- **`中文` mode:** Native local Chinese map tiles (`tile.openstreetmap.org`, dark HUD styled).
- **`EN` mode:** English street map tiles (`Esri World Street Map`, dark HUD styled).

### 4. YouTube-Primary + Bilibili Native Source & Playback
- Keep **YouTube** as the primary real-time livestream & telemetry source.
- List **Bilibili (`ishowspeedsui`)** as an official secondary Chinese source in Telemetry.
- Support native Bilibili `BV...` playback inside the draggable player (`player.bilibili.com`) alongside YouTube so mainland visitors without VPN can play China Tour clips seamlessly.

### 5. Automated E2E Proof, Deploy & Git Push
- Verify bilingual switching, zero blocked external font/CDN tags, and Bilibili embed support in `test.mjs` (headless browser E2E).
- Redeploy Cloudflare Worker + Cloudflare Pages (`https://whereisspeed.pages.dev`) and push to GitHub.
