import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_PORT = 3499;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

let serverProc;
let tmpDir;
let tmpDbPath;

async function waitForServer(url, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Test server did not start in time');
}

test.before(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'speedtracker-test-'));
  tmpDbPath = path.join(tmpDir, 'speedtracker-test.db');

  serverProc = spawn(process.execPath, ['server.mjs'], {
    cwd: __dirname,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      DB_PATH: tmpDbPath,
      TRUST_PROXY: '1',
      ADMIN_TOKEN: 'test-secret-admin-key',
      NODE_USE_ENV_PROXY: '1'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  await waitForServer(BASE_URL);
});

test.after(async () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill('SIGTERM');
  }
  if (tmpDir) {
    await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }).catch(() => {});
  }
});

test('1. Instant SWR reload (<150ms) + live multi-source telemetry & seeded sightings', async () => {
  // Normal reload must NEVER block on YouTube/News fetches
  const t0 = performance.now();
  const fastRes = await fetch(`${BASE_URL}/api/status`);
  const fastMs = performance.now() - t0;
  assert.equal(fastRes.status, 200);
  assert.ok(fastMs < 150, `Expected SWR /api/status < 150ms, took ${Math.round(fastMs)}ms`);

  // Explicit refresh pulls all 4 live feeds cleanly
  const res = await fetch(`${BASE_URL}/api/status?refresh=1`);
  assert.equal(res.status, 200);
  const data = await res.json();

  assert.ok(data.currentFix, 'currentFix should be present');
  assert.ok(['Hangzhou', 'Shenzhen'].includes(data.currentFix.city), `Unexpected currentFix city: ${data.currentFix.city}`);
  assert.ok(data.sightings.length >= 27, `expected >= 27 sightings, got ${data.sightings.length}`);
  assert.equal(data.tourProgress.totalCount, 13);
  assert.ok(data.telemetry.feedHealth.length >= 4, 'expected 4 live feed health checks');
  assert.ok(data.telemetry.signals.length > 0, 'expected live multi-source signals');
  assert.ok(Array.isArray(data.telemetry.playableClips) && data.telemetry.playableClips.length > 0, 'expected dynamic playableClips');
});

test('2. Embed pre-checker accurately separates playable vs restricted YouTube VODs', async () => {
  const [shanghai, hangzhou, wedding] = await Promise.all([
    fetch(`${BASE_URL}/api/embed-check?v=FWJVFJXMqPU`).then((r) => r.json()),
    fetch(`${BASE_URL}/api/embed-check?v=DsT5ukdmwcs`).then((r) => r.json()),
    fetch(`${BASE_URL}/api/embed-check?v=Aexw5bQ-ELg`).then((r) => r.json())
  ]);

  assert.equal(shanghai.playable, true, 'Shanghai VOD should be embed-playable');
  assert.equal(hangzhou.playable, false, 'Hangzhou full VOD should be flagged embed-restricted');
  assert.equal(wedding.playable, true, 'Hangzhou wedding clip should be embed-playable');
});

test('3. Safety guardrails block private/doxxing submissions (hotels, plates, addresses)', async () => {
  const blockedInputs = [
    { city: 'Hangzhou', landmark: 'Hotel Room 402' },
    { city: 'Shanghai', landmark: 'Near Bund', notes: 'License plate ABC1234' },
    { city: 'Tokyo', landmark: 'His home address in Shibuya' }
  ];

  for (const payload of blockedInputs) {
    const res = await fetch(`${BASE_URL}/api/sightings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(payload)}`);
    const json = await res.json();
    assert.match(json.error, /Safety Guardrail/i);
  }
});

test('4. Real-time SSE push delivers sighting_created & sighting_confirmed live to another client', async () => {
  const ctrl = new AbortController();
  const receivedEvents = [];

  const sseRes = await fetch(`${BASE_URL}/api/events`, { signal: ctrl.signal });
  assert.equal(sseRes.status, 200);
  assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);

  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  async function nextEvent(timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const sep = buffer.indexOf('\n\n');
      if (sep !== -1) {
        const chunk = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const ev = chunk.match(/^event:\s*(.+)$/m)?.[1];
        const rawData = chunk.match(/^data:\s*(.+)$/m)?.[1];
        if (ev && rawData) {
          const parsed = { event: ev, data: JSON.parse(rawData) };
          receivedEvents.push(parsed);
          return parsed;
        }
        continue;
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
    }
    throw new Error('Timed out waiting for SSE event');
  }

  // Step A: Expect initial connected handshake
  const conn = await nextEvent();
  assert.equal(conn.event, 'connected');

  // Step B: Another client posts a text-only public sighting in Tokyo (no proof link -> base 35%, capped at 54%)
  const exactLat = 35.6595;
  const exactLng = 139.7004;
  const createRes = await fetch(`${BASE_URL}/api/sightings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.1' },
    body: JSON.stringify({
      city: 'Tokyo',
      landmark: 'Shibuya Scramble Crossing',
      lat: exactLat,
      lng: exactLng,
      reporter: 'E2E-Spotter'
    })
  });
  assert.equal(createRes.status, 201);
  const { sighting } = await createRes.json();
  assert.equal(sighting.confidence, 35);
  assert.equal(sighting.status, 'unverified');
  assert.ok(
    sighting.lat !== exactLat || sighting.lng !== exactLng,
    'Community pin coordinates must be safety-blurred'
  );

  // Step C: Verify SSE subscriber received sighting_created immediately
  const createdEv = await nextEvent();
  assert.equal(createdEv.event, 'sighting_created');
  assert.equal(createdEv.data.sighting.id, sighting.id);

  // Step D: 6 distinct IPs upvote -> logarithmic growth, hard-capped at <= 54% (cannot fake High/Confirmed without proof!)
  let latest = sighting;
  for (let i = 1; i <= 6; i++) {
    const cRes = await fetch(`${BASE_URL}/api/sightings/${encodeURIComponent(sighting.id)}/vote`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${10 + i}` },
      body: JSON.stringify({ direction: 'up' })
    });
    assert.equal(cRes.status, 200);
    latest = (await cRes.json()).sighting;
    const confEv = await nextEvent();
    assert.equal(confEv.event, 'sighting_confirmed');
  }
  assert.ok(latest.confidence > 35 && latest.confidence <= 54, `No-proof tip must stay <= 54%, got ${latest.confidence}`);
  assert.equal(latest.status, 'unverified', 'No-proof tip cannot self-promote to verified');

  // Same IP cannot stack a duplicate upvote (returns 409 even if header rotates)
  const dupRes = await fetch(`${BASE_URL}/api/sightings/${encodeURIComponent(sighting.id)}/vote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.11' },
    body: JSON.stringify({ direction: 'up' })
  });
  assert.equal(dupRes.status, 409, 'Duplicate upvote from same IP must return 409');

  // Step E: Downvotes reduce credibility & switching vote (up -> down) updates counts cleanly
  const switchRes = await fetch(`${BASE_URL}/api/sightings/${encodeURIComponent(sighting.id)}/vote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.11' },
    body: JSON.stringify({ direction: 'down' })
  });
  assert.equal(switchRes.status, 200);
  const switchedBody = await switchRes.json();
  assert.equal(switchedBody.switched, true);
  assert.equal(switchedBody.sighting.downvotes, 1);
  assert.ok(switchedBody.sighting.confidence < latest.confidence, 'Downvote should reduce confidence');
  await nextEvent();

  // Step F: Griefing defense — mass downvoting an official_stream NEVER drops it below 85% floor!
  let officialAfter;
  for (let i = 1; i <= 10; i++) {
    const dRes = await fetch(`${BASE_URL}/api/sightings/hz-09-zhiweiguan/vote`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${50 + i}` },
      body: JSON.stringify({ direction: 'down' })
    });
    assert.equal(dRes.status, 200);
    officialAfter = (await dRes.json()).sighting;
    await nextEvent();
  }
  assert.ok(
    officialAfter.confidence >= 85,
    `Official stream must never drop below 85% floor, got ${officialAfter.confidence}`
  );
  assert.equal(officialAfter.status, 'verified');

  ctrl.abort();
});

test('4b. Health endpoint & anti-spam rate limiting (429 after 5 rapid reports)', async () => {
  const health = await fetch(`${BASE_URL}/api/health`).then((r) => r.json());
  assert.equal(health.ok, true);
  assert.equal(health.storage, 'sqlite');
  assert.equal(health.version, '1.2.0');

  // Use a dedicated spoofed IP to test sliding-window limit cleanly
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${BASE_URL}/api/sightings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.55' },
      body: JSON.stringify({ city: 'Seoul', landmark: `Myeongdong Spot ${i}` })
    });
    assert.equal(res.status, 201);
  }
  const blocked = await fetch(`${BASE_URL}/api/sightings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.55' },
    body: JSON.stringify({ city: 'Seoul', landmark: 'Myeongdong Spot 6' })
  });
  assert.equal(blocked.status, 429, '6th submission inside 10 min should be rate-limited (429)');
});

test('5. Webhook endpoint enforces SSRF protection (blocks http/localhost/private IPs)', async () => {
  const badUrls = [
    'http://example.com/hook',
    'https://localhost/hook',
    'https://127.0.0.1/hook',
    'https://10.0.0.1/hook',
    'https://169.254.169.254/latest/meta-data/'
  ];

  for (const url of badUrls) {
    const res = await fetch(`${BASE_URL}/api/webhooks/test`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url })
    });
    assert.equal(res.status, 400, `expected SSRF block for ${url}`);
  }
});

test('5b. v1.1 hardening: 24/7 server webhooks, auto-quarantine, admin delete & anti-repost check', async () => {
  // 1) 24/7 server-side webhook persistence in SQLite
  const hookUrl = 'https://discord.com/api/webhooks/123456789/fake-test-token';
  const saveHook = await fetch(`${BASE_URL}/api/webhooks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.200' },
    body: JSON.stringify({ url: hookUrl, countries: ['JP', 'SG'] })
  });
  assert.equal(saveHook.status, 200);
  const health1 = await fetch(`${BASE_URL}/api/health`).then((r) => r.json());
  assert.equal(health1.webhooksCount, 1);

  const delHook = await fetch(`${BASE_URL}/api/webhooks`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: hookUrl })
  });
  assert.equal(delHook.status, 200);
  const health2 = await fetch(`${BASE_URL}/api/health`).then((r) => r.json());
  assert.equal(health2.webhooksCount, 0);

  // 2) Anti-repost guard rejects YouTube clip older than 72h (Dec 3 Asia Tour trailer rb3N-HIODGM)
  const repostRes = await fetch(`${BASE_URL}/api/sightings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.201' },
    body: JSON.stringify({
      city: 'Singapore',
      landmark: 'Marina Bay Sands',
      proofUrl: 'https://www.youtube.com/watch?v=rb3N-HIODGM'
    })
  });
  assert.equal(repostRes.status, 400, 'Stale >72h YouTube clip should be rejected by anti-repost check');
  assert.match((await repostRes.json()).error, /Anti-repost/i);

  // 3) Auto-quarantine hides junk community pin after 5 downvotes (> 1.5x confirms)
  const junkRes = await fetch(`${BASE_URL}/api/sightings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.202' },
    body: JSON.stringify({ city: 'Bangkok', landmark: 'Fake Rumor Alley' })
  });
  assert.equal(junkRes.status, 201);
  const junkId = (await junkRes.json()).sighting.id;

  let qFlag = false;
  for (let i = 1; i <= 5; i++) {
    const vRes = await fetch(`${BASE_URL}/api/sightings/${encodeURIComponent(junkId)}/vote`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${210 + i}` },
      body: JSON.stringify({ direction: 'down' })
    });
    assert.equal(vRes.status, 200);
    qFlag = (await vRes.json()).quarantined;
  }
  assert.equal(qFlag, true, 'Junk pin should auto-quarantine after 5 downvotes');
  const publicList = (await fetch(`${BASE_URL}/api/sightings`).then((r) => r.json())).sightings;
  assert.ok(!publicList.some((s) => s.id === junkId), 'Quarantined pin must be hidden from public list');

  // 4) Admin DELETE endpoint enforces ADMIN_TOKEN
  const unauthDel = await fetch(`${BASE_URL}/api/sightings/${encodeURIComponent(junkId)}`, {
    method: 'DELETE'
  });
  assert.equal(unauthDel.status, 401);
  const authDel = await fetch(`${BASE_URL}/api/sightings/${encodeURIComponent(junkId)}`, {
    method: 'DELETE',
    headers: { 'x-admin-token': 'test-secret-admin-key' }
  });
  assert.equal(authDel.status, 200);
});

test('6. Frontend bundle self-hosts Leaflet, drops Google Fonts & serves dual-language map tiles', async () => {
  const [htmlRes, jsRes, cssRes, i18nRes, leafJsRes, tileEnRes, tileZhRes] = await Promise.all([
    fetch(`${BASE_URL}/`),
    fetch(`${BASE_URL}/app.js`),
    fetch(`${BASE_URL}/styles.css`),
    fetch(`${BASE_URL}/i18n.js`),
    fetch(`${BASE_URL}/vendor/leaflet.js`),
    fetch(`${BASE_URL}/api/tiles/en/6/53/26`),
    fetch(`${BASE_URL}/api/tiles/zh/6/53/26`)
  ]);
  assert.equal(htmlRes.status, 200);
  assert.equal(jsRes.status, 200);
  assert.equal(cssRes.status, 200);
  assert.equal(i18nRes.status, 200);
  assert.equal(leafJsRes.status, 200);
  assert.equal(tileEnRes.status, 200);
  assert.equal(tileZhRes.status, 200);
  assert.match(tileEnRes.headers.get('content-type') || '', /^image\//);
  assert.match(tileZhRes.headers.get('content-type') || '', /^image\//);

  const html = await htmlRes.text();
  const js = await jsRes.text();
  assert.ok(!html.includes('fonts.googleapis.com'), 'Must not load blocked Google Fonts');
  assert.ok(!html.includes('unpkg.com'), 'Must self-host Leaflet without unpkg.com');
  assert.ok(html.includes('/vendor/leaflet.js'), 'HTML should load self-hosted Leaflet');
  assert.ok(html.includes('id="btn-lang-toggle"'), 'HTML should include language toggle');
  assert.ok(js.includes('/api/tiles/${lang}/{z}/{x}/{y}'), 'app.js should use same-origin dual-language tile proxy');
  assert.ok(js.includes('player.bilibili.com'), 'app.js should support native Bilibili playback');
});

test('7. Real headless browser E2E: SSE live link, deep-link popup, watchlist & confidence filter', async (t) => {
  const browserCandidates = [
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ];
  let browserBin = null;
  for (const bin of browserCandidates) {
    try {
      await fs.access(bin);
      browserBin = bin;
      break;
    } catch {
      // try next
    }
  }
  if (!browserBin) {
    t.skip('No local Chromium/Edge binary available for headless E2E');
    return;
  }

  const cdpPort = 9231;
  const profileDir = path.join(tmpDir, 'browser-profile');
  const browser = spawn(
    browserBin,
    [
      '--headless=new',
      '--disable-gpu',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      'about:blank'
    ],
    { stdio: 'ignore' }
  );

  try {
    let wsUrl = null;
    for (let i = 0; i < 30; i++) {
      try {
        const pages = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((r) => r.json());
        const page = pages.find((p) => p.type === 'page');
        if (page?.webSocketDebuggerUrl) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.ok(wsUrl, 'Headless browser CDP endpoint should start');

    const ws = new WebSocket(wsUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));

    let msgId = 1;
    const pending = new Map();
    const runtimeErrors = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        runtimeErrors.push(msg.params.exceptionDetails.text);
      }
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg.result);
        pending.delete(msg.id);
      }
    });

    const send = (method, params = {}) =>
      new Promise((resolve) => {
        const cid = msgId++;
        pending.set(cid, resolve);
        ws.send(JSON.stringify({ id: cid, method, params }));
      });
    const evalJs = async (expression) =>
      (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: `${BASE_URL}/?lang=en&pin=hz-09-zhiweiguan` });

    let snap = null;
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => setTimeout(r, 400));
      snap = await evalJs(`({
        sseText: document.getElementById('sse-pill')?.textContent?.trim(),
        fixText: document.getElementById('current-fix-text')?.textContent?.trim(),
        cards: document.querySelectorAll('.sighting-card').length,
        markers: document.querySelectorAll('.leaflet-marker-icon.radar-marker').length,
        watchBells: document.querySelectorAll('.btn-watch-country').length,
        shareButtons: document.querySelectorAll('[data-share-id]').length,
        popupText: document.querySelector('.leaflet-popup-content')?.textContent || ''
      })`);
      if (snap && snap.cards >= 27 && snap.sseText === '● SSE LIVE' && snap.popupText.includes('Zhiweiguan')) {
        break;
      }
    }

    assert.equal(snap.sseText, '● SSE LIVE', 'Browser should connect to real-time SSE');
    assert.match(snap.fixText, /China/, 'currentFix should be in China');
    assert.ok(snap.cards >= 27, 'All sighting cards should render');
    assert.ok(snap.markers >= 27, 'All map markers should render');
    assert.equal(snap.watchBells, 13, 'All 13 Asia Tour country watch bells should render');
    assert.match(snap.popupText, /Zhiweiguan Restaurant/, 'Deep link ?pin= should auto-open target popup');

    // Interactive click checks inside real browser
    await evalJs(`document.querySelector('[data-watch-code="JP"]')?.click()`);
    await evalJs(`document.querySelector('[data-preset="high"]')?.click()`);
    await new Promise((r) => setTimeout(r, 250));

    const after = await evalJs(`({
      watchlistPill: document.getElementById('watchlist-count-pill')?.textContent?.trim(),
      highCards: document.querySelectorAll('.sighting-card').length,
      highMarkers: document.querySelectorAll('.leaflet-marker-icon.radar-marker').length
    })`);

    assert.equal(after.watchlistPill, '🔔 1 WATCHED');
    assert.ok(after.highCards >= 13 && after.highCards < snap.cards, `Expected >= 13 high cards, got ${after.highCards}`);
    assert.equal(after.highMarkers, after.highCards);

    // Test Day Grouping + Live Search Filter inside real browser
    const dayHeadersCount = await evalJs(`document.querySelectorAll('.feed-day-header').length`);
    assert.ok(dayHeadersCount >= 2, `Expected day group headers, got ${dayHeadersCount}`);

    await evalJs(`
      const inp = document.getElementById('feed-search');
      inp.value = 'Zhiweiguan';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    `);
    await new Promise((r) => setTimeout(r, 150));
    const searchCards = await evalJs(`document.querySelectorAll('.sighting-card').length`);
    assert.equal(searchCards, 1, 'Search for Zhiweiguan should narrow feed to 1 matching stop');

    // Test Bilingual EN -> 中文 toggle inside real browser
    await evalJs(`document.getElementById('btn-lang-toggle')?.click()`);
    await new Promise((r) => setTimeout(r, 200));
    const zhState = await evalJs(`({
      brand: document.getElementById('brand-title-text')?.textContent?.trim(),
      toggleText: document.getElementById('btn-lang-toggle')?.textContent?.trim(),
      fixText: document.getElementById('current-fix-text')?.textContent?.trim(),
      cardLandmark: document.querySelector('.sighting-card .sc-landmark')?.textContent?.trim()
    })`);
    assert.equal(zhState.brand, 'SPEEDTRACKER');
    assert.equal(zhState.toggleText, 'EN');
    assert.match(zhState.fixText, /中国/);
    assert.match(zhState.cardLandmark, /知味观/);
    assert.equal(runtimeErrors.length, 0, `Expected 0 JS runtime errors, got: ${runtimeErrors.join('; ')}`);

    ws.close();
  } finally {
    const exited = new Promise((r) => browser.once('exit', r));
    browser.kill('SIGTERM');
    await Promise.race([exited, new Promise((r) => setTimeout(r, 1500))]);
  }
});
