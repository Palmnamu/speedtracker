// Curated geocoding dictionary for IShowSpeed's 13-country Asia Tour Part 2 (Dec 2026)
// plus major global hubs. Used to automatically map stream titles & community reports.

export const ASIA_TOUR_2026_COUNTRIES = [
  { code: 'CN', name: 'China', flag: '🇨🇳', lat: 35.8617, lng: 104.1954, zoom: 5 },
  { code: 'JP', name: 'Japan', flag: '🇯🇵', lat: 36.2048, lng: 138.2529, zoom: 6 },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷', lat: 35.9078, lng: 127.7669, zoom: 7 },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬', lat: 1.3521, lng: 103.8198, zoom: 11 },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾', lat: 4.2105, lng: 101.9758, zoom: 6 },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩', lat: -2.5489, lng: 118.0149, zoom: 5 },
  { code: 'TH', name: 'Thailand', flag: '🇹🇭', lat: 15.87, lng: 100.9925, zoom: 6 },
  { code: 'VN', name: 'Vietnam', flag: '🇻🇳', lat: 14.0583, lng: 108.2772, zoom: 6 },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭', lat: 12.8797, lng: 121.774, zoom: 6 },
  { code: 'KH', name: 'Cambodia', flag: '🇰🇭', lat: 12.5657, lng: 104.991, zoom: 7 },
  { code: 'LA', name: 'Laos', flag: '🇱🇦', lat: 19.8563, lng: 102.4955, zoom: 7 },
  { code: 'BN', name: 'Brunei', flag: '🇧🇳', lat: 4.5353, lng: 114.7277, zoom: 9 },
  { code: 'TL', name: 'Timor-Leste', flag: '🇹🇱', lat: -8.8742, lng: 125.7275, zoom: 8 }
];

export const KNOWN_CITIES = [
  // China
  { city: 'Shanghai', country: 'China', countryCode: 'CN', lat: 31.2304, lng: 121.4737, aliases: ['shanghai', '上海'] },
  { city: 'Hangzhou', country: 'China', countryCode: 'CN', lat: 30.2741, lng: 120.1551, aliases: ['hangzhou', '杭州'] },
  { city: 'Beijing', country: 'China', countryCode: 'CN', lat: 39.9042, lng: 116.4074, aliases: ['beijing', 'peking', '北京'] },
  { city: 'Chongqing', country: 'China', countryCode: 'CN', lat: 29.563, lng: 106.5516, aliases: ['chongqing', '重庆'] },
  { city: 'Chengdu', country: 'China', countryCode: 'CN', lat: 30.5728, lng: 104.0668, aliases: ['chengdu', '成都'] },
  { city: 'Shenzhen', country: 'China', countryCode: 'CN', lat: 22.5431, lng: 114.0579, aliases: ['shenzhen', '深圳'] },
  { city: 'Guangzhou', country: 'China', countryCode: 'CN', lat: 23.1291, lng: 113.2644, aliases: ['guangzhou', '广州'] },
  { city: 'Hong Kong', country: 'China', countryCode: 'CN', lat: 22.3193, lng: 114.1694, aliases: ['hong kong', 'hongkong', '香港'] },
  { city: 'Xi\'an', country: 'China', countryCode: 'CN', lat: 34.3416, lng: 108.9398, aliases: ['xian', 'xi\'an', '西安'] },
  { city: 'Nanjing', country: 'China', countryCode: 'CN', lat: 32.0603, lng: 118.7969, aliases: ['nanjing', '南京'] },
  { city: 'Wuhan', country: 'China', countryCode: 'CN', lat: 30.5928, lng: 114.3055, aliases: ['wuhan', '武汉'] },
  { city: 'Suzhou', country: 'China', countryCode: 'CN', lat: 31.2989, lng: 120.5853, aliases: ['suzhou', '苏州'] },
  { city: 'Changsha', country: 'China', countryCode: 'CN', lat: 28.2282, lng: 112.9388, aliases: ['changsha', '长沙'] },
  { city: 'Macau', country: 'China', countryCode: 'CN', lat: 22.1987, lng: 113.5439, aliases: ['macau', 'macao', '澳门'] },
  // Japan
  { city: 'Tokyo', country: 'Japan', countryCode: 'JP', lat: 35.6762, lng: 139.6503, aliases: ['tokyo', 'shibuya', 'shinjuku', 'akihabara', '东京'] },
  { city: 'Osaka', country: 'Japan', countryCode: 'JP', lat: 34.6937, lng: 135.5023, aliases: ['osaka', 'dotonbori', '大阪'] },
  { city: 'Kyoto', country: 'Japan', countryCode: 'JP', lat: 35.0116, lng: 135.7681, aliases: ['kyoto', '京都'] },
  // South Korea
  { city: 'Seoul', country: 'South Korea', countryCode: 'KR', lat: 37.5665, lng: 126.978, aliases: ['seoul', 'gangnam', 'hongdae', 'myeongdong', '首尔'] },
  { city: 'Busan', country: 'South Korea', countryCode: 'KR', lat: 35.1796, lng: 129.0756, aliases: ['busan', '釜山'] },
  // Southeast Asia
  { city: 'Singapore', country: 'Singapore', countryCode: 'SG', lat: 1.3521, lng: 103.8198, aliases: ['singapore', 'marina bay', 'sentosa', '新加坡'] },
  { city: 'Kuala Lumpur', country: 'Malaysia', countryCode: 'MY', lat: 3.139, lng: 101.6869, aliases: ['kuala lumpur', 'klcc', 'bukit bintang', '吉隆坡'] },
  { city: 'Penang', country: 'Malaysia', countryCode: 'MY', lat: 5.4141, lng: 100.3288, aliases: ['penang', '槟城'] },
  { city: 'Jakarta', country: 'Indonesia', countryCode: 'ID', lat: -6.2088, lng: 106.8456, aliases: ['jakarta', '雅加达'] },
  { city: 'Bali', country: 'Indonesia', countryCode: 'ID', lat: -8.3405, lng: 115.092, aliases: ['bali', 'denpasar', 'canggu', '巴厘岛'] },
  { city: 'Yogyakarta', country: 'Indonesia', countryCode: 'ID', lat: -7.7956, lng: 110.3695, aliases: ['yogyakarta', 'jogja'] },
  { city: 'Bangkok', country: 'Thailand', countryCode: 'TH', lat: 13.7563, lng: 100.5018, aliases: ['bangkok', '曼谷'] },
  { city: 'Phuket', country: 'Thailand', countryCode: 'TH', lat: 7.8804, lng: 98.3923, aliases: ['phuket', '普吉岛'] },
  { city: 'Chiang Mai', country: 'Thailand', countryCode: 'TH', lat: 18.7883, lng: 98.9853, aliases: ['chiang mai', '清迈'] },
  { city: 'Ho Chi Minh City', country: 'Vietnam', countryCode: 'VN', lat: 10.8231, lng: 106.6297, aliases: ['ho chi minh', 'saigon', '胡志明'] },
  { city: 'Hanoi', country: 'Vietnam', countryCode: 'VN', lat: 21.0278, lng: 105.8342, aliases: ['hanoi', '河内'] },
  { city: 'Da Nang', country: 'Vietnam', countryCode: 'VN', lat: 16.0544, lng: 108.2022, aliases: ['da nang', 'danang', '岘港'] },
  { city: 'Manila', country: 'Philippines', countryCode: 'PH', lat: 14.5995, lng: 120.9842, aliases: ['manila', 'bgc', 'makati', '马尼拉'] },
  { city: 'Cebu', country: 'Philippines', countryCode: 'PH', lat: 10.3157, lng: 123.8854, aliases: ['cebu'] },
  { city: 'Phnom Penh', country: 'Cambodia', countryCode: 'KH', lat: 11.5564, lng: 104.9282, aliases: ['phnom penh'] },
  { city: 'Siem Reap', country: 'Cambodia', countryCode: 'KH', lat: 13.3633, lng: 103.8564, aliases: ['siem reap', 'angkor'] },
  { city: 'Vientiane', country: 'Laos', countryCode: 'LA', lat: 17.9757, lng: 102.6331, aliases: ['vientiane'] },
  { city: 'Luang Prabang', country: 'Laos', countryCode: 'LA', lat: 19.8833, lng: 102.1347, aliases: ['luang prabang'] },
  { city: 'Bandar Seri Begawan', country: 'Brunei', countryCode: 'BN', lat: 4.9031, lng: 114.9398, aliases: ['bandar seri begawan', 'brunei'] },
  { city: 'Dili', country: 'Timor-Leste', countryCode: 'TL', lat: -8.5569, lng: 125.5603, aliases: ['dili', 'timor-leste', 'east timor'] }
];

const COUNTRY_ALIASES = [
  { code: 'CN', name: 'China', aliases: ['china', '🇨🇳'], defaultCity: 'Shanghai', lat: 31.2304, lng: 121.4737 },
  { code: 'JP', name: 'Japan', aliases: ['japan', '🇯🇵'], defaultCity: 'Tokyo', lat: 35.6762, lng: 139.6503 },
  { code: 'KR', name: 'South Korea', aliases: ['south korea', 'korea', '🇰🇷'], defaultCity: 'Seoul', lat: 37.5665, lng: 126.978 },
  { code: 'SG', name: 'Singapore', aliases: ['singapore', '🇸🇬'], defaultCity: 'Singapore', lat: 1.3521, lng: 103.8198 },
  { code: 'MY', name: 'Malaysia', aliases: ['malaysia', '🇲🇾'], defaultCity: 'Kuala Lumpur', lat: 3.139, lng: 101.6869 },
  { code: 'ID', name: 'Indonesia', aliases: ['indonesia', '🇮🇩'], defaultCity: 'Jakarta', lat: -6.2088, lng: 106.8456 },
  { code: 'TH', name: 'Thailand', aliases: ['thailand', '🇹🇭'], defaultCity: 'Bangkok', lat: 13.7563, lng: 100.5018 },
  { code: 'VN', name: 'Vietnam', aliases: ['vietnam', '🇻🇳'], defaultCity: 'Ho Chi Minh City', lat: 10.8231, lng: 106.6297 },
  { code: 'PH', name: 'Philippines', aliases: ['philippines', '🇵🇭'], defaultCity: 'Manila', lat: 14.5995, lng: 120.9842 },
  { code: 'KH', name: 'Cambodia', aliases: ['cambodia', '🇰🇭'], defaultCity: 'Phnom Penh', lat: 11.5564, lng: 104.9282 },
  { code: 'LA', name: 'Laos', aliases: ['laos', '🇱🇦'], defaultCity: 'Vientiane', lat: 17.9757, lng: 102.6331 },
  { code: 'BN', name: 'Brunei', aliases: ['brunei', '🇧🇳'], defaultCity: 'Bandar Seri Begawan', lat: 4.9031, lng: 114.9398 },
  { code: 'TL', name: 'Timor-Leste', aliases: ['timor-leste', 'timor leste', 'east timor', '🇹🇱'], defaultCity: 'Dili', lat: -8.5569, lng: 125.5603 }
];

/**
 * Extracts best-guess city & country coordinates from a stream title or text snippet.
 * Returns precision level ('city' | 'country' | null).
 */
export function detectLocationFromText(text = '') {
  const lower = text.toLowerCase();

  for (const loc of KNOWN_CITIES) {
    if (loc.aliases.some((alias) => lower.includes(alias))) {
      return {
        city: loc.city,
        country: loc.country,
        countryCode: loc.countryCode,
        lat: loc.lat,
        lng: loc.lng,
        precision: 'city',
        radiusMeters: 8000
      };
    }
  }

  for (const c of COUNTRY_ALIASES) {
    if (c.aliases.some((alias) => lower.includes(alias))) {
      return {
        city: `${c.name} (City TBD)`,
        country: c.name,
        countryCode: c.code,
        lat: c.lat,
        lng: c.lng,
        precision: 'country',
        radiusMeters: 250000
      };
    }
  }

  return null;
}
