/* SPEEDTRACKER MVP v0.1 Frontend */

function loadWatchlist() {
  try {
    const raw = JSON.parse(localStorage.getItem('speedtracker_watchlist') || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function loadVotesMap() {
  try {
    const raw = JSON.parse(localStorage.getItem('speedtracker_votes_map') || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

const urlParams = new URLSearchParams(window.location.search);

function detectInitialLang() {
  const paramLang = urlParams.get('lang');
  if (paramLang === 'zh' || paramLang === 'en') return paramLang;
  const saved = localStorage.getItem('speedtracker_lang');
  if (saved === 'zh' || saved === 'en') return saved;
  return (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

function detectInitialTheme() {
  const paramTheme = urlParams.get('theme');
  if (paramTheme === 'light' || paramTheme === 'dark') return paramTheme;
  const saved = localStorage.getItem('speedtracker_theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return 'dark';
}

const state = {
  lang: detectInitialLang(),
  theme: detectInitialTheme(),
  data: null,
  minConfidence: Number(urlParams.get('minConf') || 0) || 0,
  searchQuery: '',
  tiers: {
    high: true,
    medium: true,
    low: true
  },
  showPinLabels: false,
  selectedJump: 'latest',
  notifyArmed: localStorage.getItem('speedtracker_notify') === '1',
  notifiedLiveVideoId: null,
  watchlist: loadWatchlist(),
  votesMap: loadVotesMap(),
  webhookUrl: localStorage.getItem('speedtracker_webhook') || '',
  pendingDeepLinkPin: urlParams.get('pin') || null,
  pendingDeepLinkCity: urlParams.get('city') || null,
  pickingPin: false,
  pickedCoords: null,
  countdownTimer: null,
  initialCentered: false,
  replay: {
    active: false,
    playing: false,
    stops: [],
    index: 0,
    speed: 1,
    timer: null
  }
};

function dict() {
  const all = window.SPEED_I18N || {};
  return all[state.lang] || all.en || {};
}

function t(key, ...args) {
  const val = dict()[key];
  if (typeof val === 'function') return val(...args);
  if (val !== undefined) return val;
  const fb = (window.SPEED_I18N?.en || {})[key];
  return typeof fb === 'function' ? fb(...args) : fb ?? key;
}

function trCountry(name) {
  if (!name) return '';
  return dict().countries?.[name] || name;
}

function trCity(name) {
  if (!name) return '';
  return dict().cities?.[name] || name;
}

function trStop(s) {
  if (state.lang !== 'zh') return s;
  const zhStop = window.SPEED_ZH_STOPS?.[s.id];
  if (!zhStop) return s;
  return {
    ...s,
    landmark: zhStop.landmark || s.landmark,
    notes: zhStop.notes || s.notes
  };
}

// Initialize Leaflet with same-origin dual-language tile proxy (works without VPN in mainland China!)
const map = L.map('map', {
  center: [30.22, 120.16],
  zoom: 12,
  zoomControl: true
});

let activeTileLayer = null;
function mountLanguageTileLayer(lang) {
  if (activeTileLayer) {
    map.removeLayer(activeTileLayer);
  }
  const attribution =
    lang === 'zh'
      ? '&copy; OpenStreetMap contributors'
      : '&copy; Esri, HERE, Garmin, OpenStreetMap';
  activeTileLayer = L.tileLayer(`/api/tiles/${lang}/{z}/{x}/{y}`, {
    attribution,
    maxZoom: 18
  }).addTo(map);
}
mountLanguageTileLayer(state.lang);

const markersLayer = L.layerGroup().addTo(map);
const routeLayer = L.layerGroup().addTo(map);
const markerIndex = new Map();

// DOM elements
const els = {
  btnThemeToggle: document.getElementById('btn-theme-toggle'),
  btnLangToggle: document.getElementById('btn-lang-toggle'),
  brandTitleText: document.getElementById('brand-title-text'),
  brandSubText: document.getElementById('brand-sub-text'),
  lastFixLabel: document.getElementById('last-fix-label'),
  livePill: document.getElementById('live-pill'),
  livePillText: document.getElementById('live-pill-text'),
  currentFixText: document.getElementById('current-fix-text'),
  streamBanner: document.getElementById('stream-banner'),
  streamBannerTag: document.getElementById('stream-banner-tag'),
  streamCountdown: document.getElementById('stream-countdown'),
  streamBannerTitle: document.getElementById('stream-banner-title'),
  streamBannerLink: document.getElementById('stream-banner-link'),
  streamCnLinks: document.getElementById('stream-cn-links'),
  sightingsList: document.getElementById('sightings-list'),
  tourCountBadge: document.getElementById('tour-count-badge'),
  tourProgressFill: document.getElementById('tour-progress-fill'),
  tourProgressLabel: document.getElementById('tour-progress-label'),
  tourGrid: document.getElementById('tour-grid'),
  telemetryCheckedAt: document.getElementById('telemetry-checked-at'),
  telemetryError: document.getElementById('telemetry-error'),
  rssList: document.getElementById('rss-list'),
  btnScan: document.getElementById('btn-scan'),
  btnReport: document.getElementById('btn-report'),
  jumpDropdown: document.getElementById('jump-dropdown'),
  btnJumpTrigger: document.getElementById('btn-jump-trigger'),
  jumpTriggerText: document.getElementById('jump-trigger-text'),
  jumpMenu: document.getElementById('jump-menu'),
  btnToggleLabels: document.getElementById('btn-toggle-labels'),
  cursorCoords: document.getElementById('cursor-coords'),
  btnReplayToggle: document.getElementById('btn-replay-toggle'),
  replayBar: document.getElementById('replay-bar'),
  btnReplayPrev: document.getElementById('btn-replay-prev'),
  btnReplayPlay: document.getElementById('btn-replay-play'),
  btnReplayNext: document.getElementById('btn-replay-next'),
  btnReplaySpeed: document.getElementById('btn-replay-speed'),
  btnReplayClose: document.getElementById('btn-replay-close'),
  replayRange: document.getElementById('replay-range'),
  replayStepBadge: document.getElementById('replay-step-badge'),
  replayStopTitle: document.getElementById('replay-stop-title'),
  replayStopTime: document.getElementById('replay-stop-time'),
  videoDrawer: document.getElementById('video-drawer'),
  vdSource: document.getElementById('vd-source'),
  vdTitle: document.getElementById('vd-title'),
  vdExternal: document.getElementById('vd-external'),
  vdIframe: document.getElementById('vd-iframe'),
  vdOverlay: document.getElementById('vd-overlay'),
  vdThumb: document.getElementById('vd-thumb'),
  vdOvBadge: document.getElementById('vd-ov-badge'),
  vdOvMain: document.getElementById('vd-ov-main'),
  vdOvSub: document.getElementById('vd-ov-sub'),
  vdOvLink: document.getElementById('vd-ov-link'),
  vdQuickStrip: document.getElementById('vd-quick-strip'),
  vdDragHandle: document.getElementById('vd-drag-handle'),
  btnVdClose: document.getElementById('btn-vd-close'),
  btnOpenPlayer: document.getElementById('btn-open-player'),
  btnNotifyMe: document.getElementById('btn-notify-me'),
  feedHealthRow: document.getElementById('feed-health-row'),
  ssePill: document.getElementById('sse-pill'),
  watchlistCountPill: document.getElementById('watchlist-count-pill'),
  inputWebhook: document.getElementById('input-webhook'),
  btnSaveWebhook: document.getElementById('btn-save-webhook'),
  btnTestWebhook: document.getElementById('btn-test-webhook'),
  btnSimAlert: document.getElementById('btn-sim-alert'),
  webhookStatus: document.getElementById('webhook-status'),
  feedSearch: document.getElementById('feed-search'),
  confSlider: document.getElementById('conf-slider'),
  confSliderVal: document.getElementById('conf-slider-val'),
  cfSummary: document.getElementById('cf-summary'),
  lgCountHigh: document.getElementById('lg-count-high'),
  lgCountMed: document.getElementById('lg-count-med'),
  lgCountLow: document.getElementById('lg-count-low'),
  reportModal: document.getElementById('report-modal'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  btnCancelModal: document.getElementById('btn-cancel-modal'),
  btnPickMap: document.getElementById('btn-pick-map'),
  btnCancelPick: document.getElementById('btn-cancel-pick'),
  pinPickBanner: document.getElementById('pin-pick-banner'),
  pickedCoordsDisplay: document.getElementById('picked-coords-display'),
  reportForm: document.getElementById('report-form'),
  formError: document.getElementById('form-error'),
  citiesDatalist: document.getElementById('cities-datalist'),
  toast: document.getElementById('toast')
};

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60) return t('justNow');
  if (diffSec < 3600) return t('minsAgo', Math.floor(diffSec / 60));
  if (diffSec < 86400) return t('hrsAgo', Math.floor(diffSec / 3600));
  return new Date(iso).toLocaleDateString(state.lang === 'zh' ? 'zh-CN' : undefined, {
    month: 'short',
    day: 'numeric'
  });
}

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => els.toast.classList.add('hidden'), 3500);
}

function extractYoutubeId(url = '') {
  if (!url) return null;
  const m =
    url.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
    url.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/) ||
    url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/) ||
    url.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

function extractBilibiliBvid(url = '') {
  if (!url) return null;
  const m = url.match(/bilibili\.com\/video\/(BV[a-zA-Z0-9]+)/i);
  return m ? m[1] : null;
}

function isPlayableMediaUrl(url = '') {
  return Boolean(extractYoutubeId(url) || extractBilibiliBvid(url) || /live\.bilibili\.com\/\d+/i.test(url));
}

function getSightingMediaLinks(s, locS) {
  const rawUrl = s.proofUrl || '';
  if (state.lang !== 'zh') {
    return {
      playUrl: isPlayableMediaUrl(rawUrl) ? rawUrl : null,
      playSrc: extractBilibiliBvid(rawUrl)
        ? 'BILIBILI'
        : `YOUTUBE · ${(s.reporter || 'ISHOWSPEED').toUpperCase()}`,
      primaryUrl: rawUrl || null,
      primaryLabel: t('sourceLink'),
      extraCnLinks: ''
    };
  }

  // In 中文 UI: prefer Bilibili, Douyin & Xiaohongshu!
  const mapped = window.SPEED_ZH_MEDIA?.[s.id];
  const isLivePin = s.id?.startsWith('live-');
  const cityZh = trCity(s.city);
  const shortTopic = (window.SPEED_ZH_ALIASES?.[s.id] || locS.landmark || locS.title || '')
    .split(/[（(]/)[0]
    .trim()
    .slice(0, 14);
  const q = encodeURIComponent(mapped?.query || `甲亢哥 ${cityZh} ${shortTopic}`);

  const biliSearch = `https://search.bilibili.com/all?keyword=${q}`;
  const douyinSearch = `https://www.douyin.com/search/${q}`;
  const xhsSearch = `https://www.xiaohongshu.com/search_result?keyword=${q}`;

  if (isLivePin) {
    const biliLiveUrl = state.data?.telemetry?.bilibiliLive?.url || 'https://live.bilibili.com/1864382878';
    return {
      playUrl: biliLiveUrl,
      playSrc: 'BILIBILI LIVE · ishowspeedsui',
      primaryUrl: biliLiveUrl,
      primaryLabel: 'B站直播 ↗',
      extraCnLinks: `<a class="stream-cn-pill pill-dy" href="${douyinSearch}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">抖音</a><a class="stream-cn-pill pill-xhs" href="${xhsSearch}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">小红书</a>`
    };
  }

  // If user submitted a Bilibili/Douyin/Xiaohongshu link directly, use it first
  if (/bilibili\.com|douyin\.com|xiaohongshu\.com/i.test(rawUrl)) {
    const label = /bilibili/i.test(rawUrl) ? 'B站 ↗' : /douyin/i.test(rawUrl) ? '抖音 ↗' : '小红书 ↗';
    return {
      playUrl: isPlayableMediaUrl(rawUrl) ? rawUrl : null,
      playSrc: 'BILIBILI',
      primaryUrl: rawUrl,
      primaryLabel: label,
      extraCnLinks: ''
    };
  }

  if (mapped) {
    return {
      playUrl: mapped.playUrl,
      playSrc: mapped.platform,
      primaryUrl: mapped.sourceUrl,
      primaryLabel: mapped.sourceLabel,
      extraCnLinks: `<a class="stream-cn-pill pill-dy" href="${douyinSearch}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">抖音</a><a class="stream-cn-pill pill-xhs" href="${xhsSearch}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">小红书</a>`
    };
  }

  // Default for any China/Asia sighting in 中文 UI: show direct B站 / 抖音 / 小红书 links instead of blocked YouTube
  return {
    playUrl: null,
    playSrc: 'BILIBILI',
    primaryUrl: biliSearch,
    primaryLabel: 'B站 ↗',
    extraCnLinks: `<a class="stream-cn-pill pill-dy" href="${douyinSearch}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">抖音</a><a class="stream-cn-pill pill-xhs" href="${xhsSearch}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">小红书</a>`
  };
}

const BILIBILI_CN_CLIPS = [
  {
    id: 'BV14bCwzVEkf',
    platform: 'bilibili',
    chip: 'B站官方·你好中国',
    chipEn: 'Bilibili Official CN',
    title: '你好，中国！我和 balun 一起到了🚀（B站官方）',
    src: 'BILIBILI OFFICIAL · ishowspeedsui',
    url: 'https://www.bilibili.com/video/BV14bCwzVEkf/'
  },
  {
    id: 'BV1tPCczrEdw',
    platform: 'bilibili',
    chip: 'B站·杭州行',
    chipEn: 'Bilibili HZ',
    title: '甲亢哥游杭州中国行2026第二天（B站免梯播放）',
    src: 'BILIBILI · 国内免梯播放',
    url: 'https://www.bilibili.com/video/BV1tPCczrEdw/'
  },
  {
    id: 'BV1qDkDz8EAx',
    platform: 'bilibili',
    chip: 'B站·上海C罗雕像',
    chipEn: 'Bilibili Ronaldo SH',
    title: 'Speed在上海见到巨大C罗雕像和上千人同时开SIU（B站）',
    src: 'BILIBILI · 国内免梯播放',
    url: 'https://www.bilibili.com/video/BV1qDkDz8EAx/'
  },
  {
    id: 'BV1oAkUzXEzb',
    platform: 'bilibili',
    chip: 'B站·卤鹅哥三折叠',
    chipEn: 'Bilibili Unc Gift',
    title: '甲亢哥重逢卤鹅哥获赠华为三折叠（B站免梯播放）',
    src: 'BILIBILI · 国内免梯播放',
    url: 'https://www.bilibili.com/video/BV1oAkUzXEzb/'
  }
];

const FALLBACK_PLAYABLE_CLIPS = [
  { id: 'FWJVFJXMqPU', platform: 'youtube', chip: 'Shanghai VOD', title: 'irl stream in China 🇨🇳 Shanghai', src: 'YOUTUBE VOD · ISHOWSPEED OFFICIAL' },
  { id: 'Aexw5bQ-ELg', platform: 'youtube', chip: 'HZ Wedding', title: 'iShowSpeed Gets MARRIED In China', src: 'YOUTUBE CLIP · SPEEDY BOYKINS' }
];

let activePlayerVideoId = null;
let playerMode = 'video'; // 'video' | 'waiting' | 'bili_live'

function getActivePlayableClips() {
  const dynamic = state.data?.telemetry?.playableClips;
  const ytList = Array.isArray(dynamic) && dynamic.length > 0 ? dynamic : FALLBACK_PLAYABLE_CLIPS;
  const biliItems = BILIBILI_CN_CLIPS.map((b) => ({
    ...b,
    chip: state.lang === 'zh' ? b.chip : b.chipEn
  }));
  return state.lang === 'zh' ? [...biliItems, ...ytList] : [...ytList, ...biliItems];
}

function renderQuickStrip() {
  const live = state.data?.telemetry?.live;
  const biliLive = state.data?.telemetry?.bilibiliLive;
  const items = [];

  const biliLiveItem =
    biliLive?.isLive || (state.lang === 'zh' && live?.mode === 'live')
      ? {
          id: `bili-live-${biliLive?.roomId || '1864382878'}`,
          platform: 'bilibili_live',
          chip: state.lang === 'zh' ? '🔴 B站直播间' : '🔴 Bilibili Live',
          title: biliLive?.title || live?.title || 'ishowspeedsui Bilibili Live',
          src: 'BILIBILI LIVE · ishowspeedsui',
          url: biliLive?.url || 'https://live.bilibili.com/1864382878'
        }
      : null;

  const ytLiveItem =
    live && live.videoId && (live.mode === 'live' || live.mode === 'upcoming')
      ? {
          id: live.videoId,
          platform: 'youtube',
          chip:
            live.mode === 'live'
              ? state.lang === 'zh'
                ? '🔴 YT 直播'
                : '🔴 YT LIVE'
              : state.lang === 'zh'
              ? '◷ 下场直播'
              : '◷ Next Stream',
          title: live.title || 'IShowSpeed Stream',
          src: live.mode === 'live' ? 'YOUTUBE LIVE · ISHOWSPEED OFFICIAL' : 'WAITING ROOM · ISHOWSPEED OFFICIAL',
          url: live.videoUrl || `https://www.youtube.com/watch?v=${live.videoId}`,
          isUpcoming: live.mode === 'upcoming'
        }
      : null;

  if (state.lang === 'zh') {
    if (biliLiveItem) items.push(biliLiveItem);
    if (ytLiveItem) items.push(ytLiveItem);
  } else {
    if (ytLiveItem) items.push(ytLiveItem);
    if (biliLiveItem) items.push(biliLiveItem);
  }

  for (const c of getActivePlayableClips()) {
    if (!items.some((x) => x.id === c.id)) {
      items.push(c);
    }
  }

  els.vdQuickStrip.innerHTML = items
    .map(
      (c) => `
      <button class="vd-chip ${activePlayerVideoId === c.id ? 'active' : ''}" data-vid="${escapeHtml(c.id)}">
        ${escapeHtml(c.chip)}
      </button>`
    )
    .join('');

  els.vdQuickStrip.querySelectorAll('.vd-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = items.find((x) => x.id === btn.dataset.vid);
      if (item) {
        const targetUrl =
          item.url ||
          (item.platform === 'bilibili'
            ? `https://www.bilibili.com/video/${item.id}/`
            : `https://www.youtube.com/watch?v=${item.id}`);
        openVideoDrawer(targetUrl, item.title, item.src);
      }
    });
  });
}

function syncPlayerToggleButton() {
  if (!els.btnOpenPlayer) return;
  const isOpen = !els.videoDrawer.classList.contains('hidden');
  els.btnOpenPlayer.textContent = isOpen ? t('closePlayer') : t('openPlayer');
  els.btnOpenPlayer.classList.toggle('btn-ghost', isOpen);
  els.btnOpenPlayer.classList.toggle('btn-primary', !isOpen);
}

async function openVideoDrawer(url, title = 'IShowSpeed Stream', sourceLabel = 'YOUTUBE · ISHOWSPEED') {
  // Official Bilibili Live Room embedded directly via liteVersion player (no VPN, no YouTube bot check!)
  const biliLiveMatch = url && url.match(/live\.bilibili\.com\/(?:blanc\/)?(\d+)/i);
  if (biliLiveMatch) {
    const roomId = biliLiveMatch[1];
    const biliLive = state.data?.telemetry?.bilibiliLive;
    activePlayerVideoId = `bili-live-${roomId}`;
    playerMode = 'bili_live';
    els.vdSource.textContent = 'BILIBILI LIVE · ishowspeedsui';
    els.vdTitle.textContent = biliLive?.title || title;
    els.vdExternal.href = `https://live.bilibili.com/${roomId}`;
    els.vdExternal.textContent = 'B站 ↗';
    els.vdOverlay.classList.add('hidden');
    els.vdIframe.classList.remove('hidden');
    els.vdIframe.src = `https://live.bilibili.com/blanc/${encodeURIComponent(roomId)}?liteVersion=true`;
    els.videoDrawer.classList.remove('hidden');
    syncPlayerToggleButton();
    renderQuickStrip();
    return;
  }

  // Support native Bilibili video playback (works in mainland China with zero VPN!)
  const bvid = extractBilibiliBvid(url);
  if (bvid) {
    activePlayerVideoId = bvid;
    playerMode = 'video';
    els.vdSource.textContent = sourceLabel || 'BILIBILI';
    els.vdTitle.textContent = title;
    els.vdExternal.href = url;
    els.vdExternal.textContent = 'B站 ↗';
    els.vdOvLink.href = url;
    els.vdOverlay.classList.add('hidden');
    els.vdIframe.classList.remove('hidden');
    els.vdIframe.src = `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(bvid)}&page=1&high_quality=1&danmaku=0&autoplay=0`;
    els.videoDrawer.classList.remove('hidden');
    syncPlayerToggleButton();
    renderQuickStrip();
    return;
  }

  const vid = extractYoutubeId(url);
  if (!vid) {
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }

  activePlayerVideoId = vid;
  els.vdSource.textContent = sourceLabel;
  els.vdTitle.textContent = title;
  els.vdExternal.href = url;
  els.vdExternal.textContent = 'YT ↗';
  els.vdOvLink.href = url;
  els.videoDrawer.classList.remove('hidden');
  syncPlayerToggleButton();
  renderQuickStrip();

  let check = { playable: true, upcoming: false, status: 'OK' };
  const live = state.data?.telemetry?.live;
  if (live?.mode === 'upcoming' && live.videoId === vid) {
    check = { playable: false, upcoming: true, status: 'LIVE_STREAM_OFFLINE' };
  } else {
    try {
      const res = await fetch(`/api/embed-check?v=${encodeURIComponent(vid)}`);
      if (res.ok) check = await res.json();
    } catch {
      // fall through
    }
  }

  if (check.upcoming) {
    playerMode = 'waiting';
    els.vdIframe.src = '';
    els.vdIframe.classList.add('hidden');
    els.vdOverlay.classList.remove('hidden');
    els.vdThumb.src = `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/hqdefault.jpg`;
    els.vdThumb.classList.remove('hidden');
    els.vdOvBadge.textContent = t('waitingBadge');
    els.vdOvMain.textContent = els.streamCountdown.textContent || t('scheduled');
    els.vdOvSub.textContent = t('waitingSub');
    els.vdOvLink.textContent = t('openOnYt');
    return;
  }

  if (!check.playable) {
    playerMode = 'restricted';
    els.vdIframe.src = '';
    els.vdIframe.classList.add('hidden');
    els.vdOverlay.classList.remove('hidden');
    els.vdThumb.src = `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/hqdefault.jpg`;
    els.vdThumb.classList.remove('hidden');
    els.vdOvBadge.textContent = t('restrictedBadge');
    els.vdOvMain.textContent = t('restrictedMain');
    els.vdOvSub.textContent = t('restrictedSub');
    els.vdOvLink.textContent = t('watchFullVod');
    return;
  }

  playerMode = 'video';
  els.vdOverlay.classList.add('hidden');
  els.vdIframe.classList.remove('hidden');
  els.vdIframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&rel=0`;
}

function closeVideoDrawer() {
  activePlayerVideoId = null;
  playerMode = 'video';
  els.videoDrawer.classList.add('hidden');
  els.vdIframe.src = '';
  syncPlayerToggleButton();
}

window.openSpeedVideo = (url, title, source) => openVideoDrawer(url, title, source);

function playRadarPing() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // AudioContext optional
  }
}

function syncNotifyButtonsUI() {
  if (!els.btnNotifyMe) return;
  els.btnNotifyMe.classList.toggle('btn-notify-armed', state.notifyArmed);
  els.btnNotifyMe.innerHTML = state.notifyArmed
    ? `🔔 <span class="btn-label">${escapeHtml(t('alertArmed'))}</span>`
    : `🔔 <span class="btn-label">${escapeHtml(t('notifyMe'))}</span>`;
}

async function toggleNotifyAlert() {
  if (state.notifyArmed) {
    state.notifyArmed = false;
    localStorage.setItem('speedtracker_notify', '0');
    syncNotifyButtonsUI();
    showToast('Live stream alert disarmed.');
    return;
  }

  let browserNotifGranted = false;
  if ('Notification' in window) {
    try {
      const perm =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      browserNotifGranted = perm === 'granted';
    } catch {
      browserNotifGranted = false;
    }
  }

  state.notifyArmed = true;
  localStorage.setItem('speedtracker_notify', '1');
  syncNotifyButtonsUI();
  playRadarPing();

  if (browserNotifGranted) {
    new Notification('SPEEDTRACKER // Alert Armed', {
      body: "We'll ping you the second IShowSpeed goes live!"
    });
    showToast('🔔 Desktop alert armed! We’ll notify you the second Speed goes live.');
  } else {
    showToast('🔔 In-app radar alert armed (enable browser notifications for desktop popups).');
  }
}

function dispatchWebhook(message) {
  if (!state.webhookUrl) return;
  fetch('/api/webhooks/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: state.webhookUrl, message })
  }).catch(() => {});
}

function fireLiveAlert(title, body) {
  playRadarPing();
  showToast(`${title} — ${body}`);
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
  dispatchWebhook(`${title}\n${body}`);
}

async function copyPinShareLink(pinId) {
  const url = `${window.location.origin}/?pin=${encodeURIComponent(pinId)}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast(`🔗 Copied deep link: /?pin=${pinId}`);
  } catch {
    window.history.replaceState(null, '', `/?pin=${encodeURIComponent(pinId)}`);
    showToast(`🔗 URL updated to /?pin=${pinId}`);
  }
}

window.copySpeedPinLink = (id) => copyPinShareLink(id);

function getConfidence(s) {
  if (typeof s.confidence === 'number') return Math.max(0, Math.min(100, Math.round(s.confidence)));
  if (s.source === 'official_stream') return 95;
  if (s.status === 'verified') return 78;
  return 40;
}

function getTier(conf) {
  if (conf >= 85) return 'high';
  if (conf >= 55) return 'medium';
  return 'low';
}

function getTierMeta(s, conf, tier) {
  if (tier === 'high') {
    return {
      label: s.source === 'official_stream' ? t('tierOfficial') : t('tierHigh'),
      color: '#ff2a4b',
      fillClass: 'fill-high',
      badgeClass: 'badge-high',
      ttClass: 'tt-conf-high'
    };
  }
  if (tier === 'medium') {
    return {
      label: s.source === 'social_clip' ? t('tierClip') : t('tierMed'),
      color: '#24d2ff',
      fillClass: 'fill-medium',
      badgeClass: 'badge-medium',
      ttClass: 'tt-conf-medium'
    };
  }
  return {
    label: s.source === 'rumor' ? t('tierRumor') : t('tierUnverified'),
    color: '#ffb020',
    fillClass: 'fill-low',
    badgeClass: 'badge-low',
    ttClass: 'tt-conf-low'
  };
}

function getFilteredSightings(allSightings = []) {
  const q = state.searchQuery.trim().toLowerCase();
  return allSightings.filter((s) => {
    const conf = getConfidence(s);
    const tier = getTier(conf);
    if (conf < state.minConfidence || !state.tiers[tier]) return false;
    if (q) {
      const locS = trStop(s);
      const hay = `${s.city || ''} ${trCity(s.city)} ${s.country || ''} ${trCountry(s.country)} ${s.landmark || ''} ${locS.landmark || ''} ${s.title || ''} ${s.notes || ''} ${locS.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function createRadarIcon(sighting, isLatest, stepNum, tier) {
  let glyph = '•';
  if (tier === 'high') glyph = stepNum ? String(stepNum) : '●';
  else if (tier === 'medium') glyph = '◆';
  else glyph = '?';

  return L.divIcon({
    className: `radar-marker marker-${tier}`,
    html: `${isLatest ? '<div class="radar-ring"></div>' : ''}<div class="radar-core">${glyph}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
}

function focusCityTrail(cityName) {
  const sightings = getFilteredSightings(state.data?.sightings || []).filter(
    (s) => s.city?.toLowerCase() === cityName.toLowerCase() && typeof s.lat === 'number'
  );
  const fallback = (state.data?.sightings || []).filter(
    (s) => s.city?.toLowerCase() === cityName.toLowerCase() && typeof s.lat === 'number'
  );
  const targets = sightings.length ? sightings : fallback;
  if (targets.length === 0) return;
  if (targets.length === 1) {
    map.flyTo([targets[0].lat, targets[0].lng], 13, { duration: 0.9 });
    return;
  }
  const bounds = L.latLngBounds(targets.map((s) => [s.lat, s.lng]));
  map.flyToBounds(bounds, { padding: [70, 70], maxZoom: 14, duration: 0.9 });
}

const SHORT_LANDMARK_ALIASES = {
  'sh-01-bund': 'Bund Tai Chi',
  'sh-04-ronaldo-statue': 'Ronaldo SIUUU',
  'sh-05-braised-goose': 'Braised Goose',
  'sh-06-xuxin-pingpong': 'Xu Xin 1v1',
  'hz-01-hubin-pier': 'Hubin Pier',
  'hz-02-three-pools': 'Three Pools',
  'hz-03-yujian-pavilion': 'Yujian Tea',
  'hz-05-robotics-lab': 'Robotics Hub',
  'hz-06-hefang-wudalang': 'Hefang Kuaiban',
  'hz-07-hefang-crafts': 'Hefang Crafts',
  'hz-08-songcheng': 'Songcheng',
  'hz-09-zhiweiguan': 'Zhiweiguan',
  'hz-10-qianjiang-led': 'Qiantang LED'
};

// Radial placement map so clustered stops fan outward cleanly without blocking neighbors
const LABEL_DIRECTIONS = {
  'hz-01-hubin-pier': { dir: 'top', offset: [0, -13] },
  'hz-02-three-pools': { dir: 'left', offset: [-12, 2] },
  'hz-03-yujian-pavilion': { dir: 'left', offset: [-12, -2] },
  'hz-05-robotics-lab': { dir: 'bottom', offset: [0, 13] },
  'hz-06-hefang-wudalang': { dir: 'right', offset: [12, 0] },
  'hz-07-hefang-crafts': { dir: 'bottom', offset: [0, 13] },
  'hz-08-songcheng': { dir: 'right', offset: [12, 0] },
  'hz-09-zhiweiguan': { dir: 'right', offset: [12, 0] },
  'hz-10-qianjiang-led': { dir: 'right', offset: [12, 0] },
  'sh-01-bund': { dir: 'top', offset: [0, -13] },
  'sh-04-ronaldo-statue': { dir: 'right', offset: [12, 0] },
  'sh-05-braised-goose': { dir: 'left', offset: [-12, 0] },
  'sh-06-xuxin-pingpong': { dir: 'bottom', offset: [0, 13] }
};

function getPinLabelText(s, stepNum) {
  const isCompact = window.innerWidth <= 960;
  if (state.lang === 'zh' && window.SPEED_ZH_ALIASES?.[s.id]) {
    return `${stepNum ? `#${stepNum} ` : ''}${window.SPEED_ZH_ALIASES[s.id]}`;
  }
  const alias = SHORT_LANDMARK_ALIASES[s.id];
  if (alias && state.lang !== 'zh') {
    return `${stepNum ? `#${stepNum} ` : ''}${alias}`;
  }
  const locS = trStop(s);
  const raw = (locS.landmark || locS.title || '').split(/[（(]/)[0].trim();
  const maxLen = isCompact ? 11 : 18;
  const trimmed = raw.length > maxLen ? `${raw.slice(0, maxLen - 1)}…` : raw;
  return `${stepNum ? `#${stepNum} ` : ''}${trimmed}`;
}

function getPinLabelPlacement(s, stepNum) {
  if (LABEL_DIRECTIONS[s.id]) return LABEL_DIRECTIONS[s.id];
  const cycle = [
    { dir: 'right', offset: [12, 0] },
    { dir: 'left', offset: [-12, 0] },
    { dir: 'top', offset: [0, -13] },
    { dir: 'bottom', offset: [0, 13] }
  ];
  return cycle[(stepNum || 0) % cycle.length];
}

function closeJumpMenu() {
  if (!els.jumpDropdown) return;
  els.jumpDropdown.classList.remove('open');
  els.jumpMenu.classList.add('hidden');
  els.btnJumpTrigger.setAttribute('aria-expanded', 'false');
}

function selectJumpOption(val, labelText) {
  state.selectedJump = val;
  if (els.jumpTriggerText && labelText) {
    els.jumpTriggerText.textContent = labelText;
  }
  closeJumpMenu();

  if (val === 'latest') {
    const city = state.data?.currentFix?.city;
    if (city) focusCityTrail(city);
  } else if (val === 'all') {
    const pts = (state.data?.sightings || [])
      .filter((s) => typeof s.lat === 'number')
      .map((s) => [s.lat, s.lng]);
    if (pts.length >= 2) {
      map.flyToBounds(L.latLngBounds(pts), { padding: [70, 70], maxZoom: 12, duration: 0.9 });
    }
  } else if (val.startsWith('country:')) {
    focusCountryTrail(val.slice('country:'.length));
  } else if (val.startsWith('city:')) {
    focusCityTrail(val.slice('city:'.length));
  }

  if (state.data) {
    renderJumpMenu(state.data.sightings || [], state.data.currentFix);
  }
}

function renderJumpMenu(allSightings, currentFix) {
  if (!els.jumpMenu) return;

  // Only include cities/countries that have at least one confirmed sighting
  const confirmedSightings = allSightings.filter(
    (s) => typeof s.lat === 'number' && s.status === 'verified' && getConfidence(s) >= 55
  );

  const countries = new Map();
  for (const s of confirmedSightings) {
    const country = s.country || 'Other';
    const city = s.city || 'Unknown';
    if (!countries.has(country)) {
      countries.set(country, { total: 0, cities: new Map() });
    }
    const cEntry = countries.get(country);
    cEntry.total++;
    cEntry.cities.set(city, (cEntry.cities.get(city) || 0) + 1);
  }

  const latestCount = currentFix
    ? confirmedSightings.filter((s) => s.city === currentFix.city).length
    : 0;
  const latestLabel = currentFix ? t('latestJump', trCity(currentFix.city), latestCount) : t('latestStop');

  const items = [
    { type: 'item', val: 'latest', label: latestLabel, count: latestCount || '' },
    { type: 'item', val: 'all', label: t('fitAllStops'), count: allSightings.length }
  ];

  for (const [country, cEntry] of countries.entries()) {
    const cityEntries = [...cEntry.cities.entries()].sort((a, b) => b[1] - a[1]);
    const cName = trCountry(country);
    items.push({ type: 'group', label: `${cName} (${cEntry.total})` });
    items.push({ type: 'item', val: `country:${country}`, label: t('allCountry', cName), count: cEntry.total });
    for (const [city, cnt] of cityEntries) {
      items.push({ type: 'item', val: `city:${city}`, label: `📍 ${trCity(city)}`, count: cnt });
    }
  }

  // Keep trigger label synced with active selection
  const activeItem = items.find((i) => i.type === 'item' && i.val === state.selectedJump) || items[0];
  if (els.jumpTriggerText && activeItem) {
    els.jumpTriggerText.textContent =
      activeItem.val === 'latest'
        ? activeItem.label
        : `${activeItem.label}${activeItem.count ? ` (${activeItem.count})` : ''}`;
  }

  els.jumpMenu.innerHTML = items
    .map((it) => {
      if (it.type === 'group') {
        return `<div class="hud-menu-group">${escapeHtml(it.label)}</div>`;
      }
      const isActive = state.selectedJump === it.val;
      const displayLabel =
        it.val === 'latest' ? it.label : `${it.label}${it.count ? ` (${it.count})` : ''}`;
      return `
        <button
          class="hud-menu-item ${isActive ? 'active' : ''}"
          role="option"
          aria-selected="${isActive}"
          data-jump-val="${escapeHtml(it.val)}"
          data-jump-label="${escapeHtml(displayLabel)}"
        >
          <span>${escapeHtml(it.val === 'latest' ? (currentFix ? `◎ ${state.lang === 'zh' ? '最新：' : 'Latest: '}${trCity(currentFix.city)}` : t('latestStop')) : it.label)}</span>
          ${it.count !== '' ? `<span class="hud-menu-count">${it.count}</span>` : ''}
        </button>`;
    })
    .join('');

  els.jumpMenu.querySelectorAll('.hud-menu-item').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectJumpOption(btn.dataset.jumpVal, btn.dataset.jumpLabel);
    });
  });
}

function focusCountryTrail(countryName) {
  const confirmed = (state.data?.sightings || [])
    .filter(
      (s) =>
        s.country?.toLowerCase() === countryName.toLowerCase() &&
        s.status === 'verified' &&
        getConfidence(s) >= 55 &&
        typeof s.lat === 'number'
    )
    .map((s) => [s.lat, s.lng]);
  const fallback = (state.data?.sightings || [])
    .filter((s) => s.country?.toLowerCase() === countryName.toLowerCase() && typeof s.lat === 'number')
    .map((s) => [s.lat, s.lng]);
  const pts = confirmed.length ? confirmed : fallback;
  if (pts.length === 1) {
    map.flyTo(pts[0], 10, { duration: 0.9 });
  } else if (pts.length >= 2) {
    map.flyToBounds(L.latLngBounds(pts), { padding: [70, 70], maxZoom: 12, duration: 0.9 });
  }
}

function renderMap(data) {
  markersLayer.clearLayers();
  routeLayer.clearLayers();
  markerIndex.clear();

  const allSightings = data.sightings || [];
  const visibleSightings = getFilteredSightings(allSightings);

  // Update tier counts in legend & dynamic Country/City jump menu
  let highCount = 0;
  let medCount = 0;
  let lowCount = 0;
  for (const s of allSightings) {
    const t = getTier(getConfidence(s));
    if (t === 'high') highCount++;
    else if (t === 'medium') medCount++;
    else lowCount++;
  }
  els.lgCountHigh.textContent = `(${highCount})`;
  els.lgCountMed.textContent = `(${medCount})`;
  els.lgCountLow.textContent = `(${lowCount})`;
  renderJumpMenu(allSightings, data.currentFix);
  els.cfSummary.textContent = t('minConfSummary', state.minConfidence, visibleSightings.length, allSightings.length);

  // Chronological step numbering for High-confidence official trail
  const highChrono = [...visibleSightings]
    .filter((s) => getTier(getConfidence(s)) === 'high' && typeof s.lat === 'number')
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  const stepNumberById = new Map();
  highChrono.forEach((s, idx) => stepNumberById.set(s.id, idx + 1));
  const latestHighId = highChrono[highChrono.length - 1]?.id;

  // Draw route segments between High-confidence stops (truncated cleanly during Route Replay)
  const replayLimit = state.replay.active ? state.replay.index : highChrono.length - 1;
  const activeReplayStopId = state.replay.active ? state.replay.stops[state.replay.index]?.id : null;

  for (let i = 0; i < highChrono.length - 1; i++) {
    const a = highChrono[i];
    const b = highChrono[i + 1];
    const sameCity = a.city === b.city;
    const isFuture = state.replay.active && i >= replayLimit;
    const seg = [
      [a.lat, a.lng],
      [b.lat, b.lng]
    ];

    if (sameCity) {
      if (!isFuture) {
        L.polyline(seg, {
          color: '#ff2a4b',
          weight: 7,
          opacity: 0.16
        }).addTo(routeLayer);
      }
      L.polyline(seg, {
        color: '#ff2a4b',
        weight: 2.5,
        opacity: isFuture ? 0.14 : 0.92,
        dashArray: isFuture ? '4 6' : null
      }).addTo(routeLayer);
    } else {
      L.polyline(seg, {
        color: '#24d2ff',
        weight: 2,
        opacity: isFuture ? 0.14 : 0.65,
        dashArray: '8 8'
      }).addTo(routeLayer);
    }
  }

  // Render markers from lowest confidence to highest so high-confidence pins sit on top
  const drawOrder = [...visibleSightings].sort((a, b) => getConfidence(a) - getConfidence(b));

  for (const s of drawOrder) {
    if (typeof s.lat !== 'number' || typeof s.lng !== 'number') continue;
    const conf = getConfidence(s);
    const tier = getTier(conf);
    const meta = getTierMeta(s, conf, tier);
    const stepNum = stepNumberById.get(s.id);
    const isLatest = state.replay.active ? s.id === activeReplayStopId : s.id === latestHighId;
    const isFutureMarker =
      state.replay.active &&
      ((stepNum && stepNum - 1 > replayLimit) || (!stepNum && tier !== 'high'));

    // Uncertainty / safety zone circle styled by confidence degree
    L.circle([s.lat, s.lng], {
      radius: s.radiusMeters || 800,
      color: meta.color,
      weight: tier === 'low' ? 1 : 1.2,
      dashArray: tier === 'low' ? '5 6' : tier === 'medium' ? '3 4' : null,
      opacity: isFutureMarker ? 0.08 : isLatest ? 0.7 : tier === 'high' ? 0.35 : tier === 'medium' ? 0.28 : 0.25,
      fillColor: meta.color,
      fillOpacity: isFutureMarker ? 0.01 : isLatest ? 0.15 : tier === 'high' ? 0.07 : tier === 'medium' ? 0.05 : 0.035
    }).addTo(markersLayer);

    const icon = createRadarIcon(s, isLatest, stepNum, tier);
    if (isFutureMarker) {
      icon.options.className += ' marker-dimmed';
    }

    const marker = L.marker([s.lat, s.lng], {
      icon,
      zIndexOffset: isLatest ? 900 : tier === 'high' ? 400 + (stepNum || 0) * 10 : tier === 'medium' ? 200 : 50
    }).addTo(markersLayer);

    const locS = trStop(s);
    const displayCity = trCity(s.city);
    const displayCountry = trCountry(s.country);

    // Rich hover tooltip with Confidence % & progress bar (or compact balanced alias when LABELS is ON)
    if (state.showPinLabels && tier === 'high' && !isFutureMarker) {
      const place = getPinLabelPlacement(s, stepNum);
      marker.bindTooltip(escapeHtml(getPinLabelText(s, stepNum)), {
        permanent: true,
        direction: place.dir,
        offset: place.offset,
        className: 'pin-static-label'
      });
    } else {
      const tooltipHtml = `
        <div class="tt-head">
          <span class="${meta.ttClass}">${conf}${escapeHtml(t('confLong'))}</span>
          <span style="color: var(--muted)">${escapeHtml(meta.label)}</span>
        </div>
        <div class="tt-bar"><div class="tt-bar-fill ${meta.fillClass}" style="width: ${conf}%"></div></div>
        <div class="tt-title">${stepNum ? `#${stepNum} · ` : ''}${escapeHtml(locS.landmark || locS.title)}</div>
        <div class="tt-sub">${escapeHtml(displayCity)}, ${escapeHtml(displayCountry)} · ${escapeHtml(formatRelativeTime(s.timestamp))}</div>
      `;

      marker.bindTooltip(tooltipHtml, {
        direction: 'top',
        offset: [0, -14],
        className: 'speed-tooltip'
      });
    }

    const media = getSightingMediaLinks(s, locS);
    const safeUrlArg = JSON.stringify(media.playUrl || '');
    const safeTitleArg = JSON.stringify(locS.landmark || locS.title || 'IShowSpeed Clip');
    const safeSrcArg = JSON.stringify(media.playSrc);

    const popupHtml = `
      <div class="popup-title">${stepNum ? `#${stepNum} · ` : ''}${escapeHtml(locS.landmark || locS.title)}</div>
      <div class="popup-sub">${conf}${escapeHtml(t('confSuffix'))} (${escapeHtml(meta.label)}) · ${escapeHtml(displayCity)}, ${escapeHtml(displayCountry)}</div>
      <div class="popup-notes">${escapeHtml(locS.notes || '')}</div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        ${
          media.playUrl
            ? `<button class="btn-watch-inline" onclick='window.openSpeedVideo(${escapeHtml(safeUrlArg)}, ${escapeHtml(safeTitleArg)}, ${escapeHtml(safeSrcArg)})'>${escapeHtml(t('play'))}</button>`
            : ''
        }
        <button class="btn-share-pin" onclick='window.copySpeedPinLink(${escapeHtml(JSON.stringify(s.id))})' title="Copy direct link">🔗</button>
        ${
          media.primaryUrl
            ? `<a class="popup-link" href="${escapeHtml(media.primaryUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(media.primaryLabel)}</a>`
            : `<span style="font-family: var(--font-mono); font-size: 0.66rem; color: var(--amber)">${escapeHtml(t('unverifiedTipHint'))}</span>`
        }
        ${media.extraCnLinks}
      </div>
    `;
    marker.bindPopup(popupHtml);
    markerIndex.set(s.id, marker);
  }

  // On initial boot, honor deep link (?pin= or ?city=) first, else zoom into latest city's trail
  if (!state.initialCentered) {
    state.initialCentered = true;
    if (state.pendingDeepLinkPin) {
      const target = allSightings.find((s) => s.id === state.pendingDeepLinkPin);
      const targetMarker = markerIndex.get(state.pendingDeepLinkPin);
      if (target && targetMarker) {
        map.setView([target.lat, target.lng], target.precision === 'city' ? 10 : 14);
        setTimeout(() => targetMarker.openPopup(), 250);
        return;
      }
    }
    if (state.pendingDeepLinkCity) {
      focusCityTrail(state.pendingDeepLinkCity);
      return;
    }
    if (data.currentFix?.city) {
      // Focus tightly on the core confirmed stops in the latest city so the street grid is vivid on load
      const cityConfirmed = allSightings.filter(
        (s) => s.city === data.currentFix.city && s.status === 'verified' && typeof s.lat === 'number'
      );
      if (cityConfirmed.length >= 2) {
        const isMobile = window.innerWidth <= 960;
        map.fitBounds(L.latLngBounds(cityConfirmed.map((s) => [s.lat, s.lng])), {
          paddingTopLeft: isMobile ? [24, 48] : [50, 50],
          paddingBottomRight: isMobile ? [24, 90] : [50, 65],
          maxZoom: 13
        });
        // Prevent overly zoomed-out initial view when one outlier landmark is far from downtown
        if (map.getZoom() < 12) {
          map.setView([data.currentFix.lat, data.currentFix.lng], 12);
        }
      } else {
        map.setView([data.currentFix.lat, data.currentFix.lng], 13);
      }
    }
  }
}

function updateCountdown(unixSeconds) {
  clearInterval(state.countdownTimer);
  const tick = () => {
    const diff = unixSeconds * 1000 - Date.now();
    let txt;
    if (diff <= 0) {
      txt = 'STARTING SOON';
    } else {
      const hrs = Math.floor(diff / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      txt = `T-${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    els.streamCountdown.textContent = txt;
    if (playerMode === 'waiting' && els.vdOvMain) {
      els.vdOvMain.textContent = txt;
    }
  };
  tick();
  state.countdownTimer = setInterval(tick, 1000);
}

function renderTelemetry(data) {
  const { telemetry, currentFix } = data;
  const live = telemetry.live || { mode: 'offline' };
  const biliLive = telemetry.bilibiliLive || { isLive: false };
  const preferChinesePlatform = state.lang === 'zh';

  // Show Douyin & Xiaohongshu quick links on stream banner in Chinese UI
  if (els.streamCnLinks) {
    els.streamCnLinks.classList.toggle('hidden', !preferChinesePlatform);
  }

  // Top live pill & stream banner (Chinese UI prefers Bilibili Live when live; EN prefers YouTube Live)
  els.livePill.classList.remove('status-live', 'status-upcoming', 'status-offline');
  const isAnyLive = live.mode === 'live' || biliLive.isLive;

  if (isAnyLive) {
    els.livePill.classList.add('status-live');
    const useBili = preferChinesePlatform || (live.mode !== 'live' && biliLive.isLive);

    if (useBili) {
      const pop = biliLive.online
        ? ` · ${(biliLive.online / 10000).toFixed(1)}万人气`
        : live.concurrentViewers
        ? ` · ${live.concurrentViewers.toLocaleString()} ${t('viewers')}`
        : '';
      els.livePillText.textContent = `${t('liveNow')}${pop}`;
      els.streamBanner.classList.remove('hidden');
      els.streamBannerTag.textContent = '● B站正在直播';
      els.streamBannerTag.classList.add('tag-live');
      els.streamCountdown.textContent = biliLive.online
        ? `${(biliLive.online / 10000).toFixed(1)}万人气`
        : live.concurrentViewers
        ? `${live.concurrentViewers.toLocaleString()} ${t('watching')}`
        : t('onAir');
      els.streamBannerTitle.textContent = biliLive.title || live.title || 'ishowspeedsui 直播中';
      els.streamBannerLink.href = biliLive.url || 'https://live.bilibili.com/1864382878';
      els.streamBannerLink.textContent = t('biliLiveLink');
    } else {
      const viewers = live.concurrentViewers ? ` · ${live.concurrentViewers.toLocaleString()} ${t('viewers')}` : '';
      els.livePillText.textContent = `${t('liveNow')}${viewers}`;
      els.streamBanner.classList.remove('hidden');
      els.streamBannerTag.textContent = t('liveRightNow');
      els.streamBannerTag.classList.add('tag-live');
      els.streamCountdown.textContent = live.concurrentViewers
        ? `${live.concurrentViewers.toLocaleString()} ${t('watching')}`
        : t('onAir');
      els.streamBannerTitle.textContent = live.title || 'IShowSpeed Live Stream';
      els.streamBannerLink.href = live.videoUrl || 'https://www.youtube.com/@IShowSpeed/live';
      els.streamBannerLink.textContent = t('ytLiveLink');
    }

    const alertKey = live.videoId || `bili-${biliLive.roomId}`;
    if (state.notifyArmed && alertKey && state.notifiedLiveVideoId !== alertKey) {
      state.notifiedLiveVideoId = alertKey;
      playRadarPing();
      showToast(`🔴 ${t('liveNow')}: ${biliLive.title || live.title || 'Stream started!'}`);
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`🔴 IShowSpeed ${t('liveNow')}!`, {
          body: (preferChinesePlatform ? biliLive.title : live.title) || 'Live IRL stream started.'
        });
      }
    }
  } else if (live.mode === 'upcoming') {
    els.livePill.classList.add('status-upcoming');
    els.livePillText.textContent = t('nextStreamScheduled');

    els.streamBanner.classList.remove('hidden');
    els.streamBannerTag.textContent = t('upcomingStream');
    els.streamBannerTag.classList.remove('tag-live');
    if (live.scheduledStartUnix) {
      updateCountdown(live.scheduledStartUnix);
    } else {
      els.streamCountdown.textContent = t('scheduled');
    }
    els.streamBannerTitle.textContent = live.title || 'Upcoming IShowSpeed Stream';
    els.streamBannerLink.href = preferChinesePlatform
      ? 'https://live.bilibili.com/1864382878'
      : live.videoUrl || 'https://www.youtube.com/@IShowSpeed/live';
    els.streamBannerLink.textContent = preferChinesePlatform ? t('biliLiveLink') : t('ytLiveLink');
  } else {
    els.livePill.classList.add('status-offline');
    els.livePillText.textContent = t('offlineStandby');
    els.streamBanner.classList.remove('hidden');
    els.streamBannerTag.textContent = t('standbyTag');
    els.streamBannerTag.classList.remove('tag-live');
    els.streamCountdown.textContent = '';
    els.streamBannerTitle.textContent = t('standbyTitle');
    els.streamBannerLink.href = preferChinesePlatform
      ? 'https://space.bilibili.com/3537121358908282'
      : 'https://www.youtube.com/@IShowSpeed/streams';
    els.streamBannerLink.textContent = preferChinesePlatform ? 'B站主页 ↗' : t('ytLiveLink');
    clearInterval(state.countdownTimer);
  }

  // Current fix
  if (currentFix) {
    els.currentFixText.textContent = `${trCity(currentFix.city)}, ${trCountry(currentFix.country)}`;
  } else {
    els.currentFixText.textContent = t('noFix');
  }

  // Telemetry tab details & multi-source feed health
  els.telemetryCheckedAt.textContent = new Date(telemetry.checkedAt).toLocaleString();
  if (telemetry.fetchError) {
    els.telemetryError.textContent = telemetry.fetchError;
    els.telemetryError.classList.remove('hidden');
  } else {
    els.telemetryError.classList.add('hidden');
  }

  els.feedHealthRow.innerHTML = (telemetry.feedHealth || [])
    .map(
      (f) =>
        `<span class="health-pill ${f.ok ? 'health-ok' : 'health-err'}">${f.ok ? '●' : '○'} ${escapeHtml(f.name)}</span>`
    )
    .join('');

  const wireItems = telemetry.signals && telemetry.signals.length ? telemetry.signals : telemetry.recentVideos || [];
  els.rssList.innerHTML =
    wireItems
      .slice(0, 14)
      .map((item) => {
        const isYt = Boolean(extractYoutubeId(item.url));
        const locTag = item.location ? `📍 ${escapeHtml(item.location.city)}` : '';
        return `
        <div class="signal-card">
          <div class="signal-top">
            <span class="signal-src">${escapeHtml(item.sourceName || 'YouTube')}</span>
            <span class="signal-loc">${locTag}</span>
          </div>
          <div class="signal-title">${escapeHtml(item.title)}</div>
          <div class="signal-actions">
            <span style="color: var(--muted)">${escapeHtml(formatRelativeTime(item.published))}</span>
            ${
              isYt
                ? `<button class="btn-watch-inline" data-watch-url="${escapeHtml(item.url)}" data-watch-title="${escapeHtml(item.title)}" data-watch-src="YOUTUBE · ${escapeHtml(item.sourceName || 'FEED')}">▶ PLAY</button>`
                : ''
            }
            <a class="sc-proof" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">OPEN ↗</a>
          </div>
        </div>`;
      })
      .join('') || '<div class="t-val">No live signals cached yet.</div>';

  els.rssList.querySelectorAll('[data-watch-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openVideoDrawer(btn.dataset.watchUrl, btn.dataset.watchTitle, btn.dataset.watchSrc);
    });
  });
}

function formatDayGroupLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'UNKNOWN DATE';
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  const label = d
    .toLocaleDateString(state.lang === 'zh' ? 'zh-CN' : undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    })
    .toUpperCase();
  return isToday ? `${t('todayPrefix')} · ${label}` : label;
}

function renderSightings(data) {
  const all = data.sightings || [];
  const filtered = getFilteredSightings(all);

  if (filtered.length === 0) {
    els.sightingsList.innerHTML = `<div class="telemetry-card"><div class="t-val">${escapeHtml(t('noMatchingData'))}</div></div>`;
    return;
  }

  // Group filtered sightings cleanly by day for tour-scale readability
  const dayGroups = new Map();
  for (const s of filtered) {
    const key = formatDayGroupLabel(s.timestamp);
    if (!dayGroups.has(key)) dayGroups.set(key, []);
    dayGroups.get(key).push(s);
  }

  const htmlParts = [];
  for (const [dayLabel, items] of dayGroups.entries()) {
    htmlParts.push(
      `<div class="feed-day-header"><span>${escapeHtml(dayLabel)}</span><span class="feed-day-count">${items.length} ${items.length === 1 ? t('stopSingular') : t('stopPlural')}</span></div>`
    );
    for (const s of items) {
      const conf = getConfidence(s);
      const tier = getTier(conf);
      const meta = getTierMeta(s, conf, tier);
      const locS = trStop(s);
      const media = getSightingMediaLinks(s, locS);

      htmlParts.push(`
        <article class="sighting-card tier-${tier}" data-id="${escapeHtml(s.id)}">
          <div class="sc-top">
            <div class="sc-badges">
              <span class="sc-badge ${meta.badgeClass}">${escapeHtml(meta.label)}</span>
              <span class="sc-conf-pill">${conf}${escapeHtml(t('confSuffix'))}</span>
              ${s.stale ? `<span class="sc-badge badge-stale">${escapeHtml(t('staleBadge'))}</span>` : ''}
            </div>
            <span class="sc-time">${escapeHtml(formatRelativeTime(s.timestamp))}</span>
          </div>
          <div class="sc-conf-bar">
            <div class="sc-conf-fill ${meta.fillClass}" style="width: ${conf}%"></div>
          </div>
          <div class="sc-loc">${escapeHtml(trCity(s.city))}, ${escapeHtml(trCountry(s.country))}</div>
          <div class="sc-landmark">${escapeHtml(locS.landmark || locS.title)}</div>
          ${locS.notes ? `<div class="sc-notes">${escapeHtml(locS.notes)}</div>` : ''}
          <div class="sc-footer">
            <span style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              ${
                media.playUrl
                  ? `<button class="btn-watch-inline" data-watch-url="${escapeHtml(media.playUrl)}" data-watch-title="${escapeHtml(locS.landmark || locS.title)}" data-watch-src="${escapeHtml(media.playSrc)}">${escapeHtml(t('play'))}</button>`
                  : ''
              }
              <button class="btn-share-pin" data-share-id="${escapeHtml(s.id)}" title="Copy share link">🔗</button>
              ${
                media.primaryUrl
                  ? `<a class="sc-proof" href="${escapeHtml(media.primaryUrl)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${escapeHtml(media.primaryLabel)}</a>`
                  : `<span style="color: var(--muted)">${escapeHtml(t('bySpotter', s.reporter || 'Spotter'))}</span>`
              }
              ${media.extraCnLinks}
            </span>
            <div class="vote-pill" onclick="event.stopPropagation()">
              <button
                class="btn-vote btn-vote-up ${state.votesMap[s.id] === 'up' ? 'active' : ''}"
                data-vote-id="${escapeHtml(s.id)}"
                data-vote-dir="up"
                title="Confirm"
              >▲ ${s.confirmations || 1}</button>
              <button
                class="btn-vote btn-vote-down ${state.votesMap[s.id] === 'down' ? 'active' : ''}"
                data-vote-id="${escapeHtml(s.id)}"
                data-vote-dir="down"
                title="Dispute"
              >▼ ${s.downvotes || 0}</button>
            </div>
          </div>
        </article>
      `);
    }
  }

  els.sightingsList.innerHTML = htmlParts.join('');

  // Bind card focus & confirm clicks
  els.sightingsList.querySelectorAll('.sighting-card').forEach((card) => {
    card.addEventListener('click', () => {
      const id = card.dataset.id;
      const item = all.find((x) => x.id === id);
      const marker = markerIndex.get(id);
      if (item && marker) {
        map.flyTo([item.lat, item.lng], item.precision === 'city' ? 10 : 14, { duration: 0.9 });
        marker.openPopup();
      }
    });
  });

  els.sightingsList.querySelectorAll('[data-watch-url]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openVideoDrawer(btn.dataset.watchUrl, btn.dataset.watchTitle, btn.dataset.watchSrc);
    });
  });

  els.sightingsList.querySelectorAll('[data-share-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyPinShareLink(btn.dataset.shareId);
    });
  });

  els.sightingsList.querySelectorAll('.btn-vote').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.voteId;
      const dir = btn.dataset.voteDir;
      btn.disabled = true;
      try {
        const res = await fetch(`/api/sightings/${encodeURIComponent(id)}/vote`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ direction: dir })
        });
        const json = await res.json();
        if (res.status === 409) {
          state.votesMap[id] = dir;
          localStorage.setItem('speedtracker_votes_map', JSON.stringify(state.votesMap));
          showToast(json.error || 'Already voted.');
          if (state.data) renderSightings(state.data);
          return;
        }
        if (!res.ok) throw new Error(json.error || 'Could not record vote');
        state.votesMap[id] = dir;
        localStorage.setItem('speedtracker_votes_map', JSON.stringify(state.votesMap));
        if (json.quarantined) {
          showToast('🚩 Sighting auto-quarantined due to heavy community disputes.');
        } else {
          const verb = dir === 'down' ? 'Disputed' : 'Confirmed';
          showToast(`${verb}! Credibility is now ${json.sighting.confidence}%.`);
        }
        await loadStatus(false);
      } catch (err) {
        showToast(err.message);
        btn.disabled = false;
      }
    });
  });
}

function renderTour(data) {
  const tp = data.tourProgress;
  if (!tp) return;
  const pct = Math.round((tp.visitedCount / tp.totalCount) * 100);
  els.tourCountBadge.textContent = `${tp.visitedCount}/${tp.totalCount}`;
  els.tourProgressFill.style.width = `${pct}%`;
  els.tourProgressLabel.textContent = t('tourProgress', tp.visitedCount, tp.totalCount, pct);
  if (els.watchlistCountPill) {
    els.watchlistCountPill.textContent = t('watchedPill', state.watchlist.length);
  }

  els.tourGrid.innerHTML = tp.countries
    .map((c) => {
      const watched = state.watchlist.includes(c.code);
      const displayName = trCountry(c.name);
      return `
      <div class="tour-country ${c.visited ? 'visited' : ''}" data-lat="${c.lat}" data-lng="${c.lng}" data-zoom="${c.zoom}">
        <div class="tour-country-top">
          <div class="tc-name">${c.flag} ${escapeHtml(displayName)}</div>
          <button
            class="btn-watch-country ${watched ? 'watched' : ''}"
            data-watch-code="${escapeHtml(c.code)}"
            data-watch-name="${escapeHtml(displayName)}"
            title="${escapeHtml(displayName)}"
          >${watched ? '🔔' : '🔕'}</button>
        </div>
        <div class="tc-meta">${c.visited ? `✓ ${escapeHtml(trCity(c.lastCity))}` : watched ? t('alertArmedMeta') : t('pending')}</div>
      </div>`;
    })
    .join('');

  els.tourGrid.querySelectorAll('.tour-country').forEach((el) => {
    el.addEventListener('click', () => {
      map.flyTo([Number(el.dataset.lat), Number(el.dataset.lng)], Number(el.dataset.zoom), {
        duration: 0.9
      });
    });
  });

  els.tourGrid.querySelectorAll('.btn-watch-country').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const code = btn.dataset.watchCode;
      const name = btn.dataset.watchName;
      if (state.watchlist.includes(code)) {
        state.watchlist = state.watchlist.filter((c) => c !== code);
        showToast(`🔕 Removed ${name} from arrival watchlist.`);
      } else {
        state.watchlist = [...state.watchlist, code];
        if ('Notification' in window && Notification.permission === 'default') {
          try {
            await Notification.requestPermission();
          } catch {
            // ignore
          }
        }
        playRadarPing();
        showToast(`🔔 Watching ${name}! You'll be alerted when Speed lands or goes live there.`);
      }
      localStorage.setItem('speedtracker_watchlist', JSON.stringify(state.watchlist));
      syncServerWebhook(false);
      renderTour(state.data);
    });
  });
}

async function loadStatus(forceRefresh = false) {
  els.btnScan.disabled = true;
  els.btnScan.innerHTML = `⟳ <span class="btn-label">${escapeHtml(t('scanning'))}</span>`;
  try {
    const res = await fetch(`/api/status${forceRefresh ? '?refresh=1' : ''}`);
    if (!res.ok) throw new Error('Failed to load telemetry');
    const data = await res.json();
    state.data = data;
    renderTelemetry(data);
    renderMap(data);
    renderSightings(data);
    renderTour(data);
    if (forceRefresh) {
      showToast('Radar scan complete — synced with YouTube telemetry.');
    }
  } catch (err) {
    showToast(`Scan error: ${err.message}`);
  } finally {
    els.btnScan.disabled = false;
    els.btnScan.innerHTML = `⟳ <span class="btn-label">${escapeHtml(t('scanNow'))}</span>`;
  }
}

async function loadLocationsDatalist() {
  try {
    const res = await fetch('/api/locations');
    const json = await res.json();
    els.citiesDatalist.innerHTML = (json.cities || [])
      .map((c) => `<option value="${escapeHtml(c.city)}, ${escapeHtml(c.country)}"></option>`)
      .join('');
  } catch {
    // non-fatal
  }
}

// Tabs
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
  });
});

function syncFilterControlsUI() {
  els.confSlider.value = String(state.minConfidence);
  els.confSliderVal.textContent = `${state.minConfidence}%+`;
  document.querySelectorAll('.lg-toggle').forEach((btn) => {
    btn.classList.toggle('active', Boolean(state.tiers[btn.dataset.tier]));
  });
}

function applyConfidenceFilter() {
  syncFilterControlsUI();
  if (state.data) {
    renderMap(state.data);
    renderSightings(state.data);
  }
}

// Live search filter in Sightings tab
if (els.feedSearch) {
  els.feedSearch.addEventListener('input', () => {
    state.searchQuery = els.feedSearch.value;
    applyConfidenceFilter();
  });
}

// Confidence slider
els.confSlider.addEventListener('input', () => {
  state.minConfidence = Number(els.confSlider.value);
  state.tiers = { high: true, medium: true, low: true };
  document.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
  applyConfidenceFilter();
});

// Confidence presets in sidebar
document.querySelectorAll('.filter-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
    chip.classList.add('active');
    const preset = chip.dataset.preset;
    if (preset === 'all') {
      state.minConfidence = 0;
      state.tiers = { high: true, medium: true, low: true };
    } else if (preset === 'high') {
      state.minConfidence = 85;
      state.tiers = { high: true, medium: false, low: false };
    } else if (preset === 'medium') {
      state.minConfidence = 55;
      state.tiers = { high: true, medium: true, low: false };
    } else if (preset === 'low') {
      state.minConfidence = 0;
      state.tiers = { high: false, medium: false, low: true };
    }
    applyConfidenceFilter();
  });
});

// Map legend individual tier toggles
document.querySelectorAll('.lg-toggle').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tier = btn.dataset.tier;
    state.tiers[tier] = !state.tiers[tier];
    state.minConfidence = 0;
    document.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
    applyConfidenceFilter();
  });
});

// Custom SpeedTracker Dark HUD Drop-Up Selector events
els.btnJumpTrigger.addEventListener('click', (e) => {
  e.stopPropagation();
  const isOpen = els.jumpDropdown.classList.toggle('open');
  els.jumpMenu.classList.toggle('hidden', !isOpen);
  els.btnJumpTrigger.setAttribute('aria-expanded', String(isOpen));
});

document.addEventListener('click', (e) => {
  if (!els.jumpDropdown.contains(e.target)) {
    closeJumpMenu();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeJumpMenu();
});

els.btnToggleLabels.addEventListener('click', () => {
  state.showPinLabels = !state.showPinLabels;
  els.btnToggleLabels.classList.toggle('active', state.showPinLabels);
  if (state.data) renderMap(state.data);
});

// Live radar cursor lat/lng readout
map.on('mousemove', (e) => {
  const lat = Math.abs(e.latlng.lat).toFixed(4) + (e.latlng.lat >= 0 ? '° N' : '° S');
  const lng = Math.abs(e.latlng.lng).toFixed(4) + (e.latlng.lng >= 0 ? '° E' : '° W');
  els.cursorCoords.textContent = `${lat}, ${lng}`;
});

els.btnScan.addEventListener('click', () => loadStatus(true));
els.btnNotifyMe.addEventListener('click', toggleNotifyAlert);
els.btnVdClose.addEventListener('click', closeVideoDrawer);

// Smooth horizontal wheel scroll on the clip quick-strip
els.vdQuickStrip.addEventListener(
  'wheel',
  (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      els.vdQuickStrip.scrollLeft += e.deltaY;
    }
  },
  { passive: false }
);

// Draggable & free-edge/corner-resizable floating player constrained to .map-stage
function clampVideoDrawerPosition() {
  const stage = els.videoDrawer.parentElement;
  if (!stage) return;
  const maxWidth = Math.max(280, stage.clientWidth - 16);
  if (els.videoDrawer.offsetWidth > maxWidth) {
    els.videoDrawer.style.width = `${maxWidth}px`;
  }
  if (!els.videoDrawer.style.left) return;
  const maxLeft = Math.max(8, stage.clientWidth - els.videoDrawer.offsetWidth - 8);
  const maxTop = Math.max(8, stage.clientHeight - els.videoDrawer.offsetHeight - 8);
  const curLeft = parseFloat(els.videoDrawer.style.left) || 0;
  const curTop = parseFloat(els.videoDrawer.style.top) || 0;
  els.videoDrawer.style.left = `${Math.min(maxLeft, Math.max(8, curLeft))}px`;
  els.videoDrawer.style.top = `${Math.min(maxTop, Math.max(8, curTop))}px`;
}

(() => {
  let dragState = null;
  let resizeState = null;

  function ensureExplicitPosition() {
    const stage = els.videoDrawer.parentElement;
    if (!stage) return null;
    const stageRect = stage.getBoundingClientRect();
    const drawerRect = els.videoDrawer.getBoundingClientRect();
    const startLeft = drawerRect.left - stageRect.left;
    const startTop = drawerRect.top - stageRect.top;
    els.videoDrawer.style.right = 'auto';
    els.videoDrawer.style.left = `${startLeft}px`;
    els.videoDrawer.style.top = `${startTop}px`;
    return { stage, stageRect, drawerRect, startLeft, startTop };
  }

  // Drag by header
  els.vdDragHandle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, a')) return;
    const geom = ensureExplicitPosition();
    if (!geom) return;
    dragState = {
      pointerId: e.pointerId,
      offsetX: e.clientX - geom.drawerRect.left,
      offsetY: e.clientY - geom.drawerRect.top,
      stageRect: geom.stageRect
    };
    els.videoDrawer.classList.add('dragging');
    els.vdDragHandle.setPointerCapture(e.pointerId);
  });

  els.vdDragHandle.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const stage = els.videoDrawer.parentElement;
    const maxLeft = Math.max(8, stage.clientWidth - els.videoDrawer.offsetWidth - 8);
    const maxTop = Math.max(8, stage.clientHeight - els.videoDrawer.offsetHeight - 8);
    const nextLeft = Math.min(maxLeft, Math.max(8, e.clientX - dragState.stageRect.left - dragState.offsetX));
    const nextTop = Math.min(maxTop, Math.max(8, e.clientY - dragState.stageRect.top - dragState.offsetY));
    els.videoDrawer.style.left = `${nextLeft}px`;
    els.videoDrawer.style.top = `${nextTop}px`;
  });

  const endDrag = (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    els.videoDrawer.classList.remove('dragging');
    try {
      els.vdDragHandle.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
    dragState = null;
  };

  els.vdDragHandle.addEventListener('pointerup', endDrag);
  els.vdDragHandle.addEventListener('pointercancel', endDrag);

  // Free resize from any edge or corner (scales smoothly while keeping 16:9 video frame crisp)
  els.videoDrawer.querySelectorAll('.vd-resize').forEach((handle) => {
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const geom = ensureExplicitPosition();
      if (!geom) return;

      const chromeHeight = geom.drawerRect.height - (geom.drawerRect.width * 9) / 16;
      resizeState = {
        handle,
        dir: handle.dataset.resize,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startWidth: geom.drawerRect.width,
        startHeight: geom.drawerRect.height,
        startLeft: geom.startLeft,
        startTop: geom.startTop,
        startRight: geom.startLeft + geom.drawerRect.width,
        startBottom: geom.startTop + geom.drawerRect.height,
        chromeHeight,
        stageWidth: geom.stage.clientWidth,
        stageHeight: geom.stage.clientHeight
      };
      els.videoDrawer.classList.add('dragging');
      handle.setPointerCapture(e.pointerId);
    });

    handle.addEventListener('pointermove', (e) => {
      if (!resizeState || e.pointerId !== resizeState.pointerId) return;
      const { dir, startX, startY, startWidth, startLeft, startTop, startRight, startBottom, chromeHeight, stageWidth, stageHeight } = resizeState;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      const minWidth = 280;
      const maxWidthByStage = Math.min(960, stageWidth - 16);
      const maxWidthByHeight = Math.max(minWidth, ((stageHeight - 16 - chromeHeight) * 16) / 9);
      const hardMaxWidth = Math.min(maxWidthByStage, maxWidthByHeight);

      let widthDelta = 0;
      if (dir.includes('e')) widthDelta = dx;
      else if (dir.includes('w')) widthDelta = -dx;
      else if (dir.includes('s')) widthDelta = dy * (16 / 9);
      else if (dir.includes('n')) widthDelta = -dy * (16 / 9);

      // For diagonal corners, let whichever axis moved more drive the scale smoothly
      if (dir.length === 2) {
        const xDelta = dir.includes('e') ? dx : -dx;
        const yDelta = (dir.includes('s') ? dy : -dy) * (16 / 9);
        widthDelta = Math.abs(xDelta) >= Math.abs(yDelta) ? xDelta : yDelta;
      }

      let nextWidth = Math.max(minWidth, Math.min(hardMaxWidth, startWidth + widthDelta));
      let nextLeft = startLeft;
      let nextTop = startTop;

      if (dir.includes('w')) {
        nextLeft = startRight - nextWidth;
        if (nextLeft < 8) {
          nextLeft = 8;
          nextWidth = Math.max(minWidth, startRight - 8);
        }
      } else {
        const availRight = stageWidth - 8 - startLeft;
        if (nextWidth > availRight) nextWidth = Math.max(minWidth, availRight);
      }

      const nextHeight = (nextWidth * 9) / 16 + chromeHeight;
      if (dir.includes('n')) {
        nextTop = startBottom - nextHeight;
        if (nextTop < 8) {
          nextTop = 8;
          const availHeight = startBottom - 8 - chromeHeight;
          nextWidth = Math.max(minWidth, Math.min(nextWidth, (availHeight * 16) / 9));
          if (dir.includes('w')) nextLeft = startRight - nextWidth;
        }
      } else if (nextTop + nextHeight > stageHeight - 8) {
        const availHeight = stageHeight - 8 - nextTop - chromeHeight;
        nextWidth = Math.max(minWidth, Math.min(nextWidth, (availHeight * 16) / 9));
        if (dir.includes('w')) nextLeft = startRight - nextWidth;
      }

      els.videoDrawer.style.width = `${Math.round(nextWidth)}px`;
      els.videoDrawer.style.left = `${Math.round(nextLeft)}px`;
      els.videoDrawer.style.top = `${Math.round(nextTop)}px`;
    });

    const endResize = (e) => {
      if (!resizeState || e.pointerId !== resizeState.pointerId) return;
      els.videoDrawer.classList.remove('dragging');
      try {
        handle.releasePointerCapture(e.pointerId);
      } catch {
        // already released
      }
      resizeState = null;
    };

    handle.addEventListener('pointerup', endResize);
    handle.addEventListener('pointercancel', endResize);
  });

  window.addEventListener('resize', clampVideoDrawerPosition);
})();
els.btnOpenPlayer.addEventListener('click', () => {
  if (!els.videoDrawer.classList.contains('hidden')) {
    closeVideoDrawer();
    return;
  }
  const live = state.data?.telemetry?.live;
  const biliLive = state.data?.telemetry?.bilibiliLive;
  if (state.lang === 'zh') {
    if (biliLive?.isLive || live?.mode === 'live') {
      openVideoDrawer(
        biliLive?.url || 'https://live.bilibili.com/1864382878',
        biliLive?.title || live?.title || 'B站直播中',
        'BILIBILI LIVE · ishowspeedsui'
      );
      return;
    }
    const firstCn = BILIBILI_CN_CLIPS[0];
    if (firstCn) {
      openVideoDrawer(firstCn.url, firstCn.title, firstCn.src);
      return;
    }
  }
  if (live?.videoUrl && live.mode === 'live') {
    openVideoDrawer(live.videoUrl, live.title || 'IShowSpeed Live', 'YOUTUBE LIVE · ISHOWSPEED OFFICIAL');
  } else if (live?.videoUrl && live.mode === 'upcoming') {
    openVideoDrawer(live.videoUrl, live.title || 'Upcoming Stream', 'WAITING ROOM · ISHOWSPEED OFFICIAL');
  } else {
    const first = getActivePlayableClips()[0];
    if (first) openVideoDrawer(first.url || `https://www.youtube.com/watch?v=${first.id}`, first.title, first.src);
  }
});
syncNotifyButtonsUI();

// Route Replay engine
function stopReplayTimer() {
  clearInterval(state.replay.timer);
  state.replay.timer = null;
  state.replay.playing = false;
  els.btnReplayPlay.textContent = '▶ PLAY';
}

function goToReplayStep(index, fly = true) {
  const stops = state.replay.stops;
  if (!stops.length) return;
  const clamped = Math.max(0, Math.min(stops.length - 1, index));
  state.replay.index = clamped;
  const stop = stops[clamped];

  els.replayRange.max = String(stops.length - 1);
  els.replayRange.value = String(clamped);
  els.replayStepBadge.textContent = `STEP ${clamped + 1} / ${stops.length}`;
  els.replayStopTitle.textContent = `${stop.landmark || stop.title} (${stop.city})`;
  els.replayStopTime.textContent = new Date(stop.timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  if (state.data) {
    renderMap(state.data);
  }
  const marker = markerIndex.get(stop.id);
  if (fly) {
    map.flyTo([stop.lat, stop.lng], 13, { duration: 0.85 });
  }
  if (marker) {
    setTimeout(() => marker.openPopup(), fly ? 450 : 50);
  }
}

function startReplay() {
  const all = state.data?.sightings || [];
  const stops = [...all]
    .filter((s) => getTier(getConfidence(s)) === 'high' && typeof s.lat === 'number')
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  if (stops.length < 2) {
    showToast('Need at least 2 high-confidence stops to replay route.');
    return;
  }

  state.replay.active = true;
  state.replay.stops = stops;
  state.replay.index = 0;
  els.replayBar.classList.remove('hidden');
  els.btnReplayToggle.classList.add('active');
  els.btnReplayToggle.textContent = '■ EXIT REPLAY';
  goToReplayStep(0, true);
  toggleReplayPlay(true);
}

function exitReplay() {
  stopReplayTimer();
  state.replay.active = false;
  els.replayBar.classList.add('hidden');
  els.btnReplayToggle.classList.remove('active');
  els.btnReplayToggle.textContent = '▶ REPLAY';
  map.closePopup();
  if (state.data) renderMap(state.data);
}

function toggleReplayPlay(forcePlay) {
  const shouldPlay = typeof forcePlay === 'boolean' ? forcePlay : !state.replay.playing;
  stopReplayTimer();
  if (!shouldPlay) return;

  state.replay.playing = true;
  els.btnReplayPlay.textContent = '⏸ PAUSE';
  const intervalMs = state.replay.speed === 2 ? 1700 : 3000;
  state.replay.timer = setInterval(() => {
    if (state.replay.index >= state.replay.stops.length - 1) {
      stopReplayTimer();
      showToast('Route replay complete!');
      return;
    }
    goToReplayStep(state.replay.index + 1, true);
  }, intervalMs);
}

els.btnReplayToggle.addEventListener('click', () => {
  if (state.replay.active) exitReplay();
  else startReplay();
});
els.btnReplayClose.addEventListener('click', exitReplay);
els.btnReplayPlay.addEventListener('click', () => {
  if (state.replay.index >= state.replay.stops.length - 1 && !state.replay.playing) {
    goToReplayStep(0, true);
  }
  toggleReplayPlay();
});
els.btnReplayPrev.addEventListener('click', () => {
  stopReplayTimer();
  goToReplayStep(state.replay.index - 1, true);
});
els.btnReplayNext.addEventListener('click', () => {
  stopReplayTimer();
  goToReplayStep(state.replay.index + 1, true);
});
els.btnReplaySpeed.addEventListener('click', () => {
  state.replay.speed = state.replay.speed === 1 ? 2 : 1;
  els.btnReplaySpeed.textContent = `${state.replay.speed}x`;
  if (state.replay.playing) toggleReplayPlay(true);
});
els.replayRange.addEventListener('input', () => {
  stopReplayTimer();
  goToReplayStep(Number(els.replayRange.value), true);
});

// Modal & Map Pin Picker
function openReportModal() {
  els.formError.classList.add('hidden');
  els.reportModal.classList.remove('hidden');
}

function closeReportModal() {
  els.reportModal.classList.add('hidden');
}

els.btnReport.addEventListener('click', openReportModal);
els.btnCloseModal.addEventListener('click', closeReportModal);
els.btnCancelModal.addEventListener('click', closeReportModal);
els.reportModal.querySelector('.modal-backdrop').addEventListener('click', closeReportModal);

els.btnPickMap.addEventListener('click', () => {
  state.pickingPin = true;
  closeReportModal();
  els.pinPickBanner.classList.remove('hidden');
  document.getElementById('map').style.cursor = 'crosshair';
});

els.btnCancelPick.addEventListener('click', () => {
  state.pickingPin = false;
  els.pinPickBanner.classList.add('hidden');
  document.getElementById('map').style.cursor = '';
  openReportModal();
});

map.on('click', (e) => {
  if (!state.pickingPin) return;
  state.pickingPin = false;
  state.pickedCoords = {
    lat: Number(e.latlng.lat.toFixed(4)),
    lng: Number(e.latlng.lng.toFixed(4))
  };
  els.pinPickBanner.classList.add('hidden');
  document.getElementById('map').style.cursor = '';
  els.pickedCoordsDisplay.textContent = `📍 Map zone selected: ${state.pickedCoords.lat}, ${state.pickedCoords.lng} (will be blurred ~1.5km for safety)`;
  els.pickedCoordsDisplay.classList.remove('hidden');
  openReportModal();
});

els.reportForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.formError.classList.add('hidden');

  const formData = new FormData(els.reportForm);
  const payload = {
    city: formData.get('city'),
    landmark: formData.get('landmark'),
    proofUrl: formData.get('proofUrl'),
    reporter: formData.get('reporter'),
    notes: formData.get('notes'),
    ...(state.pickedCoords || {})
  };

  try {
    const res = await fetch('/api/sightings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (!res.ok) {
      els.formError.textContent = json.error || 'Could not submit sighting.';
      els.formError.classList.remove('hidden');
      return;
    }

    els.reportForm.reset();
    state.pickedCoords = null;
    els.pickedCoordsDisplay.classList.add('hidden');
    closeReportModal();
    showToast('Sighting logged with district safety blur!');
    await loadStatus(false);

    // Fly to newly added pin
    if (json.sighting) {
      map.flyTo([json.sighting.lat, json.sighting.lng], 11, { duration: 0.9 });
    }
  } catch (err) {
    els.formError.textContent = `Network error: ${err.message}`;
    els.formError.classList.remove('hidden');
  }
});

// 24/7 Server-Side Webhook & Test Alert controls
async function syncServerWebhook(showFeedback = true) {
  const val = state.webhookUrl;
  if (!val) return;
  try {
    const res = await fetch('/api/webhooks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: val, countries: state.watchlist })
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Could not save webhook');
    if (showFeedback) {
      els.webhookStatus.textContent = `✓ 24/7 server webhook active (${state.watchlist.length ? state.watchlist.join(', ') : 'all live streams'}).`;
      showToast('✓ 24/7 server webhook saved to SQLite!');
    }
  } catch (err) {
    if (showFeedback) {
      els.webhookStatus.textContent = `⚠ ${err.message}`;
      showToast(err.message);
    }
  }
}

if (els.inputWebhook) {
  els.inputWebhook.value = state.webhookUrl;
}

els.btnSaveWebhook.addEventListener('click', async () => {
  const val = els.inputWebhook.value.trim();
  if (!val) {
    if (state.webhookUrl) {
      await fetch('/api/webhooks', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: state.webhookUrl })
      }).catch(() => {});
    }
    state.webhookUrl = '';
    localStorage.setItem('speedtracker_webhook', '');
    els.webhookStatus.textContent = 'Server webhook removed.';
    showToast('Server webhook removed.');
    return;
  }
  if (!val.startsWith('https://')) {
    els.webhookStatus.textContent = 'Webhook URL must start with https://';
    return;
  }
  state.webhookUrl = val;
  localStorage.setItem('speedtracker_webhook', val);
  await syncServerWebhook(true);
});

els.btnTestWebhook.addEventListener('click', async () => {
  const val = els.inputWebhook.value.trim();
  if (!val) {
    showToast('Enter a Discord/Slack https:// webhook URL first.');
    return;
  }
  els.btnTestWebhook.disabled = true;
  try {
    const res = await fetch('/api/webhooks/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url: val,
        message: '⚡ SPEEDTRACKER v0.4 — Webhook test ping successful! Ready for live alerts.'
      })
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Webhook ping failed');
    state.webhookUrl = val;
    localStorage.setItem('speedtracker_webhook', val);
    els.webhookStatus.textContent = `✓ Test ping delivered (HTTP ${json.status})!`;
    showToast('✓ Webhook test ping delivered!');
  } catch (err) {
    els.webhookStatus.textContent = `⚠ ${err.message}`;
    showToast(`Webhook error: ${err.message}`);
  } finally {
    els.btnTestWebhook.disabled = false;
  }
});

els.btnSimAlert.addEventListener('click', () => {
  const watchedNames =
    state.watchlist.length > 0
      ? `Watchlist armed for: ${state.watchlist.join(', ')}`
      : 'Tip: tap 🔔 on any country in ASIA TOUR to arm country-arrival alerts!';
  fireLiveAlert('⚡ SPEEDTRACKER TEST ALERT', watchedNames);
});

// Real-time Server-Sent Events (SSE) on Node, or automatic 15s Edge Sync on Cloudflare Workers
async function connectLiveStream() {
  try {
    const probe = await fetch('/api/health');
    if (probe.ok) {
      const info = await probe.json();
      if (info.runtime === 'cloudflare-workers') {
        if (els.ssePill) {
          els.ssePill.textContent = '● EDGE SYNC (15s)';
          els.ssePill.classList.remove('health-err');
          els.ssePill.classList.add('health-ok');
        }
        setInterval(() => loadStatus(false), 15_000);
        return;
      }
    }
  } catch {
    // fall through to SSE
  }

  const es = new EventSource('/api/events');

  es.addEventListener('connected', () => {
    if (els.ssePill) {
      els.ssePill.textContent = '● SSE LIVE';
      els.ssePill.classList.remove('health-err');
      els.ssePill.classList.add('health-ok');
    }
  });

  es.addEventListener('sighting_created', (e) => {
    try {
      const { sighting } = JSON.parse(e.data);
      if (sighting?.countryCode && state.watchlist.includes(sighting.countryCode)) {
        fireLiveAlert(
          `🚨 WATCHLIST HIT: ${sighting.country}`,
          `New sighting in ${sighting.city} — ${sighting.landmark}`
        );
      } else if (sighting) {
        showToast(`📍 New sighting logged: ${sighting.landmark} (${sighting.city})`);
      }
    } catch {
      // ignore parse errors
    }
    loadStatus(false);
  });

  es.addEventListener('sighting_confirmed', () => {
    loadStatus(false);
  });

  es.addEventListener('sightings_updated', () => {
    loadStatus(false);
  });

  es.addEventListener('telemetry_ready', () => {
    loadStatus(false);
  });

  es.addEventListener('live_change', (e) => {
    try {
      const { live } = JSON.parse(e.data);
      if (live?.mode === 'live') {
        const loc = live.detectedLocation;
        const watchedHit = loc?.countryCode && state.watchlist.includes(loc.countryCode);
        if (state.notifyArmed || watchedHit) {
          fireLiveAlert(
            watchedHit ? `🚨 WATCHLIST LIVE: ${loc.country}!` : '🔴 ISHOWSPEED IS LIVE NOW!',
            live.title || 'Live IRL stream started on YouTube'
          );
        }
      }
    } catch {
      // ignore
    }
    loadStatus(false);
  });

  es.onerror = () => {
    if (els.ssePill) {
      els.ssePill.textContent = '○ RECONNECTING SSE...';
      els.ssePill.classList.remove('health-ok');
      els.ssePill.classList.add('health-err');
    }
  };
}

// Free vertical drag-to-resize for the mobile/narrow bottom panel
const btnMobileSheet = document.getElementById('btn-mobile-sheet');
if (btnMobileSheet) {
  const ws = document.querySelector('.workspace');
  let sheetDrag = null;

  btnMobileSheet.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const sidepanel = document.getElementById('sidepanel');
    sheetDrag = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startH: sidepanel.getBoundingClientRect().height,
      wsHeight: ws.getBoundingClientRect().height
    };
    btnMobileSheet.classList.add('resizing');
    btnMobileSheet.setPointerCapture(e.pointerId);
  });

  btnMobileSheet.addEventListener('pointermove', (e) => {
    if (!sheetDrag || e.pointerId !== sheetDrag.pointerId) return;
    const dy = sheetDrag.startY - e.clientY;
    const minH = 160;
    const maxH = Math.max(minH, Math.round(sheetDrag.wsHeight * 0.85));
    const nextH = Math.round(Math.min(maxH, Math.max(minH, sheetDrag.startH + dy)));
    ws.style.setProperty('--mobile-panel-h', `${nextH}px`);
    map.invalidateSize({ animate: false });
  });

  const endSheetDrag = (e) => {
    if (!sheetDrag || e.pointerId !== sheetDrag.pointerId) return;
    btnMobileSheet.classList.remove('resizing');
    try {
      btnMobileSheet.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
    sheetDrag = null;
    map.invalidateSize({ animate: false });
  };

  btnMobileSheet.addEventListener('pointerup', endSheetDrag);
  btnMobileSheet.addEventListener('pointercancel', endSheetDrag);
}

function applyLanguageToStaticDom() {
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
  document.title = state.lang === 'zh' ? 'SPEEDTRACKER // 甲亢哥公开直播雷达' : 'SPEEDTRACKER // Public IRL Radar';

  if (els.btnLangToggle) els.btnLangToggle.textContent = state.lang === 'zh' ? 'EN' : '中文';
  if (els.brandTitleText) els.brandTitleText.textContent = t('brandTitle');
  if (els.brandSubText) els.brandSubText.textContent = t('brandSub');
  if (els.lastFixLabel) els.lastFixLabel.textContent = t('lastFixLabel');

  // Topbar buttons
  syncNotifyButtonsUI();
  if (els.btnScan && !els.btnScan.disabled) {
    els.btnScan.innerHTML = `⟳ <span class="btn-label">${escapeHtml(t('scanNow'))}</span>`;
  }
  if (els.btnReport) {
    els.btnReport.innerHTML = `+ <span class="btn-label-short">${escapeHtml(t('reportShort'))}</span><span class="btn-label-full">${escapeHtml(t('reportFull'))}</span>`;
  }

  // Map chrome
  const safeSpan = document.querySelector('.hud-chip-safe span:last-child');
  if (safeSpan) safeSpan.textContent = t('safetyBlurChip');
  const pinBannerSpan = document.querySelector('#pin-pick-banner span');
  if (pinBannerSpan) pinBannerSpan.textContent = t('pinPickBanner');
  if (els.btnCancelPick) els.btnCancelPick.textContent = t('cancel');
  if (els.btnReplayToggle) els.btnReplayToggle.textContent = state.replay.active ? t('exitReplay') : t('replay');
  if (els.btnToggleLabels) els.btnToggleLabels.textContent = t('labels');
  syncPlayerToggleButton();

  // Legend labels (preserve count spans)
  const lgHigh = document.querySelector('.lg-toggle[data-tier="high"]');
  const lgMed = document.querySelector('.lg-toggle[data-tier="medium"]');
  const lgLow = document.querySelector('.lg-toggle[data-tier="low"]');
  if (lgHigh) lgHigh.innerHTML = `<i class="lg-dot lg-high"></i> ${escapeHtml(t('highTier'))} <span id="lg-count-high">${els.lgCountHigh?.textContent || '(0)'}</span>`;
  if (lgMed) lgMed.innerHTML = `<i class="lg-dot lg-med"></i> ${escapeHtml(t('medTier'))} <span id="lg-count-med">${els.lgCountMed?.textContent || '(0)'}</span>`;
  if (lgLow) lgLow.innerHTML = `<i class="lg-dot lg-low"></i> ${escapeHtml(t('lowTier'))} <span id="lg-count-low">${els.lgCountLow?.textContent || '(0)'}</span>`;
  els.lgCountHigh = document.getElementById('lg-count-high');
  els.lgCountMed = document.getElementById('lg-count-med');
  els.lgCountLow = document.getElementById('lg-count-low');

  // Tabs
  const tabFeedBtn = document.querySelector('.tab[data-tab="feed"]');
  const tabTourBtn = document.querySelector('.tab[data-tab="tour"]');
  const tabTelBtn = document.querySelector('.tab[data-tab="telemetry"]');
  if (tabFeedBtn) tabFeedBtn.textContent = t('tabSightings');
  if (tabTourBtn) {
    const badgeVal = els.tourCountBadge?.textContent || '0/13';
    tabTourBtn.innerHTML = `${escapeHtml(t('tabTour'))} <span id="tour-count-badge">${escapeHtml(badgeVal)}</span>`;
    els.tourCountBadge = document.getElementById('tour-count-badge');
  }
  if (tabTelBtn) tabTelBtn.textContent = t('tabTelemetry');

  const mobileLabel = document.getElementById('mobile-sheet-label');
  if (mobileLabel) mobileLabel.textContent = t('dragResize');

  // Feed filters & search
  if (els.feedSearch) els.feedSearch.placeholder = t('searchPlaceholder');
  const cfTitle = document.querySelector('.cf-title');
  if (cfTitle) cfTitle.textContent = t('confFilterTitle');
  const pAll = document.querySelector('.filter-chip[data-preset="all"]');
  const pHigh = document.querySelector('.filter-chip[data-preset="high"]');
  const pMed = document.querySelector('.filter-chip[data-preset="medium"]');
  const pLow = document.querySelector('.filter-chip[data-preset="low"]');
  if (pAll) pAll.textContent = t('filterAll');
  if (pHigh) pHigh.textContent = t('filterHigh');
  if (pMed) pMed.textContent = t('filterMed');
  if (pLow) pLow.textContent = t('filterLow');

  // Tour header
  const tourTitle = document.querySelector('.tour-title');
  const tourHint = document.querySelector('.tour-hint');
  if (tourTitle) tourTitle.textContent = t('tourTitle');
  if (tourHint) tourHint.textContent = t('tourHint');

  // Telemetry labels
  const elSrc = document.getElementById('label-signal-sources');
  const elCn = document.getElementById('label-official-cn');
  const elScan = document.getElementById('label-last-scan');
  if (elSrc) elSrc.textContent = t('signalSourcesLabel');
  if (elCn) elCn.textContent = t('officialCnSourceLabel');
  if (elScan) elScan.textContent = t('lastScanLabel');
  if (els.btnSimAlert) els.btnSimAlert.textContent = t('testAlertBtn');
  if (els.btnSaveWebhook) els.btnSaveWebhook.textContent = t('saveBtn');
  if (els.btnTestWebhook) els.btnTestWebhook.textContent = t('pingBtn');
  if (els.webhookStatus && !els.webhookStatus.textContent.startsWith('✓') && !els.webhookStatus.textContent.startsWith('⚠')) {
    els.webhookStatus.textContent = t('webhookHint');
  }
  const policyUl = document.querySelector('.policy-list');
  if (policyUl && Array.isArray(t('policyItems'))) {
    policyUl.innerHTML = t('policyItems').map((li) => `<li>${li}</li>`).join('');
  }

  // Report modal
  const mTitle = document.getElementById('modal-title');
  const sCallout = document.querySelector('.safety-callout');
  if (mTitle) mTitle.textContent = t('reportModalTitle');
  if (sCallout) sCallout.innerHTML = t('safetyCallout');
  const inCity = document.getElementById('input-city');
  const inLm = document.getElementById('input-landmark');
  const inProof = document.getElementById('input-proof');
  const inRep = document.getElementById('input-reporter');
  const inNotes = document.getElementById('input-notes');
  if (inCity) inCity.placeholder = t('cityPlaceholder');
  if (inLm) inLm.placeholder = t('landmarkPlaceholder');
  if (inProof) inProof.placeholder = t('proofPlaceholder');
  if (inRep) inRep.placeholder = t('handlePlaceholder');
  if (inNotes) inNotes.placeholder = t('detailsPlaceholder');
  const subBtn = document.getElementById('btn-submit-report');
  if (subBtn) subBtn.textContent = t('transmitBtn');
  if (els.btnCancelModal) els.btnCancelModal.textContent = t('cancel');
  if (els.btnPickMap) els.btnPickMap.textContent = t('pickOnMap');
}

function setLanguage(nextLang) {
  state.lang = nextLang === 'zh' ? 'zh' : 'en';
  localStorage.setItem('speedtracker_lang', state.lang);
  mountLanguageTileLayer(state.lang);
  applyLanguageToStaticDom();
  if (state.data) {
    renderTelemetry(state.data);
    renderMap(state.data);
    renderSightings(state.data);
    renderTour(state.data);
    renderQuickStrip();
  }
}

function applyTheme(nextTheme) {
  state.theme = nextTheme === 'light' ? 'light' : 'dark';
  localStorage.setItem('speedtracker_theme', state.theme);
  document.documentElement.setAttribute('data-theme', state.theme);
  if (els.btnThemeToggle) {
    els.btnThemeToggle.textContent = state.theme === 'light' ? '🌙' : '☀️';
    els.btnThemeToggle.title = state.theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode';
  }
}

if (els.btnThemeToggle) {
  els.btnThemeToggle.addEventListener('click', () => {
    applyTheme(state.theme === 'light' ? 'dark' : 'light');
  });
}

if (els.btnLangToggle) {
  els.btnLangToggle.addEventListener('click', () => {
    setLanguage(state.lang === 'zh' ? 'en' : 'zh');
  });
}

// Boot
applyTheme(state.theme);
applyLanguageToStaticDom();
syncFilterControlsUI();
loadLocationsDatalist();
loadStatus(false);
connectLiveStream();
// Fallback safety sync every 2 minutes in addition to real-time SSE
setInterval(() => loadStatus(false), 120_000);
