# Sprint 6 Plan — Bilingual `中文 / EN` + China-Friendly Optimization

**Target Version:** `v1.2.0`  
**Live URL:** `https://whereisspeed.pages.dev` (Cloudflare Pages + D1 SQLite)

## Goals
Make SpeedTracker fast, native, and reliable for both **Chinese (mainland & global)** and **English** audiences—matching the map language to the UI language and removing all third-party CDN bottlenecks that hang in mainland China.

---

## Deliverables

### 1. Zero Blocked Third-Party Assets (China Speed & Reliability)
- **Remove Google Fonts (`fonts.googleapis.com`):** Replace with clean local/system font stacks (`'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui` for HUD text and `'SF Mono', 'JetBrains Mono', ui-monospace, monospace` for telemetry readouts) so page loads never stall 10–30s on blocked Google domains.
- **Self-host Leaflet (`public/vendor/`):** Vendor `leaflet.min.js` and `leaflet.css` directly into `public/vendor/` so our Cloudflare edge (and local server) serves 100% of app assets with zero `unpkg.com` dependency.

### 2. Full Bilingual `中文 / EN` UI Toggle
- Add a crisp **`中 / EN`** toggle pill in the top bar.
- Auto-detect visitor browser language on first visit (`navigator.language.startsWith('zh')` → `zh`, else `en`), persisted in `localStorage`.
- Translate all UI surfaces via a clean `i18n.js` dictionary:
  - Brand (`甲亢哥实时雷达` / `SPEEDTRACKER`), status badges, countdown banners, and top-bar buttons
  - Tabs (`目击动态`, `亚洲巡演`, `实时信号` / `SIGHTINGS`, `ASIA TOUR`, `TELEMETRY`)
  - Confidence filter controls, tier labels, hover tooltips, and day headers
  - All 13 Asia Tour country names & cities
  - Route Replay scrubber, Report Sighting modal, Safety Guardrail notices, and toasts
  - Bilingual titles/notes (`zh` + `en`) for seeded tour waypoints & landmarks.

### 3. Dual-Language Map Tiles (Matches Selected UI Language)
- **`中文` mode:** Native local Chinese street map tiles (`tile.openstreetmap.org` dark-styled — 西湖, 杭州, 外滩, 南京东路).
- **`EN` mode:** English street map tiles (`Esri World Street Map` dark-styled — Hangzhou, West Lake, Shanghai, Tokyo).
- Dynamically swaps map basemap + pin aliases (`#5 湖滨码头` vs `#5 Hubin Pier`) instantly when toggling `中 / EN`.
- *(Future enhancement)* Optional Amap (高德) adapter with WGS-84 → GCJ-02 coordinate conversion if deploying on a custom domain targeting high no-VPN mainland China traffic.

### 4. China Video Platform Support
- Accept and cleanly badge **Bilibili (`bilibili.com`)**, **Douyin (`douyin.com`)**, and **Xiaohongshu (`xiaohongshu.com`)** proof links alongside YouTube in `POST /api/sightings` and sighting cards.
- Graceful fallback in the player drawer when YouTube is unreachable for non-VPN mainland visitors.

### 5. Verification & Redeploy
- Add headless browser E2E assertions in `test.mjs` verifying `中文 / EN` switching, zero requests to `fonts.googleapis.com` or `unpkg.com`, and bilingual pin labels.
- Redeploy both Cloudflare Worker (`npm run cf:deploy`) and Cloudflare Pages (`npm run cf:pages:deploy` → `https://whereisspeed.pages.dev`).
