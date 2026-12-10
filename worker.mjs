import {
  ASIA_TOUR_2026_COUNTRIES,
  KNOWN_CITIES,
  detectLocationFromText
} from './data/locations.mjs';

const CHANNEL_ID = 'UCWsDFcIhY2DBi3GB5uykGXA';
const YOUTUBE_RSS_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const YOUTUBE_LIVE_URL = `https://www.youtube.com/channel/${CHANNEL_ID}/live`;
const BILIBILI_ROOM_ID = '1864382878';
const BILIBILI_LIVE_API_URL = `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${BILIBILI_ROOM_ID}`;

const EXTRA_FEEDS = [
  {
    id: 'live_speedy',
    name: 'Live Speedy',
    type: 'youtube_rss',
    url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC2bW_AY9BlbYLGJSXAbjS4Q',
    baseConfidence: 82
  },
  {
    id: 'speedy_boykins',
    name: 'Speedy Boykins',
    type: 'youtube_rss',
    url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCd09ztChTkJ9dlY6RLawSog',
    baseConfidence: 62
  },
  {
    id: 'google_news',
    name: 'Google News',
    type: 'rss2',
    url: 'https://news.google.com/rss/search?q=IShowSpeed+when:3d&hl=en-US&gl=US&ceid=US:en',
    baseConfidence: 68
  }
];

const CACHE_TTL_MS = 60_000;

const BLOCKED_SAFETY_PATTERNS = [
  /\bhotel\s*(room|suite|floor|lobby|address|name)\b/i,
  /\b(room\s*#?\d+|suite\s*#?\d+)\b/i,
  /\bhome\s*address\b/i,
  /\bprivate\s*(residence|house|apartment|jet|plane)\b/i,
  /\b(license\s*plate|plate\s*number|tail\s*number|flight\s*number)\b/i,
  /\b(doxx|swat|track\s*his\s*phone|airtag)\b/i
];

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'SAMEORIGIN',
  'referrer-policy': 'strict-origin-when-cross-origin'
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomHex(byteCount = 5) {
  const arr = new Uint8Array(byteCount);
  crypto.getRandomValues(arr);
  return [...arr].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function getClientIp(request) {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function isSafeWebhookUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      /^127\.|^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^169\.254\.|^::1$|^0\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getCredibilityBounds(sighting) {
  if (sighting.source === 'official_stream') return { floor: 85, ceiling: 99, defaultBase: 95 };
  if (sighting.source === 'social_clip') return { floor: 45, ceiling: 84, defaultBase: 74 };
  if (sighting.source === 'community' && sighting.proofUrl) return { floor: 15, ceiling: 82, defaultBase: 55 };
  return { floor: 5, ceiling: 54, defaultBase: 35 };
}

function computeConfidence(sighting, deltaUp, deltaDown) {
  const { floor, ceiling, defaultBase } = getCredibilityBounds(sighting);
  const base =
    typeof sighting.baseConfidence === 'number'
      ? Math.max(floor, Math.min(ceiling, sighting.baseConfidence))
      : defaultBase;
  const net = deltaUp - deltaDown * 1.5;
  let score = base;
  if (net > 0) score = base + Math.round(6 * Math.log2(1 + net));
  else if (net < 0) score = base - Math.round(8 * Math.log2(1 + Math.abs(net)));
  return Math.max(floor, Math.min(ceiling, score));
}

function applyFreshnessDecay(sighting) {
  if (sighting.status === 'verified' || sighting.source === 'official_stream') {
    return { ...sighting, stale: false };
  }
  const ageHours = (Date.now() - new Date(sighting.timestamp).getTime()) / 3600_000;
  if (!Number.isFinite(ageHours) || ageHours <= 24) {
    return { ...sighting, stale: false };
  }
  const extraDays = Math.floor((ageHours - 24) / 24) + 1;
  return {
    ...sighting,
    confidence: Math.max(5, sighting.confidence - extraDays * 3),
    stale: ageHours >= 48
  };
}

function rowToSighting(r) {
  if (!r) return null;
  return applyFreshnessDecay({
    id: r.id,
    videoId: r.video_id || undefined,
    source: r.source,
    status: r.status,
    confidence: r.confidence,
    baseConfidence: r.base_confidence ?? r.confidence,
    title: r.title,
    landmark: r.landmark,
    city: r.city,
    country: r.country,
    countryCode: r.country_code || null,
    lat: r.lat,
    lng: r.lng,
    precision: r.precision,
    radiusMeters: r.radius_meters,
    timestamp: r.timestamp,
    proofUrl: r.proof_url || null,
    reporter: r.reporter,
    notes: r.notes,
    confirmations: r.confirmations,
    downvotes: r.downvotes || 0,
    quarantined: Boolean(r.quarantined)
  });
}

function decodeXmlEntities(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseRssEntries(xml) {
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let match;
  while ((match = entryRegex.exec(xml)) !== null) {
    const block = match[1];
    const videoId = block.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
    const title = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '');
    const published = block.match(/<published>(.*?)<\/published>/)?.[1];
    const link = block.match(/<link rel="alternate" href="([^"]+)"/)?.[1];
    if (videoId && title) {
      entries.push({
        videoId,
        title,
        published: published || new Date().toISOString(),
        url: link || `https://www.youtube.com/watch?v=${videoId}`,
        location: detectLocationFromText(title)
      });
    }
  }
  return entries;
}

async function parseGoogleNewsRss(xml) {
  const items = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').trim();
    const link = decodeXmlEntities(block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '').trim();
    const pubDate = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1];
    const sourceName = decodeXmlEntities(block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || 'News');
    if (title && link) {
      const parsedDate = pubDate ? new Date(pubDate) : new Date();
      const idHash = (await sha256Hex(link)).slice(0, 10);
      items.push({
        id: `news-${idHash}`,
        title,
        published: Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString(),
        url: link,
        publisher: sourceName,
        location: detectLocationFromText(title)
      });
    }
  }
  return items;
}

function applySafetyBlur(lat, lng) {
  const jitterLat = (Math.random() - 0.5) * 0.014;
  const jitterLng = (Math.random() - 0.5) * 0.014;
  return {
    lat: Number((lat + jitterLat).toFixed(4)),
    lng: Number((lng + jitterLng).toFixed(4))
  };
}

function extractYoutubeId(url = '') {
  const m =
    url.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
    url.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/) ||
    url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

async function getKvCache(db, key, maxAgeMs) {
  const row = await db.prepare('SELECT value_json, updated_at FROM kv_cache WHERE key = ?').bind(key).first();
  if (!row) return null;
  if (maxAgeMs && Date.now() - row.updated_at > maxAgeMs) return { stale: true, value: JSON.parse(row.value_json), updatedAt: row.updated_at };
  return { stale: false, value: JSON.parse(row.value_json), updatedAt: row.updated_at };
}

async function setKvCache(db, key, value) {
  await db
    .prepare('INSERT OR REPLACE INTO kv_cache (key, value_json, updated_at) VALUES (?, ?, ?)')
    .bind(key, JSON.stringify(value), Date.now())
    .run();
}

async function checkRateLimitD1(db, bucketKey, limit, windowMs) {
  const now = Date.now();
  const cutoff = now - windowMs;
  await db.prepare('DELETE FROM rate_limits WHERE bucket_key = ? AND hit_at < ?').bind(bucketKey, cutoff).run();
  const row = await db
    .prepare('SELECT COUNT(*) AS cnt, MIN(hit_at) AS oldest FROM rate_limits WHERE bucket_key = ?')
    .bind(bucketKey)
    .first();
  if ((row?.cnt || 0) >= limit) {
    const retrySec = Math.max(1, Math.ceil((windowMs - (now - row.oldest)) / 1000));
    return { allowed: false, retrySec };
  }
  await db.prepare('INSERT INTO rate_limits (bucket_key, hit_at) VALUES (?, ?)').bind(bucketKey, now).run();
  return { allowed: true };
}

async function checkYoutubeEmbeddable(db, videoId) {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return { videoId, status: 'INVALID', playable: false, upcoming: false };
  }
  const cacheKey = `embed:${videoId}`;
  const cached = await getKvCache(db, cacheKey, 10 * 60_000);
  if (cached && !cached.stale) return cached.value;

  try {
    const res = await fetch(`https://www.youtube.com/embed/${videoId}`, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        referer: 'https://speedtracker.live/'
      }
    });
    const html = await res.text();
    const em = html.match(/"embedded_player_response":"((?:[^"\\]|\\.)*)"/);
    let status = 'UNKNOWN';
    if (em) {
      const dec = em[1].replace(/\\u0022/g, '"').replace(/\\"/g, '"');
      status = dec.match(/"status":"([^"]+)"/)?.[1] || 'UNKNOWN';
    }
    const result = {
      videoId,
      status,
      playable: status === 'OK' || status === 'UNKNOWN',
      upcoming: status === 'LIVE_STREAM_OFFLINE'
    };
    await setKvCache(db, cacheKey, result);
    return result;
  } catch {
    return { videoId, status: 'UNKNOWN', playable: true, upcoming: false };
  }
}

async function checkYoutubeProofFreshness(proofUrl) {
  const videoId = extractYoutubeId(proofUrl);
  if (!videoId) return { ok: true };
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: { 'user-agent': 'Mozilla/5.0' }
    });
    const html = await res.text();
    const rawDate =
      html.match(/"publishDate":\{"simpleText":"([^"]+)"\}/)?.[1] ||
      html.match(/"dateText":\{"simpleText":"([^"]+)"\}/)?.[1] ||
      html.match(/"publishDate":"([^"]+)"/)?.[1] ||
      html.match(/"uploadDate":"([^"]+)"/)?.[1] ||
      html.match(/itemprop="datePublished" content="([^"]+)"/)?.[1];

    if (rawDate) {
      const cleaned = rawDate.replace(/^(Premiered|Streamed live on)\s+/i, '').trim();
      const pubTime = new Date(cleaned).getTime();
      if (Number.isFinite(pubTime)) {
        const ageHours = (Date.now() - pubTime) / 3600_000;
        if (ageHours > 72) {
          return { ok: false, publishDate: cleaned, ageHours: Math.round(ageHours) };
        }
      }
    }
  } catch {
    // non-fatal
  }
  return { ok: true };
}

async function geocodeCityWithFallback(db, cityQuery) {
  const curated = detectLocationFromText(cityQuery);
  if (curated && curated.precision === 'city') return curated;

  const cleanQuery = String(cityQuery || '').trim();
  if (!cleanQuery) return curated;

  const cachedRow = await db
    .prepare('SELECT result_json FROM geocode_cache WHERE query = ?')
    .bind(cleanQuery.toLowerCase())
    .first();
  if (cachedRow) return JSON.parse(cachedRow.result_json);

  try {
    const u = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(cleanQuery)}`;
    const res = await fetch(u, {
      headers: { 'user-agent': 'SpeedTracker/1.1 (https://speedtracker.live)', 'accept-language': 'en' }
    });
    if (res.ok) {
      const rows = await res.json();
      const top = rows?.[0];
      if (top && top.lat && top.lon) {
        const addr = top.address || {};
        const result = {
          city: addr.city || addr.town || addr.village || addr.state || cleanQuery.split(',')[0].trim(),
          country: addr.country || 'Unknown',
          countryCode: addr.country_code ? addr.country_code.toUpperCase() : null,
          lat: Number(Number(top.lat).toFixed(4)),
          lng: Number(Number(top.lon).toFixed(4)),
          precision: 'city',
          radiusMeters: 6000
        };
        await db
          .prepare('INSERT OR REPLACE INTO geocode_cache (query, result_json, cached_at) VALUES (?, ?, ?)')
          .bind(cleanQuery.toLowerCase(), JSON.stringify(result), new Date().toISOString())
          .run();
        return result;
      }
    }
  } catch {
    // fallback to curated
  }
  return curated;
}

async function sendWebhookPayload(webhookUrl, message) {
  if (!isSafeWebhookUrl(webhookUrl)) return { ok: false, status: 400 };
  const payload = webhookUrl.includes('discord.com/api/webhooks')
    ? { content: message, username: 'SPEEDTRACKER Radar' }
    : { text: message, source: 'speedtracker', timestamp: new Date().toISOString() };
  try {
    const r = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return { ok: r.ok, status: r.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

async function dispatchServerWebhooks(db, { countryCode, message, isLiveEvent = false }) {
  const { results } = await db.prepare('SELECT url, countries_json FROM webhooks').all();
  if (!results?.length) return;
  const targets = results.filter((r) => {
    const countries = JSON.parse(r.countries_json || '[]');
    if (isLiveEvent && countries.length === 0) return true;
    if (countryCode && countries.includes(countryCode.toUpperCase())) return true;
    return false;
  });
  await Promise.allSettled(targets.map((h) => sendWebhookPayload(h.url, message)));
}

async function refreshXOAuth2InD1(db, env, currentRefreshToken) {
  const clientId = env.X_CLIENT_ID;
  const clientSecret = env.X_CLIENT_SECRET;
  const refreshToken = currentRefreshToken || env.X_REFRESH_TOKEN;
  if (!clientId || !refreshToken) return null;

  const headers = { 'content-type': 'application/x-www-form-urlencoded' };
  const bodyParams = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId
  });
  if (clientSecret) {
    headers.authorization = 'Basic ' + btoa(`${clientId}:${clientSecret}`);
  }

  const res = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers,
    body: bodyParams
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    return null;
  }

  const updated = {
    accessToken: json.access_token,
    refreshToken: json.refresh_token || refreshToken,
    refreshedAt: Date.now()
  };
  await setKvCache(db, 'x_oauth2_tokens', updated);
  return updated;
}

async function autoAnnounceLiveOnX(db, env, liveState) {
  if (!env.X_CLIENT_ID || (!env.X_OAUTH2_ACCESS_TOKEN && !env.X_REFRESH_TOKEN)) return;
  if (!liveState || liveState.mode !== 'live' || !liveState.videoId) return;

  const lockKey = `announced_x:${liveState.videoId}`;
  const already = await getKvCache(db, lockKey);
  if (already) return;

  // Claim lock immediately before network call to prevent duplicate tweets from concurrent cron/requests
  await setKvCache(db, lockKey, { status: 'sending', at: new Date().toISOString() });

  const loc = liveState.detectedLocation;
  const place =
    loc && loc.precision === 'city' && !String(loc.city).includes('TBD')
      ? `${loc.city}, ${loc.country}`
      : loc?.country || 'his Asia Tour';

  const tweetText = [
    `🔴 IShowSpeed is LIVE in ${place}!`,
    ``,
    `Built an open-source Spidey-Tracker-style live map for his Asia Tour (safety-blurred, EN/中文):`,
    `🗺️ https://whereisspeed.pages.dev`,
    `💻 PRs welcome: https://github.com/Palmnamu/speedtracker`,
    ``,
    `#IShowSpeed #SpeedAsiaTour #SpideyTracker`
  ].join('\n');

  const stored = (await getKvCache(db, 'x_oauth2_tokens'))?.value || {
    accessToken: env.X_OAUTH2_ACCESS_TOKEN,
    refreshToken: env.X_REFRESH_TOKEN
  };

  const postTweet = async (bearer) => {
    const r = await fetch('https://api.x.com/2/tweets', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearer}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ text: tweetText })
    });
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, body };
  };

  let token = stored.accessToken;
  let result = token ? await postTweet(token) : { ok: false, status: 401 };
  if (result.status === 401 && stored.refreshToken) {
    const rotated = await refreshXOAuth2InD1(db, env, stored.refreshToken);
    if (rotated?.accessToken) {
      result = await postTweet(rotated.accessToken);
    }
  }

  if (result.ok) {
    await setKvCache(db, lockKey, {
      status: 'sent',
      tweetId: result.body?.data?.id || null,
      at: new Date().toISOString()
    });
  } else {
    // Release lock on failure so next cron tick can retry
    await db.prepare('DELETE FROM kv_cache WHERE key = ?').bind(lockKey).run();
  }
}

function buildClipObj(c) {
  const shortTitle = c.title
    .replace(/\(English Subtitles\)/i, '')
    .replace(/iShowSpeed/gi, '')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .trim();
  const chip = shortTitle.length > 18 ? `${shortTitle.slice(0, 17).trim()}…` : shortTitle || c.sourceName;
  return {
    id: c.videoId,
    chip,
    title: c.title,
    src: `YOUTUBE · ${c.sourceName.toUpperCase()}`,
    url: c.url,
    published: c.published
  };
}

async function insertSightingD1(db, s) {
  const bounds = getCredibilityBounds(s);
  const initialConf = Math.max(
    bounds.floor,
    Math.min(bounds.ceiling, typeof s.confidence === 'number' ? s.confidence : bounds.defaultBase)
  );
  await db
    .prepare(
      `INSERT OR IGNORE INTO sightings (
        id, video_id, source, status, confidence, base_confidence, title, landmark,
        city, country, country_code, lat, lng, precision, radius_meters,
        timestamp, proof_url, reporter, notes, confirmations, downvotes, quarantined
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .bind(
      s.id,
      s.videoId || null,
      s.source,
      initialConf >= 55 ? 'verified' : 'unverified',
      initialConf,
      initialConf,
      s.title,
      s.landmark || null,
      s.city,
      s.country,
      s.countryCode || null,
      s.lat,
      s.lng,
      s.precision || 'city',
      s.radiusMeters || 2000,
      s.timestamp,
      s.proofUrl || null,
      s.reporter || 'Spotter',
      s.notes || null,
      s.confirmations || 1,
      s.downvotes || 0
    )
    .run();
  const row = await db.prepare('SELECT * FROM sightings WHERE id = ?').bind(s.id).first();
  return rowToSighting(row);
}

async function refreshTelemetry(env, ctx) {
  const db = env.DB;
  const headers = {
    'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    'accept-language': 'en-US,en;q=0.9',
    cookie: 'SOCS=CAI'
  };

  // Preserve previous valid upcoming liveState if YouTube /live transiently blocks an edge PoP
  const prevTelemetry = (await getKvCache(db, 'telemetry'))?.value || null;
  let liveState = {
    mode: 'offline',
    title: null,
    videoUrl: null,
    videoId: null,
    scheduledStartUnix: null,
    concurrentViewers: null,
    detectedLocation: null
  };
  let bilibiliLive = {
    isLive: false,
    roomId: BILIBILI_ROOM_ID,
    title: null,
    online: null,
    url: `https://live.bilibili.com/${BILIBILI_ROOM_ID}`,
    detectedLocation: null
  };
  let recentVideos = [];
  let fetchError = null;
  const signals = [];
  const feedHealth = [];

  try {
    const [liveRes, rssRes, biliRes, ...extraResults] = await Promise.allSettled([
      fetch(YOUTUBE_LIVE_URL, { headers }),
      fetch(YOUTUBE_RSS_URL, { headers }),
      fetch(BILIBILI_LIVE_API_URL, {
        headers: { 'user-agent': headers['user-agent'], referer: 'https://live.bilibili.com/' }
      }),
      ...EXTRA_FEEDS.map((f) => fetch(f.url, { headers }))
    ]);

    if (biliRes.status === 'fulfilled' && biliRes.value.ok) {
      try {
        const bJson = await biliRes.value.json();
        if (bJson?.code === 0 && bJson.data) {
          const isBiliLive = bJson.data.live_status === 1;
          const bTitle = bJson.data.title || null;
          bilibiliLive = {
            isLive: isBiliLive,
            roomId: BILIBILI_ROOM_ID,
            title: bTitle,
            online: isBiliLive ? Number(bJson.data.online || 0) : null,
            url: `https://live.bilibili.com/${BILIBILI_ROOM_ID}`,
            detectedLocation: bTitle ? detectLocationFromText(bTitle) : null
          };
          feedHealth.push({ id: 'bilibili_live', name: 'B站直播', ok: true });
        } else {
          feedHealth.push({ id: 'bilibili_live', name: 'B站直播', ok: false });
        }
      } catch {
        feedHealth.push({ id: 'bilibili_live', name: 'B站直播', ok: false });
      }
    } else {
      feedHealth.push({ id: 'bilibili_live', name: 'B站直播', ok: false });
    }

    if (liveRes.status === 'fulfilled' && liveRes.value.ok) {
      const html = await liveRes.value.text();
      const isLiveNow = html.includes('"isLiveNow":true');
      const isUpcoming = html.includes('"isUpcoming":true');
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] || null;
      const rawTitle = html.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '';
      const cleanTitle = decodeXmlEntities(rawTitle.replace(/\s*-\s*YouTube\s*$/, '').trim());
      const videoId = canonical?.match(/[?&]v=([^&]+)/)?.[1] || null;
      const startUnixRaw = html.match(/"scheduledStartTime":"(\d+)"/)?.[1];
      const viewersRaw = html.match(/"concurrentViewers":"(\d+)"/)?.[1];

      if (isLiveNow && videoId) {
        liveState = {
          mode: 'live',
          title: cleanTitle,
          videoUrl: canonical,
          videoId,
          scheduledStartUnix: startUnixRaw ? Number(startUnixRaw) : null,
          concurrentViewers: viewersRaw ? Number(viewersRaw) : null,
          detectedLocation: detectLocationFromText(cleanTitle)
        };
      } else if (isUpcoming && videoId) {
        liveState = {
          mode: 'upcoming',
          title: cleanTitle,
          videoUrl: canonical,
          videoId,
          scheduledStartUnix: startUnixRaw ? Number(startUnixRaw) : null,
          concurrentViewers: null,
          detectedLocation: detectLocationFromText(cleanTitle)
        };
      }
      feedHealth.push({ id: 'yt_official', name: 'YT Official', ok: true });
    } else {
      feedHealth.push({ id: 'yt_official', name: 'YT Official', ok: false });
      if (
        prevTelemetry?.live?.mode === 'upcoming' &&
        prevTelemetry.live.scheduledStartUnix &&
        prevTelemetry.live.scheduledStartUnix * 1000 > Date.now()
      ) {
        liveState = prevTelemetry.live;
      }
    }

    if (rssRes.status === 'fulfilled' && rssRes.value.ok) {
      const xml = await rssRes.value.text();
      recentVideos = parseRssEntries(xml).slice(0, 10);
      for (const v of recentVideos.slice(0, 6)) {
        signals.push({
          id: `sig-yt-${v.videoId}`,
          sourceId: 'yt_official',
          sourceName: 'IShowSpeed Official',
          kind: 'youtube',
          title: v.title,
          url: v.url,
          videoId: v.videoId,
          published: v.published,
          location: v.location,
          confidence: 95
        });
      }
    }

    for (let i = 0; i < EXTRA_FEEDS.length; i++) {
      const feed = EXTRA_FEEDS[i];
      const res = extraResults[i];
      if (res.status === 'fulfilled' && res.value.ok) {
        const xml = await res.value.text();
        feedHealth.push({ id: feed.id, name: feed.name, ok: true });
        if (feed.type === 'youtube_rss') {
          for (const v of parseRssEntries(xml).slice(0, 6)) {
            signals.push({
              id: `sig-${feed.id}-${v.videoId}`,
              sourceId: feed.id,
              sourceName: feed.name,
              kind: 'youtube',
              title: v.title,
              url: v.url,
              videoId: v.videoId,
              published: v.published,
              location: v.location,
              confidence: feed.baseConfidence
            });
          }
        } else if (feed.type === 'rss2') {
          for (const a of (await parseGoogleNewsRss(xml)).slice(0, 8)) {
            signals.push({
              id: `sig-${a.id}`,
              sourceId: feed.id,
              sourceName: a.publisher || feed.name,
              kind: 'news',
              title: a.title,
              url: a.url,
              videoId: null,
              published: a.published,
              location: a.location,
              confidence: feed.baseConfidence
            });
          }
        }
      } else {
        feedHealth.push({ id: feed.id, name: feed.name, ok: false });
      }
    }
  } catch (err) {
    fetchError = `Telemetry warning: ${err.message}`;
  }

  signals.sort((a, b) => new Date(b.published) - new Date(a.published));

  // Auto-ingest completed official IRL streams (city-level only; skip City TBD placeholders)
  for (const vid of recentVideos) {
    if (liveState.mode === 'upcoming' && vid.videoId === liveState.videoId) continue;
    if (!/\birl\b|\bstream\b/i.test(vid.title) || !vid.location || vid.location.precision !== 'city') continue;
    const id = `yt-${vid.videoId}`;
    const exists = await db
      .prepare('SELECT 1 FROM sightings WHERE id = ? OR video_id = ? LIMIT 1')
      .bind(id, vid.videoId)
      .first();
    if (!exists) {
      await insertSightingD1(db, {
        id,
        videoId: vid.videoId,
        source: 'official_stream',
        status: 'verified',
        confidence: 95,
        title: vid.title,
        landmark: `${vid.location.city} IRL Stream`,
        city: vid.location.city,
        country: vid.location.country,
        countryCode: vid.location.countryCode,
        lat: vid.location.lat,
        lng: vid.location.lng,
        precision: vid.location.precision,
        radiusMeters: vid.location.radiusMeters,
        timestamp: vid.published,
        proofUrl: vid.url,
        reporter: 'IShowSpeed Official YouTube (Auto-Synced)',
        notes: 'Automatically detected from official IShowSpeed YouTube channel RSS.',
        confirmations: 50
      });
    }
  }

  // Auto-pin active LIVE stream ONLY once a specific city is known (skip City TBD blobs)
  if (liveState.mode === 'live' && liveState.videoId && liveState.detectedLocation?.precision === 'city') {
    const livePinId = `live-${liveState.videoId}`;
    const loc = liveState.detectedLocation;
    const existingLive = await db.prepare('SELECT id, city FROM sightings WHERE id = ?').bind(livePinId).first();
    if (!existingLive) {
      const blurred = applySafetyBlur(loc.lat, loc.lng);
      await insertSightingD1(db, {
        id: livePinId,
        videoId: liveState.videoId,
        source: 'official_stream',
        status: 'verified',
        confidence: 98,
        title: liveState.title || `LIVE in ${loc.city}`,
        landmark: `🔴 LIVE NOW · ${loc.city} Area (Safety Blurred)`,
        city: loc.city,
        country: loc.country,
        countryCode: loc.countryCode,
        lat: blurred.lat,
        lng: blurred.lng,
        precision: loc.precision,
        radiusMeters: Math.max(2500, loc.radiusMeters || 4000),
        timestamp: new Date().toISOString(),
        proofUrl: liveState.videoUrl,
        reporter: 'IShowSpeed LIVE Telemetry',
        notes: 'Live stream detected automatically. Coordinates blurred for crowd safety.',
        confirmations: 100
      });
    } else if (existingLive.city !== loc.city) {
      const blurred = applySafetyBlur(loc.lat, loc.lng);
      await db
        .prepare(
          'UPDATE sightings SET city = ?, country = ?, country_code = ?, lat = ?, lng = ?, landmark = ?, timestamp = ? WHERE id = ?'
        )
        .bind(
          loc.city,
          loc.country,
          loc.countryCode || null,
          blurred.lat,
          blurred.lng,
          `🔴 LIVE NOW · ${loc.city} Area (Safety Blurred)`,
          new Date().toISOString(),
          livePinId
        )
        .run();
    }
  }

  // Auto-detect brand-new cities from fresh (<48h) Live Speedy / Speedy Boykins / Google News signals
  const cutoffMs = Date.now() - 48 * 3600_000;
  for (const sig of signals) {
    if (sig.sourceId === 'yt_official') continue;
    if (!sig.location || sig.location.precision !== 'city') continue;
    if (new Date(sig.published).getTime() < cutoffMs) continue;
    const cityTracked = await db
      .prepare('SELECT 1 FROM sightings WHERE quarantined = 0 AND LOWER(city) = LOWER(?) LIMIT 1')
      .bind(sig.location.city)
      .first();
    if (cityTracked) continue;
    const blurred = applySafetyBlur(sig.location.lat, sig.location.lng);
    await insertSightingD1(db, {
      id: sig.id,
      videoId: sig.videoId || undefined,
      source: 'social_clip',
      status: sig.confidence >= 60 ? 'verified' : 'unverified',
      confidence: sig.confidence,
      title: sig.title,
      landmark: `${sig.location.city} (Auto-Detected via ${sig.sourceName})`,
      city: sig.location.city,
      country: sig.location.country,
      countryCode: sig.location.countryCode,
      lat: blurred.lat,
      lng: blurred.lng,
      precision: 'city',
      radiusMeters: 6000,
      timestamp: sig.published,
      proofUrl: sig.url,
      reporter: `Auto-Signal (${sig.sourceName})`,
      notes: `Automatically flagged from ${sig.sourceName} public feed.`,
      confirmations: 1
    });
  }

  // Build playableClips from recent YouTube signals
  const ytCandidates = [];
  const seenClipIds = new Set();
  for (const sig of signals) {
    if (sig.kind !== 'youtube' || !sig.videoId || seenClipIds.has(sig.videoId)) continue;
    if (liveState.mode === 'upcoming' && sig.videoId === liveState.videoId) continue;
    seenClipIds.add(sig.videoId);
    ytCandidates.push(sig);
    if (ytCandidates.length >= 8) break;
  }

  const embedChecks = await Promise.all(ytCandidates.map((c) => checkYoutubeEmbeddable(db, c.videoId)));
  const playableClips = ytCandidates
    .filter((_, idx) => embedChecks[idx]?.playable)
    .slice(0, 7)
    .map(buildClipObj);

  // Detect live transition for 24/7 webhooks & one-shot X auto-announcement
  const prevLiveKey = (await getKvCache(db, 'last_live_key'))?.value || null;
  const liveKey = `${liveState.mode}:${liveState.videoId || ''}:${liveState.detectedLocation?.city || ''}`;
  if (prevLiveKey && liveKey !== prevLiveKey && liveState.mode === 'live') {
    const task = dispatchServerWebhooks(db, {
      countryCode: liveState.detectedLocation?.countryCode || null,
      isLiveEvent: true,
      message: `🔴 ISHOWSPEED IS LIVE NOW!\n${liveState.title || 'Live IRL Stream'}\n${liveState.videoUrl || ''}`
    });
    if (ctx) ctx.waitUntil(task);
    else await task;
  }
  if (liveState.mode === 'live') {
    const xTask = autoAnnounceLiveOnX(db, env, liveState);
    if (ctx) ctx.waitUntil(xTask);
    else await xTask;
  }
  await setKvCache(db, 'last_live_key', liveKey);

  const data = {
    checkedAt: new Date().toISOString(),
    runtime: 'cloudflare-workers',
    live: liveState,
    bilibiliLive,
    recentVideos,
    signals: signals.slice(0, 24),
    playableClips,
    feedHealth,
    fetchError
  };
  await setKvCache(db, 'telemetry', data);
  return data;
}

function computeTourProgress(sightings) {
  const visitedMap = new Map();
  for (const s of sightings) {
    if (s.status === 'verified' && s.countryCode) {
      const existing = visitedMap.get(s.countryCode);
      if (!existing || new Date(s.timestamp) > new Date(existing.lastSeen)) {
        visitedMap.set(s.countryCode, { lastSeen: s.timestamp, city: s.city });
      }
    }
  }
  const countries = ASIA_TOUR_2026_COUNTRIES.map((c) => {
    const visit = visitedMap.get(c.code);
    return { ...c, visited: Boolean(visit), lastCity: visit?.city || null, lastSeen: visit?.lastSeen || null };
  });
  return {
    name: 'Asia Tour Part 2 (Dec 2026)',
    visitedCount: countries.filter((c) => c.visited).length,
    totalCount: countries.length,
    countries
  };
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(refreshTelemetry(env, ctx));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const db = env.DB;

    try {
      if (request.method === 'GET' && pathname === '/api/health') {
        const cnt = await db.prepare('SELECT COUNT(*) AS cnt FROM sightings WHERE quarantined = 0').first();
        const hooks = await db.prepare('SELECT COUNT(*) AS cnt FROM webhooks').first();
        return jsonResponse({
          ok: true,
          version: '1.2.0',
          runtime: 'cloudflare-workers',
          storage: 'd1',
          sightingsCount: cnt?.cnt || 0,
          webhooksCount: hooks?.cnt || 0,
          xAutoAnnounceArmed: Boolean(env.X_CLIENT_ID && (env.X_OAUTH2_ACCESS_TOKEN || env.X_REFRESH_TOKEN))
        });
      }

      // Edge-cached same-origin dual-language map tile proxy (en = Esri English streets, zh = native Chinese OSM + fallback)
      const tileMatch = pathname.match(/^\/api\/tiles\/(en|zh)\/(\d{1,2})\/(\d+)\/(\d+)$/);
      if (request.method === 'GET' && tileMatch) {
        const [, lang, zStr, xStr, yStr] = tileMatch;
        const z = Number(zStr);
        const x = Number(xStr);
        const y = Number(yStr);
        if (z < 0 || z > 19 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
          return new Response('Invalid tile coordinates', { status: 400 });
        }

        const cache = typeof caches !== 'undefined' ? caches.default : null;
        const cacheKey = new Request(`https://tiles.speedtracker.internal/${lang}/${z}/${x}/${y}`);
        if (cache) {
          const hit = await cache.match(cacheKey);
          if (hit) return hit;
        }

        const esriUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
        const osmUrl = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
        const candidates = lang === 'zh' ? [osmUrl, esriUrl] : [esriUrl, osmUrl];

        for (const tileUrl of candidates) {
          try {
            const upstream = await fetch(tileUrl, {
              headers: { 'user-agent': 'SpeedTracker/1.2 (https://whereisspeed.pages.dev)' }
            });
            if (upstream.ok) {
              const resp = new Response(upstream.body, {
                status: 200,
                headers: {
                  ...SECURITY_HEADERS,
                  'content-type': upstream.headers.get('content-type') || 'image/png',
                  'cache-control': 'public, max-age=86400'
                }
              });
              if (cache) ctx.waitUntil(cache.put(cacheKey, resp.clone()));
              return resp;
            }
          } catch {
            // try fallback
          }
        }
        return new Response('Tile unavailable', { status: 502 });
      }

      // Inform frontend that Edge uses fast 15s polling instead of long-lived SSE
      if (request.method === 'GET' && pathname === '/api/events') {
        return jsonResponse({ sse: false, mode: 'edge_poll', intervalMs: 15_000 }, 200);
      }

      if (request.method === 'GET' && pathname === '/api/locations') {
        return jsonResponse({ countries: ASIA_TOUR_2026_COUNTRIES, cities: KNOWN_CITIES });
      }

      if (request.method === 'GET' && pathname === '/api/embed-check') {
        const vid = url.searchParams.get('v') || '';
        return jsonResponse(await checkYoutubeEmbeddable(db, vid));
      }

      if (request.method === 'GET' && pathname === '/api/status') {
        const force = url.searchParams.get('refresh') === '1';
        let telemetry;
        if (force) {
          telemetry = await refreshTelemetry(env, ctx);
        } else {
          const cached = await getKvCache(db, 'telemetry', CACHE_TTL_MS);
          if (cached) {
            telemetry = cached.value;
            if (cached.stale) {
              ctx.waitUntil(refreshTelemetry(env, ctx));
            }
          } else {
            ctx.waitUntil(refreshTelemetry(env, ctx));
            telemetry = {
              checkedAt: new Date().toISOString(),
              runtime: 'cloudflare-workers',
              live: { mode: 'offline', title: null, videoUrl: null, videoId: null, scheduledStartUnix: null, concurrentViewers: null, detectedLocation: null },
              recentVideos: [],
              signals: [],
              playableClips: [],
              feedHealth: [],
              fetchError: null,
              warming: true
            };
          }
        }

        const { results } = await db
          .prepare('SELECT * FROM sightings WHERE quarantined = 0 ORDER BY timestamp DESC')
          .all();
        const sightings = (results || []).map(rowToSighting);
        const latestVerified =
          sightings.find((s) => s.confidence >= 85) ||
          sightings.find((s) => s.status === 'verified') ||
          sightings[0] ||
          null;

        let currentFix = null;
        if (telemetry.live.mode === 'live' && telemetry.live.detectedLocation) {
          currentFix = {
            ...telemetry.live.detectedLocation,
            source: 'LIVE YOUTUBE STREAM',
            confidence: 'HIGH (LIVE)',
            timestamp: telemetry.checkedAt,
            label: telemetry.live.title,
            proofUrl: telemetry.live.videoUrl
          };
        } else if (latestVerified) {
          currentFix = {
            city: latestVerified.city,
            country: latestVerified.country,
            countryCode: latestVerified.countryCode,
            lat: latestVerified.lat,
            lng: latestVerified.lng,
            precision: latestVerified.precision,
            radiusMeters: latestVerified.radiusMeters,
            source: latestVerified.source === 'official_stream' ? 'LAST CONFIRMED STREAM' : 'VERIFIED SIGHTING',
            confidence: telemetry.live.mode === 'upcoming' ? 'HIGH (NEXT STREAM SCHEDULED)' : 'MODERATE (LAST SEEN)',
            timestamp: latestVerified.timestamp,
            label: latestVerified.landmark || latestVerified.title,
            proofUrl: latestVerified.proofUrl
          };
        }

        return jsonResponse({
          telemetry,
          currentFix,
          tourProgress: computeTourProgress(sightings),
          sightings
        });
      }

      if (request.method === 'GET' && pathname === '/api/sightings') {
        const { results } = await db
          .prepare('SELECT * FROM sightings WHERE quarantined = 0 ORDER BY timestamp DESC')
          .all();
        return jsonResponse({ sightings: (results || []).map(rowToSighting) });
      }

      if (request.method === 'POST' && pathname === '/api/sightings') {
        const ip = getClientIp(request);
        const rl = await checkRateLimitD1(db, `submit:${ip}`, 5, 10 * 60_000);
        if (!rl.allowed) {
          return jsonResponse(
            { error: `Anti-spam limit: max 5 sighting reports per 10 minutes. Try again in ${rl.retrySec}s.` },
            429
          );
        }

        const body = await request.json();
        const cityInput = String(body.city || '').trim();
        const landmark = String(body.landmark || '').trim().slice(0, 120);
        const notes = String(body.notes || '').trim().slice(0, 280);
        const reporter = String(body.reporter || 'Anonymous Spotter').trim().slice(0, 40) || 'Anonymous Spotter';
        const proofUrl = String(body.proofUrl || '').trim().slice(0, 300);

        if (!cityInput && (typeof body.lat !== 'number' || typeof body.lng !== 'number')) {
          return jsonResponse({ error: 'Please choose a city or click a point on the map.' }, 400);
        }
        if (!landmark) {
          return jsonResponse({ error: 'Please enter a public landmark or district name.' }, 400);
        }

        const combinedText = `${landmark} ${notes} ${cityInput}`;
        for (const pattern of BLOCKED_SAFETY_PATTERNS) {
          if (pattern.test(combinedText)) {
            return jsonResponse(
              { error: 'Blocked by Safety Guardrail: Only public landmarks/districts are allowed (no hotels, private addresses, flights, or plates).' },
              400
            );
          }
        }

        if (proofUrl && !/^https?:\/\/.+/i.test(proofUrl)) {
          return jsonResponse({ error: 'Proof link must start with http:// or https://' }, 400);
        }
        if (proofUrl) {
          const freshness = await checkYoutubeProofFreshness(proofUrl);
          if (!freshness.ok) {
            return jsonResponse(
              { error: `Anti-repost check: That YouTube clip was published on ${freshness.publishDate} (>72h old). Please link recent footage.` },
              400
            );
          }
        }

        const matched = await geocodeCityWithFallback(db, cityInput);
        const hasCoords =
          typeof body.lat === 'number' &&
          typeof body.lng === 'number' &&
          Number.isFinite(body.lat) &&
          Number.isFinite(body.lng) &&
          Math.abs(body.lat) <= 90 &&
          Math.abs(body.lng) <= 180;

        const rawLat = hasCoords ? body.lat : matched?.lat;
        const rawLng = hasCoords ? body.lng : matched?.lng;
        if (typeof rawLat !== 'number' || typeof rawLng !== 'number') {
          return jsonResponse(
            { error: 'Could not geocode that city automatically. Pick a known city or click directly on the map.' },
            400
          );
        }

        const blurred = applySafetyBlur(rawLat, rawLng);
        const initialConfidence = proofUrl ? 55 : 35;
        const created = await insertSightingD1(db, {
          id: `spot-${randomHex(5)}`,
          source: 'community',
          status: initialConfidence >= 55 ? 'verified' : 'unverified',
          confidence: initialConfidence,
          title: `Spotted near ${landmark}`,
          landmark,
          city: matched?.city || cityInput || 'Custom Map Pin',
          country: matched?.country || String(body.country || 'Unknown'),
          countryCode: matched?.countryCode || null,
          lat: blurred.lat,
          lng: blurred.lng,
          precision: 'district_blurred',
          radiusMeters: 2000,
          timestamp: new Date().toISOString(),
          proofUrl: proofUrl || null,
          reporter,
          notes: notes || 'Community sighting report (coordinates blurred to district zone for crowd safety).',
          confirmations: 1
        });

        if (created.countryCode) {
          ctx.waitUntil(
            dispatchServerWebhooks(db, {
              countryCode: created.countryCode,
              message: `📍 New SpeedTracker sighting in ${created.city}, ${created.country}: ${created.landmark} (${created.confidence}% confidence)`
            })
          );
        }

        return jsonResponse({ sighting: created }, 201);
      }

      const voteMatch = pathname.match(/^\/api\/sightings\/([^/]+)\/(vote|confirm)$/);
      if (request.method === 'POST' && voteMatch) {
        const ip = getClientIp(request);
        const rl = await checkRateLimitD1(db, `vote:${ip}`, 20, 10 * 60_000);
        if (!rl.allowed) {
          return jsonResponse({ error: `Voting rate limit reached. Try again in ${rl.retrySec}s.` }, 429);
        }

        const id = decodeURIComponent(voteMatch[1]);
        let direction = 'up';
        if (voteMatch[2] === 'vote') {
          const body = await request.json();
          direction = body.direction === 'down' ? 'down' : 'up';
        }

        const row = await db.prepare('SELECT * FROM sightings WHERE id = ?').bind(id).first();
        if (!row) return jsonResponse({ error: 'Sighting not found.' }, 404);
        const target = rowToSighting(row);

        const voterHash = (await sha256Hex(`vote-v1:${ip}`)).slice(0, 24);
        const existing = await db
          .prepare('SELECT vote_type FROM confirmations_log WHERE sighting_id = ? AND voter_hash = ?')
          .bind(id, voterHash)
          .first();

        let nextConfirmations = target.confirmations || 0;
        let nextDownvotes = target.downvotes || 0;
        let switched = false;

        if (existing) {
          if (existing.vote_type === direction) {
            return jsonResponse(
              { error: `You already ${direction === 'down' ? 'downvoted' : 'confirmed'} this sighting.`, sighting: target },
              409
            );
          }
          await db
            .prepare('UPDATE confirmations_log SET vote_type = ?, created_at = ? WHERE sighting_id = ? AND voter_hash = ?')
            .bind(direction, new Date().toISOString(), id, voterHash)
            .run();
          switched = true;
          if (direction === 'up') {
            nextConfirmations += 1;
            nextDownvotes = Math.max(0, nextDownvotes - 1);
          } else {
            nextDownvotes += 1;
            nextConfirmations = Math.max(0, nextConfirmations - 1);
          }
        } else {
          await db
            .prepare('INSERT INTO confirmations_log (sighting_id, voter_hash, vote_type, created_at) VALUES (?, ?, ?, ?)')
            .bind(id, voterHash, direction, new Date().toISOString())
            .run();
          if (direction === 'up') nextConfirmations += 1;
          else nextDownvotes += 1;
        }

        const { results: voteCounts } = await db
          .prepare('SELECT vote_type, COUNT(*) AS cnt FROM confirmations_log WHERE sighting_id = ? GROUP BY vote_type')
          .bind(id)
          .all();
        let loggedUp = 0;
        let loggedDown = 0;
        for (const vc of voteCounts || []) {
          if (vc.vote_type === 'up') loggedUp = vc.cnt;
          else if (vc.vote_type === 'down') loggedDown = vc.cnt;
        }

        const nextConfidence = computeConfidence(target, loggedUp, loggedDown);
        const nextStatus = nextConfidence >= 55 ? 'verified' : 'unverified';
        const shouldQuarantine =
          target.source !== 'official_stream' && nextDownvotes >= 5 && nextDownvotes > nextConfirmations * 1.5;

        await db
          .prepare('UPDATE sightings SET confirmations = ?, downvotes = ?, confidence = ?, status = ?, quarantined = ? WHERE id = ?')
          .bind(nextConfirmations, nextDownvotes, nextConfidence, nextStatus, shouldQuarantine ? 1 : 0, id)
          .run();

        const updatedRow = await db.prepare('SELECT * FROM sightings WHERE id = ?').bind(id).first();
        return jsonResponse({
          sighting: rowToSighting(updatedRow),
          direction,
          switched,
          quarantined: shouldQuarantine
        });
      }

      // Admin endpoint for pushing verified landmark-by-landmark official stops (protected by ADMIN_TOKEN)
      if (request.method === 'POST' && pathname === '/api/admin/sightings') {
        if (!env.ADMIN_TOKEN) {
          return jsonResponse({ error: 'Admin endpoint disabled (set ADMIN_TOKEN secret).' }, 403);
        }
        if (request.headers.get('x-admin-token') !== env.ADMIN_TOKEN) {
          return jsonResponse({ error: 'Invalid admin token.' }, 401);
        }
        const body = await request.json();
        const items = Array.isArray(body) ? body : Array.isArray(body.sightings) ? body.sightings : [body];
        const { results: existingRows } = await db
          .prepare('SELECT id, city, landmark, lat, lng, timestamp, confidence, proof_url FROM sightings WHERE quarantined = 0')
          .all();
        const inserted = [];
        const skipped = [];

        const distMeters = (lat1, lng1, lat2, lng2) => {
          const R = 6371000;
          const dLat = ((lat2 - lat1) * Math.PI) / 180;
          const dLng = ((lng2 - lng1) * Math.PI) / 180;
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
          return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        };

        for (const item of items) {
          if (!item || !item.id || !item.city || typeof item.lat !== 'number' || typeof item.lng !== 'number') continue;
          const combined = `${item.landmark || ''} ${item.notes || ''} ${item.title || ''}`;
          if (BLOCKED_SAFETY_PATTERNS.some((p) => p.test(combined))) continue;

          const normLandmark = String(item.landmark || item.title || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '');
          const itemTs = new Date(item.timestamp || Date.now()).getTime();
          const duplicate = (existingRows || []).find((ex) => {
            if (ex.id === item.id) return true;
            if ((ex.city || '').toLowerCase() !== String(item.city).toLowerCase()) return false;
            const exNorm = String(ex.landmark || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '');
            const timeDiffHrs = Math.abs(itemTs - new Date(ex.timestamp).getTime()) / 3600_000;
            if (normLandmark && exNorm && (normLandmark === exNorm || normLandmark.includes(exNorm) || exNorm.includes(normLandmark)) && timeDiffHrs < 24) {
              return true;
            }
            return timeDiffHrs < 12 && distMeters(ex.lat, ex.lng, Number(item.lat), Number(item.lng)) < 250;
          });

          if (duplicate) {
            // Upgrade proofUrl or confidence if the new corroborated signal is stronger, without duplicating the pin
            if (item.proofUrl && !duplicate.proof_url) {
              await db.prepare('UPDATE sightings SET proof_url = ? WHERE id = ?').bind(item.proofUrl, duplicate.id).run();
            }
            skipped.push({ id: item.id, duplicateOf: duplicate.id });
            continue;
          }

          const row = await insertSightingD1(db, {
            id: String(item.id).slice(0, 64),
            videoId: item.videoId || null,
            source: item.source || 'official_stream',
            status: item.status || 'verified',
            confidence: typeof item.confidence === 'number' ? item.confidence : 95,
            title: String(item.title || item.landmark || 'Official Stream Stop').slice(0, 140),
            landmark: String(item.landmark || item.title || '').slice(0, 140),
            city: String(item.city).slice(0, 60),
            country: String(item.country || 'Unknown').slice(0, 60),
            countryCode: item.countryCode ? String(item.countryCode).toUpperCase().slice(0, 4) : null,
            lat: Number(item.lat),
            lng: Number(item.lng),
            precision: item.precision || 'landmark',
            radiusMeters: Number(item.radiusMeters || 600),
            timestamp: item.timestamp || new Date().toISOString(),
            proofUrl: item.proofUrl || null,
            reporter: String(item.reporter || 'IShowSpeed Official Stream (Auto-Verified)').slice(0, 60),
            notes: item.notes ? String(item.notes).slice(0, 300) : null,
            confirmations: Number(item.confirmations || 50)
          });
          if (row) {
            inserted.push(row);
            existingRows.push({
              id: row.id,
              city: row.city,
              landmark: row.landmark,
              lat: row.lat,
              lng: row.lng,
              timestamp: row.timestamp,
              confidence: row.confidence,
              proof_url: row.proofUrl
            });
          }
        }
        return jsonResponse({ ok: true, count: inserted.length, skippedCount: skipped.length, skipped, sightings: inserted }, 201);
      }

      const deleteMatch = pathname.match(/^\/api\/sightings\/([^/]+)$/);
      if (request.method === 'DELETE' && deleteMatch) {
        if (!env.ADMIN_TOKEN) {
          return jsonResponse({ error: 'Admin moderation disabled (set ADMIN_TOKEN secret to enable).' }, 403);
        }
        if (request.headers.get('x-admin-token') !== env.ADMIN_TOKEN) {
          return jsonResponse({ error: 'Invalid admin token.' }, 401);
        }
        const id = decodeURIComponent(deleteMatch[1]);
        const info = await db.prepare('DELETE FROM sightings WHERE id = ?').bind(id).run();
        if (!info.meta?.changes) return jsonResponse({ error: 'Sighting not found.' }, 404);
        return jsonResponse({ ok: true, id });
      }

      if (request.method === 'POST' && pathname === '/api/webhooks') {
        const rl = await checkRateLimitD1(db, `webhook:${getClientIp(request)}`, 10, 5 * 60_000);
        if (!rl.allowed) return jsonResponse({ error: `Rate limit reached. Try again in ${rl.retrySec}s.` }, 429);
        const body = await request.json();
        const webhookUrl = String(body.url || '').trim();
        if (!isSafeWebhookUrl(webhookUrl)) {
          return jsonResponse({ error: 'Webhook URL must be a valid public https:// URL.' }, 400);
        }
        const countries = Array.isArray(body.countries)
          ? [...new Set(body.countries.map((c) => String(c).toUpperCase().slice(0, 4)))]
          : [];
        await db
          .prepare(
            `INSERT INTO webhooks (url, countries_json, created_at) VALUES (?, ?, ?)
             ON CONFLICT(url) DO UPDATE SET countries_json = excluded.countries_json`
          )
          .bind(webhookUrl, JSON.stringify(countries), new Date().toISOString())
          .run();
        return jsonResponse({ ok: true, webhook: { url: webhookUrl, countries } });
      }

      if (request.method === 'DELETE' && pathname === '/api/webhooks') {
        const body = await request.json();
        const webhookUrl = String(body.url || '').trim();
        const info = await db.prepare('DELETE FROM webhooks WHERE url = ?').bind(webhookUrl).run();
        return jsonResponse({ ok: true, removed: Boolean(info.meta?.changes) });
      }

      if (request.method === 'POST' && pathname === '/api/webhooks/test') {
        const rl = await checkRateLimitD1(db, `webhook:${getClientIp(request)}`, 5, 5 * 60_000);
        if (!rl.allowed) return jsonResponse({ error: `Rate limit reached. Try again in ${rl.retrySec}s.` }, 429);
        const body = await request.json();
        const webhookUrl = String(body.url || '').trim();
        const message = String(body.message || '⚡ SPEEDTRACKER Live Alert Test — webhook connected!').slice(0, 300);
        if (!isSafeWebhookUrl(webhookUrl)) {
          return jsonResponse({ error: 'Webhook URL must be a valid public https:// URL.' }, 400);
        }
        const result = await sendWebhookPayload(webhookUrl, message);
        if (!result.ok) return jsonResponse({ error: `Webhook returned HTTP ${result.status || 'network error'}` }, 502);
        return jsonResponse({ ok: true, status: result.status });
      }

      // Serve static assets from public/ via Cloudflare Workers Assets
      const assetRes = await env.ASSETS.fetch(request);
      const resHeaders = new Headers(assetRes.headers);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) resHeaders.set(k, v);
      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers: resHeaders
      });
    } catch (err) {
      return jsonResponse({ error: `Server error: ${err.message}` }, 500);
    }
  }
};
