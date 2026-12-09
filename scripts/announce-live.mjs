#!/usr/bin/env node
/**
 * One-shot live-stream announcement trigger for SpeedTracker.
 * Polls https://whereisspeed.pages.dev/api/status (or --url) and posts ONCE
 * via official X API v2 and/or Reddit API the moment IShowSpeed goes LIVE.
 *
 * Usage:
 *   node scripts/announce-live.mjs --dry-run          # Preview exact posts without sending
 *   node scripts/announce-live.mjs --once             # Check once & exit (ideal for cron)
 *   node scripts/announce-live.mjs --watch            # Poll every 90s until live, post once, then exit
 *
 * Credentials are read from environment variables or speedtracker/.env.announce (gitignored).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env.announce');
const LOCK_PATH = path.join(ROOT_DIR, '.announce-sent.json');

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const WATCH_MODE = args.has('--watch');
const FORCE_TEST = args.has('--simulate-live');
const SITE_URL = process.env.SPEEDTRACKER_URL || 'https://whereisspeed.pages.dev';
const REPO_URL = process.env.SPEEDTRACKER_REPO_URL || 'https://github.com/Palmnamu/speedtracker';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) process.env[key] = val;
  }
}

function loadSentLock() {
  try {
    return JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
  } catch {
    return { sentVideoIds: [] };
  }
}

function saveSentLock(lock) {
  fs.writeFileSync(LOCK_PATH, JSON.stringify(lock, null, 2) + '\n', 'utf8');
}

function rfc3986(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function updateEnvValue(filePath, key, newVal) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  let found = false;
  const next = lines.map((line) => {
    if (line.startsWith(`${key}=`)) {
      found = true;
      return `${key}=${newVal}`;
    }
    return line;
  });
  if (!found) next.push(`${key}=${newVal}`);
  fs.writeFileSync(filePath, next.join('\n'), { mode: 0o600 });
}

async function refreshXOAuth2Token() {
  const { X_CLIENT_ID, X_CLIENT_SECRET, X_REFRESH_TOKEN } = process.env;
  if (!X_CLIENT_ID || !X_REFRESH_TOKEN) return null;

  const headers = { 'content-type': 'application/x-www-form-urlencoded' };
  const bodyParams = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: X_REFRESH_TOKEN,
    client_id: X_CLIENT_ID
  });
  if (X_CLIENT_SECRET) {
    headers.authorization = 'Basic ' + Buffer.from(`${X_CLIENT_ID}:${X_CLIENT_SECRET}`).toString('base64');
  }

  const res = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers,
    body: bodyParams
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(`X OAuth2 refresh HTTP ${res.status}: ${JSON.stringify(json)}`);
  }

  process.env.X_OAUTH2_ACCESS_TOKEN = json.access_token;
  updateEnvValue(ENV_PATH, 'X_OAUTH2_ACCESS_TOKEN', json.access_token);
  if (json.refresh_token) {
    process.env.X_REFRESH_TOKEN = json.refresh_token;
    updateEnvValue(ENV_PATH, 'X_REFRESH_TOKEN', json.refresh_token);
  }
  return json.access_token;
}

/**
 * Official X API v2 POST /2/tweets.
 * Prefers OAuth 2.0 User Context (with automatic refresh_token rotation), falls back to OAuth 1.0a.
 */
async function postToX(text) {
  const { X_OAUTH2_ACCESS_TOKEN, X_REFRESH_TOKEN, X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET } = process.env;

  if (X_OAUTH2_ACCESS_TOKEN || X_REFRESH_TOKEN) {
    let token = X_OAUTH2_ACCESS_TOKEN;
    const sendTweet = async (bearer) => {
      const res = await fetch('https://api.x.com/2/tweets', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${bearer}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ text })
      });
      const body = await res.json().catch(() => ({}));
      return { res, body };
    };

    if (!token && X_REFRESH_TOKEN) {
      token = await refreshXOAuth2Token();
    }
    let { res, body } = await sendTweet(token);
    if (res.status === 401 && X_REFRESH_TOKEN) {
      token = await refreshXOAuth2Token();
      ({ res, body } = await sendTweet(token));
    }
    if (!res.ok) throw new Error(`X API HTTP ${res.status}: ${JSON.stringify(body)}`);
    return { ok: true, id: body.data?.id };
  }

  if (!X_API_KEY || !X_API_SECRET || !X_ACCESS_TOKEN || !X_ACCESS_SECRET) {
    return { skipped: true, reason: 'X API env vars not configured' };
  }

  const url = 'https://api.x.com/2/tweets';
  const oauthParams = {
    oauth_consumer_key: X_API_KEY,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: X_ACCESS_TOKEN,
    oauth_version: '1.0'
  };

  const paramString = Object.keys(oauthParams)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(oauthParams[k])}`)
    .join('&');

  const baseString = `POST&${rfc3986(url)}&${rfc3986(paramString)}`;
  const signingKey = `${rfc3986(X_API_SECRET)}&${rfc3986(X_ACCESS_SECRET)}`;
  oauthParams.oauth_signature = crypto.createHmac('sha1', signingKey).update(baseString).digest('base64');

  const authHeader =
    'OAuth ' +
    Object.keys(oauthParams)
      .sort()
      .map((k) => `${rfc3986(k)}="${rfc3986(oauthParams[k])}"`)
      .join(', ');

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      authorization: authHeader,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ text })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`X API HTTP ${res.status}: ${JSON.stringify(body)}`);
  return { ok: true, id: body.data?.id };
}

/**
 * Official Reddit API OAuth2 script app submission (one-shot, no spam).
 */
async function postToReddit({ subreddit, title, text }) {
  const { REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET, REDDIT_USERNAME, REDDIT_PASSWORD } = process.env;
  if (!REDDIT_CLIENT_ID || !REDDIT_CLIENT_SECRET || !REDDIT_USERNAME || !REDDIT_PASSWORD) {
    return { skipped: true, reason: 'Reddit API env vars not configured' };
  }

  const basic = Buffer.from(`${REDDIT_CLIENT_ID}:${REDDIT_CLIENT_SECRET}`).toString('base64');
  const tokenRes = await fetch('https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: {
      authorization: `Basic ${basic}`,
      'user-agent': `SpeedTrackerAnnouncer/1.2 by u/${REDDIT_USERNAME}`,
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'password',
      username: REDDIT_USERNAME,
      password: REDDIT_PASSWORD
    })
  });
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(`Reddit OAuth HTTP ${tokenRes.status}: ${JSON.stringify(tokenJson)}`);
  }

  const submitRes = await fetch('https://oauth.reddit.com/api/submit', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${tokenJson.access_token}`,
      'user-agent': `SpeedTrackerAnnouncer/1.2 by u/${REDDIT_USERNAME}`,
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      api_type: 'json',
      kind: 'self',
      sr: subreddit,
      title,
      text
    })
  });
  const submitJson = await submitRes.json();
  const errors = submitJson?.json?.errors;
  if (!submitRes.ok || (Array.isArray(errors) && errors.length > 0)) {
    throw new Error(`Reddit submit failed: ${JSON.stringify(submitJson)}`);
  }
  return { ok: true, url: submitJson?.json?.data?.url };
}

function buildPosts(live) {
  const loc = live.detectedLocation;
  const place =
    loc && loc.precision === 'city' && !String(loc.city).includes('TBD')
      ? `${loc.city}, ${loc.country}`
      : loc?.country || 'his Asia Tour';
  const streamTitle = live.title || 'IShowSpeed IRL Stream';

  const tweetText = [
    `🔴 IShowSpeed is LIVE in ${place}!`,
    ``,
    `Built an open-source Spidey-Tracker-style live map for his Asia Tour (safety-blurred, EN/中文):`,
    `🗺️ ${SITE_URL}`,
    `💻 PRs welcome: ${REPO_URL}`,
    ``,
    `#IShowSpeed #SpeedAsiaTour #SpideyTracker`
  ].join('\n');

  const redditTitle = `Speed is LIVE in ${place} — I built an open-source Spidey-Tracker-style live map for his 13-country Asia Tour!`;
  const redditBody = [
    `IShowSpeed just went live (**${streamTitle}**)!`,
    ``,
    `Inspired by Ned's Spidey Tracker from *Spider-Man: Brand New Day*, I built a live public map tracking his Asia Tour:`,
    ``,
    `- **Live radar:** ${SITE_URL}`,
    `- **GitHub (contributions & PRs welcome!):** ${REPO_URL}`,
    ``,
    `**Features:**`,
    `- Auto-detects live streams, countdowns & new city stops`,
    `- Step-by-step **Route Replay** (Shanghai + Hangzhou stops already mapped)`,
    `- **Confidence %** scoring with community upvote/downvote verification`,
    `- **Safety guardrails:** public landmarks only, hotels/addresses blocked, community pins auto-blurred ~1.5 km so it can't be used to mob him`,
    `- Bilingual **EN / 中文** + Dark/Light theme + zero npm runtime dependencies`,
    ``,
    `Would love sighting tips, feedback, or PRs on GitHub as he tours the rest of Asia!`
  ].join('\n');

  return { tweetText, redditTitle, redditBody };
}

async function checkAndAnnounce() {
  const res = await fetch(`${SITE_URL}/api/status`);
  if (!res.ok) throw new Error(`Status HTTP ${res.status}`);
  const data = await res.json();
  const live = FORCE_TEST
    ? {
        mode: 'live',
        videoId: 'simulated-live-test',
        title: data.telemetry?.live?.title || 'irl stream in China 🇨🇳 (English Subtitles)',
        detectedLocation: data.telemetry?.live?.detectedLocation || { city: 'China', country: 'China' }
      }
    : data.telemetry?.live;

  if (!live || live.mode !== 'live') {
    console.log(`[${new Date().toISOString()}] Status is "${live?.mode || 'offline'}" — waiting for LIVE.`);
    return false;
  }

  const lock = loadSentLock();
  const videoKey = live.videoId || `live-${new Date().toISOString().slice(0, 10)}`;
  if (!DRY_RUN && lock.sentVideoIds.includes(videoKey)) {
    console.log(`[${new Date().toISOString()}] Already announced video ${videoKey}. Skipping.`);
    return true;
  }

  const { tweetText, redditTitle, redditBody } = buildPosts(live);
  const subreddit = process.env.REDDIT_SUBREDDIT || 'Ishowspeed';

  if (DRY_RUN) {
    console.log('=== DRY RUN — X POST ===\n' + tweetText);
    console.log('\n=== DRY RUN — REDDIT (r/' + subreddit + ') ===\nTITLE: ' + redditTitle + '\n\n' + redditBody);
    return true;
  }

  const [xResult, redditResult] = await Promise.allSettled([
    postToX(tweetText),
    postToReddit({ subreddit, title: redditTitle, text: redditBody })
  ]);

  console.log('X result:', xResult.status === 'fulfilled' ? xResult.value : xResult.reason.message);
  console.log('Reddit result:', redditResult.status === 'fulfilled' ? redditResult.value : redditResult.reason.message);

  lock.sentVideoIds.push(videoKey);
  saveSentLock(lock);
  return true;
}

loadEnvFile(ENV_PATH);

if (WATCH_MODE && !DRY_RUN) {
  console.log(`Watching ${SITE_URL} every 90s until IShowSpeed goes LIVE...`);
  const loop = async () => {
    try {
      const done = await checkAndAnnounce();
      if (done) process.exit(0);
    } catch (err) {
      console.error('Check error:', err.message);
    }
  };
  await loop();
  setInterval(loop, 90_000);
} else {
  await checkAndAnnounce();
}
