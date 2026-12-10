import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  ASIA_TOUR_2026_COUNTRIES,
  KNOWN_CITIES,
  detectLocationFromText
} from './data/locations.mjs';
import { createStore } from './data/store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const SEED_JSON_PATH = path.join(__dirname, 'data', 'sightings.json');
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'speedtracker.db');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3456);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const STARTED_AT = new Date().toISOString();

const store = createStore({ dbPath: DB_PATH, seedJsonPath: SEED_JSON_PATH });

// Sliding-window in-memory rate limiter per IP & bucket
const rateBuckets = new Map();
function checkRateLimit(key, limit, windowMs) {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= limit) {
    const retrySec = Math.ceil((windowMs - (now - timestamps[0])) / 1000);
    return { allowed: false, retrySec };
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return { allowed: true, remaining: limit - timestamps.length };
}

function getClientIp(req) {
  if (process.env.TRUST_PROXY === '1') {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

function getVoterHash(req) {
  // Hash strictly by server-seen IP so incognito/header rotation cannot bypass vote dedupe
  const ip = getClientIp(req);
  return crypto.createHash('sha256').update(`vote-v1:${ip}`).digest('hex').slice(0, 24);
}
const CHANNEL_ID = 'UCWsDFcIhY2DBi3GB5uykGXA';
const YOUTUBE_RSS_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const YOUTUBE_LIVE_URL = `https://www.youtube.com/channel/${CHANNEL_ID}/live`;
const BILIBILI_ROOM_ID = '1864382878';
const BILIBILI_LIVE_API_URL = `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${BILIBILI_ROOM_ID}`;

// Multi-source public signal feeds (zero API keys required)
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

// Safety filter: reject reports attempting to leak private/doxxing locations
const BLOCKED_SAFETY_PATTERNS = [
  /\bhotel\s*(room|suite|floor|lobby|address|name)\b/i,
  /\b(room\s*#?\d+|suite\s*#?\d+)\b/i,
  /\bhome\s*address\b/i,
  /\bprivate\s*(residence|house|apartment|jet|plane)\b/i,
  /\b(license\s*plate|plate\s*number|tail\s*number|flight\s*number)\b/i,
  /\b(doxx|swat|track\s*his\s*phone|airtag)\b/i
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

let telemetryCache = {
  fetchedAt: 0,
  data: null
};
let inFlightTelemetry = null;

const embedCheckCache = new Map();
const sseClients = new Set();
let lastLiveBroadcastKey = null;

function broadcastSse(eventName, payload) {
  if (sseClients.size === 0) return;
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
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

async function checkYoutubeEmbeddable(videoId) {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return { videoId, status: 'INVALID', playable: false };
  }
  const cached = embedCheckCache.get(videoId);
  if (cached && Date.now() - cached.checkedAt < 10 * 60_000) {
    return cached.result;
  }
  try {
    const res = await fetch(`https://www.youtube.com/embed/${videoId}`, {
      headers: {
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        referer: 'http://127.0.0.1:3456/'
      },
      signal: AbortSignal.timeout(8_000)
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
    embedCheckCache.set(videoId, { checkedAt: Date.now(), result });
    return result;
  } catch {
    return { videoId, status: 'UNKNOWN', playable: true, upcoming: false };
  }
}

async function sendWebhookPayload(webhookUrl, message) {
  if (!isSafeWebhookUrl(webhookUrl)) return { ok: false, status: 400 };
  const payload = webhookUrl.includes('discord.com/api/webhooks')
    ? { content: message, username: 'SPEEDTRACKER Radar' }
    : { text: message, source: 'speedtracker', timestamp: new Date().toISOString() };

  try {
    const hookRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000)
    });
    return { ok: hookRes.ok, status: hookRes.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

async function dispatchServerWebhooks({ countryCode, message, isLiveEvent = false }) {
  const hooks = store.listWebhooks();
  if (!hooks.length) return;
  const targets = hooks.filter((h) => {
    if (isLiveEvent && h.countries.length === 0) return true;
    if (countryCode && h.countries.includes(countryCode.toUpperCase())) return true;
    return false;
  });
  await Promise.allSettled(targets.map((h) => sendWebhookPayload(h.url, message)));
}

function extractYoutubeId(url = '') {
  const m =
    url.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
    url.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/) ||
    url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

const proofFreshnessCache = new Map();
/**
 * Anti-repost guard: verifies YouTube proof clips aren't recycled old footage (>72h old).
 */
async function checkYoutubeProofFreshness(proofUrl) {
  const videoId = extractYoutubeId(proofUrl);
  if (!videoId) return { ok: true };
  if (proofFreshnessCache.has(videoId)) return proofFreshnessCache.get(videoId);

  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: { 'user-agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6_000)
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
        const result =
          ageHours > 72
            ? { ok: false, publishDate: cleaned, ageHours: Math.round(ageHours) }
            : { ok: true, publishDate: cleaned };
        proofFreshnessCache.set(videoId, result);
        return result;
      }
    }
  } catch {
    // Non-fatal network error -> allow submission
  }
  return { ok: true };
}

/**
 * Worldwide geocoding fallback using OpenStreetMap Nominatim, permanently cached in SQLite.
 */
async function geocodeCityWithFallback(cityQuery) {
  const curated = detectLocationFromText(cityQuery);
  if (curated && curated.precision === 'city') return curated;

  const cleanQuery = String(cityQuery || '').trim();
  if (!cleanQuery) return curated;

  const cached = store.getGeocodeCache(cleanQuery);
  if (cached) return cached;

  try {
    const u = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(cleanQuery)}`;
    const res = await fetch(u, {
      headers: {
        'user-agent': 'SpeedTracker/1.1 (public fan radar)',
        'accept-language': 'en'
      },
      signal: AbortSignal.timeout(7_000)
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
        store.setGeocodeCache(cleanQuery, result);
        return result;
      }
    }
  } catch {
    // fallback to curated country match if Nominatim unavailable
  }

  return curated;
}

const tileCache = new Map();

async function fetchMapTile(lang, z, x, y) {
  const key = `${lang}:${z}:${x}:${y}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const esriUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
  const osmUrl = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  const candidates = lang === 'zh' ? [osmUrl, esriUrl] : [esriUrl, osmUrl];

  for (const tileUrl of candidates) {
    try {
      const r = await fetch(tileUrl, {
        headers: { 'user-agent': 'SpeedTracker/1.2 (https://whereisspeed.pages.dev)' },
        signal: AbortSignal.timeout(7_000)
      });
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer());
        const contentType = r.headers.get('content-type') || 'image/png';
        const entry = { buf, contentType };
        if (tileCache.size >= 400) {
          const firstKey = tileCache.keys().next().value;
          tileCache.delete(firstKey);
        }
        tileCache.set(key, entry);
        return entry;
      }
    } catch {
      // try fallback
    }
  }
  return null;
}

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'SAMEORIGIN',
  'referrer-policy': 'strict-origin-when-cross-origin'
};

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

function parseGoogleNewsRss(xml) {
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
      items.push({
        id: `news-${crypto.createHash('sha1').update(link).digest('hex').slice(0, 10)}`,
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

function getCachedPlayableClips(ytCandidates) {
  const ready = [];
  for (const c of ytCandidates) {
    const cached = embedCheckCache.get(c.videoId);
    if (cached && cached.result.playable) {
      ready.push(buildClipObj(c));
    }
  }
  return ready.slice(0, 7);
}

function warmPlayableClipsInBackground(ytCandidates) {
  const uncached = ytCandidates.filter((c) => {
    const entry = embedCheckCache.get(c.videoId);
    return !entry || Date.now() - entry.checkedAt >= 10 * 60_000;
  });
  if (!uncached.length) return;

  Promise.allSettled(uncached.map((c) => checkYoutubeEmbeddable(c.videoId))).then(() => {
    if (telemetryCache.data) {
      telemetryCache.data.playableClips = getCachedPlayableClips(ytCandidates);
    }
  });
}

async function fetchYoutubeTelemetry(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && telemetryCache.data && now - telemetryCache.fetchedAt < CACHE_TTL_MS) {
    return telemetryCache.data;
  }
  if (inFlightTelemetry) {
    return inFlightTelemetry;
  }

  inFlightTelemetry = (async () => {
    try {
      return await _runTelemetryFetch(now);
    } finally {
      inFlightTelemetry = null;
    }
  })();

  return inFlightTelemetry;
}

async function _runTelemetryFetch(now) {

  const headers = {
    'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'accept-language': 'en-US,en;q=0.9',
    cookie: 'SOCS=CAI'
  };

  let liveState = {
    mode: 'offline', // 'live' | 'upcoming' | 'offline'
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
      fetch(YOUTUBE_LIVE_URL, { headers, signal: AbortSignal.timeout(10_000) }),
      fetch(YOUTUBE_RSS_URL, { headers, signal: AbortSignal.timeout(10_000) }),
      fetch(BILIBILI_LIVE_API_URL, {
        headers: { 'user-agent': headers['user-agent'], referer: 'https://live.bilibili.com/' },
        signal: AbortSignal.timeout(8_000)
      }),
      ...EXTRA_FEEDS.map((f) => fetch(f.url, { headers, signal: AbortSignal.timeout(10_000) }))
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

    // Parse extra multi-source feeds (Live Speedy, Speedy Boykins, Google News)
    for (let i = 0; i < EXTRA_FEEDS.length; i++) {
      const feed = EXTRA_FEEDS[i];
      const res = extraResults[i];
      if (res.status === 'fulfilled' && res.value.ok) {
        const xml = await res.value.text();
        feedHealth.push({ id: feed.id, name: feed.name, ok: true });
        if (feed.type === 'youtube_rss') {
          const vids = parseRssEntries(xml).slice(0, 6);
          for (const v of vids) {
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
          const articles = parseGoogleNewsRss(xml).slice(0, 8);
          for (const a of articles) {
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

    if (liveRes.status === 'rejected' && rssRes.status === 'rejected') {
      fetchError = 'Could not reach YouTube right now (showing cached/seeded data).';
    }
  } catch (err) {
    fetchError = `Telemetry fetch warning: ${err.message}`;
  }

  signals.sort((a, b) => new Date(b.published) - new Date(a.published));

  // Auto-ingest newly discovered completed/live IRL streams from Official RSS into SQLite (city-level only)
  let modified = false;
  for (const vid of recentVideos) {
    if (liveState.mode === 'upcoming' && vid.videoId === liveState.videoId) continue;
    const isIrl = /\birl\b|\bstream\b/i.test(vid.title);
    if (!isIrl || !vid.location || vid.location.precision !== 'city') continue;
    const id = `yt-${vid.videoId}`;
    if (!store.hasVideoOrId(id, vid.videoId)) {
      store.insert({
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
      modified = true;
    }
  }

  // Also auto-ingest genuinely NEW city detections from recent (<72h) multi-source signals
  const cutoffMs = now - 72 * 3600 * 1000;
  for (const sig of signals) {
    if (sig.sourceId === 'yt_official') continue;
    if (!sig.location || sig.location.precision !== 'city') continue;
    if (new Date(sig.published).getTime() < cutoffMs) continue;
    if (store.hasCity(sig.location.city)) continue;
    if (store.get(sig.id)) continue;

    const blurred = applySafetyBlur(sig.location.lat, sig.location.lng);
    store.insert({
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
    modified = true;
  }

  // Auto-pin active LIVE stream location (with safety blur when live)
  if (liveState.mode === 'live' && liveState.videoId && liveState.detectedLocation) {
    const livePinId = `live-${liveState.videoId}`;
    const existingLive = store.get(livePinId);
    const loc = liveState.detectedLocation;
    if (!existingLive) {
      const blurred = applySafetyBlur(loc.lat, loc.lng);
      store.insert({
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
        notes: 'Live stream detected automatically. Coordinates blurred to city/district zone for crowd safety.',
        confirmations: 100
      });
      modified = true;
    } else if (existingLive.city !== loc.city && loc.precision === 'city') {
      const blurred = applySafetyBlur(loc.lat, loc.lng);
      store.updateLiveLocation(livePinId, {
        city: loc.city,
        country: loc.country,
        countryCode: loc.countryCode,
        lat: blurred.lat,
        lng: blurred.lng,
        landmark: `🔴 LIVE NOW · ${loc.city} Area (Safety Blurred)`,
        timestamp: new Date().toISOString()
      });
      modified = true;
    }
  }

  // Build dynamic Quick-Play playable clips list WITHOUT blocking /api/status on 10 embed fetches
  const ytCandidates = [];
  const seenClipIds = new Set();
  for (const sig of signals) {
    if (sig.kind !== 'youtube' || !sig.videoId || seenClipIds.has(sig.videoId)) continue;
    if (liveState.mode === 'upcoming' && sig.videoId === liveState.videoId) continue;
    seenClipIds.add(sig.videoId);
    ytCandidates.push(sig);
    if (ytCandidates.length >= 10) break;
  }

  // Use cached embed checks immediately and warm any missing ones in the background
  warmPlayableClipsInBackground(ytCandidates);
  const cachedPlayable = getCachedPlayableClips(ytCandidates);
  const playableClips = cachedPlayable.length ? cachedPlayable : ytCandidates.slice(0, 6).map(buildClipObj);

  const hadPrevious = Boolean(telemetryCache.data);
  const data = {
    checkedAt: new Date().toISOString(),
    live: liveState,
    bilibiliLive,
    recentVideos,
    signals: signals.slice(0, 24),
    playableClips,
    feedHealth,
    fetchError
  };

  telemetryCache = {
    fetchedAt: now,
    data
  };

  // Broadcast live-status transitions to all SSE subscribers + 24/7 server-side webhooks
  const liveKey = `${liveState.mode}:${liveState.videoId || ''}:${liveState.detectedLocation?.city || ''}`;
  if (!hadPrevious) {
    broadcastSse('telemetry_ready', { checkedAt: data.checkedAt });
  } else if (lastLiveBroadcastKey !== null && liveKey !== lastLiveBroadcastKey) {
    broadcastSse('live_change', {
      live: liveState,
      checkedAt: data.checkedAt
    });
    if (liveState.mode === 'live') {
      dispatchServerWebhooks({
        countryCode: liveState.detectedLocation?.countryCode || null,
        isLiveEvent: true,
        message: `🔴 ISHOWSPEED IS LIVE NOW!\n${liveState.title || 'Live IRL Stream'}\n${liveState.videoUrl || ''}`
      }).catch(() => {});
    }
  }
  lastLiveBroadcastKey = liveKey;

  if (modified) {
    broadcastSse('sightings_updated', { reason: 'auto_sync', count: store.count() });
  }

  return data;
}

function computeTourProgress(sightings) {
  const visitedMap = new Map();
  for (const s of sightings) {
    if (s.status === 'verified' && s.countryCode) {
      const existing = visitedMap.get(s.countryCode);
      if (!existing || new Date(s.timestamp) > new Date(existing.lastSeen)) {
        visitedMap.set(s.countryCode, {
          lastSeen: s.timestamp,
          city: s.city
        });
      }
    }
  }

  const countries = ASIA_TOUR_2026_COUNTRIES.map((c) => {
    const visit = visitedMap.get(c.code);
    return {
      ...c,
      visited: Boolean(visit),
      lastCity: visit?.city || null,
      lastSeen: visit?.lastSeen || null
    };
  });

  return {
    name: 'Asia Tour Part 2 (Dec 2026)',
    visitedCount: countries.filter((c) => c.visited).length,
    totalCount: countries.length,
    countries
  };
}

/**
 * Applies a ~1.2km district-level blur to community-submitted coordinates
 * so SpeedTracker cannot be used to pinpoint exact private locations in real time.
 */
function applySafetyBlur(lat, lng) {
  const jitterLat = (Math.random() - 0.5) * 0.014; // ~±750m
  const jitterLng = (Math.random() - 0.5) * 0.014;
  return {
    lat: Number((lat + jitterLat).toFixed(4)),
    lng: Number((lng + jitterLng).toFixed(4))
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Payload too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  return raw ? JSON.parse(raw) : {};
}

async function serveStatic(reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) throw new Error('Not a file');
    const ext = path.extname(resolved);
    const content = await fs.readFile(resolved);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'content-type': MIME_TYPES[ext] || 'application/octet-stream',
      'cache-control': 'no-cache'
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    // Real-time Server-Sent Events (SSE) stream for live multi-client updates
    if (req.method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no'
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString(), clients: sseClients.size + 1 })}\n\n`);
      sseClients.add(res);

      const hb = setInterval(() => {
        try {
          res.write(`: heartbeat ${Date.now()}\n\n`);
        } catch {
          clearInterval(hb);
          sseClients.delete(res);
        }
      }, 25_000);

      req.on('close', () => {
        clearInterval(hb);
        sseClients.delete(res);
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        version: '1.2.0',
        startedAt: STARTED_AT,
        uptimeSec: Math.round(process.uptime()),
        sightingsCount: store.count(),
        sseClients: sseClients.size,
        webhooksCount: store.listWebhooks().length,
        storage: 'sqlite'
      });
    }

    const tileMatch = pathname.match(/^\/api\/tiles\/(en|zh)\/(\d{1,2})\/(\d+)\/(\d+)$/);
    if (req.method === 'GET' && tileMatch) {
      const [, lang, zStr, xStr, yStr] = tileMatch;
      const z = Number(zStr);
      const x = Number(xStr);
      const y = Number(yStr);
      if (z < 0 || z > 19 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
        res.writeHead(400);
        res.end('Invalid tile coordinates');
        return;
      }
      const tile = await fetchMapTile(lang, z, x, y);
      if (!tile) {
        res.writeHead(502);
        res.end('Tile unavailable');
        return;
      }
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'content-type': tile.contentType,
        'cache-control': 'public, max-age=86400'
      });
      res.end(tile.buf);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/webhooks') {
      const rl = checkRateLimit(`webhook:${getClientIp(req)}`, 10, 5 * 60_000);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: `Rate limit reached. Try again in ${rl.retrySec}s.` });
      }
      const body = await readJsonBody(req);
      const webhookUrl = String(body.url || '').trim();
      if (!isSafeWebhookUrl(webhookUrl)) {
        return sendJson(res, 400, {
          error: 'Webhook URL must be a valid public https:// URL (Discord, Slack, or custom endpoint).'
        });
      }
      const saved = store.upsertWebhook(webhookUrl, body.countries || []);
      return sendJson(res, 200, { ok: true, webhook: saved });
    }

    if (req.method === 'DELETE' && pathname === '/api/webhooks') {
      const body = await readJsonBody(req);
      const webhookUrl = String(body.url || '').trim();
      const removed = store.deleteWebhook(webhookUrl);
      return sendJson(res, 200, { ok: true, removed });
    }

    if (req.method === 'POST' && pathname === '/api/webhooks/test') {
      const rl = checkRateLimit(`webhook:${getClientIp(req)}`, 5, 5 * 60_000);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: `Rate limit reached. Try again in ${rl.retrySec}s.` });
      }
      const body = await readJsonBody(req);
      const webhookUrl = String(body.url || '').trim();
      const message = String(body.message || '⚡ SPEEDTRACKER Live Alert Test — webhook connected!').slice(0, 300);

      if (!isSafeWebhookUrl(webhookUrl)) {
        return sendJson(res, 400, {
          error: 'Webhook URL must be a valid public https:// URL (Discord, Slack, or custom endpoint).'
        });
      }

      const result = await sendWebhookPayload(webhookUrl, message);
      if (!result.ok) {
        return sendJson(res, 502, { error: `Webhook returned HTTP ${result.status || 'network error'}` });
      }
      return sendJson(res, 200, { ok: true, status: result.status });
    }

    if (req.method === 'GET' && pathname === '/api/status') {
      const force = url.searchParams.get('refresh') === '1';
      let telemetry;
      if (force) {
        telemetry = await fetchYoutubeTelemetry(true);
      } else if (telemetryCache.data) {
        telemetry = telemetryCache.data;
        // Stale-While-Revalidate: return cached data instantly (<5ms) and refresh in background if >60s old
        if (Date.now() - telemetryCache.fetchedAt >= CACHE_TTL_MS) {
          fetchYoutubeTelemetry(true).catch(() => {});
        }
      } else {
        // Cold start: kick off background warmup and return SQLite sightings instantly (<5ms)
        fetchYoutubeTelemetry(true).catch(() => {});
        telemetry = {
          checkedAt: new Date().toISOString(),
          live: { mode: 'offline', title: null, videoUrl: null, videoId: null, scheduledStartUnix: null, concurrentViewers: null, detectedLocation: null },
          recentVideos: [],
          signals: [],
          playableClips: [],
          feedHealth: [],
          fetchError: null,
          warming: true
        };
      }
      const sightings = store.list();

      const latestVerified =
        sightings.find((s) => (s.confidence ?? (s.status === 'verified' ? 90 : 40)) >= 85) ||
        sightings.find((s) => s.status === 'verified') ||
        sightings[0] ||
        null;

      // Determine best "Current Fix"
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

      return sendJson(res, 200, {
        telemetry,
        currentFix,
        tourProgress: computeTourProgress(sightings),
        sightings
      });
    }

    if (req.method === 'GET' && pathname === '/api/embed-check') {
      const vid = url.searchParams.get('v') || '';
      const check = await checkYoutubeEmbeddable(vid);
      return sendJson(res, 200, check);
    }

    if (req.method === 'GET' && pathname === '/api/locations') {
      return sendJson(res, 200, {
        countries: ASIA_TOUR_2026_COUNTRIES,
        cities: KNOWN_CITIES
      });
    }

    if (req.method === 'GET' && pathname === '/api/sightings') {
      return sendJson(res, 200, { sightings: store.list() });
    }

    if (req.method === 'POST' && pathname === '/api/sightings') {
      const rl = checkRateLimit(`submit:${getClientIp(req)}`, 5, 10 * 60_000);
      if (!rl.allowed) {
        return sendJson(res, 429, {
          error: `Anti-spam limit: max 5 sighting reports per 10 minutes. Try again in ${rl.retrySec}s.`
        });
      }
      const body = await readJsonBody(req);
      const cityInput = String(body.city || '').trim();
      const landmark = String(body.landmark || '').trim().slice(0, 120);
      const notes = String(body.notes || '').trim().slice(0, 280);
      const reporter = String(body.reporter || 'Anonymous Spotter').trim().slice(0, 40) || 'Anonymous Spotter';
      const proofUrl = String(body.proofUrl || '').trim().slice(0, 300);

      if (!cityInput && (typeof body.lat !== 'number' || typeof body.lng !== 'number')) {
        return sendJson(res, 400, { error: 'Please choose a city or click a point on the map.' });
      }
      if (!landmark) {
        return sendJson(res, 400, { error: 'Please enter a public landmark or district name.' });
      }

      // Safety guardrail check
      const combinedText = `${landmark} ${notes} ${cityInput}`;
      for (const pattern of BLOCKED_SAFETY_PATTERNS) {
        if (pattern.test(combinedText)) {
          return sendJson(res, 400, {
            error: 'Blocked by Safety Guardrail: Only public landmarks/districts are allowed (no hotels, private addresses, flights, or plates).'
          });
        }
      }

      if (proofUrl && !/^https?:\/\/.+/i.test(proofUrl)) {
        return sendJson(res, 400, { error: 'Proof link must start with http:// or https://' });
      }

      // Anti-repost guard: reject YouTube proof links older than 72 hours
      if (proofUrl) {
        const freshness = await checkYoutubeProofFreshness(proofUrl);
        if (!freshness.ok) {
          return sendJson(res, 400, {
            error: `Anti-repost check: That YouTube clip was published on ${freshness.publishDate} (>72h old). Please link recent footage.`
          });
        }
      }

      // Resolve location (curated Asia list -> cached SQLite Nominatim -> live Nominatim fallback)
      const matched = await geocodeCityWithFallback(cityInput);
      const hasCoords = typeof body.lat === 'number' && typeof body.lng === 'number' &&
        Number.isFinite(body.lat) && Number.isFinite(body.lng) &&
        Math.abs(body.lat) <= 90 && Math.abs(body.lng) <= 180;

      const rawLat = hasCoords ? body.lat : matched?.lat;
      const rawLng = hasCoords ? body.lng : matched?.lng;

      if (typeof rawLat !== 'number' || typeof rawLng !== 'number') {
        return sendJson(res, 400, {
          error: 'Could not geocode that city automatically. Pick a known city from the list or click directly on the map.'
        });
      }

      // Apply district-level safety blur for community reports
      const blurred = applySafetyBlur(rawLat, rawLng);

      const initialConfidence = proofUrl ? 55 : 35;
      const newSighting = {
        id: `spot-${crypto.randomBytes(5).toString('hex')}`,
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
      };

      const created = store.insert(newSighting);
      broadcastSse('sighting_created', { sighting: created });

      if (created.countryCode) {
        dispatchServerWebhooks({
          countryCode: created.countryCode,
          message: `📍 New SpeedTracker sighting in ${created.city}, ${created.country}: ${created.landmark} (${created.confidence}% confidence)`
        }).catch(() => {});
      }

      return sendJson(res, 201, { sighting: created });
    }

    const deleteMatch = pathname.match(/^\/api\/sightings\/([^/]+)$/);
    if (req.method === 'DELETE' && deleteMatch) {
      if (!ADMIN_TOKEN) {
        return sendJson(res, 403, { error: 'Admin moderation disabled (set ADMIN_TOKEN env var to enable).' });
      }
      const token = String(req.headers['x-admin-token'] || '');
      if (token !== ADMIN_TOKEN) {
        return sendJson(res, 401, { error: 'Invalid admin token.' });
      }
      const id = decodeURIComponent(deleteMatch[1]);
      const deleted = store.delete(id);
      if (!deleted) {
        return sendJson(res, 404, { error: 'Sighting not found.' });
      }
      broadcastSse('sightings_updated', { reason: 'admin_delete', id });
      return sendJson(res, 200, { ok: true, id });
    }

    const voteMatch = pathname.match(/^\/api\/sightings\/([^/]+)\/(vote|confirm)$/);
    if (req.method === 'POST' && voteMatch) {
      const rl = checkRateLimit(`vote:${getClientIp(req)}`, 20, 10 * 60_000);
      if (!rl.allowed) {
        return sendJson(res, 429, {
          error: `Voting rate limit reached. Try again in ${rl.retrySec}s.`
        });
      }
      const id = decodeURIComponent(voteMatch[1]);
      const action = voteMatch[2];
      let direction = 'up';
      if (action === 'vote') {
        const body = await readJsonBody(req);
        direction = body.direction === 'down' ? 'down' : 'up';
      }
      const voterHash = getVoterHash(req);
      const result = store.vote(id, voterHash, direction);
      if (result.error === 'NOT_FOUND') {
        return sendJson(res, 404, { error: 'Sighting not found.' });
      }
      if (result.error === 'DUPLICATE_VOTE') {
        return sendJson(res, 409, {
          error: `You already ${direction === 'down' ? 'downvoted' : 'confirmed'} this sighting.`,
          sighting: result.sighting
        });
      }
      broadcastSse('sighting_confirmed', {
        sighting: result.sighting,
        direction: result.direction,
        quarantined: result.quarantined
      });
      return sendJson(res, 200, {
        sighting: result.sighting,
        direction: result.direction,
        switched: result.switched,
        quarantined: result.quarantined
      });
    }

    if (req.method === 'GET') {
      return await serveStatic(pathname, res);
    }

    res.writeHead(405);
    res.end('Method not allowed');
  } catch (err) {
    console.error('Server error:', err);
    return sendJson(res, 500, { error: 'Internal server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`⚡ SPEEDTRACKER v1.1 running at http://${HOST}:${PORT} (SQLite: ${DB_PATH})`);
  // Warm telemetry cache immediately on startup so first browser reload is instant (<5ms)
  fetchYoutubeTelemetry(true).catch(() => {});
  // Background telemetry poller (runs every 65s whenever any browser OR 24/7 server webhook is active)
  setInterval(() => {
    if (sseClients.size > 0 || store.listWebhooks().length > 0) {
      fetchYoutubeTelemetry(true).catch(() => {});
    }
  }, 65_000);
});

process.on('SIGTERM', () => {
  store.close();
  process.exit(0);
});
