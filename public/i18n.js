/* SPEEDTRACKER v1.2 Bilingual i18n Dictionary (EN / 中文) */

window.SPEED_I18N = {
  en: {
    brandTitle: 'SPEEDTRACKER',
    brandSub: 'PUBLIC IRL STREAM & SIGHTING RADAR // INSPIRED BY SPIDEY TRACKER',
    lastFixLabel: 'LAST CONFIRMED FIX',
    loading: 'Loading...',
    noFix: 'No fix yet',
    scanningSignal: 'SCANNING SIGNAL...',
    liveNow: 'LIVE NOW',
    viewers: 'VIEWERS',
    watching: 'watching',
    onAir: 'ON AIR',
    nextStreamScheduled: 'NEXT STREAM SCHEDULED',
    offlineStandby: 'OFFLINE // STANDBY',
    upcomingStream: '◷ UPCOMING STREAM',
    standbyTag: '○ STANDBY · CLIPS READY',
    standbyTitle: 'Stream offline — watch latest China Tour clips',
    liveRightNow: '● LIVE RIGHT NOW',
    startingSoon: 'STARTING SOON',
    scheduled: 'SCHEDULED',
    openPlayer: '📺 PLAYER',
    closePlayer: '✕ PLAYER',
    notifyMe: 'NOTIFY ME',
    alertArmed: 'ALERT ARMED',
    scanNow: 'SCAN NOW',
    scanning: 'SCANNING...',
    reportShort: 'REPORT',
    reportFull: 'REPORT SIGHTING',
    safetyBlurChip: 'SAFETY BLUR ACTIVE',
    pinPickBanner: 'CLICK ANYWHERE ON THE MAP TO SET APPROXIMATE PUBLIC ZONE',
    cancel: 'CANCEL',
    replay: '▶ REPLAY',
    exitReplay: '■ EXIT REPLAY',
    labels: '◫ LABELS',
    play: '▶ PLAY',
    pause: '⏸ PAUSE',
    step: 'STEP',
    highTier: 'High 85%+',
    medTier: 'Med 55–84%',
    lowTier: 'Low <55%',
    tabSightings: 'SIGHTINGS',
    tabTour: 'ASIA TOUR',
    tabTelemetry: 'TELEMETRY',
    dragResize: 'DRAG TO RESIZE PANEL',
    searchPlaceholder: '🔍 Search city, landmark, or notes...',
    confFilterTitle: 'CONFIDENCE FILTER',
    filterAll: 'ALL',
    filterHigh: 'HIGH 85%+',
    filterMed: 'MED 55%+',
    filterLow: 'LOW ONLY',
    minConfSummary: (min, vis, total) => `MIN ${min}% · ${vis}/${total} PINS`,
    noMatchingData: 'No data points match the current search / confidence filter.',
    stopSingular: 'STOP',
    stopPlural: 'STOPS',
    todayPrefix: 'TODAY',
    sourceLink: 'SOURCE ↗',
    openLink: 'OPEN ↗',
    bySpotter: (r) => `by ${r}`,
    confSuffix: '% CONF',
    confLong: '% CONFIDENCE',
    staleBadge: 'STALE',
    tierOfficial: 'OFFICIAL STREAM',
    tierHigh: 'HIGH CONFIDENCE',
    tierClip: 'CORROBORATED CLIP',
    tierMed: 'MEDIUM CONFIDENCE',
    tierRumor: 'SPECULATED / RUMOR',
    tierUnverified: 'UNVERIFIED TIP',
    unverifiedTipHint: 'Unverified tip',
    tourTitle: 'ASIA TOUR PART 2 (DEC 2026)',
    watchedPill: (n) => `🔔 ${n} WATCHED`,
    tourProgress: (v, t, pct) => `${v} of ${t} countries confirmed (${pct}%)`,
    tourHint: 'Click any country to pan map · Tap 🔔 to get alerted when Speed arrives there',
    pending: 'PENDING',
    alertArmedMeta: 'ALERT ARMED',
    signalSourcesLabel: 'LIVE SIGNAL SOURCES (AUTO-SCANNED)',
    officialCnSourceLabel: 'OFFICIAL CHINESE PLATFORMS (PREFERRED IN 中文)',
    biliLiveLink: 'BILIBILI LIVE ↗',
    ytLiveLink: 'YOUTUBE ↗',
    lastScanLabel: 'LAST SCAN',
    alertsWebhookLabel: 'LIVE ALERTS & WEBHOOK (DISCORD / SLACK)',
    testAlertBtn: '⚡ TEST ALERT',
    saveBtn: 'SAVE',
    pingBtn: 'PING',
    webhookHint: 'Saved on the server (SQLite) — fires 24/7 even when your browser tab is closed.',
    signalWireLabel: 'LIVE MULTI-SOURCE SIGNAL WIRE',
    safetyPolicyLabel: 'SAFETY & ACCURACY POLICY',
    policyItems: [
      '<strong>Live streams:</strong> City/district fix parsed from public YouTube telemetry (auto-pinned with safety blur).',
      '<strong>Community pins:</strong> Auto-blurred (~1.5 km radius) to prevent real-time mobbing.',
      '<strong>Zero doxxing:</strong> Hotels, private homes, flights, and license plates are rejected.',
      '<strong>Auto-signals:</strong> YouTube (primary), Live Speedy, Speedy Boykins & Google News auto-surface new city buzz.'
    ],
    reportModalTitle: 'REPORT PUBLIC SIGHTING',
    safetyCallout: '🛡 <strong>Public spots only.</strong> Coordinates are automatically blurred to district level (~1.5 km). Reports mentioning hotels, private residences, flights, or plates will be blocked.',
    cityLabel: 'City / Country *',
    cityPlaceholder: 'e.g. Hangzhou, Shanghai, Tokyo...',
    orMapPin: 'Or Map Pin',
    pickOnMap: '📍 PICK ON MAP',
    landmarkLabel: 'Public Landmark / District *',
    landmarkPlaceholder: 'e.g. West Lake, Shibuya Crossing, Marina Bay...',
    proofLabel: 'Proof Clip Link (YouTube or Bilibili BV — optional)',
    proofPlaceholder: 'https://youtube.com/... or https://bilibili.com/video/BV...',
    handleLabel: 'Your Handle (optional)',
    handlePlaceholder: 'Spotter handle',
    detailsLabel: 'Details (optional)',
    detailsPlaceholder: "What's happening? Live stream or public appearance?",
    transmitBtn: 'TRANSMIT SIGHTING',
    latestJump: (city, cnt) => `◎ Latest: ${city} (${cnt})`,
    latestStop: '◎ Latest Stop',
    fitAllStops: '🌏 Fit All Stops',
    allCountry: (c) => `All ${c}`,
    justNow: 'just now',
    minsAgo: (m) => `${m}m ago`,
    hrsAgo: (h) => `${h}h ago`,
    waitingBadge: '◷ WAITING ROOM · STREAM NOT LIVE YET',
    waitingSub: 'Live feed starts automatically when Speed goes live — or pick a playable clip below.',
    restrictedBadge: 'YOUTUBE EMBED RESTRICTED ON FULL VOD',
    restrictedMain: 'WATCH ON YOUTUBE',
    restrictedSub: 'YouTube restricts external playback for this full VOD. Open it on YouTube or switch to a playable clip below.',
    watchFullVod: 'WATCH FULL VOD ON YOUTUBE ↗',
    openOnYt: 'OPEN ON YOUTUBE ↗',
    openOnBili: 'OPEN ON BILIBILI ↗',
    countries: {},
    cities: {}
  },

  zh: {
    brandTitle: 'SPEEDTRACKER',
    brandSub: '甲亢哥公开直播与目击雷达 // 灵感源自蜘蛛侠追踪器',
    lastFixLabel: '最新确认位置',
    loading: '加载中...',
    noFix: '暂无定位',
    scanningSignal: '扫描信号中...',
    liveNow: '正在直播',
    viewers: '人在线',
    watching: '人观看',
    onAir: '直播中',
    nextStreamScheduled: '下场直播已排期',
    offlineStandby: '离线 // 待命中',
    upcomingStream: '◷ 即将开播',
    standbyTag: '○ 离线待命 · 可看切片',
    standbyTitle: '当前未开播 — 点击播放器观看中国行最新切片',
    liveRightNow: '● 正在直播',
    startingSoon: '即将开始',
    scheduled: '已排期',
    openPlayer: '📺 播放器',
    closePlayer: '✕ 播放器',
    notifyMe: '开播提醒',
    alertArmed: '提醒已开启',
    scanNow: '立即扫描',
    scanning: '扫描中...',
    reportShort: '上报',
    reportFull: '上报目击',
    safetyBlurChip: '安全模糊保护中',
    pinPickBanner: '点击地图任意位置选择大致公共区域',
    cancel: '取消',
    replay: '▶ 路线回放',
    exitReplay: '■ 退出回放',
    labels: '◫ 地标标签',
    play: '▶ 播放',
    pause: '⏸ 暂停',
    step: '第',
    highTier: '高 85%+',
    medTier: '中 55–84%',
    lowTier: '低 <55%',
    tabSightings: '目击动态',
    tabTour: '亚洲巡演',
    tabTelemetry: '实时信号',
    dragResize: '上下拖动调整面板高度',
    searchPlaceholder: '🔍 搜索城市、地标或备注...',
    confFilterTitle: '可信度筛选',
    filterAll: '全部',
    filterHigh: '高 85%+',
    filterMed: '中 55%+',
    filterLow: '仅低可信',
    minConfSummary: (min, vis, total) => `最低 ${min}% · 显示 ${vis}/${total} 条`,
    noMatchingData: '当前搜索或可信度筛选下暂无数据点。',
    stopSingular: '个点位',
    stopPlural: '个点位',
    todayPrefix: '今天',
    sourceLink: '来源 ↗',
    openLink: '打开 ↗',
    bySpotter: (r) => `上报者：${r}`,
    confSuffix: '% 可信',
    confLong: '% 可信度',
    staleBadge: '较旧',
    tierOfficial: '官方直播',
    tierHigh: '高可信',
    tierClip: '多源切片',
    tierMed: '中可信',
    tierRumor: '行程传闻',
    tierUnverified: '未核实线索',
    unverifiedTipHint: '未核实线索',
    tourTitle: '2026 亚洲巡演第二季（13国）',
    watchedPill: (n) => `🔔 已关注 ${n} 国`,
    tourProgress: (v, t, pct) => `已确认到访 ${v} / ${t} 个国家 (${pct}%)`,
    tourHint: '点击国家快速跳转地图 · 点 🔔 在甲亢哥抵达该国时收到提醒',
    pending: '待到访',
    alertArmedMeta: '已开启提醒',
    signalSourcesLabel: '实时信号源（自动扫描）',
    officialCnSourceLabel: '官方中文平台（中文界面优先）',
    biliLiveLink: 'B站直播间 ↗',
    ytLiveLink: 'YOUTUBE ↗',
    lastScanLabel: '上次扫描时间',
    alertsWebhookLabel: '开播提醒与 WEBHOOK（Discord / Slack）',
    testAlertBtn: '⚡ 测试提醒',
    saveBtn: '保存',
    pingBtn: '测试推送',
    webhookHint: '持久化存储在服务端数据库 —— 关闭网页也能 24/7 自动推送提醒。',
    signalWireLabel: '多源实时情报流',
    safetyPolicyLabel: '安全与可信度机制',
    policyItems: [
      '<strong>主信号源：</strong>默认以 YouTube 官方实时直播与 RSS 为主，同时列出 B站（ishowspeedsui）官方中文渠道。',
      '<strong>防围堵安全模糊：</strong>社区上报坐标自动模糊约 1.5 公里，防止实时围堵。',
      '<strong>严格防开盒：</strong>自动拦截酒店房号、私人住址、车牌号与私人航班信息。',
      '<strong>防恶意刷分：</strong>单 IP 限投 1 票，按来源设可信度上下限，5 踩以上垃圾线索自动隔离。'
    ],
    reportModalTitle: '上报公开目击点位',
    safetyCallout: '🛡 <strong>仅限公开地标或商圈。</strong>坐标将自动模糊至区域级别（约 1.5 km），包含酒店、私人住址、航班或车牌的上报将被拦截。',
    cityLabel: '城市 / 国家 *',
    cityPlaceholder: '例如：杭州、上海、东京...',
    orMapPin: '或地图选点',
    pickOnMap: '📍 地图选点',
    landmarkLabel: '公开地标 / 商圈名称 *',
    landmarkPlaceholder: '例如：西湖、河坊街、涩谷十字路口...',
    proofLabel: '实拍视频链接（支持 B站 / 抖音 / 小红书 / YouTube，选填）',
    proofPlaceholder: 'https://www.bilibili.com/video/BV... 或抖音/小红书链接',
    handleLabel: '你的昵称（选填）',
    handlePlaceholder: '热心网友',
    detailsLabel: '现场情况（选填）',
    detailsPlaceholder: '正在直播还是路人偶遇？大概发生了什么？',
    transmitBtn: '提交目击信号',
    latestJump: (city, cnt) => `◎ 最新：${city} (${cnt})`,
    latestStop: '◎ 最新点位',
    fitAllStops: '🌏 查看全部点位',
    allCountry: (c) => `全部 ${c}`,
    justNow: '刚刚',
    minsAgo: (m) => `${m}分钟前`,
    hrsAgo: (h) => `${h}小时前`,
    waitingBadge: '◷ 候播厅 · 尚未开播',
    waitingSub: '开播后自动切换直播画面，也可点击下方 B站 / YouTube 切片立即观看。',
    restrictedBadge: 'YouTube 限制此完整录播外链播放',
    restrictedMain: '前往 YouTube 观看',
    restrictedSub: 'YouTube 限制了该完整录播的嵌入播放，可直接点下方按钮跳转，或切换下方可播放切片（含国内免梯 B站切片）。',
    watchFullVod: '前往 YouTube 观看完整录播 ↗',
    openOnYt: '前往 YouTube 打开 ↗',
    openOnBili: '前往 B站打开 ↗',
    countries: {
      China: '中国',
      Japan: '日本',
      'South Korea': '韩国',
      Singapore: '新加坡',
      Malaysia: '马来西亚',
      Indonesia: '印度尼西亚',
      Thailand: '泰国',
      Vietnam: '越南',
      Philippines: '菲律宾',
      Cambodia: '柬埔寨',
      Laos: '老挝',
      Brunei: '文莱',
      'Timor-Leste': '东帝汶'
    },
    cities: {
      Hangzhou: '杭州',
      Shanghai: '上海',
      Guangzhou: '广州',
      'Hong Kong': '香港',
      Chongqing: '重庆',
      Zhangjiajie: '张家界',
      Beijing: '北京',
      Chengdu: '成都',
      Shenzhen: '深圳',
      Tokyo: '东京',
      Osaka: '大阪',
      Kyoto: '京都',
      Seoul: '首尔',
      Busan: '釜山',
      Singapore: '新加坡',
      'Kuala Lumpur': '吉隆坡',
      Jakarta: '雅加达',
      Bali: '巴厘岛',
      Bangkok: '曼谷',
      'Ho Chi Minh City': '胡志明市',
      Hanoi: '河内',
      Manila: '马尼拉'
    }
  }
};

window.SPEED_ZH_STOPS = {
  'sz-01-robot-showdown': {
    landmark: '深圳南山机器人科技体验区（3.4米跳高机器人）',
    notes: '中国行第三站深圳：获赠深圳校服，体验“双胞胎甲亢哥”格斗机器人、同步后空翻及 3.4 米跳高机器人。'
  },
  'sh-04b-oriental-pearl-balun': {
    landmark: '陆家嘴东方明珠广场（Balun 品牌发布）',
    notes: '上海直播中途在东方明珠广场附近舞台举办个人运动品牌 Balun 倒计时发布活动。'
  },
  'sh-03b-baiyulan-agibot': {
    landmark: '北外滩白玉兰广场观景台（智元机器人太极）',
    notes: '新华社报道：在上海北外滩白玉兰广场观景台与国产智元 AGIBOT A3 人形机器人合练太极。'
  },
  'rumor-gz-next': {
    landmark: '广州（媒体传闻六城之一）',
    notes: '行程传闻：港媒与外媒提及中国行可能涵盖广州，且直播中甲亢哥多次把杭州口误念成“广州”。'
  },
  'rumor-hk-next': {
    landmark: '香港（媒体传闻六城之一）',
    notes: '行程传闻：多家报道称东南亚站前可能重返香港，尚未官宣。'
  },
  'rumor-cq-next': {
    landmark: '重庆赛博之城（重返传闻）',
    notes: '粉丝热议：在上海与“卤鹅哥”重逢后，粉丝呼声极高希望其重返重庆。'
  },
  'rumor-zjj-next': {
    landmark: '张家界 / 七星山（传闻）',
    notes: '早期媒体报道提及的潜在中国站之一，官方尚未确认。'
  },
  'tip-hz-east-station': {
    landmark: '杭州东站周边区域',
    notes: '未核实路人线索：称看到安保与拍摄车队往东站方向移动，坐标已做区域模糊处理。'
  },
  'tip-hz-wulin': {
    landmark: '武林广场 / 延安路商圈',
    notes: '单一抖音网友爆料称晚间疑似车队路过，暂无实拍画面核实。'
  },
  'tip-hz-in77': {
    landmark: '湖滨银泰 in77 步行街区',
    notes: '知味观晚饭后湖滨商圈聚集大量粉丝，尚不确定是否下车步行。'
  },
  'hz-10-qianjiang-led': {
    landmark: '钱江新城灯光秀大屏',
    notes: '钱塘江畔钱江新城巨型 LED 建筑群点亮甲亢哥专属灯光秀。'
  },
  'hz-09-zhiweiguan': {
    landmark: '知味观（西湖醋鱼 & 联动陈泽）',
    notes: '与主播陈泽共进晚餐，品尝西湖醋鱼大呼“完美”，现场跳《阳光彩虹小白马》并给大厨表演后空翻。'
  },
  'hz-08-songcheng': {
    landmark: '杭州宋城景区',
    notes: '穿古装汉服体验宋代文化表演，并参与景区抛绣球“成亲”名场面。'
  },
  'hz-07-hefang-crafts': {
    landmark: '河坊街传统手工艺区',
    notes: '在五名保镖护送下体验捶铜、制扇以及辨认中药材等传统技艺。'
  },
  'hz-06-hefang-wudalang': {
    landmark: '河坊街武大郎烧饼摊（学打快板）',
    notes: '跟武大郎烧饼摊主学打快板，现编中文“我现在在杭州，我是甲亢哥……SIU！”。'
  },
  'hz-05-robotics-lab': {
    landmark: '滨江高新区机器人展演区',
    notes: '近距离互动人形 AI 机器人，并被迷你功夫机器人逗得激动大喊。'
  },
  'hz-04-library': {
    landmark: '杭州图书馆 / 市民中心广场',
    notes: '浙江本地媒体回顾视频记录其打卡杭州图书馆广场并表演后空翻。'
  },
  'hz-03-yujian-pavilion': {
    landmark: '西湖遇见亭（宋代点茶 & 越剧）',
    notes: '体验径山宋代点茶并在茶沫写下“Speed”，观赏越剧并夸赞演唱《茉莉花》的古装机器人“你看起来很漂亮”。'
  },
  'hz-02b-leifeng-view': {
    landmark: '西湖南线 / 雷峰塔视角水域',
    notes: '乘画舫游湖途经雷峰塔远景机位（直播画面地理定位）。'
  },
  'hz-02-three-pools': {
    landmark: '三潭印月（明珠号画舫）',
    notes: '身穿许仙古装登明珠号画舫被称“黑许仙”，打卡三潭印月并喝上了玩梗一年的真龙井茶。'
  },
  'hz-01b-lotus-starch': {
    landmark: '湖滨步道摊位（误点藕粉）',
    notes: '寒潮降温想买杯热水，结果阴差阳错端回一碗杭州传统藕粉。'
  },
  'hz-01-hubin-pier': {
    landmark: '西湖湖滨码头',
    notes: '中国行第二天西湖开播，在围观市民与大妈的热情欢呼下终于纠正发音喊准“杭州！”。'
  },
  'sh-07-fan-cars': {
    landmark: '黄浦区街头（粉丝痛车惊喜）',
    notes: '上海粉丝准备定制痛车迎接重返中国，具体路口做商圈级模糊。'
  },
  'sh-06-xuxin-pingpong': {
    landmark: '上海乒乓球馆（1v1 奥运冠军许昕）',
    notes: '与“人民艺术家”奥运冠军许昕惊喜单挑乒乓球，被大蟒天花板发球秀懵。'
  },
  'sh-05-braised-goose': {
    landmark: '人民广场 / 南京路西段（重逢卤鹅哥）',
    notes: '与2025年结缘的重庆“卤鹅哥”重逢，获赠华为三折叠手机并全程中文致谢“谢谢，我好开心！”。'
  },
  'sh-04-ronaldo-statue': {
    landmark: '南京东路步行街（C罗雕像）',
    notes: '打卡南京东路 C 罗雕像，带领满街围观粉丝齐喊“SIUUU”。'
  },
  'sh-03-jinmao': {
    landmark: '金茂大厦 88 层高空步道（粉丝辨认）',
    notes: '身系安全绳高空中文开场“大家好，我是甲亢哥”。因大雾遮挡天际线，多家粉丝号辨认为金茂大厦 88 层。'
  },
  'sh-02b-printshop-dance': {
    landmark: '黄浦老城街区（闪身步热舞）',
    notes: '开播前预热短视频，在街头店铺门前跳起中文网络爆火的“闪身步”。'
  },
  'sh-02-mahjong': {
    landmark: '上海老城茶馆商圈（打麻将）',
    notes: '正式开播前体验上海麻将预热互动。'
  },
  'sh-01-bund': {
    landmark: '外滩滨江步道（清晨太极）',
    notes: '清晨在外滩与上海爷爷奶奶一起打太极，反差感拉满登上热搜。'
  }
};

window.SPEED_ZH_ALIASES = {
  'sz-01-robot-showdown': '深圳机器人',
  'sh-04b-oriental-pearl-balun': '东方明珠发布',
  'sh-03b-baiyulan-agibot': '白玉兰机器人',
  'sh-01-bund': '外滩太极',
  'sh-04-ronaldo-statue': '南京路C罗',
  'sh-05-braised-goose': '重逢卤鹅哥',
  'sh-06-xuxin-pingpong': '单挑许昕',
  'hz-01-hubin-pier': '湖滨码头',
  'hz-02-three-pools': '三潭印月',
  'hz-03-yujian-pavilion': '遇见亭点茶',
  'hz-05-robotics-lab': '滨江机器人',
  'hz-06-hefang-wudalang': '河坊街快板',
  'hz-07-hefang-crafts': '河坊街手艺',
  'hz-08-songcheng': '杭州宋城',
  'hz-09-zhiweiguan': '知味观醋鱼',
  'hz-10-qianjiang-led': '钱江灯光秀'
};

// Preferred Chinese platform playable videos & sources (Bilibili / Douyin / Xiaohongshu) when UI is in 中文
window.SPEED_ZH_MEDIA = {
  'sz-01-robot-showdown': {
    playUrl: 'https://live.bilibili.com/1864382878',
    sourceUrl: 'https://live.bilibili.com/1864382878',
    sourceLabel: 'B站直播 ↗',
    platform: 'BILIBILI LIVE · ishowspeedsui',
    query: '甲亢哥 深圳 机器人'
  },
  'sh-01-bund': {
    playUrl: 'https://www.bilibili.com/video/BV1RHkez5EEp/',
    sourceUrl: 'https://www.bilibili.com/video/BV1RHkez5EEp/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 外滩太极',
    query: '甲亢哥 上海 外滩 太极'
  },
  'sh-02-mahjong': {
    playUrl: 'https://www.bilibili.com/video/BV14UCGzgEvf/',
    sourceUrl: 'https://www.bilibili.com/video/BV14UCGzgEvf/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 上海打麻将',
    query: '甲亢哥 上海 麻将'
  },
  'sh-02b-printshop-dance': {
    playUrl: 'https://www.bilibili.com/video/BV11aCwz3EFy/',
    sourceUrl: 'https://www.bilibili.com/video/BV11aCwz3EFy/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 闪身步热舞',
    query: '甲亢哥 上海 闪身步'
  },
  'sh-04-ronaldo-statue': {
    playUrl: 'https://www.bilibili.com/video/BV1qDkDz8EAx/',
    sourceUrl: 'https://www.bilibili.com/video/BV1qDkDz8EAx/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 上海C罗雕像',
    query: '甲亢哥 南京东路 C罗雕像'
  },
  'sh-04b-oriental-pearl-balun': {
    playUrl: 'https://www.bilibili.com/video/BV14bCwzVEkf/',
    sourceUrl: 'https://www.bilibili.com/video/BV14bCwzVEkf/',
    sourceLabel: 'B站官方 ↗',
    platform: 'BILIBILI OFFICIAL · ishowspeedsui',
    query: '甲亢哥 上海 balun'
  },
  'sh-05-braised-goose': {
    playUrl: 'https://www.bilibili.com/video/BV1oAkUzXEzb/',
    sourceUrl: 'https://www.bilibili.com/video/BV1oAkUzXEzb/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 卤鹅哥三折叠',
    query: '甲亢哥 卤鹅哥 华为三折叠'
  },
  'sh-06-xuxin-pingpong': {
    playUrl: 'https://www.bilibili.com/video/BV12YkXzUEHx/',
    sourceUrl: 'https://www.bilibili.com/video/BV12YkXzUEHx/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 单挑奥运冠军许昕',
    query: '甲亢哥 许昕 乒乓球'
  },
  'hz-01-hubin-pier': {
    playUrl: 'https://www.bilibili.com/video/BV1tPCczrEdw/',
    sourceUrl: 'https://www.bilibili.com/video/BV1tPCczrEdw/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 杭州行第二天',
    query: '甲亢哥 杭州 西湖'
  },
  'hz-02-three-pools': {
    playUrl: 'https://www.bilibili.com/video/BV1tPCczrEdw/',
    sourceUrl: 'https://www.bilibili.com/video/BV1tPCczrEdw/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 杭州西湖画舫',
    query: '甲亢哥 西湖 许仙'
  },
  'hz-03-yujian-pavilion': {
    playUrl: 'https://www.bilibili.com/video/BV1tPCczrEdw/',
    sourceUrl: 'https://www.bilibili.com/video/BV1tPCczrEdw/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 遇见亭点茶',
    query: '甲亢哥 杭州 宋代点茶 机器人'
  },
  'hz-07-hefang-crafts': {
    playUrl: 'https://www.bilibili.com/video/BV1HgkfzfE2j/',
    sourceUrl: 'https://www.bilibili.com/video/BV1HgkfzfE2j/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 杭州老中医体验',
    query: '甲亢哥 杭州 河坊街 中医'
  },
  'hz-09-zhiweiguan': {
    playUrl: 'https://www.bilibili.com/video/BV1qCkZz7EV6/',
    sourceUrl: 'https://www.bilibili.com/video/BV1qCkZz7EV6/',
    sourceLabel: 'B站 ↗',
    platform: 'BILIBILI · 知味观联动陈泽',
    query: '甲亢哥 知味观 西湖醋鱼 陈泽'
  }
};
