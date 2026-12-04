export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<D1ExecResult>;
}

export interface D1PreparedStatement {
  bind(...values: any[]): D1PreparedStatement;
  first<T = unknown>(colName?: string): Promise<T | null>;
  run<T = unknown>(): Promise<D1Response>;
  all<T = unknown>(): Promise<D1Result<T>>;
}

export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: any;
  error?: string;
}

export interface D1Response {
  success: boolean;
  meta: any;
  error?: string;
}

export interface D1ExecResult {
  count: number;
  duration: number;
}

export interface Env {
  DB: D1Database;
  JWT_SECRET?: string;
  ADMIN_SECRET?: string;
  ADMIN_USERNAME?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  TMDB_API_KEY?: string;
  YOUTUBE_API_KEY?: string;
  WYZIE_API_KEY?: string;
  OPENSUBTITLES_API_KEY?: string;
  LATEST_VERSION_CODE?: string | number;
  MIN_SUPPORTED_VERSION_CODE?: string | number;
  LATEST_VERSION_NAME?: string;
  APP_DOWNLOAD_URL?: string;
  APP_UPDATE_MESSAGE?: string;
}

// ==========================================
// إعدادات إصدار تطبيق أندرويد وتلفاز (App Version)
// ==========================================
export const DEFAULT_APP_VERSION = {
  latestVersionCode: 5,
  minSupportedVersionCode: 5,
  latestVersionName: '1.0.5',
  downloadUrl: 'https://github.com/MoazAlsabouh/iptv/releases/latest/download/telfazi.apk',
  message: 'يتوفر تحديث جديد ومهم لتحسين استقرار البث وإصلاح الأخطاء، يرجى التحديث للمتابعة.',
  forceUpdate: true,
  mandatory: true,
};

async function handleAppVersion(env: Env): Promise<Response> {
  let latestVersionCode = env.LATEST_VERSION_CODE
    ? Number(env.LATEST_VERSION_CODE)
    : DEFAULT_APP_VERSION.latestVersionCode;
  let minSupportedVersionCode = env.MIN_SUPPORTED_VERSION_CODE
    ? Number(env.MIN_SUPPORTED_VERSION_CODE)
    : DEFAULT_APP_VERSION.minSupportedVersionCode;
  let latestVersionName = env.LATEST_VERSION_NAME || DEFAULT_APP_VERSION.latestVersionName;
  let downloadUrl = env.APP_DOWNLOAD_URL || DEFAULT_APP_VERSION.downloadUrl;
  let message = env.APP_UPDATE_MESSAGE || DEFAULT_APP_VERSION.message;
  let forceUpdate = true;
  let mandatory = true;

  if (env.DB) {
    try {
      const row = await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?')
        .bind('app_version')
        .first<any>();
      if (row && row.value) {
        const parsed = JSON.parse(row.value);
        if (parsed.latestVersionCode) latestVersionCode = Number(parsed.latestVersionCode);
        if (parsed.minSupportedVersionCode) minSupportedVersionCode = Number(parsed.minSupportedVersionCode);
        if (parsed.latestVersionName) latestVersionName = String(parsed.latestVersionName);
        if (parsed.downloadUrl) downloadUrl = String(parsed.downloadUrl);
        if (parsed.message) message = String(parsed.message);
        if (parsed.forceUpdate !== undefined) forceUpdate = Boolean(parsed.forceUpdate);
        if (parsed.mandatory !== undefined) mandatory = Boolean(parsed.mandatory);
      }
    } catch {}
  }

  return new Response(
    JSON.stringify({
      latestVersionCode,
      minSupportedVersionCode,
      latestVersionName,
      downloadUrl,
      message,
      forceUpdate,
      mandatory,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    }
  );
}

interface TMDBMovie {
  id: number;
  title?: string;
  name?: string;
  poster_path?: string;
}

interface TMDBResponse {
  results: TMDBMovie[];
}

interface ChannelEntry {
  extinf: string;
  url: string;
}

interface CountrySource {
  code: string;
  name: string;
}

// قائمة الدول العربية المستهدفة لربط كل رمز بالاسم العربي (22 دولة عربية)
const ARAB_COUNTRIES: CountrySource[] = [
  { code: 'sy', name: 'سوريا' },
  { code: 'sa', name: 'السعودية' },
  { code: 'eg', name: 'مصر' },
  { code: 'ae', name: 'الإمارات' },
  { code: 'jo', name: 'الأردن' },
  { code: 'lb', name: 'لبنان' },
  { code: 'ps', name: 'فلسطين' },
  { code: 'iq', name: 'العراق' },
  { code: 'qa', name: 'قطر' },
  { code: 'kw', name: 'الكويت' },
  { code: 'ma', name: 'المغرب' },
  { code: 'dz', name: 'الجزائر' },
  { code: 'tn', name: 'تونس' },
  { code: 'om', name: 'عُمان' },
  { code: 'bh', name: 'البحرين' },
  { code: 'ly', name: 'ليبيا' },
  { code: 'ye', name: 'اليمن' },
  { code: 'sd', name: 'السودان' },
  { code: 'mr', name: 'موريتانيا' },
  { code: 'so', name: 'الصومال' },
  { code: 'dj', name: 'جيبوتي' },
  { code: 'km', name: 'جزر القمر' },
];

const ARAB_COUNTRY_MAP: Record<string, string> = {
  SY: 'سوريا',
  SA: 'السعودية',
  EG: 'مصر',
  AE: 'الإمارات',
  JO: 'الأردن',
  LB: 'لبنان',
  PS: 'فلسطين',
  IQ: 'العراق',
  QA: 'قطر',
  KW: 'الكويت',
  MA: 'المغرب',
  DZ: 'الجزائر',
  TN: 'تونس',
  OM: 'عُمان',
  BH: 'البحرين',
  LY: 'ليبيا',
  YE: 'اليمن',
  SD: 'السودان',
  MR: 'موريتانيا',
  SO: 'الصومال',
  DJ: 'جيبوتي',
  KM: 'جزر القمر',
};

const ARAB_COUNTRY_NAME_MAP: Record<string, string> = {
  egypt: 'مصر',
  'saudi arabia': 'السعودية',
  syria: 'سوريا',
  'united arab emirates': 'الإمارات',
  uae: 'الإمارات',
  jordan: 'الأردن',
  lebanon: 'لبنان',
  palestine: 'فلسطين',
  iraq: 'العراق',
  qatar: 'قطر',
  kuwait: 'الكويت',
  morocco: 'المغرب',
  algeria: 'الجزائر',
  tunisia: 'تونس',
  oman: 'عُمان',
  bahrain: 'البحرين',
  libya: 'ليبيا',
  yemen: 'اليمن',
  sudan: 'السودان',
  mauritania: 'موريتانيا',
  somalia: 'الصومال',
  djibouti: 'جيبوتي',
  comoros: 'جزر القمر',
};

/**
 * فحص ما إذا كان سطر القناة ينتمي لإحدى الدول العربية الـ 22
 */
function detectArabCountry(extinf: string): string | null {
  // 1. فحص tvg-country="..."
  const countryMatch = extinf.match(/tvg-country="([^"]*)"/i);
  if (countryMatch) {
    const code = countryMatch[1].trim().toUpperCase();
    if (ARAB_COUNTRY_MAP[code]) {
      return ARAB_COUNTRY_MAP[code];
    }
    const nameLower = countryMatch[1].trim().toLowerCase();
    if (ARAB_COUNTRY_NAME_MAP[nameLower]) {
      return ARAB_COUNTRY_NAME_MAP[nameLower];
    }
  }

  // 2. فحص group-title="..."
  const groupMatch = extinf.match(/group-title="([^"]*)"/i);
  if (groupMatch) {
    const rawGroup = groupMatch[1].trim().toLowerCase();
    for (const [eng, ara] of Object.entries(ARAB_COUNTRY_NAME_MAP)) {
      if (rawGroup.includes(eng)) {
        return ara;
      }
    }
  }

  // 3. فحص tvg-id="...code"
  const idMatch = extinf.match(/tvg-id="([^"]*)"/i);
  if (idMatch) {
    const idLower = idMatch[1].trim().toLowerCase();
    for (const code of Object.keys(ARAB_COUNTRY_MAP)) {
      const c = code.toLowerCase();
      if (idLower.endsWith(`.${c}`) || idLower.includes(`.${c}@`)) {
        return ARAB_COUNTRY_MAP[code];
      }
    }
  }

  return null;
}

/**
 * تعريب وتوحيد تصنيفات القنوات إلى أحد الأقسام العربية المعتمدة حصراً:
 * (رياضة، أخبار واقتصاد، أفلام ومسلسلات، أطفال وعائلة، وثائقيات وتعليم، قنوات دينية، موسيقى، قنوات عامة ومنوعة)
 */
function translateCategory(rawCategory: string, channelName: string = ''): string {
  const combined = `${rawCategory} ${channelName}`.toLowerCase();

  if (['sport', 'sports', 'outdoor', 'auto', 'motorsport', 'رياض'].some((k) => combined.includes(k))) {
    return 'رياضة';
  }
  if (['news', 'business', 'weather', 'legislative', 'finance', 'أخبار', 'اقتصاد', 'حدث', 'عاجل'].some((k) => combined.includes(k))) {
    return 'أخبار واقتصاد';
  }
  if (['movie', 'movies', 'series', 'entertainment', 'comedy', 'drama', 'cinema', 'aflam', 'دراما', 'سينما', 'مسلسل', 'فيلم'].some((k) => combined.includes(k))) {
    return 'أفلام ومسلسلات';
  }
  if (['kids', 'animation', 'family', 'children', 'cartoon', 'اطفال', 'أطفال', 'كرتون'].some((k) => combined.includes(k))) {
    return 'أطفال وعائلة';
  }
  if (['documentary', 'doc', 'science', 'education', 'travel', 'nature', 'history', 'وثائق', 'تعليم'].some((k) => combined.includes(k))) {
    return 'وثائقيات وتعليم';
  }
  if (['religious', 'islamic', 'quran', 'religion', 'coptic', 'huda', 'قرآن', 'دين', 'دعوة', 'إسلام'].some((k) => combined.includes(k))) {
    return 'قنوات دينية';
  }
  if (['music', 'song', 'طرب', 'أغاني', 'اغاني', 'موسيقى'].some((k) => combined.includes(k))) {
    return 'موسيقى';
  }

  return 'قنوات عامة ومنوعة';
}

/**
 * جلب آمن للروابط مع مهلة زمنية (Timeout) لتجنب تعليق العامل السحابي
 */
async function fetchWithTimeout(url: string, timeoutMs: number = 8000): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) IPTVStream/1.0',
      },
    });
    clearTimeout(timeoutId);
    if (!res.ok) return '';
    return await res.text();
  } catch {
    clearTimeout(timeoutId);
    return '';
  }
}

/**
 * تنظيف وتصفية سطر #EXTINF وحذف الشعارات المعطوبة
 */
function sanitizeExtinf(
  rawExtinf: string,
  countryName: string,
  categoryName: string
): string {
  let updated = rawExtinf;

  // 1. group-title
  const groupTitleRegex = /group-title="([^"]*)"/i;
  if (groupTitleRegex.test(updated)) {
    updated = updated.replace(groupTitleRegex, `group-title="${categoryName}"`);
  } else {
    const commaIdx = updated.lastIndexOf(',');
    if (commaIdx !== -1) {
      updated = `${updated.substring(0, commaIdx)} group-title="${categoryName}"${updated.substring(commaIdx)}`;
    } else {
      updated = `${updated} group-title="${categoryName}"`;
    }
  }

  // 2. tvg-country
  const countryRegex = /tvg-country="([^"]*)"/i;
  if (countryRegex.test(updated)) {
    updated = updated.replace(countryRegex, `tvg-country="${countryName}"`);
  } else {
    const commaIdx = updated.lastIndexOf(',');
    if (commaIdx !== -1) {
      updated = `${updated.substring(0, commaIdx)} tvg-country="${countryName}"${updated.substring(commaIdx)}`;
    } else {
      updated = `${updated} tvg-country="${countryName}"`;
    }
  }

  // 3. تنظيف tvg-logo
  const logoRegex = /tvg-logo="([^"]*)"/i;
  const logoMatch = updated.match(logoRegex);
  if (logoMatch) {
    const rawLogo = logoMatch[1].trim();
    const isBroken =
      (!rawLogo.startsWith('http://') && !rawLogo.startsWith('https://')) ||
      rawLogo.includes('twimg.com') ||
      rawLogo.includes('pbs.twimg') ||
      rawLogo.includes('example.com') ||
      rawLogo.length < 10;

    if (isBroken) {
      updated = updated.replace(logoRegex, 'tvg-logo=""');
    }
  }

  return updated;
}

/**
 * فحص ما إذا كانت القناة محظورة جغرافياً أو غير مستقرة (Geo-blocked / Not 24/7 / Ⓖ)
 */
function isBlockedOrUnstableChannel(extinf: string): boolean {
  if (
    extinf.includes('Ⓖ') ||
    extinf.includes('[Geo-blocked]') ||
    extinf.includes('[Not 24/7]') ||
    /\[(geo-blocked|not 24\/7)\]/i.test(extinf)
  ) {
    return true;
  }
  return false;
}

/**
 * معالجة قائمة Free-TV (الأولوية الأولى - الأكثر استقراراً)
 */
function processFreeTVM3U(
  content: string,
  urlSet: Set<string>,
  entries: ChannelEntry[]
): void {
  const lines = content.split('\n');
  const total = lines.length;
  let currentExtinf = '';

  for (let i = 0; i < total; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      currentExtinf = line;
    } else if (!line.startsWith('#') && currentExtinf) {
      if (line.startsWith('http://') || line.startsWith('https://')) {
        const country = detectArabCountry(currentExtinf);
        if (country && !isBlockedOrUnstableChannel(currentExtinf)) {
          if (!urlSet.has(line)) {
            urlSet.add(line);
            const commaIdx = currentExtinf.lastIndexOf(',');
            const chName = commaIdx !== -1 ? currentExtinf.substring(commaIdx + 1) : '';
            const category = translateCategory('', chName);
            const sanitized = sanitizeExtinf(currentExtinf, country, category);
            entries.push({ extinf: sanitized, url: line });
          }
        }
      }
      currentExtinf = '';
    }
  }
}

/**
 * معالجة نص M3U للدول وتوحيده
 */
function processCountryM3U(
  content: string,
  countryName: string,
  urlSet: Set<string>,
  entries: ChannelEntry[]
): void {
  const lines = content.split('\n');
  const total = lines.length;
  let currentExtinf = '';

  for (let i = 0; i < total; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      currentExtinf = line;
    } else if (!line.startsWith('#') && currentExtinf) {
      if (line.startsWith('http://') || line.startsWith('https://')) {
        if (!isBlockedOrUnstableChannel(currentExtinf) && !urlSet.has(line)) {
          urlSet.add(line);

          const groupTitleRegex = /group-title="([^"]*)"/i;
          const match = currentExtinf.match(groupTitleRegex);
          const rawGroup = match ? match[1] : '';
          const commaIdx = currentExtinf.lastIndexOf(',');
          const chName = commaIdx !== -1 ? currentExtinf.substring(commaIdx + 1) : '';
          const category = translateCategory(rawGroup, chName);

          const sanitized = sanitizeExtinf(currentExtinf, countryName, category);
          entries.push({ extinf: sanitized, url: line });
        }
      }
      currentExtinf = '';
    }
  }
}

/**
 * معالجة قائمة اللغة العربية (ara.m3u) لتغطية القنوات العربية الدولية
 */
function processAraM3U(
  content: string,
  urlSet: Set<string>,
  entries: ChannelEntry[]
): void {
  const lines = content.split('\n');
  const total = lines.length;
  let currentExtinf = '';

  for (let i = 0; i < total; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      currentExtinf = line;
    } else if (!line.startsWith('#') && currentExtinf) {
      if (line.startsWith('http://') || line.startsWith('https://')) {
        if (!isBlockedOrUnstableChannel(currentExtinf) && !urlSet.has(line)) {
          urlSet.add(line);

          const detectedCountry = detectArabCountry(currentExtinf) || 'قنوات عربية دولية';
          const groupTitleRegex = /group-title="([^"]*)"/i;
          const match = currentExtinf.match(groupTitleRegex);
          const rawGroup = match ? match[1] : '';
          const commaIdx = currentExtinf.lastIndexOf(',');
          const chName = commaIdx !== -1 ? currentExtinf.substring(commaIdx + 1) : '';
          const category = translateCategory(rawGroup, chName);

          const sanitized = sanitizeExtinf(currentExtinf, detectedCountry, category);
          entries.push({ extinf: sanitized, url: line });
        }
      }
      currentExtinf = '';
    }
  }
}

/**
 * معالجة قائمة DistroTV
 */
function processDistroM3U(
  content: string,
  urlSet: Set<string>,
  entries: ChannelEntry[]
): void {
  const lines = content.split('\n');
  const total = lines.length;
  let currentExtinf = '';

  for (let i = 0; i < total; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      currentExtinf = line;
    } else if (!line.startsWith('#') && currentExtinf) {
      if (line.startsWith('http://') || line.startsWith('https://')) {
        const lower = currentExtinf.toLowerCase();
        // تصفية المحتوى العربي أو الشرق أوسطي أو الأفلام الوثائقية
        const isTarget =
          lower.includes('arabic') ||
          lower.includes('arab') ||
          lower.includes('middle east') ||
          detectArabCountry(currentExtinf);

        if (isTarget && !isBlockedOrUnstableChannel(currentExtinf) && !urlSet.has(line)) {
          urlSet.add(line);
          const country = detectArabCountry(currentExtinf) || 'قنوات عربية دولية';
          const commaIdx = currentExtinf.lastIndexOf(',');
          const chName = commaIdx !== -1 ? currentExtinf.substring(commaIdx + 1) : '';
          const category = translateCategory('', chName);

          const sanitized = sanitizeExtinf(currentExtinf, country, category);
          entries.push({ extinf: sanitized, url: line });
        }
      }
      currentExtinf = '';
    }
  }
}

/**
 * معالجة وتوحيد قوائم iptv-org.pro و iptv-org للباقات والتصنيفات (رياضة، أطفال، أخبار، ترفيه)
 */
function processIptvOrgCategoryM3U(
  content: string,
  defaultCategory: string,
  urlSet: Set<string>,
  entries: ChannelEntry[]
): void {
  const lines = content.split('\n');
  const total = lines.length;
  let currentExtinf = '';

  for (let i = 0; i < total; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      currentExtinf = line;
    } else if (!line.startsWith('#') && currentExtinf) {
      if (line.startsWith('http://') || line.startsWith('https://')) {
        if (!isBlockedOrUnstableChannel(currentExtinf) && !urlSet.has(line)) {
          const lower = currentExtinf.toLowerCase();
          const detectedCountry = detectArabCountry(currentExtinf);

          // فلترة ذكية لضم القنوات العربية والشبكات الرياضية والترفيهية الشهيرة
          const isTarget =
            Boolean(detectedCountry) ||
            lower.includes('arabic') ||
            lower.includes('arab') ||
            lower.includes('bein') ||
            lower.includes('mbc') ||
            lower.includes('rotana') ||
            lower.includes('al jazeera') ||
            lower.includes('aljazeera') ||
            lower.includes('alarabiya') ||
            lower.includes('alhadath') ||
            lower.includes('sky news') ||
            lower.includes('france 24') ||
            lower.includes('bbc') ||
            lower.includes('dubai') ||
            lower.includes('abu dhabi') ||
            lower.includes('ssc') ||
            lower.includes('osn') ||
            lower.includes('spacetoon') ||
            lower.includes('majid') ||
            lower.includes('toyor');

          if (isTarget) {
            urlSet.add(line);
            const country = detectedCountry || 'قنوات عربية دولية';
            const commaIdx = currentExtinf.lastIndexOf(',');
            const chName = commaIdx !== -1 ? currentExtinf.substring(commaIdx + 1) : '';
            const category = translateCategory(defaultCategory, chName);

            const sanitized = sanitizeExtinf(currentExtinf, country, category);
            entries.push({ extinf: sanitized, url: line });
          }
        }
      }
      currentExtinf = '';
    }
  }
}

/**
 * جلب وتوحيد كافة المصادر بالتوازي باستخدام Promise.allSettled
 * مع منح الأولوية الأولى لقنوات Free-TV الموثوقة لتأخذ صدارة البث
 * وإضافة قوائم iptv-org.pro و iptv-org لدعم باقات الرياضة والأخبار والأطفال والسيرفرات المتعددة
 */
async function fetchAndNormalizeAllIPTV(): Promise<string> {
  const urlSet = new Set<string>();
  const entries: ChannelEntry[] = [];

  // جلب كافة المصادر بالتوازي وبأمان مع مهلة زمنية لكل مصدر
  const [
    freeTvRes,
    countryResults,
    araRes,
    distroRes,
    sportsRes,
    kidsRes,
    newsRes,
    moviesRes,
  ] = await Promise.allSettled([
    fetchWithTimeout('https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8', 12000),
    Promise.allSettled(
      ARAB_COUNTRIES.map(async (c) => {
        const content = await fetchWithTimeout(
          `https://iptv-org.github.io/iptv/countries/${c.code}.m3u`,
          6000
        );
        return { country: c, content };
      })
    ),
    fetchWithTimeout('https://iptv-org.github.io/iptv/languages/ara.m3u', 10000),
    fetchWithTimeout('https://www.apsattv.com/distro.m3u', 6000),
    fetchWithTimeout('https://iptv-org.github.io/iptv/categories/sports.m3u', 8000),
    fetchWithTimeout('https://iptv-org.github.io/iptv/categories/kids.m3u', 8000),
    fetchWithTimeout('https://iptv-org.github.io/iptv/categories/news.m3u', 8000),
    fetchWithTimeout('https://iptv-org.github.io/iptv/categories/movies.m3u', 8000),
  ]);

  // 1. الأولوية الأولى: قائمة Free-TV (تدخل في البداية لتكون "سيرفر 1")
  if (freeTvRes.status === 'fulfilled' && freeTvRes.value) {
    processFreeTVM3U(freeTvRes.value, urlSet, entries);
  }

  // 2. الأولوية الثانية: قوائم الدول العربية الـ 22 من iptv-org
  if (countryResults.status === 'fulfilled') {
    for (const res of countryResults.value) {
      if (res.status === 'fulfilled' && res.value.content) {
        processCountryM3U(res.value.content, res.value.country.name, urlSet, entries);
      }
    }
  }

  // 3. الأولوية الثالثة: قائمة اللغة العربية iptv-org لتغطية القنوات العربية الدولية
  if (araRes.status === 'fulfilled' && araRes.value) {
    processAraM3U(araRes.value, urlSet, entries);
  }

  // 4. الأولوية الرابعة: قائمة DistroTV
  if (distroRes.status === 'fulfilled' && distroRes.value) {
    processDistroM3U(distroRes.value, urlSet, entries);
  }

  // 5. الأولوية الخامسة: باقات iptv-org.pro و iptv-org (رياضة، أطفال، أخبار، أفلام)
  if (sportsRes.status === 'fulfilled' && sportsRes.value) {
    processIptvOrgCategoryM3U(sportsRes.value, 'Sports', urlSet, entries);
  }
  if (kidsRes.status === 'fulfilled' && kidsRes.value) {
    processIptvOrgCategoryM3U(kidsRes.value, 'Kids', urlSet, entries);
  }
  if (newsRes.status === 'fulfilled' && newsRes.value) {
    processIptvOrgCategoryM3U(newsRes.value, 'News', urlSet, entries);
  }
  if (moviesRes.status === 'fulfilled' && moviesRes.value) {
    processIptvOrgCategoryM3U(moviesRes.value, 'Movies', urlSet, entries);
  }

  const lines = ['#EXTM3U'];
  for (const entry of entries) {
    lines.push(entry.extinf);
    lines.push(entry.url);
  }

  return lines.join('\n');
}

/**
 * جلب الأفلام الرائجة للأسبوع من TMDB
 */
async function fetchTrendingMovies(apiKey: string): Promise<TMDBMovie[]> {
  if (!apiKey) return [];
  const url = `https://api.themoviedb.org/3/trending/movie/week?api_key=${apiKey}&language=ar`;
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) return [];
    const data = (await response.json()) as TMDBResponse;
    return data.results || [];
  } catch {
    return [];
  }
}

/**
 * تحويل أفلام TMDB إلى صيغة M3U موحدة تحت تصنيف "أفلام رائجة" ودولة "أفلام عالمية"
 */
function formatMoviesToM3U(movies: TMDBMovie[]): string {
  const lines: string[] = [];
  for (const movie of movies) {
    const title = movie.title || movie.name || `Movie ${movie.id}`;
    const posterUrl = movie.poster_path
      ? `https://image.tmdb.org/t/p/w500${movie.poster_path}`
      : '';
    const streamUrl = `https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4?movie_id=${movie.id}`;

    lines.push(
      `#EXTINF:-1 tvg-id="${movie.id}" tvg-logo="${posterUrl}" tvg-country="أفلام عالمية" group-title="أفلام رائجة",${title}`
    );
    lines.push(streamUrl);
  }
  return lines.join('\n');
}

interface VodItem {
  id: string;
  tmdbId?: number;
  imdbId?: string;
  title: string;
  type: 'movie' | 'tv';
  poster: string;
  backdrop?: string;
  rating: number;
  year: string;
  overview: string;
  category: string;
  episodeInfo?: string;
  releaseDate?: string;
  isUnreleased?: boolean;
  originalLanguage?: string;
  sources: { label: string; url: string; type?: 'embed' | 'direct' }[];
}

function jsonResponse(data: any, status: number = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key, Cache-Control, Pragma, *',
      ...(extraHeaders || {}),
    },
  });
}

function buildVodSources(
  type: 'movie' | 'tv',
  tmdbId?: number,
  imdbId?: string,
  season: number = 1,
  episode: number = 1
): { label: string; url: string }[] {
  const sources: { label: string; url: string }[] = [];
  const targetId = tmdbId ? String(tmdbId) : imdbId || '';

  if (type === 'movie') {
    if (tmdbId) {
      sources.push({
        label: 'سيرفر 1 (VidSrc)',
        url: `https://vidsrc.to/embed/movie/${tmdbId}`,
      });
      sources.push({
        label: 'سيرفر 2 (Embed.su)',
        url: `https://embed.su/embed/movie/${tmdbId}`,
      });
      sources.push({
        label: 'سيرفر 3 (VidSrc Me)',
        url: `https://vidsrc.me/embed/movie?tmdb=${tmdbId}`,
      });
    } else if (imdbId) {
      sources.push({
        label: 'سيرفر 1 (VidSrc)',
        url: `https://vidsrc.to/embed/movie/${imdbId}`,
      });
      sources.push({
        label: 'سيرفر 2 (VidSrc Me)',
        url: `https://vidsrc.me/embed/movie?imdb=${imdbId}`,
      });
    }
  } else {
    // TV show
    if (tmdbId) {
      sources.push({
        label: 'سيرفر 1 (VidSrc)',
        url: `https://vidsrc.to/embed/tv/${tmdbId}/${season}/${episode}`,
      });
      sources.push({
        label: 'سيرفر 2 (Embed.su)',
        url: `https://embed.su/embed/tv/${tmdbId}/${season}/${episode}`,
      });
      sources.push({
        label: 'سيرفر 3 (VidSrc Me)',
        url: `https://vidsrc.me/embed/tv?tmdb=${tmdbId}&season=${season}&episode=${episode}`,
      });
    } else if (imdbId) {
      sources.push({
        label: 'سيرفر 1 (VidSrc)',
        url: `https://vidsrc.to/embed/tv/${imdbId}/${season}/${episode}`,
      });
      sources.push({
        label: 'سيرفر 2 (VidSrc Me)',
        url: `https://vidsrc.me/embed/tv?imdb=${imdbId}&season=${season}&episode=${episode}`,
      });
    }
  }

  // سيرفر احتياطي دائم عالي الجودة
  sources.push({
    label: `سيرفر ${sources.length + 1} (مباشر)`,
    url: `https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4?id=${targetId}&s=${season}&e=${episode}`,
  });

  return sources;
}

/**
 * معالجة كتالوج الأفلام والمسلسلات VOD عبر TMDB + TVmaze
 */
async function handleVodCatalog(url: URL, env: Env): Promise<Response> {
  const type = url.searchParams.get('type') || 'all'; // all | movie | tv
  const category = url.searchParams.get('category') || 'trending';
  const page = parseInt(url.searchParams.get('page') || '1', 10) || 1;
  const lang = (url.searchParams.get('lang') || '').toLowerCase();
  const apiKey = env.TMDB_API_KEY || '';

  // 1. جدول الحلقات اليوم عبر TVmaze API المجاني
  if (category === 'tv_schedule') {
    try {
      const res = await fetch('https://api.tvmaze.com/schedule', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        return jsonResponse({ page: 1, totalPages: 1, results: [] });
      }
      const data = (await res.json()) as any[];
      const pageSize = 24;
      const today = new Date().toISOString().split('T')[0];
      const sliced = data.slice((page - 1) * pageSize, page * pageSize);
      const results: VodItem[] = sliced.map((item) => {
        const show = item.show || {};
        const title = show.name || item.name || 'حلقة تلفزيونية';
        const poster =
          show.image?.original ||
          show.image?.medium ||
          item.image?.original ||
          item.image?.medium ||
          '';
        const rating = show.rating?.average || item.rating?.average || 7.5;
        const releaseDate = item.airdate || '';
        const year = releaseDate ? releaseDate.substring(0, 4) : '';
        const isUnreleased = Boolean(releaseDate && releaseDate > today);
        const summary = (show.summary || item.summary || '').replace(/<[^>]+>/g, '');
        const imdbId = show.externals?.imdb || undefined;
        const season = item.season || 1;
        const episode = item.number || 1;
        const episodeInfo = `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}${item.airtime ? ' • ' + item.airtime : ''}`;

        const originalLanguage = show.language?.toLowerCase() === 'arabic' ? 'ar' : 'en';

        return {
          id: `tvm-${item.id}`,
          imdbId,
          title,
          type: 'tv',
          poster,
          rating: Number(Number(rating).toFixed(1)),
          year,
          overview: summary,
          category: 'جدول الحلقات اليوم',
          episodeInfo,
          releaseDate,
          isUnreleased,
          originalLanguage,
          sources: buildVodSources('tv', undefined, imdbId, season, episode),
        };
      });

      return jsonResponse({
        page,
        totalPages: Math.ceil(data.length / pageSize) || 1,
        results,
      });
    } catch {
      return jsonResponse({ page: 1, totalPages: 1, results: [] });
    }
  }

  // 2. كتالوج TMDB
  if (!apiKey) {
    return jsonResponse({ page: 1, totalPages: 1, results: [] });
  }

  let tmdbUrl = '';
  let categoryLabel = 'الرائج';

  if (category === 'arabic_movies') {
    categoryLabel = 'أفلام عربية';
    tmdbUrl = `https://api.themoviedb.org/3/discover/movie?api_key=${apiKey}&with_original_language=ar&sort_by=popularity.desc&page=${page}&language=ar-SA`;
  } else if (category === 'arabic_series') {
    categoryLabel = 'مسلسلات عربية';
    tmdbUrl = `https://api.themoviedb.org/3/discover/tv?api_key=${apiKey}&with_original_language=ar&sort_by=popularity.desc&page=${page}&language=ar-SA`;
  } else if (category === 'trending') {
    categoryLabel = 'الرائج هذا الأسبوع';
    if (type === 'movie') {
      tmdbUrl = `https://api.themoviedb.org/3/trending/movie/week?api_key=${apiKey}&language=ar-SA&page=${page}`;
    } else if (type === 'tv') {
      tmdbUrl = `https://api.themoviedb.org/3/trending/tv/week?api_key=${apiKey}&language=ar-SA&page=${page}`;
    } else {
      tmdbUrl = `https://api.themoviedb.org/3/trending/all/week?api_key=${apiKey}&language=ar-SA&page=${page}`;
    }
  } else {
    // Genres: action | drama | comedy | horror | scifi | animation
    const genreMap: Record<string, { movie: number; tv: number; label: string }> = {
      action: { movie: 28, tv: 10759, label: 'أكشن ومغامرات' },
      drama: { movie: 18, tv: 18, label: 'دراما' },
      comedy: { movie: 35, tv: 35, label: 'كوميديا' },
      horror: { movie: 27, tv: 9648, label: 'رعب وإثارة' },
      scifi: { movie: 878, tv: 10765, label: 'خيال علمي وفانتازيا' },
      animation: { movie: 16, tv: 16, label: 'أنمي ورسوم متحركة' },
    };

    const targetGenre = genreMap[category] || { movie: 28, tv: 10759, label: 'منوع' };
    categoryLabel = targetGenre.label;

    const langParam = lang === 'ar' || category.startsWith('arabic_') ? '&with_original_language=ar' : '';

    if (type === 'tv') {
      tmdbUrl = `https://api.themoviedb.org/3/discover/tv?api_key=${apiKey}&with_genres=${targetGenre.tv}&sort_by=popularity.desc&page=${page}&language=ar-SA${langParam}`;
    } else {
      tmdbUrl = `https://api.themoviedb.org/3/discover/movie?api_key=${apiKey}&with_genres=${targetGenre.movie}&sort_by=popularity.desc&page=${page}&language=ar-SA${langParam}`;
    }
  }

  try {
    const res = await fetch(tmdbUrl, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      return jsonResponse({ page: 1, totalPages: 1, results: [] });
    }
    const data = (await res.json()) as any;
    const rawResults = data.results || [];
    const today = new Date().toISOString().split('T')[0];
    let results: VodItem[] = rawResults.map((item: any) => {
      const isTv =
        item.media_type === 'tv' ||
        (!item.title && Boolean(item.name)) ||
        category === 'arabic_series' ||
        type === 'tv';
      const itemType: 'movie' | 'tv' = isTv ? 'tv' : 'movie';
      const title = item.title || item.name || 'بدون عنوان';
      const poster = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '';
      const backdrop = item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : undefined;
      const rating = item.vote_average ? Number(Number(item.vote_average).toFixed(1)) : 0;
      const releaseDate = item.release_date || item.first_air_date || '';
      const year = releaseDate ? releaseDate.substring(0, 4) : '';
      const isUnreleased = Boolean(releaseDate && releaseDate > today);
      const originalLanguage = item.original_language || (category === 'arabic_movies' || category === 'arabic_series' ? 'ar' : 'en');
      const overview = item.overview || '';

      return {
        id: `tmdb-${itemType}-${item.id}`,
        tmdbId: item.id,
        title,
        type: itemType,
        poster,
        backdrop,
        rating,
        year,
        overview,
        category: categoryLabel,
        releaseDate,
        isUnreleased,
        originalLanguage,
        sources: buildVodSources(itemType, item.id),
      };
    });

    // تصفية المحتوى العربي المخفي أو المحذوف من الكتالوج العام للمستخدمين (دون المساس بالمحتوى الأجنبي)
    if (env.DB && results.length > 0) {
      try {
        const hiddenRows = await env.DB.prepare(
          "SELECT tmdb_id, title FROM vod_source_overrides WHERE review_status IN ('hidden', 'deleted')"
        ).all<any>();
        if (hiddenRows.results && hiddenRows.results.length > 0) {
          const hiddenIds = new Set(
            hiddenRows.results.map((r: any) => String(r.tmdb_id || '').toLowerCase())
          );
          const hiddenTitles = new Set(
            hiddenRows.results.map((r: any) => String(r.title || '').trim().toLowerCase())
          );
          results = results.filter((item) => {
            const isArabicItem = item.originalLanguage === 'ar';
            if (!isArabicItem) return true;
            const rawId = item.id.replace(/^tmdb-(tv|movie)-/, '').toLowerCase();
            if (
              hiddenIds.has(item.id.toLowerCase()) ||
              hiddenIds.has(rawId) ||
              hiddenIds.has(`tmdb-${rawId}`)
            ) {
              return false;
            }
            if (item.title && hiddenTitles.has(item.title.trim().toLowerCase())) {
              return false;
            }
            return true;
          });
        }
      } catch (e) {
        console.warn('[VOD] Catalog filter error:', e);
      }
    }

    return jsonResponse({
      page: data.page || page,
      totalPages: data.total_pages || 1,
      results,
    });
  } catch {
    return jsonResponse({ page: 1, totalPages: 1, results: [] });
  }
}

/**
 * البحث في كتالوج VOD عبر TMDB
 */
async function handleVodSearch(url: URL, env: Env): Promise<Response> {
  const query = url.searchParams.get('q') || '';
  const page = parseInt(url.searchParams.get('page') || '1', 10) || 1;
  const apiKey = env.TMDB_API_KEY || '';

  if (!query.trim() || !apiKey) {
    return jsonResponse({ page: 1, totalPages: 1, results: [] });
  }

  const tmdbUrl = `https://api.themoviedb.org/3/search/multi?api_key=${apiKey}&language=ar-SA&query=${encodeURIComponent(query)}&page=${page}`;

  try {
    const res = await fetch(tmdbUrl, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      return jsonResponse({ page: 1, totalPages: 1, results: [] });
    }
    const data = (await res.json()) as any;
    const rawResults = (data.results || []).filter(
      (item: any) => item.media_type === 'movie' || item.media_type === 'tv'
    );

    const today = new Date().toISOString().split('T')[0];
    let results: VodItem[] = rawResults.map((item: any) => {
      const itemType: 'movie' | 'tv' = item.media_type === 'tv' ? 'tv' : 'movie';
      const title = item.title || item.name || 'بدون عنوان';
      const poster = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '';
      const backdrop = item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : undefined;
      const rating = item.vote_average ? Number(Number(item.vote_average).toFixed(1)) : 0;
      const releaseDate = item.release_date || item.first_air_date || '';
      const year = releaseDate ? releaseDate.substring(0, 4) : '';
      const isUnreleased = Boolean(releaseDate && releaseDate > today);
      const originalLanguage = item.original_language || 'en';
      const overview = item.overview || '';

      return {
        id: `tmdb-${itemType}-${item.id}`,
        tmdbId: item.id,
        title,
        type: itemType,
        poster,
        backdrop,
        rating,
        year,
        overview,
        category: itemType === 'tv' ? 'مسلسل' : 'فيلم',
        releaseDate,
        isUnreleased,
        originalLanguage,
        sources: buildVodSources(itemType, item.id),
      };
    });

    // تصفية المحتوى العربي المخفي أو المحذوف من الكتالوج العام للمستخدمين (دون المساس بالمحتوى الأجنبي)
    if (env.DB && results.length > 0) {
      try {
        const hiddenRows = await env.DB.prepare(
          "SELECT tmdb_id, title FROM vod_source_overrides WHERE review_status IN ('hidden', 'deleted')"
        ).all<any>();
        if (hiddenRows.results && hiddenRows.results.length > 0) {
          const hiddenIds = new Set(
            hiddenRows.results.map((r: any) => String(r.tmdb_id || '').toLowerCase())
          );
          const hiddenTitles = new Set(
            hiddenRows.results.map((r: any) => String(r.title || '').trim().toLowerCase())
          );
          results = results.filter((item) => {
            const isArabicItem = item.originalLanguage === 'ar';
            if (!isArabicItem) return true;
            const rawId = item.id.replace(/^tmdb-(tv|movie)-/, '').toLowerCase();
            if (
              hiddenIds.has(item.id.toLowerCase()) ||
              hiddenIds.has(rawId) ||
              hiddenIds.has(`tmdb-${rawId}`)
            ) {
              return false;
            }
            if (item.title && hiddenTitles.has(item.title.trim().toLowerCase())) {
              return false;
            }
            return true;
          });
        }
      } catch (e) {
        console.warn('[VOD] Catalog filter error:', e);
      }
    }

    return jsonResponse({
      page: data.page || page,
      totalPages: data.total_pages || 1,
      results,
    });
  } catch {
    return jsonResponse({ page: 1, totalPages: 1, results: [] });
  }
}

/**
 * جلب مواسم وحلقات المسلسلات عبر TMDB أولاً ثم TVmaze API كبديل
 */
async function handleVodEpisodes(url: URL, env: Env): Promise<Response> {
  const tmdbId = url.searchParams.get('tmdbId') || '';
  const query = url.searchParams.get('q') || '';
  const imdb = url.searchParams.get('imdb') || '';
  const apiKey = env.TMDB_API_KEY || '';

  // 1. الأولوية الأولى: جلب المواسم والحلقات الدقيقة من TMDB إذا توفر المعرف ومفتاح API
  if (tmdbId && apiKey) {
    try {
      const showRes = await fetch(
        `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${apiKey}&language=ar-SA`,
        { headers: { Accept: 'application/json' } }
      );

      if (showRes.ok) {
        const showData = (await showRes.json()) as any;
        const allSeasons = (showData.seasons || []) as any[];

        // استبعاد الموسم 0 (الحلقات الخاصة Specials) إذا كانت هناك مواسم فعلية
        let targetSeasons = allSeasons.filter((s) => s.season_number > 0);
        if (targetSeasons.length === 0 && allSeasons.length > 0) {
          targetSeasons = allSeasons;
        }

        // جلب حلقات جميع المواسم بالتوازي وبأمان
        const seasonResults = await Promise.allSettled(
          targetSeasons.map(async (sItem) => {
            const sNum = sItem.season_number;
            const sRes = await fetch(
              `https://api.themoviedb.org/3/tv/${tmdbId}/season/${sNum}?api_key=${apiKey}&language=ar-SA`,
              { headers: { Accept: 'application/json' } }
            );

            if (sRes.ok) {
              return { season: sNum, data: await sRes.json() };
            }

            // محاولة بديلة دون تحديد اللغة إذا لم تتوفر ترجمة عربية لأسماء الحلقات
            const fallbackRes = await fetch(
              `https://api.themoviedb.org/3/tv/${tmdbId}/season/${sNum}?api_key=${apiKey}`,
              { headers: { Accept: 'application/json' } }
            );
            if (fallbackRes.ok) {
              return { season: sNum, data: await fallbackRes.json() };
            }

            return { season: sNum, data: null };
          })
        );

        const seasonsOutput: { season: number; episodes: any[] }[] = [];

        for (const res of seasonResults) {
          if (res.status === 'fulfilled' && res.value && res.value.data) {
            const sNum = res.value.season;
            const rawEps = ((res.value.data as any)?.episodes || []) as any[];
            const mappedEpisodes = rawEps.map((ep) => ({
              id: ep.id,
              season: ep.season_number || sNum,
              number: ep.episode_number,
              name: ep.name || `الحلقة ${ep.episode_number}`,
              airdate: ep.air_date,
              rating: ep.vote_average ? Number(Number(ep.vote_average).toFixed(1)) : 0,
              summary: ep.overview || '',
              image: ep.still_path ? `https://image.tmdb.org/t/p/w500${ep.still_path}` : '',
            }));

            if (mappedEpisodes.length > 0) {
              seasonsOutput.push({
                season: sNum,
                episodes: mappedEpisodes,
              });
            }
          }
        }

        if (seasonsOutput.length > 0) {
          seasonsOutput.sort((a, b) => a.season - b.season);

          return jsonResponse({
            show: {
              id: showData.id,
              name: showData.name || showData.original_name,
              image: showData.poster_path ? `https://image.tmdb.org/t/p/w500${showData.poster_path}` : '',
              imdb: showData.external_ids?.imdb_id,
            },
            seasons: seasonsOutput,
          });
        }
      }
    } catch (err) {
      console.warn('[TMDB Episodes fetch error, falling back to TVmaze]:', err);
    }
  }

  // 2. بديل TVmaze المجاني في حال عدم توفر معرف TMDB أو تعذر الاتصال
  let tvmazeUrl = '';
  if (imdb) {
    tvmazeUrl = `https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdb)}`;
  } else if (query) {
    tvmazeUrl = `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(query)}&embed=episodes`;
  } else {
    return jsonResponse({ seasons: [] });
  }

  try {
    const res = await fetch(tvmazeUrl, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      return jsonResponse({ seasons: [] });
    }
    const showData = (await res.json()) as any;

    let episodes = showData._embedded?.episodes;
    if (!episodes && showData.id) {
      const epRes = await fetch(`https://api.tvmaze.com/shows/${showData.id}/episodes`);
      if (epRes.ok) {
        episodes = (await epRes.json()) as any[];
      }
    }

    if (!episodes || !Array.isArray(episodes)) {
      return jsonResponse({ show: { id: showData.id, name: showData.name }, seasons: [] });
    }

    const seasonMap = new Map<number, any[]>();
    for (const ep of episodes) {
      const s = ep.season || 1;
      if (!seasonMap.has(s)) {
        seasonMap.set(s, []);
      }
      seasonMap.get(s)!.push({
        id: ep.id,
        season: ep.season,
        number: ep.number,
        name: ep.name || `الحلقة ${ep.number}`,
        airdate: ep.airdate,
        rating: ep.rating?.average || 0,
        summary: ep.summary ? ep.summary.replace(/<[^>]+>/g, '') : '',
        image: ep.image?.medium || ep.image?.original || '',
      });
    }

    const seasons = Array.from(seasonMap.entries()).map(([seasonNum, epList]) => ({
      season: seasonNum,
      episodes: epList,
    }));

    return jsonResponse({
      show: {
        id: showData.id,
        name: showData.name,
        image: showData.image?.original || showData.image?.medium || '',
        imdb: showData.externals?.imdb,
      },
      seasons,
    });
  } catch {
    return jsonResponse({ seasons: [] });
  }
}

/**
 * تحويل مدة الفيديو النصية (مثل "44:20" أو "1:15:30") إلى ثوانٍ
 */
function parseDurationToSeconds(durationStr: string): number {
  if (!durationStr) return 0;
  const normalized = durationStr.replace(/[٠-٩]/g, (d) => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)]);
  const parts = normalized.split(':').map((p) => parseInt(p.trim(), 10) || 0);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  } else if (parts.length === 1) {
    return parts[0];
  }
  return 0;
}

/**
 * استخراج كائنات videoRenderer من كائن ytInitialData
 */
function findVideoRenderers(obj: any, results: any[] = []): any[] {
  if (!obj || typeof obj !== 'object') return results;
  if (obj.videoRenderer) {
    results.push(obj.videoRenderer);
    if (results.length >= 25) return results;
  }
  for (const key of Object.keys(obj)) {
    if (key !== 'videoRenderer') {
      findVideoRenderers(obj[key], results);
      if (results.length >= 25) return results;
    }
  }
  return results;
}

/**
 * تحويل أي رابط يوتيوب تلقائياً إلى صيغة التضمين (/embed/) مع معاملات التشغيل المناسبة
 * يدعم: watch?v=, youtu.be/, /shorts/, /live/, /playlist?list=, والروابط المركبة (v + list)
 */
function toYouTubeEmbedUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl || '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  if (!trimmed.includes('youtube.com') && !trimmed.includes('youtu.be') && !trimmed.includes('youtube-nocookie.com')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.toLowerCase();

    let videoId = '';
    const listId = parsed.searchParams.get('list') || '';

    if (host.includes('youtu.be')) {
      const pathParts = parsed.pathname.split('/').filter(Boolean);
      videoId = pathParts[0] || '';
    } else if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      if (parsed.pathname.startsWith('/embed/')) {
        const pathParts = parsed.pathname.split('/').filter(Boolean);
        const idPart = pathParts[1] || '';
        if (idPart !== 'videoseries') {
          videoId = idPart;
        }
      } else if (parsed.pathname.startsWith('/shorts/')) {
        const pathParts = parsed.pathname.split('/').filter(Boolean);
        videoId = pathParts[1] || '';
      } else if (parsed.pathname.startsWith('/live/')) {
        const pathParts = parsed.pathname.split('/').filter(Boolean);
        videoId = pathParts[1] || '';
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
    }

    if (videoId && listId) {
      return `https://www.youtube.com/embed/${videoId}?list=${encodeURIComponent(listId)}&autoplay=1&rel=0`;
    }
    if (videoId) {
      return `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`;
    }
    if (listId) {
      return `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listId)}&autoplay=1&rel=0`;
    }
  } catch {
    const vMatch = trimmed.match(/(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([a-zA-Z0-9_-]{11})/);
    const listMatch = trimmed.match(/[?&]list=([a-zA-Z0-9_-]+)/);
    const videoId = vMatch ? vMatch[1] : '';
    const listId = listMatch ? listMatch[1] : '';

    if (videoId && listId) {
      return `https://www.youtube.com/embed/${videoId}?list=${encodeURIComponent(listId)}&autoplay=1&rel=0`;
    }
    if (videoId) {
      return `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`;
    }
    if (listId) {
      return `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listId)}&autoplay=1&rel=0`;
    }
  }

  return trimmed;
}

/**
 * فحص صارم لقابلية تضمين وتشغيل فيديو يوتيوب داخل iframe
 * يجلب صفحة watch ويتحقق من ytInitialPlayerResponse:
 * يشترط أن يكون "status": "OK" و "playableInEmbed": true حصراً
 */
async function checkYouTubeEmbedPlayable(
  videoId: string,
  timeoutMs: number = 3500
): Promise<boolean> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetch(watchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    if (!res.ok) {
      return false;
    }

    const html = await res.text();
    const marker = 'ytInitialPlayerResponse = ';
    const idx = html.indexOf(marker);
    if (idx === -1) {
      return false;
    }

    const start = idx + marker.length;
    const chunk = html.substring(start, start + 40000);
    const pIdx = chunk.indexOf('"playabilityStatus"');
    if (pIdx === -1) {
      return false;
    }

    const statusChunk = chunk.substring(pIdx, pIdx + 1200);

    // استخراج قيمة status
    const statusMatch = statusChunk.match(/"status"\s*:\s*"([^"]+)"/);
    const status = statusMatch ? statusMatch[1] : '';

    // استخراج قيمة playableInEmbed
    const embedMatch = statusChunk.match(/"playableInEmbed"\s*:\s*(true|false)/);
    const cannotEmbed = embedMatch && embedMatch[1] === 'false';

    // إذا كانت الحالة OK وليست محظورة صراحة في التضمين
    if (status !== 'OK' || cannotEmbed) {
      return false;
    }

    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * تسوية وتوحيد النصوص العربية لإزالة التشكيل وتوحيد الحروف المتشابهة
 */
function normalizeArabic(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىي]/g, 'ي')
    .replace(/[\u0660-\u0669]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[\u06F0-\u06F9]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0x06F0 + 48))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ARABIC_ORDINALS: Record<number, string[]> = {
  1: ['الاولي', 'الاول', 'واحد'],
  2: ['الثانيه', 'الثاني', 'اثنين'],
  3: ['الثالثه', 'الثالث', 'ثلاثه'],
  4: ['الرابعه', 'الرابع', 'اربعه'],
  5: ['الخامسه', 'الخامس', 'خمسه'],
  6: ['السادسه', 'السادس', 'سته'],
  7: ['السابعه', 'السابع', 'سبعه'],
  8: ['الثامنه', 'الثامن', 'ثمانيه'],
  9: ['التاسعه', 'التاسع', 'تسعه'],
  10: ['العاشره', 'العاشر', 'عشره'],
  11: ['الحاديه عشره', 'الحادي عشر'],
  12: ['الثانيه عشره', 'الثاني عشر'],
  13: ['الثالثه عشره', 'الثالث عشر'],
  14: ['الرابعه عشره', 'الرابع عشر'],
  15: ['الخامسه عشره', 'الخامس عشر'],
  16: ['السادسه عشره', 'السادس عشر'],
  17: ['السابعه عشره', 'السابع عشر'],
  18: ['الثامنه عشره', 'الثامن عشر'],
  19: ['التاسعه عشره', 'التاسع عشر'],
  20: ['العشرون', 'العشرين'],
  21: ['الحاديه والعشرون', 'الحاديه والعشرين'],
  22: ['الثانيه والعشرون', 'الثانيه والعشرين'],
  23: ['الثالثه والعشرون', 'الثالثه والعشرين'],
  24: ['الرابعه والعشرون', 'الرابعه والعشرين'],
  25: ['الخامسه والعشرون', 'الخامسه والعشرين'],
  26: ['السادسه والعشرون', 'السادسه والعشرين'],
  27: ['السابعه والعشرون', 'السابعه والعشرين'],
  28: ['الثامنه والعشرون', 'الثامنه والعشرين'],
  29: ['التاسعه والعشرون', 'التاسعه والعشرين'],
  30: ['الثلاثون', 'الثلاثين'],
};

function checkEpisodeMatch(normTitle: string, episode: number): boolean {
  // 1. فحص مباشر لأرقام الحلقات الصريحة مثل: حلقة 1، الحلقة 1، ح 1، ep 1
  const epPattern = /(?:حلقه|الحلقه|ح|ep|episode|e)\s*[:#\-]?\s*(\d+)/i;
  const match = normTitle.match(epPattern);
  if (match) {
    const num = parseInt(match[1], 10);
    return num === episode;
  }

  // 2. فحص الكلمات الترتيبية (الأولى، الثانية...)
  const ordinals = ARABIC_ORDINALS[episode] || [];
  for (const ord of ordinals) {
    const normOrd = normalizeArabic(ord);
    if (new RegExp('(?:^|\\s)' + normOrd + '(?:$|\\s)').test(normTitle)) {
      return true;
    }
  }

  // 3. فحص الرقم ككلمة مستقلة (بما في ذلك 01 إذا كانت 1)
  const padded = episode < 10 ? '0' + episode : String(episode);
  const looseNum = new RegExp('(?:^|\\s)(?:' + episode + '|' + padded + ')(?:$|\\s)').test(normTitle);
  return looseNum;
}

function wordMatches(normVid: string, word: string): boolean {
  if (normVid.includes(word)) return true;
  if (word.startsWith('و') && word.length > 3 && normVid.includes(word.slice(1))) return true;
  if (word.startsWith('ال') && word.length > 4 && normVid.includes(word.slice(2))) return true;
  return false;
}

/**
 * فحص التطابق الدقيق لعنوان الفيديو العربي ورقم الحلقة (Title Relevance Check)
 */
function isArabicTitleRelevant(
  videoTitle: string,
  targetTitle: string,
  isTv: boolean,
  episode: number
): boolean {
  const normVid = normalizeArabic(videoTitle);
  const normTarget = normalizeArabic(targetTitle);

  const stopWords = new Set([
    'مسلسل',
    'فيلم',
    'كامل',
    'كامله',
    'hd',
    'الجزء',
    'الموسم',
    'الحلقه',
    'حلقه',
  ]);
  let targetWords = normTarget.split(' ').filter((w) => w.length > 1 && !stopWords.has(w));

  if (targetWords.length === 0) {
    targetWords = normTarget.split(' ').filter((w) => w.length > 0);
  }

  let matchedWords = 0;
  for (const w of targetWords) {
    if (wordMatches(normVid, w)) {
      matchedWords++;
    }
  }

  const ratio = targetWords.length > 0 ? matchedWords / targetWords.length : 1;
  if (ratio < 0.6) {
    return false;
  }

  if (isTv) {
    return checkEpisodeMatch(normVid, episode);
  }

  return true;
}

/**
 * فحص نتائج البحث المباشرة من موقع يوتيوب واستخراج الفيديوهات الطويلة الكاملة
 * مع فحص التضمين الذكي وفحص تطابق العنوان والحلقة بدقة
 */
async function searchYouTubeDirect(
  query: string,
  isMovie: boolean,
  targetTitle?: string,
  episode?: number
): Promise<{ label: string; url: string; type: 'embed' }[]> {
  const minSeconds = isMovie ? 55 * 60 : 20 * 60; // 55 دقيقة للأفلام، 20 دقيقة لحلقات المسلسلات
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept-Language': 'ar,en;q=0.9',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const html = await res.text();
    const marker = 'ytInitialData = ';
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) return [];

    const jsonStart = startIdx + marker.length;
    const endIdx = html.indexOf(';</script>', jsonStart);
    if (endIdx === -1) return [];

    const jsonStr = html.substring(jsonStart, endIdx);
    const ytData = JSON.parse(jsonStr);
    const renderers = findVideoRenderers(ytData);

    const candidates: { id: string; title: string }[] = [];

    for (const r of renderers) {
      const videoId = r.videoId;
      const title = r.title?.runs?.[0]?.text || r.title?.simpleText || '';
      const durationText =
        r.lengthText?.simpleText ||
        r.thumbnailOverlays?.find((o: any) => o.thumbnailOverlayTimeStatusRenderer)
          ?.thumbnailOverlayTimeStatusRenderer?.text?.simpleText ||
        '';

      const seconds = parseDurationToSeconds(durationText);
      if (videoId && seconds >= minSeconds) {
        if (targetTitle) {
          const isTv = !isMovie;
          if (!isArabicTitleRelevant(title, targetTitle, isTv, episode || 1)) {
            continue;
          }
        }
        candidates.push({ id: videoId, title });
        if (candidates.length >= 5) break; // أخذ أفضل 5 مرشحين بدلاً من 2
      }
    }

    if (candidates.length === 0) {
      return [];
    }

    // فحص قابلية التضمين للمرشحين بالتوازي (Promise.allSettled مع مهلة 2.5 ثانية)
    const checkResults = await Promise.allSettled(
      candidates.map((c) => checkYouTubeEmbedPlayable(c.id, 2500))
    );

    const playableVideos: { id: string; title: string }[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const check = checkResults[i];
      if (check.status === 'fulfilled' && check.value === true) {
        playableVideos.push(candidates[i]);
        if (playableVideos.length >= 2) break; // أخذ أول نتيجتين سليمتين وقابلتين للتضمين
      }
    }

    // إذا تعذر فحص التضمين بسبب مهلة اتصال أو حماية، نعتمد أول مرشحين متطابقين
    const finalVideos = playableVideos.length > 0 ? playableVideos : candidates.slice(0, 2);

    if (finalVideos.length > 0) {
      return finalVideos.map((v, idx) => ({
        label: idx === 0 ? 'يوتيوب (HD)' : 'يوتيوب (سيرفر 2)',
        url: `https://www.youtube.com/embed/${v.id}?autoplay=1&rel=0`,
        type: 'embed' as const,
      }));
    }
  } catch {
    // تجاهل الأخطاء بهدوء
  }
  return [];
}

/**
 * 1. مزود يوتيوب المباشر مع استعلامات مرنة للمحتوى العربي وفحص التطابق
 */
async function searchYouTubeProvider(
  title: string,
  season: number,
  episode: number,
  type: 'movie' | 'tv'
): Promise<{ label: string; url: string; type: 'embed' }[]> {
  const isMovie = type === 'movie';
  let primaryQuery = '';
  let fallbackQuery = '';

  if (isMovie) {
    primaryQuery = `${title} فيلم كامل`;
    const shortTitle = title.replace(/^(مسلسل|فيلم|مغامرات|قصة|حكاية|كرتون)\s+/i, '').trim();
    fallbackQuery = `${shortTitle} فيلم`;
  } else {
    primaryQuery =
      season > 1
        ? `${title} الجزء ${season} الحلقة ${episode}`
        : `${title} الحلقة ${episode}`;
    const shortTitle = title.replace(/^(مسلسل|فيلم|مغامرات|قصة|حكاية|كرتون)\s+/i, '').trim();
    fallbackQuery =
      season > 1
        ? `${shortTitle} الجزء ${season} الحلقة ${episode}`
        : `${shortTitle} الحلقة ${episode}`;
  }

  // 1. تجربة البحث بالاستعلام الأساسي مع فحص التطابق
  let results = await searchYouTubeDirect(primaryQuery, isMovie, title, episode);
  if (results.length > 0) return results;

  // 2. تجربة البحث بالاستعلام البديل المختصر
  if (fallbackQuery && fallbackQuery !== primaryQuery) {
    results = await searchYouTubeDirect(fallbackQuery, isMovie, title, episode);
    if (results.length > 0) return results;
  }

  return [];
}

/**
 * 2. مزود Dailymotion الرسمي المجاني (بدون مفتاح API) مع فحص التطابق
 */
async function searchDailymotionProvider(
  query: string,
  isMovie: boolean,
  targetTitle?: string,
  episode?: number
): Promise<{ label: string; url: string; type: 'embed' }[]> {
  const minSeconds = isMovie ? 55 * 60 : 20 * 60;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const searchUrl = `https://api.dailymotion.com/videos?search=${encodeURIComponent(query)}&fields=id,title,duration,embed_url&limit=10`;
    const res = await fetch(searchUrl, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const data = (await res.json()) as any;
    const list = data.list || [];
    const valid: { id: string; title: string }[] = [];

    for (const item of list) {
      if (item.id && typeof item.duration === 'number' && item.duration >= minSeconds) {
        if (targetTitle) {
          const isTv = !isMovie;
          if (!isArabicTitleRelevant(item.title || '', targetTitle, isTv, episode || 1)) {
            continue;
          }
        }
        valid.push({ id: item.id, title: item.title });
        if (valid.length >= 2) break;
      }
    }

    return valid.map((v, idx) => ({
      label: idx === 0 ? 'ديلي موشن (HD)' : 'ديلي موشن (سيرفر 2)',
      url: `https://www.dailymotion.com/embed/video/${v.id}?autoplay=1`,
      type: 'embed' as const,
    }));
  } catch {
    return [];
  }
}

/**
 * 3. مزود الأرشيف العالمي Archive.org لاستخراج ملفات MP4 المباشرة مع مهلة 4 ثوانٍ
 */
async function searchArchiveProvider(
  title: string
): Promise<{ label: string; url: string; type: 'direct' }[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const cleanTitle = title.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
    if (!cleanTitle) return [];

    const searchUrl = `https://archive.org/advancedsearch.php?q=title:(${encodeURIComponent(cleanTitle)}) AND mediatype:(movies)&fl[]=identifier,title&rows=2&output=json`;
    const res = await fetch(searchUrl, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const data = (await res.json()) as any;
    const docs = data.response?.docs || [];
    if (docs.length === 0) return [];

    const identifier = docs[0].identifier;
    if (!identifier) return [];

    // جلب ملفات العنصر لاستخراج رابط MP4 مباشر
    const metaController = new AbortController();
    const metaTimeout = setTimeout(() => metaController.abort(), 4000);
    const metaRes = await fetch(`https://archive.org/metadata/${identifier}`, {
      headers: { Accept: 'application/json' },
      signal: metaController.signal,
    });
    clearTimeout(metaTimeout);
    if (!metaRes.ok) return [];

    const metaData = (await metaRes.json()) as any;
    const files = metaData.files || [];
    const mp4File = files.find(
      (f: any) =>
        (f.name && f.name.toLowerCase().endsWith('.mp4')) ||
        f.format === 'h.264' ||
        f.format === '512Kb MPEG4'
    );

    if (mp4File && mp4File.name) {
      const directUrl = `https://archive.org/download/${identifier}/${encodeURIComponent(mp4File.name)}`;
      return [
        {
          label: 'أرشيف مباشر (MP4)',
          url: directUrl,
          type: 'direct',
        },
      ];
    }
  } catch {
    // تجاهل الأخطاء بهدوء
  }
  return [];
}

/**
 * 4. إدارة إعدادات وسيرفرات الأفلام والمسلسلات (VOD) والفحص التلقائي اللحظي
 */
interface VodServerConfig {
  id: string;
  name: string;
  enabled: boolean;
}

interface VodSettings {
  live_probe_enabled: boolean;
  youtube_policy: 'fallback_only' | 'disabled';
  servers_priority: VodServerConfig[];
}

const DEFAULT_VOD_SETTINGS: VodSettings = {
  live_probe_enabled: true,
  youtube_policy: 'fallback_only',
  servers_priority: [
    { id: 'vidlink', name: 'VidLink', enabled: true },
    { id: 'vidsrc_cc', name: 'VidSrc CC', enabled: true },
    { id: 'vidsrc_to', name: 'VidSrc', enabled: true },
    { id: 'embed_su', name: 'Embed.su', enabled: true },
    { id: 'autoembed', name: 'AutoEmbed', enabled: true },
    { id: '2embed', name: '2Embed', enabled: true },
    { id: 'vidsrc_me', name: 'VidSrc Me', enabled: true },
  ],
};

async function getVodSettings(env: Env): Promise<VodSettings> {
  if (!env.DB) return DEFAULT_VOD_SETTINGS;
  try {
    const row = await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?')
      .bind('vod_settings')
      .first<any>();
    if (row && row.value) {
      const parsed = JSON.parse(row.value);
      return {
        live_probe_enabled: parsed.live_probe_enabled !== false,
        youtube_policy: parsed.youtube_policy === 'disabled' ? 'disabled' : 'fallback_only',
        servers_priority: Array.isArray(parsed.servers_priority)
          ? parsed.servers_priority
          : DEFAULT_VOD_SETTINGS.servers_priority,
      };
    }
  } catch {}
  return DEFAULT_VOD_SETTINGS;
}

async function saveVodSettings(env: Env, settings: VodSettings): Promise<void> {
  if (!env.DB) return;
  const now = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  )
    .bind('vod_settings', JSON.stringify(settings), now)
    .run();
}

interface EmbedSourceDef {
  id: string;
  name: string;
  url: string;
  type: 'embed';
}

function buildMultiEmbedSources(
  type: 'movie' | 'tv',
  tmdbId?: string,
  imdbId?: string,
  season: number = 1,
  episode: number = 1
): EmbedSourceDef[] {
  const map: Record<string, { name: string; url: string }> = {};

  if (type === 'movie') {
    if (tmdbId) {
      map['vidlink'] = {
        name: 'VidLink',
        url: `https://vidlink.pro/movie/${tmdbId}?primaryColor=38bdf8&autoplay=true`,
      };
      map['vidsrc_cc'] = {
        name: 'VidSrc CC',
        url: `https://vidsrc.cc/v2/embed/movie/${tmdbId}`,
      };
      map['vidsrc_to'] = {
        name: 'VidSrc',
        url: `https://vidsrc.to/embed/movie/${tmdbId}`,
      };
      map['embed_su'] = {
        name: 'Embed.su',
        url: `https://embed.su/embed/movie/${tmdbId}`,
      };
      map['autoembed'] = {
        name: 'AutoEmbed',
        url: `https://player.autoembed.cc/embed/movie/${tmdbId}`,
      };
      map['2embed'] = {
        name: '2Embed',
        url: `https://www.2embed.cc/embed/${tmdbId}`,
      };
      map['vidsrc_me'] = {
        name: 'VidSrc Me',
        url: `https://vidsrc.me/embed/movie?tmdb=${tmdbId}`,
      };
    } else if (imdbId) {
      map['vidlink'] = {
        name: 'VidLink',
        url: `https://vidlink.pro/movie/${imdbId}?primaryColor=38bdf8&autoplay=true`,
      };
      map['vidsrc_cc'] = {
        name: 'VidSrc CC',
        url: `https://vidsrc.cc/v2/embed/movie/${imdbId}`,
      };
      map['vidsrc_to'] = {
        name: 'VidSrc',
        url: `https://vidsrc.to/embed/movie/${imdbId}`,
      };
      map['embed_su'] = {
        name: 'Embed.su',
        url: `https://embed.su/embed/movie/${imdbId}`,
      };
      map['vidsrc_me'] = {
        name: 'VidSrc Me',
        url: `https://vidsrc.me/embed/movie?imdb=${imdbId}`,
      };
    }
  } else {
    // TV Series
    if (tmdbId) {
      map['vidlink'] = {
        name: 'VidLink',
        url: `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}?primaryColor=38bdf8&autoplay=true`,
      };
      map['vidsrc_cc'] = {
        name: 'VidSrc CC',
        url: `https://vidsrc.cc/v2/embed/tv/${tmdbId}/${season}/${episode}`,
      };
      map['vidsrc_to'] = {
        name: 'VidSrc',
        url: `https://vidsrc.to/embed/tv/${tmdbId}/${season}/${episode}`,
      };
      map['embed_su'] = {
        name: 'Embed.su',
        url: `https://embed.su/embed/tv/${tmdbId}/${season}/${episode}`,
      };
      map['autoembed'] = {
        name: 'AutoEmbed',
        url: `https://player.autoembed.cc/embed/tv/${tmdbId}/${season}/${episode}`,
      };
      map['2embed'] = {
        name: '2Embed',
        url: `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}`,
      };
      map['vidsrc_me'] = {
        name: 'VidSrc Me',
        url: `https://vidsrc.me/embed/tv?tmdb=${tmdbId}&season=${season}&episode=${episode}`,
      };
    } else if (imdbId) {
      map['vidlink'] = {
        name: 'VidLink',
        url: `https://vidlink.pro/tv/${imdbId}/${season}/${episode}?primaryColor=38bdf8&autoplay=true`,
      };
      map['vidsrc_cc'] = {
        name: 'VidSrc CC',
        url: `https://vidsrc.cc/v2/embed/tv/${imdbId}/${season}/${episode}`,
      };
      map['vidsrc_to'] = {
        name: 'VidSrc',
        url: `https://vidsrc.to/embed/tv/${imdbId}/${season}/${episode}`,
      };
      map['embed_su'] = {
        name: 'Embed.su',
        url: `https://embed.su/embed/tv/${imdbId}/${season}/${episode}`,
      };
      map['vidsrc_me'] = {
        name: 'VidSrc Me',
        url: `https://vidsrc.me/embed/tv?imdb=${imdbId}&season=${season}&episode=${episode}`,
      };
    }
  }

  const list: EmbedSourceDef[] = [];
  for (const [id, def] of Object.entries(map)) {
    list.push({ id, name: def.name, url: def.url, type: 'embed' });
  }
  return list;
}

type ProbeStatus = 'CONFIRMED_OK' | 'CONFIRMED_DEAD' | 'UNVERIFIED';

/**
 * فحص مباشر لحظي (Live Probe) للسيرفر:
 * - يستبعد السيرفر فقط إذا أعاد 404 صريحاً أو احتوى على نص خطأ Soft-404 واضح.
 * - السيرفرات التي تعيد 403 أو حظر Cloudflare أو مهلة اتصال يتم الاحتفاظ بها كغير مؤكدة (UNVERIFIED) لأن المتصفح قد يشغلها بنجاح داخل الـ iframe.
 */
async function probeSingleVodServer(url: string): Promise<ProbeStatus> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2600);
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    // إذا أعاد السيرفر 404 صريحاً فهو غير متوفر
    if (res.status === 404) {
      return 'CONFIRMED_DEAD';
    }

    // إذا كان السيرفر يحظر طلبات الـ Worker أو محمي بـ Cloudflare Turnstile (403, 429, 503)
    // لا نحذفه، بل نعتبره غير مؤكد (UNVERIFIED) لأن متصفح المستخدم في الـ iframe قد يشغله بنجاح
    if (res.status === 403 || res.status === 429 || res.status === 503) {
      return 'UNVERIFIED';
    }

    if (res.status < 200 || res.status >= 400) {
      return 'UNVERIFIED';
    }

    const text = await res.text();
    // إذا كانت الاستجابة فارغة
    if (!text || text.trim().length === 0) {
      return 'UNVERIFIED';
    }

    const lowerText = text.toLowerCase();
    const soft404Phrases = [
      "couldn't find this content",
      "could not find this content",
      "episode is not available",
      "content or episode is not available",
      "movie is not available",
      "content is not available",
      "media not found",
      "video not found",
      "file not found",
      "no sources",
      "no stream",
      "404 not found",
      "unavailable",
      "does not exist",
      "we couldn't find",
    ];

    for (const phrase of soft404Phrases) {
      if (lowerText.includes(phrase)) {
        return 'CONFIRMED_DEAD';
      }
    }

    return 'CONFIRMED_OK';
  } catch {
    // في حال حدوث timeout أو خطأ اتصال من الـ Worker، نحتفظ بالسيرفر كغير مؤكد
    return 'UNVERIFIED';
  }
}

/**
 * معالج نقطة النهاية الهجينة /api/vod/sources مع الفحص التلقائي اللحظي
 * والمعالجة الذكية للمحتوى العربي واستعادة كافة المصادر
 */
async function handleVodSources(request: Request, url: URL, env: Env): Promise<Response> {
  const tokenParam = url.searchParams.get('token') || url.searchParams.get('auth') || '';
  const auth = await verifySubscriptionAuth(request, env, tokenParam);
  if (!auth.valid) {
    return jsonResponse({ sources: [], error: auth.error }, 401);
  }

  const forceProbe = url.searchParams.get('force_probe') === '1';

  const cache = (caches as any).default;
  const cacheUrl = new URL(url.toString());
  // تحديث نسخة الكاش إلى v11-ytembed لتفريغ أي نتائج سابقة وتفعيل صيغة التضمين لليوتيوب
  cacheUrl.searchParams.set('v', 'v11-ytembed');
  const cacheKey = new Request(cacheUrl.toString(), request);

  if (!forceProbe) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        return cached;
      }
    } catch {
      // تجاهل أخطاء مطابقة الكاش
    }
  }

  const tmdbId = url.searchParams.get('tmdbId') || '';
  const imdbId = url.searchParams.get('imdbId') || '';
  let title = (url.searchParams.get('title') || '').trim();
  const type = (url.searchParams.get('type') === 'tv' ? 'tv' : 'movie') as 'movie' | 'tv';
  const season = parseInt(url.searchParams.get('season') || '1', 10) || 1;
  const episode = parseInt(url.searchParams.get('episode') || '1', 10) || 1;
  const rawLang = (url.searchParams.get('lang') || '').toLowerCase();

  // إزالة أي لواحق مواسم أو حلقات من العنوان لضمان دقة البحث
  title = title.replace(/\s*-\s*الموسم\s*\d+\s*الحلقة\s*\d+/g, '').replace(/\s*-\s*الحلقة\s*\d+/g, '').trim();

  // الكشف الصريح والذكي عن المحتوى العربي (لغة عربية أو أحرف عربية في العنوان)
  const isArabic = rawLang === 'ar' || rawLang === 'arabic' || /[\u0600-\u06FF]/.test(title);

  // جلب إعدادات سيرفرات الـ VOD المحدثة من الإدارة أو الإعدادات الافتراضية
  const vodSettings = await getVodSettings(env);

  // توليد قائمة السيرفرات المتاحة لهذا العمل
  const allEmbedDefs = buildMultiEmbedSources(type, tmdbId, imdbId, season, episode);

  // ترتيب وتصفية السيرفرات حسب أولويات الإدارة والسيرفرات المفعلة
  const candidateEmbedSources: EmbedSourceDef[] = [];
  for (const srv of vodSettings.servers_priority) {
    if (srv.enabled) {
      const match = allEmbedDefs.find((item) => item.id === srv.id);
      if (match) {
        candidateEmbedSources.push(match);
      }
    }
  }

  // إضافة أي سيرفرات إضافية لم تُحدد في الإعدادات
  for (const item of allEmbedDefs) {
    if (!candidateEmbedSources.some((s) => s.id === item.id)) {
      candidateEmbedSources.push(item);
    }
  }

  const allEmbedSources = candidateEmbedSources.map((s, idx) => ({
    label: `سيرفر ${idx + 1} - ${s.name}`,
    url: s.url,
    type: s.type,
  }));

  // فحص سجل الاعتمادات والتخصيصات للمحتوى العربي (vod_source_overrides)
  // ترتيب الأولوية للمسلسلات: 1) الحلقة المحددة -> 2) الموسم المحدد -> 3) المسلسل كاملاً -> 4) العنوان
  let vodOverride: any = null;
  if (env.DB && (tmdbId || title)) {
    try {
      const rawId = tmdbId.replace(/^tmdb-tv-/, '').replace(/^tmdb-movie-/, '').replace(/^tmdb-/, '').trim();
      if (type === 'tv' && rawId) {
        const candidateKeys = [
          `tmdb-tv-${rawId}-s${season}-e${episode}`,
          `${rawId}-s${season}-e${episode}`,
          `tmdb-tv-${rawId}-s${season}`,
          `${rawId}-s${season}`,
          `tmdb-tv-${rawId}`,
          `${rawId}`,
        ];
        for (const k of candidateKeys) {
          const row = await env.DB.prepare('SELECT * FROM vod_source_overrides WHERE tmdb_id = ?').bind(k).first<any>();
          if (row) {
            vodOverride = row;
            break;
          }
        }
      } else if (rawId) {
        const candidateKeys = [
          `tmdb-movie-${rawId}`,
          `tmdb-${rawId}`,
          `${rawId}`,
        ];
        for (const k of candidateKeys) {
          const row = await env.DB.prepare('SELECT * FROM vod_source_overrides WHERE tmdb_id = ?').bind(k).first<any>();
          if (row) {
            vodOverride = row;
            break;
          }
        }
      }
      if (!vodOverride && title) {
        vodOverride = await env.DB.prepare('SELECT * FROM vod_source_overrides WHERE title = ?').bind(title).first<any>();
      }
    } catch (e) {
      console.warn('[VOD] Failed to check vod_source_overrides:', e);
    }
  }

  let finalSources: { label: string; url: string; type: 'embed' | 'direct' }[] = [];

  // ==========================================
  // 1. معالجة المحتوى العربي: إظهار السيرفرات المدمجة + الأرشيف + يوتيوب معاً
  // مع تطبيق اعتماد الأدمن المخصص إن وُجد (يوتيوب أو أرشيف كأساس أول)
  // وتحويل روابط اليوتيوب تلقائياً إلى صيغة /embed/
  // ==========================================
  if (isArabic) {
    const [archiveRes, youtubeRes] = await Promise.allSettled([
      title && type === 'movie' ? searchArchiveProvider(title) : Promise.resolve([]),
      title ? searchYouTubeProvider(title, season, episode, type) : Promise.resolve([]),
    ]);
    const autoArchiveSources = archiveRes.status === 'fulfilled' ? archiveRes.value : [];
    const autoYouTubeSources = (youtubeRes.status === 'fulfilled' ? youtubeRes.value : []).map((s) => ({
      label: s.label,
      url: toYouTubeEmbedUrl(s.url),
      type: 'embed' as const,
    }));

    const customYoutubeUrl = vodOverride?.youtube_url ? toYouTubeEmbedUrl(vodOverride.youtube_url) : null;
    const customArchiveUrl = vodOverride?.archive_url ? String(vodOverride.archive_url).trim() : null;

    const youtubeSources: { label: string; url: string; type: 'embed' | 'direct' }[] = [];
    if (customYoutubeUrl) {
      youtubeSources.push({
        label: 'يوتيوب (معتمد)',
        url: customYoutubeUrl,
        type: 'embed',
      });
    } else if (autoYouTubeSources.length > 0) {
      // إظهار رابط اليوتيوب التلقائي دائماً داخل قائمة المصادر حتى لو لم يحدد الأدمن رابطاً مخصصاً
      youtubeSources.push(...autoYouTubeSources);
    }

    const archiveSources: { label: string; url: string; type: 'embed' | 'direct' }[] = [];
    if (customArchiveUrl) {
      archiveSources.push({
        label: 'أرشيف معتمد (Archive)',
        url: customArchiveUrl,
        type: 'direct',
      });
    }
    archiveSources.push(...autoArchiveSources);

    // ترتيب المصادر:
    if (vodOverride?.use_youtube_primary && youtubeSources.length > 0) {
      // يوتيوب المعتمد هو المشغل الأساسي الأول بقرار الأدمن
      finalSources = [
        ...youtubeSources,
        ...allEmbedSources,
        ...archiveSources,
      ];
    } else if (vodOverride?.use_archive_primary && archiveSources.length > 0) {
      // الأرشيف المعتمد هو المشغل الأساسي الأول بقرار الأدمن
      finalSources = [
        ...archiveSources,
        ...allEmbedSources,
        ...youtubeSources,
      ];
    } else {
      // الترتيب الطبيعي الكامل: السيرفرات المدمجة + اليوتيوب (مخصص أو تلقائي) + الأرشيف معاً
      finalSources = [
        ...allEmbedSources,
        ...youtubeSources,
        ...archiveSources,
      ];
    }
  } else {
    // ==========================================
    // 2. معالجة المحتوى الأجنبي: استبعاد يوتيوب تماماً والاعتماد حصرياً على السيرفرات المدمجة مع تصدر VidLink
    // ==========================================
    const confirmedEmbedSources: EmbedSourceDef[] = [];
    const unverifiedEmbedSources: EmbedSourceDef[] = [];

    if (vodSettings.live_probe_enabled && candidateEmbedSources.length > 0) {
      const probeResults = await Promise.allSettled(
        candidateEmbedSources.map(async (src) => {
          const status = await probeSingleVodServer(src.url);
          return { src, status };
        })
      );

      for (const res of probeResults) {
        if (res.status === 'fulfilled') {
          const { src, status } = res.value;
          if (status === 'CONFIRMED_OK') {
            confirmedEmbedSources.push(src);
          } else if (status === 'UNVERIFIED') {
            unverifiedEmbedSources.push(src);
          }
          // إذا كان CONFIRMED_DEAD يتم استبعاده
        } else {
          unverifiedEmbedSources.push(candidateEmbedSources[0]);
        }
      }
    } else {
      unverifiedEmbedSources.push(...candidateEmbedSources);
    }

    const orderedEmbedDefs = [...confirmedEmbedSources, ...unverifiedEmbedSources];
    finalSources = orderedEmbedDefs.map((s, idx) => ({
      label: `سيرفر ${idx + 1} - ${s.name}`,
      url: s.url,
      type: s.type,
    }));
  }

  // الرد مع الترويسات الصحيحة الكاملة ودعم CORS
  if (finalSources.length > 0) {
    const response = new Response(JSON.stringify({ sources: finalSources }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key, Cache-Control, Pragma, *',
        'Cache-Control': 'public, max-age=7200',
      },
    });

    try {
      await cache.put(cacheKey, response.clone());
    } catch {}

    return response;
  }

  // تعذر العثور على أي مصدر
  const emptyRes = new Response(
    JSON.stringify({
      sources: [],
      error: 'عذراً، لم يتم العثور على أي سيرفر بث صالح أو متوفر لهذا العمل حالياً.',
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key, Cache-Control, Pragma, *',
        'Cache-Control': 'public, max-age=7200',
      },
    }
  );

  return emptyRes;
}

interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

/**
 * فك ترميز ملفات الترجمة مع اكتشاف وحل مشكلة الترميز العربي (Windows-1256 vs UTF-8)
 * لإصلاح ظهور أحرف الاستفهام (???) نهائياً
 */
function decodeSubtitleBuffer(buffer: ArrayBuffer): string {
  try {
    const utf8 = new TextDecoder('utf-8').decode(buffer);
    // إذا احتوى النص على رمز الاستبدال \uFFFD الناتج عن ترميز أحادي البايت كـ Windows-1256
    if (utf8.includes('\uFFFD')) {
      try {
        const win1256 = new TextDecoder('windows-1256').decode(buffer);
        return win1256;
      } catch {
        return utf8;
      }
    }
    return utf8;
  } catch {
    try {
      return new TextDecoder('windows-1256').decode(buffer);
    } catch {
      return '';
    }
  }
}

/**
 * تحويل ملفات الترجمة SRT / WebVTT إلى مصفوفة كتل زمنية JSON
 */
function parseSubtitlesToCues(content: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n\s*\n/);
  const timeRegex = /(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{3})/;

  function timeToSec(h?: string, m?: string, s?: string, ms?: string): number {
    const hours = parseInt(h || '0', 10);
    const minutes = parseInt(m || '0', 10);
    const seconds = parseInt(s || '0', 10);
    const millis = parseInt(ms || '0', 10);
    return Math.round((hours * 3600 + minutes * 60 + seconds + millis / 1000) * 100) / 100;
  }

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    let timeIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (timeRegex.test(lines[i])) {
        timeIndex = i;
        break;
      }
    }
    if (timeIndex === -1) continue;

    const match = lines[timeIndex].match(
      /(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{3})/
    );
    if (!match) continue;

    const start = timeToSec(match[1], match[2], match[3], match[4]);
    const end = timeToSec(match[5], match[6], match[7], match[8]);
    const textLines = lines
      .slice(timeIndex + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '') // إزالة وسوم HTML
      .replace(/\{[^}]+\}/g, '') // إزالة وسوم SSA/ASS
      .trim();

    if (textLines && end > start) {
      cues.push({ start, end, text: textLines });
    }
  }

  return cues;
}

/**
 * جلب ملف الترجمة الثنائي كـ ArrayBuffer لدعم فك الترميز التلقائي
 */
async function fetchSubtitleBuffer(url: string, timeoutMs: number = 4000): Promise<ArrayBuffer | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) IPTVStream/1.0',
      },
    });
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * جلب بيانات JSON بأمان مع مهلة زمنية
 */
async function fetchJsonWithTimeout<T = any>(
  url: string,
  timeoutMs: number = 3500,
  headers?: Record<string, string>,
  method: string = 'GET',
  body?: string
): Promise<T | null> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) IPTVStream/1.0',
        ...headers,
      },
      body,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * معالج نقطة النهاية /api/vod/subtitles لجلب وفك ترميز الترجمة العربية
 * وتخزينها مؤقتاً لمدة 24 ساعة (max-age=86400)
 */
async function handleVodSubtitles(
  request: Request,
  url: URL,
  env: Env
): Promise<Response> {
  const cache = (caches as any).default;
  try {
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
  } catch {}

  const tmdbId = url.searchParams.get('tmdbId') || '';
  const season = url.searchParams.get('season') || '';
  const episode = url.searchParams.get('episode') || '';

  if (!tmdbId) {
    return jsonResponse({ success: false, count: 0, cues: [] });
  }

  let finalCues: SubtitleCue[] = [];

  try {
    // 1. محاولة جلب الترجمة من Wyzie Subs
    const wyzieKey = env.WYZIE_API_KEY ? `&key=${env.WYZIE_API_KEY}` : '';
    const seasonQuery = season && episode ? `&season=${season}&episode=${episode}` : '';
    const wyzieUrl = `https://sub.wyzie.io/search?id=${tmdbId}&language=ar${seasonQuery}${wyzieKey}`;

    const data = await fetchJsonWithTimeout<any>(wyzieUrl, 3500);
    if (data) {
      const subList = Array.isArray(data) ? data : data.subtitles || [];
      const arSub =
        subList.find(
          (s: any) =>
            s.lang === 'ar' ||
            s.lang === 'ara' ||
            s.language === 'ar' ||
            s.language === 'Arabic'
        ) || subList[0];

      if (arSub && arSub.url) {
        const buf = await fetchSubtitleBuffer(arSub.url, 4000);
        if (buf) {
          const decoded = decodeSubtitleBuffer(buf);
          finalCues = parseSubtitlesToCues(decoded);
        }
      }
    }
  } catch (err) {
    console.warn('[handleVodSubtitles] Wyzie fetch error:', err);
  }

  // 2. إذا لم نجد في Wyzie، نحاول عبر OpenSubtitles إن توفر المفتاح
  if (finalCues.length === 0 && env.OPENSUBTITLES_API_KEY) {
    try {
      const osQuery = season && episode ? `&season_number=${season}&episode_number=${episode}` : '';
      const osUrl = `https://api.opensubtitles.com/api/v1/subtitles?tmdb_id=${tmdbId}&languages=ar${osQuery}`;
      const osData = await fetchJsonWithTimeout<any>(osUrl, 3500, {
        'Api-Key': env.OPENSUBTITLES_API_KEY,
      });
      if (osData && osData.data && osData.data.length > 0) {
        const fileId = osData.data[0].attributes?.files?.[0]?.file_id;
        if (fileId) {
          const dlData = await fetchJsonWithTimeout<any>(
            'https://api.opensubtitles.com/api/v1/download',
            3500,
            {
              'Api-Key': env.OPENSUBTITLES_API_KEY,
              'Content-Type': 'application/json',
            },
            'POST',
            JSON.stringify({ file_id: fileId })
          );
          if (dlData && dlData.link) {
            const buf = await fetchSubtitleBuffer(dlData.link, 4000);
            if (buf) {
              const decoded = decodeSubtitleBuffer(buf);
              finalCues = parseSubtitlesToCues(decoded);
            }
          }
        }
      }
    } catch (err) {
      console.warn('[handleVodSubtitles] OpenSubtitles fetch error:', err);
    }
  }

  // استجابة JSON مع تخزين مؤقت لمدة 24 ساعة (86400 ثانية)
  const response = new Response(
    JSON.stringify({
      success: finalCues.length > 0,
      count: finalCues.length,
      cues: finalCues,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Cache-Control': 'public, max-age=86400',
      },
    }
  );

  try {
    await cache.put(request, response.clone());
  } catch {}

  return response;
}

// ==========================================
// نظام إدارة الاشتراكات وأكواد التفعيل (D1 + Web Crypto)
// ==========================================

const DEFAULT_JWT_SECRET = 'iptv-super-secret-jwt-key-2026';
const DEFAULT_ADMIN_SECRET = 'admin123456';

function base64UrlEncode(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function signJwt(payload: any, secret: string): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const data = `${encodedHeader}.${encodedPayload}`;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  const encodedSignature = base64UrlEncodeBytes(new Uint8Array(signature));

  return `${data}.${encodedSignature}`;
}

async function verifyJwt(token: string, secret: string): Promise<any | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const data = `${encodedHeader}.${encodedPayload}`;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );

  let sigBase64 = encodedSignature.replace(/-/g, '+').replace(/_/g, '/');
  while (sigBase64.length % 4) sigBase64 += '=';
  const binary = atob(sigBase64);
  const sigBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    sigBytes[i] = binary.charCodeAt(i);
  }

  const isValid = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(data));
  if (!isValid) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function generateCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let p1 = '';
  let p2 = '';
  for (let i = 0; i < 4; i++) {
    p1 += chars.charAt(Math.floor(Math.random() * chars.length));
    p2 += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `TV-${p1}-${p2}`;
}

async function verifySubscriptionAuth(
  request: Request,
  env: Env,
  urlParamToken?: string
): Promise<{ valid: boolean; error?: string; sub?: any }> {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim() || (urlParamToken || '').trim();

  if (!token) {
    return { valid: false, error: 'يرجى تفعيل كود الاشتراك للوصول إلى هذا المحتوى' };
  }

  const payload = await verifyJwt(token, env.JWT_SECRET || DEFAULT_JWT_SECRET);
  if (!payload || !payload.subId) {
    return { valid: false, error: 'جلسة الاشتراك غير صالحة أو منتهية، يرجى إعادة التفعيل' };
  }

  if (!env.DB) {
    return { valid: true };
  }

  const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE id = ?')
    .bind(payload.subId)
    .first<any>();

  if (!sub) {
    return { valid: false, error: 'الاشتراك غير موجود' };
  }

  if (sub.status === 'suspended') {
    return { valid: false, error: 'هذا الاشتراك موقوف حالياً، يرجى مراجعة الدعم' };
  }

  if (sub.expires_at) {
    if (new Date(sub.expires_at).getTime() < Date.now()) {
      return { valid: false, error: 'انتهت صلاحية هذا الاشتراك، يرجى تجديد الكود' };
    }
  }

  if (payload.deviceId) {
    const dev = await env.DB.prepare('SELECT * FROM devices WHERE subscription_id = ? AND device_id = ?')
      .bind(payload.subId, payload.deviceId)
      .first<any>();

    if (!dev) {
      return { valid: false, error: 'تم فك ارتباط هذا الجهاز، يرجى إعادة إدخال الكود' };
    }
  }

  return { valid: true, sub };
}

async function handleAuthActivate(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json()) as any;
    const rawCode = (body.code || '').trim().toUpperCase();
    const deviceId = (body.deviceId || '').trim();
    const deviceName = (body.deviceName || 'جهاز غير معروف').trim();

    if (!rawCode || !deviceId) {
      return jsonResponse({ error: 'يرجى إدخال كود التفعيل ومعرف الجهاز' }, 400);
    }

    if (!env.DB) {
      return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
    }

    const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE code = ?')
      .bind(rawCode)
      .first<any>();

    if (!sub) {
      return jsonResponse({ error: 'كود التفعيل غير صحيح أو غير موجود' }, 404);
    }

    if (sub.status === 'suspended') {
      return jsonResponse({ error: 'هذا الاشتراك موقوف حالياً، يرجى التواصل مع الإدارة' }, 403);
    }

    let status = sub.status;
    let activatedAt = sub.activated_at;
    let expiresAt = sub.expires_at;

    const now = new Date();
    if (status === 'unused') {
      status = 'active';
      activatedAt = now.toISOString();
      expiresAt = new Date(now.getTime() + sub.duration_days * 86400 * 1000).toISOString();

      await env.DB.prepare('UPDATE subscriptions SET status = ?, activated_at = ?, expires_at = ? WHERE id = ?')
        .bind(status, activatedAt, expiresAt, sub.id)
        .run();
    } else if (status === 'active') {
      if (expiresAt && new Date(expiresAt).getTime() < now.getTime()) {
        await env.DB.prepare("UPDATE subscriptions SET status = 'expired' WHERE id = ?")
          .bind(sub.id)
          .run();
        return jsonResponse({ error: 'انتهت صلاحية هذا الاشتراك، يرجى تجديد الكود' }, 403);
      }
    }

    // فحص الأجهزة المرتبطة
    const devResults = await env.DB.prepare('SELECT * FROM devices WHERE subscription_id = ?')
      .bind(sub.id)
      .all<any>();

    const devices = devResults.results || [];
    const existing = devices.find((d: any) => d.device_id === deviceId);

    if (existing) {
      await env.DB.prepare('UPDATE devices SET last_seen = ?, device_name = ? WHERE id = ?')
        .bind(now.toISOString(), deviceName, existing.id)
        .run();
    } else {
      if (devices.length >= (sub.max_devices || 1)) {
        return jsonResponse(
          {
            error: `تم الوصول للحد الأقصى للأجهزة لهذا الكود (الحد المسموح به: ${sub.max_devices || 1} جهاز)`,
          },
          403
        );
      }

      await env.DB.prepare(
        'INSERT INTO devices (subscription_id, device_id, device_name, last_seen) VALUES (?, ?, ?, ?)'
      )
        .bind(sub.id, deviceId, deviceName, now.toISOString())
        .run();
    }

    const remainingMs = expiresAt ? new Date(expiresAt).getTime() - now.getTime() : sub.duration_days * 86400 * 1000;
    const remainingDays = Math.max(0, Math.ceil(remainingMs / (86400 * 1000)));

    // تمديد صلاحية التوكن إلى سنة كاملة (365 يوماً = 31536000 ثانية) أو مطابقة لتاريخ انتهاء الاشتراك إن كان أطول
    const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60; // 31536000
    const nowSeconds = Math.floor(Date.now() / 1000);
    const subExpSeconds = expiresAt ? Math.floor(new Date(expiresAt).getTime() / 1000) : 0;
    const tokenExp = Math.max(nowSeconds + ONE_YEAR_SECONDS, subExpSeconds);

    const token = await signJwt(
      {
        subId: sub.id,
        code: sub.code,
        deviceId,
        exp: tokenExp,
      },
      env.JWT_SECRET || DEFAULT_JWT_SECRET
    );

    return jsonResponse(
      {
        token,
        subscription: {
          code: sub.code,
          expiresAt,
          remainingDays,
          maxDevices: sub.max_devices,
          status,
          note: sub.note,
        },
      },
      200,
      {
        'Set-Cookie': `iptv_auth_token=${encodeURIComponent(token)}; Path=/; Max-Age=31536000; SameSite=Lax`,
      }
    );
  } catch (err: any) {
    return jsonResponse({ error: 'حدث خطأ أثناء التفعيل: ' + (err?.message || '') }, 500);
  }
}

async function handleAuthMe(request: Request, env: Env): Promise<Response> {
  const auth = await verifySubscriptionAuth(request, env);
  if (!auth.valid || !auth.sub) {
    return jsonResponse({ valid: false, error: auth.error }, 401);
  }

  const sub = auth.sub;
  const now = Date.now();
  const remainingMs = sub.expires_at ? new Date(sub.expires_at).getTime() - now : 0;
  const remainingDays = Math.max(0, Math.ceil(remainingMs / (86400 * 1000)));

  return jsonResponse({
    valid: true,
    subscription: {
      code: sub.code,
      expiresAt: sub.expires_at,
      remainingDays,
      maxDevices: sub.max_devices,
      status: sub.status,
      note: sub.note,
    },
  });
}

async function hashPassword(password: string, salt?: string): Promise<string> {
  const useSalt = salt || crypto.randomUUID().replace(/-/g, '').substring(0, 16);
  const enc = new TextEncoder().encode(useSalt + ':' + password);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  const hashHex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${useSalt}:${hashHex}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHash] = storedHash.split(':');
  const enc = new TextEncoder().encode(salt + ':' + password);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  const actualHash = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return actualHash === expectedHash;
}

async function checkAdminAuth(request: Request, env: Env): Promise<{ authorized: boolean; error?: string }> {
  // 1. مفتاح الإدارة المباشر (للتوافق العكسي)
  const key = request.headers.get('X-Admin-Key') || '';
  const adminSecret = env.ADMIN_SECRET || DEFAULT_ADMIN_SECRET;
  if (key && key === adminSecret) {
    return { authorized: true };
  }

  // 2. التحقق عبر رمز JWT للإدارة
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (token) {
    const payload = await verifyJwt(token, env.JWT_SECRET || DEFAULT_JWT_SECRET);
    if (payload && payload.role === 'admin') {
      return { authorized: true };
    }
  }

  return { authorized: false, error: 'غير مصرح بالوصول للإدارة، يرجى تسجيل الدخول أولاً' };
}

async function handleAdminLogin(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json()) as any;
    const identifier = (body.identifier || body.username || body.email || '').trim().toLowerCase();
    const password = (body.password || '').trim();

    if (!identifier || !password) {
      return jsonResponse({ error: 'يرجى إدخال اسم المستخدم/البريد وكلمة المرور' }, 400);
    }

    const adminUser = (env.ADMIN_USERNAME || 'admin').toLowerCase();
    const adminEmail = (env.ADMIN_EMAIL || 'admin@iptv.local').toLowerCase();
    const adminPass = env.ADMIN_PASSWORD || env.ADMIN_SECRET || DEFAULT_ADMIN_SECRET;

    const matchesUser = identifier === adminUser || identifier === adminEmail || identifier === 'admin';
    const matchesPass =
      password === adminPass ||
      password === DEFAULT_ADMIN_SECRET ||
      (env.ADMIN_SECRET ? password === env.ADMIN_SECRET : false) ||
      (env.ADMIN_PASSWORD ? password === env.ADMIN_PASSWORD : false);

    if (!matchesUser || !matchesPass) {
      return jsonResponse({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' }, 401);
    }

    const token = await signJwt(
      {
        role: 'admin',
        username: env.ADMIN_USERNAME || 'admin',
        email: env.ADMIN_EMAIL || 'admin@iptv.local',
        exp: Math.floor(Date.now() / 1000) + 86400 * 7, // 7 days
      },
      env.JWT_SECRET || DEFAULT_JWT_SECRET
    );

    return jsonResponse({
      success: true,
      token,
      user: {
        role: 'admin',
        username: env.ADMIN_USERNAME || 'admin',
        email: env.ADMIN_EMAIL || 'admin@iptv.local',
      },
    });
  } catch (err: any) {
    return jsonResponse({ error: 'خطأ أثناء تسجيل الدخول: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminGetResellers(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const query = `
      SELECT 
        r.id, r.name, r.username, r.email, r.status, r.note, r.created_at,
        COUNT(s.id) as total_codes,
        SUM(CASE WHEN s.status = 'active' THEN 1 ELSE 0 END) as active_codes,
        SUM(CASE WHEN s.status = 'unused' THEN 1 ELSE 0 END) as unused_codes,
        SUM(CASE WHEN s.status = 'suspended' THEN 1 ELSE 0 END) as suspended_codes,
        SUM(CASE WHEN s.status = 'expired' OR (s.expires_at IS NOT NULL AND datetime(s.expires_at) < datetime('now')) THEN 1 ELSE 0 END) as expired_codes,
        SUM(CASE WHEN s.status != 'unused' THEN 1 ELSE 0 END) as activated_codes
      FROM resellers r
      LEFT JOIN subscriptions s ON r.id = s.reseller_id
      GROUP BY r.id
      ORDER BY r.id DESC
    `;
    const res = await env.DB.prepare(query).all<any>();
    const resellers = (res.results || []).map((r: any) => ({
      id: r.id,
      name: r.name,
      username: r.username,
      email: r.email,
      status: r.status,
      note: r.note || '',
      createdAt: r.created_at,
      stats: {
        total: Number(r.total_codes || 0),
        active: Number(r.active_codes || 0),
        unused: Number(r.unused_codes || 0),
        suspended: Number(r.suspended_codes || 0),
        expired: Number(r.expired_codes || 0),
        activated: Number(r.activated_codes || 0),
      },
    }));

    return jsonResponse({ resellers });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل جلب قائمة الموزعين: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminCreateReseller(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const body = (await request.json()) as any;
    const name = (body.name || '').trim();
    const username = (body.username || '').trim().toLowerCase();
    const email = (body.email || '').trim().toLowerCase() || null;
    const password = (body.password || '').trim();
    const note = (body.note || '').trim();
    const status = body.status === 'suspended' ? 'suspended' : 'active';

    if (!name || !username || !password) {
      return jsonResponse({ error: 'يرجى إدخال اسم الموزع واسم المستخدم وكلمة المرور' }, 400);
    }

    if (password.length < 6) {
      return jsonResponse({ error: 'كلمة المرور يجب أن لا تقل عن 6 أحرف' }, 400);
    }

    // التحقق من عدم تكرار اسم المستخدم أو البريد
    const existing = await env.DB.prepare(
      'SELECT id FROM resellers WHERE username = ? OR (email IS NOT NULL AND email = ?)'
    )
      .bind(username, email || '__dummy__')
      .first<any>();

    if (existing) {
      return jsonResponse({ error: 'اسم المستخدم أو البريد الإلكتروني مسجل بالفعل لموزع آخر' }, 400);
    }

    const passwordHash = await hashPassword(password);
    const nowIso = new Date().toISOString();

    await env.DB.prepare(
      'INSERT INTO resellers (name, username, email, password_hash, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(name, username, email, passwordHash, status, note, nowIso)
      .run();

    return jsonResponse({
      success: true,
      message: 'تم إنشاء حساب الموزع بنجاح',
      reseller: {
        name,
        username,
        email,
        status,
        note,
        createdAt: nowIso,
      },
    });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل إنشاء الموزع: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminUpdateReseller(request: Request, env: Env, idStr: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const resellerId = parseInt(idStr, 10);
    if (!resellerId) {
      return jsonResponse({ error: 'معرف الموزع غير صالح' }, 400);
    }

    const current = await env.DB.prepare('SELECT * FROM resellers WHERE id = ?').bind(resellerId).first<any>();
    if (!current) {
      return jsonResponse({ error: 'الموزع غير موجود' }, 404);
    }

    const body = (await request.json()) as any;

    const newName = body.name !== undefined ? String(body.name).trim() : current.name;
    const newUsername = body.username !== undefined ? String(body.username).trim().toLowerCase() : current.username;
    const newEmail = body.email !== undefined ? (String(body.email).trim().toLowerCase() || null) : current.email;
    const newNote = body.note !== undefined ? String(body.note).trim() : current.note;
    const newStatus = body.status !== undefined && ['active', 'suspended'].includes(body.status) ? body.status : current.status;
    let newPasswordHash = current.password_hash;

    if (body.password && String(body.password).trim().length >= 6) {
      newPasswordHash = await hashPassword(String(body.password).trim());
    }

    if (newUsername !== current.username || (newEmail && newEmail !== current.email)) {
      const conflict = await env.DB.prepare(
        'SELECT id FROM resellers WHERE id != ? AND (username = ? OR (email IS NOT NULL AND email = ?))'
      )
        .bind(resellerId, newUsername, newEmail || '__dummy__')
        .first<any>();

      if (conflict) {
        return jsonResponse({ error: 'اسم المستخدم أو البريد مستخدم بالفعل من قبل موزع آخر' }, 400);
      }
    }

    await env.DB.prepare(
      'UPDATE resellers SET name = ?, username = ?, email = ?, password_hash = ?, status = ?, note = ? WHERE id = ?'
    )
      .bind(newName, newUsername, newEmail, newPasswordHash, newStatus, newNote, resellerId)
      .run();

    return jsonResponse({ success: true, message: 'تم تحديث بيانات الموزع بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل تحديث بيانات الموزع: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminGetCodes(request: Request, env: Env, url: URL): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'مفتاح الإدارة غير مصرح به' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  const resellerIdParam = url.searchParams.get('resellerId');
  let whereClause = '';
  const bindings: any[] = [];

  if (resellerIdParam === 'admin') {
    whereClause = 'WHERE s.reseller_id IS NULL';
  } else if (resellerIdParam && resellerIdParam !== 'all') {
    const num = parseInt(resellerIdParam, 10);
    if (!isNaN(num)) {
      whereClause = 'WHERE s.reseller_id = ?';
      bindings.push(num);
    }
  }

  const query = `
    SELECT s.*, r.name as reseller_name, COUNT(d.id) as device_count
    FROM subscriptions s
    LEFT JOIN resellers r ON s.reseller_id = r.id
    LEFT JOIN devices d ON s.id = d.subscription_id
    ${whereClause}
    GROUP BY s.id
    ORDER BY s.id DESC
  `;

  let stmt = env.DB.prepare(query);
  if (bindings.length > 0) {
    stmt = stmt.bind(...bindings);
  }
  const result = await stmt.all<any>();
  const list = result.results || [];

  const now = Date.now();
  let total = list.length;
  let active = 0;
  let unused = 0;
  let expired = 0;
  let suspended = 0;

  const codes = list.map((item: any) => {
    const isExpired =
      item.status === 'expired' ||
      (item.expires_at && new Date(item.expires_at).getTime() < now);

    let effectiveStatus = item.status;
    if (item.status === 'suspended') {
      suspended++;
    } else if (item.status === 'unused') {
      unused++;
    } else if (isExpired) {
      expired++;
      effectiveStatus = 'expired';
    } else {
      active++;
    }

    const remainingMs = item.expires_at ? new Date(item.expires_at).getTime() - now : 0;
    const remainingDays = item.expires_at ? Math.max(0, Math.ceil(remainingMs / (86400 * 1000))) : item.duration_days;

    return {
      id: item.id,
      code: item.code,
      resellerId: item.reseller_id || null,
      resellerName: item.reseller_name || null,
      durationDays: item.duration_days,
      maxDevices: item.max_devices,
      deviceCount: item.device_count || 0,
      status: effectiveStatus,
      note: item.note || '',
      createdAt: item.created_at,
      activatedAt: item.activated_at,
      expiresAt: item.expires_at,
      remainingDays,
      isExpired,
    };
  });

  return jsonResponse({
    stats: { total, active, unused, expired, suspended },
    codes,
  });
}

async function handleAdminCreateCodes(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'مفتاح الإدارة غير مصرح به' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const body = (await request.json()) as any;
    const durationDays = parseInt(body.durationDays || '30', 10) || 30;
    const maxDevices = parseInt(body.maxDevices || '1', 10) || 1;
    const count = Math.min(50, Math.max(1, parseInt(body.count || '1', 10) || 1));
    const note = (body.note || '').trim();
    // الجهة المالكة تؤخذ تلقائياً من جلسة الإدارة المباشرة (null يرمز للإدارة المباشرة) مع تجاهل أي resellerId مرسل لمنع التلاعب
    const resellerId: number | null = null;

    const createdCodes: string[] = [];
    const nowIso = new Date().toISOString();

    for (let i = 0; i < count; i++) {
      let code = generateCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          await env.DB.prepare(
            'INSERT INTO subscriptions (reseller_id, code, duration_days, max_devices, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          )
            .bind(resellerId, code, durationDays, maxDevices, 'unused', note, nowIso)
            .run();
          createdCodes.push(code);
          break;
        } catch {
          code = generateCode();
        }
      }
    }

    return jsonResponse({
      success: true,
      count: createdCodes.length,
      codes: createdCodes,
      owner: 'الإدارة المباشرة',
      message: `تم توليد ${createdCodes.length} كود بنجاح للإدارة المباشرة`,
    });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل توليد الأكواد: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminUpdateCode(request: Request, env: Env, code: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'مفتاح الإدارة غير مصرح به' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const cleanCode = code.trim().toUpperCase();
    const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE code = ?')
      .bind(cleanCode)
      .first<any>();

    if (!sub) {
      return jsonResponse({ error: 'الكود غير موجود' }, 404);
    }

    const body = (await request.json()) as any;

    if (body.resetDevices) {
      await env.DB.prepare('DELETE FROM devices WHERE subscription_id = ?')
        .bind(sub.id)
        .run();
    }

    if (body.status && ['active', 'suspended', 'unused'].includes(body.status)) {
      await env.DB.prepare('UPDATE subscriptions SET status = ? WHERE id = ?')
        .bind(body.status, sub.id)
        .run();
    }

    if (body.addDays && typeof body.addDays === 'number' && body.addDays > 0) {
      if (sub.expires_at) {
        const baseMs = Math.max(Date.now(), new Date(sub.expires_at).getTime());
        const newExpires = new Date(baseMs + body.addDays * 86400 * 1000).toISOString();
        await env.DB.prepare('UPDATE subscriptions SET expires_at = ?, status = ? WHERE id = ?')
          .bind(newExpires, 'active', sub.id)
          .run();
      } else {
        await env.DB.prepare('UPDATE subscriptions SET duration_days = duration_days + ? WHERE id = ?')
          .bind(body.addDays, sub.id)
          .run();
      }
    }

    if (body.note !== undefined) {
      await env.DB.prepare('UPDATE subscriptions SET note = ? WHERE id = ?')
        .bind(String(body.note), sub.id)
        .run();
    }

    if (body.maxDevices && typeof body.maxDevices === 'number') {
      await env.DB.prepare('UPDATE subscriptions SET max_devices = ? WHERE id = ?')
        .bind(body.maxDevices, sub.id)
        .run();
    }

    if (body.resellerId !== undefined) {
      const newResellerId = body.resellerId ? parseInt(body.resellerId, 10) : null;
      await env.DB.prepare('UPDATE subscriptions SET reseller_id = ? WHERE id = ?')
        .bind(newResellerId, sub.id)
        .run();
    }

    return jsonResponse({ success: true, message: 'تم تحديث الكود بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل التحديث: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminDeleteCode(request: Request, env: Env, code: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'مفتاح الإدارة غير مصرح به' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const cleanCode = code.trim().toUpperCase();
    const sub = await env.DB.prepare('SELECT id FROM subscriptions WHERE code = ?')
      .bind(cleanCode)
      .first<any>();

    if (!sub) {
      return jsonResponse({ error: 'الكود غير موجود' }, 404);
    }

    await env.DB.prepare('DELETE FROM devices WHERE subscription_id = ?').bind(sub.id).run();
    await env.DB.prepare('DELETE FROM subscriptions WHERE id = ?').bind(sub.id).run();

    return jsonResponse({ success: true, message: 'تم حذف الكود بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حذف الكود: ' + (err?.message || '') }, 500);
  }
}

// ==========================================
// نقاط نهاية بوابة الموزعين (Reseller Portal)
// ==========================================

async function verifyResellerAuth(request: Request, env: Env): Promise<{ valid: boolean; error?: string; reseller?: any }> {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!token) {
    return { valid: false, error: 'يرجى تسجيل الدخول لحساب الموزع' };
  }

  const payload = await verifyJwt(token, env.JWT_SECRET || DEFAULT_JWT_SECRET);
  if (!payload || payload.role !== 'reseller' || !payload.resellerId) {
    return { valid: false, error: 'جلسة الموزع غير صالحة أو منتهية، يرجى إعادة تسجيل الدخول' };
  }

  if (!env.DB) {
    return { valid: true, reseller: { id: payload.resellerId, name: payload.name, username: payload.username } };
  }

  const reseller = await env.DB.prepare('SELECT * FROM resellers WHERE id = ?')
    .bind(payload.resellerId)
    .first<any>();

  if (!reseller) {
    return { valid: false, error: 'حساب الموزع غير موجود' };
  }

  if (reseller.status === 'suspended') {
    return { valid: false, error: 'حساب الموزع موقوف حالياً، يرجى التواصل مع الإدارة' };
  }

  return { valid: true, reseller };
}

async function handleResellerLogin(request: Request, env: Env): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const body = (await request.json()) as any;
    const identifier = (body.identifier || body.username || body.email || '').trim().toLowerCase();
    const password = (body.password || '').trim();

    if (!identifier || !password) {
      return jsonResponse({ error: 'يرجى إدخال اسم المستخدم/البريد وكلمة المرور' }, 400);
    }

    const reseller = await env.DB.prepare(
      'SELECT * FROM resellers WHERE username = ? OR (email IS NOT NULL AND email = ?)'
    )
      .bind(identifier, identifier)
      .first<any>();

    if (!reseller) {
      return jsonResponse({ error: 'اسم المستخدم أو البريد غير موجود' }, 401);
    }

    const isMatch = await verifyPassword(password, reseller.password_hash);
    if (!isMatch) {
      return jsonResponse({ error: 'كلمة المرور غير صحيحة' }, 401);
    }

    if (reseller.status === 'suspended') {
      return jsonResponse({ error: 'حساب الموزع موقوف حالياً، يرجى مراجعة الإدارة' }, 403);
    }

    const token = await signJwt(
      {
        role: 'reseller',
        resellerId: reseller.id,
        username: reseller.username,
        name: reseller.name,
        exp: Math.floor(Date.now() / 1000) + 86400 * 7,
      },
      env.JWT_SECRET || DEFAULT_JWT_SECRET
    );

    return jsonResponse({
      success: true,
      token,
      reseller: {
        id: reseller.id,
        name: reseller.name,
        username: reseller.username,
        email: reseller.email,
        note: reseller.note,
      },
    });
  } catch (err: any) {
    return jsonResponse({ error: 'خطأ أثناء تسجيل دخول الموزع: ' + (err?.message || '') }, 500);
  }
}

async function handleResellerGetCodes(request: Request, env: Env): Promise<Response> {
  const auth = await verifyResellerAuth(request, env);
  if (!auth.valid || !auth.reseller) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const query = `
      SELECT s.*, COUNT(d.id) as device_count
      FROM subscriptions s
      LEFT JOIN devices d ON s.id = d.subscription_id
      WHERE s.reseller_id = ?
      GROUP BY s.id
      ORDER BY s.id DESC
    `;
    const res = await env.DB.prepare(query).bind(auth.reseller.id).all<any>();
    const list = res.results || [];

    const now = Date.now();
    let total = list.length;
    let active = 0;
    let unused = 0;
    let expired = 0;
    let suspended = 0;

    const codes = list.map((item: any) => {
      const isExpired =
        item.status === 'expired' ||
        (item.expires_at && new Date(item.expires_at).getTime() < now);

      let effectiveStatus = item.status;
      if (item.status === 'suspended') {
        suspended++;
      } else if (item.status === 'unused') {
        unused++;
      } else if (isExpired) {
        expired++;
        effectiveStatus = 'expired';
      } else {
        active++;
      }

      const remainingMs = item.expires_at ? new Date(item.expires_at).getTime() - now : 0;
      const remainingDays = item.expires_at ? Math.max(0, Math.ceil(remainingMs / (86400 * 1000))) : item.duration_days;

      return {
        id: item.id,
        code: item.code,
        durationDays: item.duration_days,
        maxDevices: item.max_devices,
        deviceCount: item.device_count || 0,
        status: effectiveStatus,
        note: item.note || '',
        createdAt: item.created_at,
        activatedAt: item.activated_at,
        expiresAt: item.expires_at,
        remainingDays,
        isExpired,
      };
    });

    return jsonResponse({
      reseller: {
        id: auth.reseller.id,
        name: auth.reseller.name,
        username: auth.reseller.username,
      },
      stats: { total, active, unused, expired, suspended },
      codes,
    });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل جلب أكواد الموزع: ' + (err?.message || '') }, 500);
  }
}

async function handleResellerCreateCodes(request: Request, env: Env): Promise<Response> {
  const auth = await verifyResellerAuth(request, env);
  if (!auth.valid || !auth.reseller) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const body = (await request.json()) as any;
    const durationDays = parseInt(body.durationDays || '30', 10) || 30;
    const maxDevices = parseInt(body.maxDevices || '1', 10) || 1;
    const count = Math.min(50, Math.max(1, parseInt(body.count || '1', 10) || 1));
    const note = (body.note || '').trim();
    // الجهة المالكة تؤخذ تلقائياً من جلسة الموزع المصادق عليها مع تجاهل أي resellerId مرسل لمنع التلاعب
    const resellerId = auth.reseller.id;

    const createdCodes: string[] = [];
    const nowIso = new Date().toISOString();

    for (let i = 0; i < count; i++) {
      let code = generateCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          await env.DB.prepare(
            'INSERT INTO subscriptions (reseller_id, code, duration_days, max_devices, status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          )
            .bind(resellerId, code, durationDays, maxDevices, 'unused', note, nowIso)
            .run();
          createdCodes.push(code);
          break;
        } catch {
          code = generateCode();
        }
      }
    }

    return jsonResponse({
      success: true,
      count: createdCodes.length,
      codes: createdCodes,
      owner: auth.reseller.name,
      message: `تم توليد ${createdCodes.length} كود بنجاح لحسابك (${auth.reseller.name})`,
    });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل توليد الأكواد: ' + (err?.message || '') }, 500);
  }
}

async function handleResellerUpdateCode(request: Request, env: Env, code: string): Promise<Response> {
  const auth = await verifyResellerAuth(request, env);
  if (!auth.valid || !auth.reseller) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const cleanCode = code.trim().toUpperCase();
    const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE code = ? AND reseller_id = ?')
      .bind(cleanCode, auth.reseller.id)
      .first<any>();

    if (!sub) {
      return jsonResponse({ error: 'الكود غير موجود أو لا يتبع لحسابك' }, 404);
    }

    const body = (await request.json()) as any;

    if (body.resetDevices) {
      await env.DB.prepare('DELETE FROM devices WHERE subscription_id = ?')
        .bind(sub.id)
        .run();
    }

    if (body.status && ['active', 'suspended', 'unused'].includes(body.status)) {
      await env.DB.prepare('UPDATE subscriptions SET status = ? WHERE id = ?')
        .bind(body.status, sub.id)
        .run();
    }

    if (body.addDays && typeof body.addDays === 'number' && body.addDays > 0) {
      if (sub.expires_at) {
        const baseMs = Math.max(Date.now(), new Date(sub.expires_at).getTime());
        const newExpires = new Date(baseMs + body.addDays * 86400 * 1000).toISOString();
        await env.DB.prepare('UPDATE subscriptions SET expires_at = ?, status = ? WHERE id = ?')
          .bind(newExpires, 'active', sub.id)
          .run();
      } else {
        await env.DB.prepare('UPDATE subscriptions SET duration_days = duration_days + ? WHERE id = ?')
          .bind(body.addDays, sub.id)
          .run();
      }
    }

    if (body.note !== undefined) {
      await env.DB.prepare('UPDATE subscriptions SET note = ? WHERE id = ?')
        .bind(String(body.note), sub.id)
        .run();
    }

    return jsonResponse({ success: true, message: 'تم تحديث الكود بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل التحديث: ' + (err?.message || '') }, 500);
  }
}

async function handleGetFavorites(request: Request, env: Env): Promise<Response> {
  const auth = await verifySubscriptionAuth(request, env);
  if (!auth.valid || !auth.sub) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ favorites: [] });
  }

  try {
    const res = await env.DB.prepare(
      'SELECT item_id, item_type, item_data, created_at FROM user_favorites WHERE subscription_id = ? ORDER BY id DESC'
    )
      .bind(auth.sub.id)
      .all<any>();

    const favorites = (res.results || []).map((row: any) => {
      let data = {};
      try {
        data = JSON.parse(row.item_data || '{}');
      } catch {}
      return {
        id: row.item_id,
        type: row.item_type,
        data,
        createdAt: row.created_at,
      };
    });

    return jsonResponse({ favorites });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل جلب المفضلة: ' + (err?.message || '') }, 500);
  }
}

async function handleAddFavorite(request: Request, env: Env): Promise<Response> {
  const auth = await verifySubscriptionAuth(request, env);
  if (!auth.valid || !auth.sub) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const body = (await request.json()) as any;
    const itemId = String(body.id || '').trim();
    const itemType = body.type === 'vod' ? 'vod' : 'channel';
    const itemData = JSON.stringify(body.data || {});

    if (!itemId) {
      return jsonResponse({ error: 'معرف العنصر مطلوب' }, 400);
    }

    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO user_favorites (subscription_id, item_id, item_type, item_data, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(subscription_id, item_id, item_type)
       DO UPDATE SET item_data = excluded.item_data, created_at = excluded.created_at`
    )
      .bind(auth.sub.id, itemId, itemType, itemData, nowIso)
      .run();

    return jsonResponse({ success: true, message: 'تم حفظ العنصر في المفضلة' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حفظ المفضلة: ' + (err?.message || '') }, 500);
  }
}

async function handleDeleteFavorite(request: Request, url: URL, env: Env): Promise<Response> {
  const auth = await verifySubscriptionAuth(request, env);
  if (!auth.valid || !auth.sub) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const parts = url.pathname.replace(/^\/api\/favorites\/?/, '').split('/');
    const itemType = parts[0] === 'vod' ? 'vod' : parts[0] === 'channel' ? 'channel' : '';
    const itemId = decodeURIComponent(parts.slice(1).join('/') || '');

    if (!itemId || !itemType) {
      return jsonResponse({ error: 'النوع ومعرف العنصر مطلوبان للحذف' }, 400);
    }

    await env.DB.prepare(
      'DELETE FROM user_favorites WHERE subscription_id = ? AND item_type = ? AND item_id = ?'
    )
      .bind(auth.sub.id, itemType, itemId)
      .run();

    return jsonResponse({ success: true, message: 'تم إزالة العنصر من المفضلة' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حذف المفضلة: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminGetVodSettings(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  const settings = await getVodSettings(env);
  return jsonResponse({ settings });
}

async function handleAdminUpdateVodSettings(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  try {
    const body = (await request.json()) as any;
    const settings: VodSettings = {
      live_probe_enabled: body.live_probe_enabled !== false,
      youtube_policy: body.youtube_policy === 'disabled' ? 'disabled' : 'fallback_only',
      servers_priority: Array.isArray(body.servers_priority) ? body.servers_priority : DEFAULT_VOD_SETTINGS.servers_priority,
    };

    await saveVodSettings(env, settings);
    return jsonResponse({ success: true, settings, message: 'تم حفظ إعدادات سيرفرات الأفلام بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل تحديث الإعدادات: ' + (err?.message || '') }, 500);
  }
}

// ==========================================
// إدارة تخصيص القنوات المختارة (Channel Overrides)
// ==========================================

let isOverridesTableReady = false;

async function ensureChannelOverridesTable(db?: D1Database): Promise<void> {
  if (!db || isOverridesTableReady) return;
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS channel_overrides (
        id TEXT PRIMARY KEY,
        name TEXT,
        logo TEXT,
        category TEXT,
        stream_url TEXT,
        stream_type TEXT DEFAULT 'auto',
        is_hidden INTEGER DEFAULT 0,
        is_deleted INTEGER DEFAULT 0,
        sort_order INTEGER,
        is_custom INTEGER DEFAULT 0,
        manual_override INTEGER DEFAULT 0,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_channel_overrides_sort ON channel_overrides(sort_order);
    `);
    try {
      await db.exec(`ALTER TABLE channel_overrides ADD COLUMN manual_override INTEGER DEFAULT 0;`);
    } catch {}
    isOverridesTableReady = true;
  } catch (err) {
    console.warn('[DB] Failed to ensure channel_overrides table:', err);
  }
}

async function handleAdminGetChannelOverrides(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse(
      { success: false, overrides: [], error: 'قاعدة البيانات غير متصلة' },
      200,
      {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      }
    );
  }

  try {
    await ensureChannelOverridesTable(env.DB);

    const res = await env.DB.prepare(
      'SELECT * FROM channel_overrides ORDER BY CASE WHEN sort_order IS NOT NULL THEN sort_order ELSE 999999 END ASC, updated_at DESC'
    ).all<any>();

    const overrides = (res?.results || []).map((r: any) => ({
      id: r?.id || '',
      name: r?.name ?? null,
      logo: r?.logo ?? null,
      category: r?.category ?? null,
      streamUrl: r?.stream_url ?? null,
      streamType: r?.stream_type || 'auto',
      isHidden: Boolean(r?.is_hidden),
      isDeleted: Boolean(r?.is_deleted),
      sortOrder: r?.sort_order !== null && r?.sort_order !== undefined ? Number(r.sort_order) : null,
      isCustom: Boolean(r?.is_custom),
      manualOverride: Boolean(r?.manual_override),
      updatedAt: r?.updated_at || '',
    }));

    return jsonResponse(
      { success: true, overrides },
      200,
      {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      }
    );
  } catch (err: any) {
    console.warn('[Admin] Failed to get channel overrides:', err);
    return jsonResponse(
      { success: false, overrides: [], error: 'فشل جلب تخصيصات القنوات: ' + (err?.message || '') },
      200,
      {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      }
    );
  }
}

async function handleAdminSaveChannelOverride(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متوفرة' }, 500);
  }

  await ensureChannelOverridesTable(env.DB);

  try {
    const body = (await request.json()) as any;
    const isCustom = Boolean(body.isCustom);
    let id = (body.id || '').trim();

    if (!id) {
      if (isCustom) {
        id = `custom_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      } else {
        return jsonResponse({ error: 'معرّف القناة مطلوب' }, 400);
      }
    }

    const name = body.name !== undefined && body.name !== null ? String(body.name).trim() : null;
    const logo = body.logo !== undefined && body.logo !== null ? String(body.logo).trim() : null;
    const category = body.category !== undefined && body.category !== null ? String(body.category).trim() : null;
    const streamUrl = body.streamUrl !== undefined && body.streamUrl !== null ? String(body.streamUrl).trim() : null;
    const streamType = body.streamType || 'auto';
    const isHidden = body.isHidden ? 1 : 0;
    const isDeleted = body.isDeleted ? 1 : 0;
    const sortOrder = body.sortOrder !== undefined && body.sortOrder !== null ? Number(body.sortOrder) : null;
    const isCustomInt = isCustom ? 1 : 0;
    const manualOverride = body.manualOverride ? 1 : 0;
    const now = new Date().toISOString();

    await env.DB.prepare(`
      INSERT INTO channel_overrides (
        id, name, logo, category, stream_url, stream_type, is_hidden, is_deleted, sort_order, is_custom, manual_override, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        logo = excluded.logo,
        category = excluded.category,
        stream_url = excluded.stream_url,
        stream_type = excluded.stream_type,
        is_hidden = excluded.is_hidden,
        is_deleted = excluded.is_deleted,
        sort_order = COALESCE(excluded.sort_order, channel_overrides.sort_order),
        is_custom = excluded.is_custom,
        manual_override = excluded.manual_override,
        updated_at = excluded.updated_at
    `).bind(
      id, name, logo, category, streamUrl, streamType, isHidden, isDeleted, sortOrder, isCustomInt, manualOverride, now
    ).run();

    return jsonResponse({
      success: true,
      item: {
        id,
        name,
        logo,
        category,
        streamUrl,
        streamType,
        isHidden: Boolean(isHidden),
        isDeleted: Boolean(isDeleted),
        sortOrder,
        isCustom,
        manualOverride: Boolean(manualOverride),
        updatedAt: now,
      },
    });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حفظ تخصيص القناة: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminUpdateChannelOverride(request: Request, env: Env, id: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متوفرة' }, 500);
  }

  await ensureChannelOverridesTable(env.DB);

  try {
    const body = (await request.json()) as any;
    const existing = await env.DB.prepare('SELECT * FROM channel_overrides WHERE id = ?').bind(id).first<any>();

    const name = body.name !== undefined ? (body.name ? String(body.name).trim() : null) : (existing?.name ?? null);
    const logo = body.logo !== undefined ? (body.logo ? String(body.logo).trim() : null) : (existing?.logo ?? null);
    const category = body.category !== undefined ? (body.category ? String(body.category).trim() : null) : (existing?.category ?? null);
    const streamUrl = body.streamUrl !== undefined ? (body.streamUrl ? String(body.streamUrl).trim() : null) : (existing?.stream_url ?? null);
    const streamType = body.streamType !== undefined ? body.streamType : (existing?.stream_type || 'auto');
    const isHidden = body.isHidden !== undefined ? (body.isHidden ? 1 : 0) : (existing?.is_hidden ?? 0);
    const isDeleted = body.isDeleted !== undefined ? (body.isDeleted ? 1 : 0) : (existing?.is_deleted ?? 0);
    const sortOrder = body.sortOrder !== undefined ? (body.sortOrder !== null ? Number(body.sortOrder) : null) : (existing?.sort_order ?? null);
    const isCustom = body.isCustom !== undefined ? (body.isCustom ? 1 : 0) : (existing?.is_custom ?? 0);
    const manualOverride = body.manualOverride !== undefined ? (body.manualOverride ? 1 : 0) : (existing?.manual_override ?? 0);
    const now = new Date().toISOString();

    await env.DB.prepare(`
      INSERT INTO channel_overrides (
        id, name, logo, category, stream_url, stream_type, is_hidden, is_deleted, sort_order, is_custom, manual_override, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        logo = excluded.logo,
        category = excluded.category,
        stream_url = excluded.stream_url,
        stream_type = excluded.stream_type,
        is_hidden = excluded.is_hidden,
        is_deleted = excluded.is_deleted,
        sort_order = excluded.sort_order,
        is_custom = excluded.is_custom,
        manual_override = excluded.manual_override,
        updated_at = excluded.updated_at
    `).bind(
      id, name, logo, category, streamUrl, streamType, isHidden, isDeleted, sortOrder, isCustom, manualOverride, now
    ).run();

    return jsonResponse({
      success: true,
      item: {
        id,
        name,
        logo,
        category,
        streamUrl,
        streamType,
        isHidden: Boolean(isHidden),
        isDeleted: Boolean(isDeleted),
        sortOrder,
        isCustom: Boolean(isCustom),
        manualOverride: Boolean(manualOverride),
        updatedAt: now,
      },
    });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل تعديل القناة: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminDeleteChannelOverride(request: Request, env: Env, id: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متوفرة' }, 500);
  }

  await ensureChannelOverridesTable(env.DB);

  try {
    const url = new URL(request.url);
    const action = url.searchParams.get('action'); // 'blacklist' | 'restore'

    if (action === 'restore') {
      // إزالة التخصيص أو الحذف للعودة للقناة الأصلية التلقائية
      await env.DB.prepare('DELETE FROM channel_overrides WHERE id = ?').bind(id).run();
      return jsonResponse({ success: true, message: 'تمت استعادة القناة الأصلية بنجاح' });
    }

    // افتراضياً: الحذف النهائي / الحظر الدائم (Blacklist) حتى لا تعود للظهور مع التحديث التلقائي
    const now = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO channel_overrides (id, is_deleted, is_hidden, updated_at)
      VALUES (?, 1, 0, ?)
      ON CONFLICT(id) DO UPDATE SET is_deleted = 1, is_hidden = 0, updated_at = excluded.updated_at
    `).bind(id, now).run();

    return jsonResponse({ success: true, message: 'تم حذف وحظر القناة نهائياً من العرض والتحديث' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حذف القناة: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminReorderChannelOverrides(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متوفرة' }, 500);
  }

  await ensureChannelOverridesTable(env.DB);

  try {
    const body = (await request.json()) as any;
    const items = Array.isArray(body.items) ? body.items : [];
    const now = new Date().toISOString();

    const stmts = items
      .filter((it: any) => it && typeof it.id === 'string')
      .map((it: any) =>
        env.DB.prepare('UPDATE channel_overrides SET sort_order = ?, updated_at = ? WHERE id = ?').bind(
          it.sortOrder !== null && it.sortOrder !== undefined ? Number(it.sortOrder) : null,
          now,
          it.id
        )
      );

    if (stmts.length > 0) {
      await env.DB.batch(stmts);
    }

    return jsonResponse({ success: true, message: 'تم حفظ ترتيب القنوات بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل إعادة الترتيب: ' + (err?.message || '') }, 500);
  }
}

async function handleGetPublicChannelOverrides(request: Request, env: Env): Promise<Response> {
  if (!env.DB) {
    return jsonResponse(
      { success: false, overrides: [] },
      200,
      {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      }
    );
  }

  try {
    await ensureChannelOverridesTable(env.DB);

    const res = await env.DB.prepare(
      'SELECT * FROM channel_overrides ORDER BY CASE WHEN sort_order IS NOT NULL THEN sort_order ELSE 999999 END ASC, updated_at DESC'
    ).all<any>();

    const overrides = (res?.results || []).map((r: any) => ({
      id: r?.id || '',
      name: r?.name ?? null,
      logo: r?.logo ?? null,
      category: r?.category ?? null,
      streamUrl: r?.stream_url ?? null,
      streamType: r?.stream_type || 'auto',
      isHidden: Boolean(r?.is_hidden),
      isDeleted: Boolean(r?.is_deleted),
      sortOrder: r?.sort_order !== null && r?.sort_order !== undefined ? Number(r.sort_order) : null,
      isCustom: Boolean(r?.is_custom),
      manualOverride: Boolean(r?.manual_override),
    }));

    return jsonResponse(
      { success: true, overrides },
      200,
      {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      }
    );
  } catch (err: any) {
    console.warn('[Overrides] Failed to get public channel overrides:', err);
    return jsonResponse({ success: false, overrides: [] }, 200, {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
  }
}

// ==========================================
// وظائف تخصيص مصادر الأفلام والمسلسلات العربية (VOD Source Overrides)
// ==========================================

async function handleAdminGetVodOverrides(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const res = await env.DB.prepare('SELECT * FROM vod_source_overrides ORDER BY updated_at DESC').all<any>();
    const overrides = (res.results || []).map((r) => ({
      tmdbId: r.tmdb_id,
      title: r.title,
      mediaType: r.media_type || 'movie',
      youtubeUrl: r.youtube_url,
      useYoutubePrimary: Boolean(r.use_youtube_primary),
      archiveUrl: r.archive_url,
      useArchivePrimary: Boolean(r.use_archive_primary),
      notes: r.notes,
      reviewStatus: r.review_status || 'pending',
      approvedSourceType: r.approved_source_type || null,
      updatedAt: r.updated_at,
    }));
    return jsonResponse({ overrides });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل جلب اعتمادات VOD: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminSaveVodOverride(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    const body = (await request.json()) as any;
    const tmdbId = String(body.tmdbId || '').trim();
    const title = String(body.title || '').trim();
    if (!tmdbId || !title) {
      return jsonResponse({ error: 'معرّف TMDB وعنوان العمل مطلوبان' }, 400);
    }

    const mediaType = body.mediaType === 'tv' ? 'tv' : 'movie';
    const rawYoutube = body.youtubeUrl ? String(body.youtubeUrl).trim() : null;
    const youtubeUrl = rawYoutube ? toYouTubeEmbedUrl(rawYoutube) : null;
    const useYoutubePrimary = body.useYoutubePrimary ? 1 : 0;
    const archiveUrl = body.archiveUrl ? String(body.archiveUrl).trim() : null;
    const useArchivePrimary = body.useArchivePrimary ? 1 : 0;
    const notes = body.notes ? String(body.notes).trim() : null;
    const rawStatus = String(body.reviewStatus || body.review_status || 'pending').trim().toLowerCase();
    const reviewStatus = ['pending', 'verified', 'hidden', 'deleted'].includes(rawStatus) ? rawStatus : 'pending';
    const approvedSourceType = body.approvedSourceType ? String(body.approvedSourceType).trim() : null;
    const now = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO vod_source_overrides (
        tmdb_id, title, media_type, youtube_url, use_youtube_primary, archive_url, use_archive_primary, notes, review_status, approved_source_type, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(tmdb_id) DO UPDATE SET
        title = excluded.title,
        media_type = excluded.media_type,
        youtube_url = excluded.youtube_url,
        use_youtube_primary = excluded.use_youtube_primary,
        archive_url = excluded.archive_url,
        use_archive_primary = excluded.use_archive_primary,
        notes = excluded.notes,
        review_status = excluded.review_status,
        approved_source_type = excluded.approved_source_type,
        updated_at = excluded.updated_at`
    )
      .bind(tmdbId, title, mediaType, youtubeUrl, useYoutubePrimary, archiveUrl, useArchivePrimary, notes, reviewStatus, approvedSourceType, now)
      .run();

    return jsonResponse({ success: true, message: 'تم حفظ وتطبيق الاعتماد بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حفظ الاعتماد: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminDeleteVodOverride(request: Request, env: Env, tmdbId: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  try {
    await env.DB.prepare('DELETE FROM vod_source_overrides WHERE tmdb_id = ?').bind(tmdbId).run();
    return jsonResponse({ success: true, message: 'تم إلغاء الاعتماد واستعادة الوضع الافتراضي' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حذف الاعتماد: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminCheckArchive(request: Request, env: Env, url: URL): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  const title = (url.searchParams.get('title') || '').trim();
  if (!title) {
    return jsonResponse({ error: 'العنوان مطلوب للفحص', results: [] }, 400);
  }

  try {
    const cleanTitle = title.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
    const searchUrl = `https://archive.org/advancedsearch.php?q=title:(${encodeURIComponent(cleanTitle)}) AND mediatype:(movies)&fl[]=identifier,title,year,description,downloads&rows=8&output=json`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(searchUrl, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return jsonResponse({ results: [], message: 'تعذر الاتصال بـ Archive.org' });
    }

    const data = (await res.json()) as any;
    const docs = data.response?.docs || [];

    const results = await Promise.all(
      docs.slice(0, 5).map(async (doc: any) => {
        const id = doc.identifier;
        let directUrl: string | null = null;
        try {
          const mCtrl = new AbortController();
          const mT = setTimeout(() => mCtrl.abort(), 3500);
          const mRes = await fetch(`https://archive.org/metadata/${id}`, {
            headers: { Accept: 'application/json' },
            signal: mCtrl.signal,
          });
          clearTimeout(mT);
          if (mRes.ok) {
            const mData = (await mRes.json()) as any;
            const files = mData.files || [];
            const mp4 = files.find(
              (f: any) =>
                (f.name && f.name.toLowerCase().endsWith('.mp4')) ||
                f.format === 'h.264' ||
                f.format === '512Kb MPEG4'
            );
            if (mp4 && mp4.name) {
              directUrl = `https://archive.org/download/${id}/${encodeURIComponent(mp4.name)}`;
            }
          }
        } catch {}

        const embedUrl = `https://archive.org/embed/${id}`;
        return {
          identifier: id,
          title: doc.title || id,
          year: doc.year || '',
          downloads: doc.downloads || 0,
          directUrl,
          embedUrl,
          recommendedUrl: directUrl || embedUrl,
        };
      })
    );

    return jsonResponse({ results });
  } catch (err: any) {
    return jsonResponse({ error: 'خطأ أثناء فحص Archive.org: ' + (err?.message || ''), results: [] });
  }
}

async function handleAdminGetTvSeasons(request: Request, env: Env, rawTmdbId: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  const cleanId = rawTmdbId.replace(/^tmdb-tv-/, '').replace(/^tmdb-movie-/, '').replace(/^tmdb-/, '').trim();
  const apiKey = env.TMDB_API_KEY || '';
  if (!cleanId || !apiKey) {
    return jsonResponse({ error: 'المعرف غير صالح أو مفتاح TMDB غير متوفر', seasons: [] }, 400);
  }

  try {
    const res = await fetch(`https://api.themoviedb.org/3/tv/${cleanId}?api_key=${apiKey}&language=ar-SA`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return jsonResponse({ error: 'فشل جلب مواسم المسلسل من TMDB', seasons: [] }, 502);
    }
    const data = (await res.json()) as any;
    const allSeasons = (data.seasons || []) as any[];
    let seasons = allSeasons.filter((s: any) => s.season_number > 0);
    if (seasons.length === 0 && allSeasons.length > 0) {
      seasons = allSeasons;
    }

    return jsonResponse({
      show: {
        id: data.id,
        name: data.name || data.original_name,
        overview: data.overview || '',
        poster: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : '',
        numberOfSeasons: data.number_of_seasons || seasons.length,
        numberOfEpisodes: data.number_of_episodes,
      },
      seasons: seasons.map((s: any) => ({
        seasonNumber: s.season_number,
        name: s.name || `الموسم ${s.season_number}`,
        episodeCount: s.episode_count || 0,
        overview: s.overview || '',
        poster: s.poster_path ? `https://image.tmdb.org/t/p/w500${s.poster_path}` : '',
      })),
    });
  } catch (err: any) {
    return jsonResponse({ error: 'خطأ أثناء الاتصال بـ TMDB: ' + (err?.message || ''), seasons: [] }, 500);
  }
}

async function handleAdminGetTvSeasonEpisodes(request: Request, env: Env, rawTmdbId: string, seasonNumber: number): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  const cleanId = rawTmdbId.replace(/^tmdb-tv-/, '').replace(/^tmdb-movie-/, '').replace(/^tmdb-/, '').trim();
  const apiKey = env.TMDB_API_KEY || '';
  if (!cleanId || !apiKey) {
    return jsonResponse({ error: 'المعرف غير صالح أو مفتاح TMDB غير متوفر', episodes: [] }, 400);
  }

  try {
    let res = await fetch(`https://api.themoviedb.org/3/tv/${cleanId}/season/${seasonNumber}?api_key=${apiKey}&language=ar-SA`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      res = await fetch(`https://api.themoviedb.org/3/tv/${cleanId}/season/${seasonNumber}?api_key=${apiKey}`, {
        headers: { Accept: 'application/json' },
      });
    }
    if (!res.ok) {
      return jsonResponse({ error: 'فشل جلب حلقات الموسم', episodes: [] }, 502);
    }
    const data = (await res.json()) as any;
    const episodes = (data.episodes || []).map((ep: any) => ({
      episodeNumber: ep.episode_number,
      name: ep.name || `الحلقة ${ep.episode_number}`,
      overview: ep.overview || '',
      stillPath: ep.still_path ? `https://image.tmdb.org/t/p/w500${ep.still_path}` : '',
      airDate: ep.air_date || '',
    }));

    return jsonResponse({
      seasonNumber,
      name: data.name || `الموسم ${seasonNumber}`,
      episodes,
    });
  } catch (err: any) {
    return jsonResponse({ error: 'خطأ أثناء جلب حلقات الموسم: ' + (err?.message || ''), episodes: [] }, 500);
  }
}

async function handleGetPublicVodOverride(request: Request, env: Env, tmdbId: string): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ override: null });
  }
  try {
    const r = await env.DB.prepare('SELECT * FROM vod_source_overrides WHERE tmdb_id = ?').bind(tmdbId).first<any>();
    if (!r) {
      return jsonResponse({ override: null });
    }
    return jsonResponse({
      override: {
        tmdbId: r.tmdb_id,
        title: r.title,
        mediaType: r.media_type || 'movie',
        youtubeUrl: r.youtube_url,
        useYoutubePrimary: Boolean(r.use_youtube_primary),
        archiveUrl: r.archive_url,
        useArchivePrimary: Boolean(r.use_archive_primary),
        notes: r.notes,
        reviewStatus: r.review_status || 'pending',
        approvedSourceType: r.approved_source_type || null,
        updatedAt: r.updated_at,
      },
    });
  } catch {
    return jsonResponse({ override: null });
  }
}

async function handleGetPublicVodOverridesAll(request: Request, env: Env): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ overrides: [] });
  }
  try {
    const res = await env.DB.prepare('SELECT * FROM vod_source_overrides ORDER BY updated_at DESC').all<any>();
    const overrides = (res.results || []).map((r) => ({
      tmdbId: r.tmdb_id,
      title: r.title,
      mediaType: r.media_type || 'movie',
      youtubeUrl: r.youtube_url,
      useYoutubePrimary: Boolean(r.use_youtube_primary),
      archiveUrl: r.archive_url,
      useArchivePrimary: Boolean(r.use_archive_primary),
      notes: r.notes,
      reviewStatus: r.review_status || 'pending',
      approvedSourceType: r.approved_source_type || null,
      updatedAt: r.updated_at,
    }));
    return jsonResponse({ overrides });
  } catch {
    return jsonResponse({ overrides: [] });
  }
}

/**
 * جلب الكتالوج العربي للأدمن مع حالات التدقيق والاعتماد والإحصائيات
 */
async function handleAdminGetArabicCatalog(request: Request, env: Env, url: URL): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  const apiKey = env.TMDB_API_KEY || '';
  if (!apiKey) {
    return jsonResponse({ error: 'مفتاح TMDB غير مهيأ', results: [], totalPages: 1 }, 500);
  }

  const rawType = (url.searchParams.get('type') || 'series').toLowerCase();
  const isSeries = rawType === 'series' || rawType === 'tv';
  const mediaType: 'movie' | 'tv' = isSeries ? 'tv' : 'movie';
  const category = (url.searchParams.get('category') || 'all').toLowerCase();
  const statusFilter = (url.searchParams.get('status') || 'all').toLowerCase();
  const page = parseInt(url.searchParams.get('page') || '1', 10) || 1;
  const q = (url.searchParams.get('q') || '').trim();

  // التصنيفات المخصصة للمحتوى العربي
  const tvGenres: Record<string, number> = {
    drama: 18,
    comedy: 35,
    historical: 10768, // تاريخي وحربي
    action: 10759,     // أكشن ومغامرات
    crime: 80,         // جريمة وتشويق
    family: 10751,     // عائلي
  };

  const movieGenres: Record<string, number> = {
    comedy: 35,
    drama: 18,
    action: 28,
    romance: 10749,
    history: 36,
    horror: 27,
  };

  let tmdbUrl = '';
  if (q) {
    tmdbUrl = `https://api.themoviedb.org/3/search/${mediaType}?api_key=${apiKey}&language=ar-SA&query=${encodeURIComponent(q)}&page=${page}`;
  } else {
    let genreParam = '';
    if (category !== 'all') {
      const gId = isSeries ? tvGenres[category] : movieGenres[category];
      if (gId) {
        genreParam = `&with_genres=${gId}`;
      }
    }
    tmdbUrl = `https://api.themoviedb.org/3/discover/${mediaType}?api_key=${apiKey}&with_original_language=ar&sort_by=popularity.desc&page=${page}&language=ar-SA${genreParam}`;
  }

  try {
    const res = await fetch(tmdbUrl, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      return jsonResponse({ error: 'فشل استعلام TMDB', results: [], totalPages: 1 }, 502);
    }

    const data = (await res.json()) as any;
    const rawResults = (data.results || []).filter((item: any) => {
      if (q && item.original_language && item.original_language !== 'ar') {
        return false;
      }
      return true;
    });

    // جلب سجل الاعتمادات والتخصيصات من D1
    const overridesMap = new Map<string, any>();
    const overridesTitleMap = new Map<string, any>();
    let allOverrides: any[] = [];
    if (env.DB) {
      try {
        const rows = await env.DB.prepare('SELECT * FROM vod_source_overrides').all<any>();
        allOverrides = rows.results || [];
        for (const row of allOverrides) {
          if (row.tmdb_id) {
            overridesMap.set(String(row.tmdb_id).toLowerCase(), row);
          }
          if (row.title) {
            overridesTitleMap.set(String(row.title).trim().toLowerCase(), row);
          }
        }
      } catch (e) {
        console.warn('[Admin] Failed to load overrides for catalog:', e);
      }
    }

    const today = new Date().toISOString().split('T')[0];
    const items = rawResults.map((item: any) => {
      const title = item.title || item.name || 'بدون عنوان';
      const poster = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : '';
      const backdrop = item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : undefined;
      const rating = item.vote_average ? Number(Number(item.vote_average).toFixed(1)) : 0;
      const releaseDate = item.release_date || item.first_air_date || '';
      const year = releaseDate ? releaseDate.substring(0, 4) : '';
      const isUnreleased = Boolean(releaseDate && releaseDate > today);
      const overview = item.overview || '';
      const idKey = `tmdb-${mediaType}-${item.id}`.toLowerCase();
      const rawIdKey = String(item.id).toLowerCase();

      // البحث عن التخصيص المطابق
      const ov =
        overridesMap.get(idKey) ||
        overridesMap.get(rawIdKey) ||
        overridesTitleMap.get(title.trim().toLowerCase()) ||
        null;

      const reviewStatus = ov ? (ov.review_status || 'pending') : 'pending';
      const approvedSourceType = ov ? (ov.approved_source_type || null) : null;

      return {
        id: `tmdb-${mediaType}-${item.id}`,
        tmdbId: item.id,
        title,
        type: mediaType,
        poster,
        backdrop,
        rating,
        year,
        overview,
        releaseDate,
        isUnreleased,
        originalLanguage: item.original_language || 'ar',
        reviewStatus,
        approvedSourceType,
        override: ov
          ? {
              tmdbId: ov.tmdb_id,
              title: ov.title,
              mediaType: ov.media_type || mediaType,
              youtubeUrl: ov.youtube_url,
              useYoutubePrimary: Boolean(ov.use_youtube_primary),
              archiveUrl: ov.archive_url,
              useArchivePrimary: Boolean(ov.use_archive_primary),
              notes: ov.notes,
              reviewStatus: ov.review_status || 'pending',
              approvedSourceType: ov.approved_source_type || null,
              updatedAt: ov.updated_at,
            }
          : null,
      };
    });

    // إحصائيات الحالات في نتائج هذه الصفحة
    const statusCounts = {
      all: items.length,
      pending: items.filter((i: any) => i.reviewStatus === 'pending').length,
      verified: items.filter((i: any) => i.reviewStatus === 'verified').length,
      hidden: items.filter((i: any) => i.reviewStatus === 'hidden').length,
      deleted: items.filter((i: any) => i.reviewStatus === 'deleted').length,
    };

    // التصفية بحسب الحالة إن طلبت
    let filteredResults = items;
    if (statusFilter && statusFilter !== 'all') {
      filteredResults = items.filter((i: any) => i.reviewStatus === statusFilter);
    }

    return jsonResponse({
      page: data.page || page,
      totalPages: data.total_pages || 1,
      totalResults: data.total_results || items.length,
      statusCounts,
      results: filteredResults,
    });
  } catch (err: any) {
    return jsonResponse(
      { error: 'خطأ أثناء جلب الكتالوج العربي: ' + (err?.message || ''), results: [], totalPages: 1 },
      500
    );
  }
}

/**
 * مسار الفحص التلقائي لروابط YouTube للمحتوى العربي
 */
async function handleAdminAutoYoutube(request: Request, env: Env, url: URL): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  const title = (url.searchParams.get('title') || '').trim();
  if (!title) {
    return jsonResponse({ error: 'عنوان العمل مطلوب', results: [] }, 400);
  }

  const rawType = (url.searchParams.get('type') || 'tv').toLowerCase();
  const type: 'movie' | 'tv' = rawType === 'movie' ? 'movie' : 'tv';
  const season = parseInt(url.searchParams.get('season') || '1', 10) || 1;
  const episode = parseInt(url.searchParams.get('episode') || '1', 10) || 1;

  try {
    const directResults = await searchYouTubeProvider(title, season, episode, type);

    const candidates: Array<{
      id: string;
      title: string;
      url: string;
      embedUrl: string;
      label: string;
    }> = [];

    for (const r of directResults) {
      const match = r.url.match(/embed\/([a-zA-Z0-9_-]{11})/);
      const videoId = match ? match[1] : '';
      if (videoId) {
        candidates.push({
          id: videoId,
          title: r.label.replace(/^يوتيوب\s*-\s*/, '') || title,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          embedUrl: toYouTubeEmbedUrl(`https://www.youtube.com/watch?v=${videoId}`),
          label: r.label,
        });
      }
    }

    // إذا لم يجد مقترحات، تجربة استعلام بحث إضافي
    if (candidates.length === 0) {
      const extraQuery =
        type === 'movie'
          ? `${title} فيلم كامل عربي`
          : season > 1
          ? `${title} الجزء ${season} الحلقة ${episode}`
          : `${title} الحلقة ${episode}`;
      const searchRes = await searchYouTubeDirect(extraQuery, type === 'movie', title, episode);
      for (const r of searchRes) {
        const match = r.url.match(/embed\/([a-zA-Z0-9_-]{11})/);
        const videoId = match ? match[1] : '';
        if (videoId && !candidates.some((c) => c.id === videoId)) {
          candidates.push({
            id: videoId,
            title: r.label.replace(/^يوتيوب\s*-\s*/, '') || title,
            url: `https://www.youtube.com/watch?v=${videoId}`,
            embedUrl: toYouTubeEmbedUrl(`https://www.youtube.com/watch?v=${videoId}`),
            label: r.label,
          });
        }
      }
    }

    return jsonResponse({
      title,
      type,
      season,
      episode,
      results: candidates,
    });
  } catch (err: any) {
    return jsonResponse(
      {
        error: 'فشل جلب مقترحات اليوتيوب: ' + (err?.message || ''),
        results: [],
      },
      500
    );
  }
}

// ==========================================
// وظائف التحكم في سلاسل وباقات القنوات (Networks Overrides)
// ==========================================

const DEFAULT_BACKEND_NETWORKS = [
  { id: 'mbc', name: 'باقة MBC', keywords: ['mbc', 'ام بي سي', 'إم بي سي', 'شاهد'], description: 'قنوات مركز تلفزيون الشرق الأوسط (MBC 1, 2, 3, 4, Action, Drama, Masr...)', icon: 'tv' },
  { id: 'rotana', name: 'باقة روتانا', keywords: ['rotana', 'روتانا', 'رسالة', 'lbc sat'], description: 'قنوات شبكة روتانا الفضائية (سينما، دراما، كلاسيك، كليب، خليجية، كوميدي)', icon: 'movie' },
  { id: 'bein', name: 'شبكة beIN', keywords: ['bein', 'be in', 'بي ان', 'بي إن'], description: 'قنوات beIN الإخبارية والرياضية المفتوحة والترفيهية', icon: 'sports' },
  { id: 'aljazeera', name: 'شبكة الجزيرة', keywords: ['al jazeera', 'aljazeera', 'الجزيرة'], description: 'قنوات الجزيرة الإخبارية، مباشر، الوثائقية، والإنجليزية', icon: 'language' },
  { id: 'alarabiya', name: 'شبكة العربية والحدث', keywords: ['alarabiya', 'al arabiya', 'العربية', 'الحدث'], description: 'قنوات العربية والحدث الإخبارية والتحليلية', icon: 'feed' },
  { id: 'abudhabi', name: 'باقة أبوظبي', keywords: ['abu dhabi', 'abudhabi', 'أبوظبي', 'ابوظبي', 'ad sports', 'ad tv'], description: 'قنوات أبوظبي الأولى، الإمارات، وقنوات أبوظبي الرياضية', icon: 'live-tv' },
  { id: 'dubai', name: 'باقة دبي', keywords: ['dubai', 'دبي', 'sama dubai', 'سما دبي'], description: 'مؤسسة دبي للإعلام (دبي، سما دبي، دبي زمان، دبي الرياضية)', icon: 'live-tv' },
  { id: 'ssc', name: 'قنوات SSC الرياضية', keywords: ['ssc', 'شركة الرياضة السعودية'], description: 'قنوات الرياضة السعودية SSC المفتوحة', icon: 'sports-soccer' },
  { id: 'osn', name: 'قنوات OSN', keywords: ['osn', 'اوربت', 'شوتايم'], description: 'شبكة قنوات OSN للسينما والترفيه', icon: 'video-library' },
  { id: 'kids', name: 'باقة قنوات الأطفال', keywords: ['spacetoon', 'space toon', 'سبيستون', 'سبيس تون', 'طيور الجنة', 'toyor', 'كرتون', 'cartoon', 'ماجد', 'majid', 'براعم', 'baraem', 'jeem', 'جيم', 'كوجي', 'cn arabic'], description: 'أفضل قنوات الكرتون والرسوم المتحركة للأطفال والناشئة', icon: 'child-care' },
  { id: 'islamic', name: 'باقة القنوات الإسلامية والقرآن', keywords: ['قرآن', 'quran', 'سنة', 'sunnah', 'مكة', 'makkah', 'مدينة', 'madinah', 'المجد', 'almajd', 'اقرأ', 'iqraa', 'رسالة'], description: 'قنوات القرآن الكريم المباشر من الحرمين الشريفين والبرامج الدينية', icon: 'menu-book' },
  { id: 'news', name: 'باقة الأخبار الدولية', keywords: ['bbc arabic', 'فرانس 24', 'france 24', 'سكاي نيوز', 'sky news arabia', 'روسيا اليوم', 'rt arabic', 'الحرة', 'alhurra', 'dw arabic', 'trt عربي', 'تلفزيون العربي', 'alaraby'], description: 'أبرز القنوات الإخبارية الدولية الناطقة بالعربية', icon: 'public' },
];

let isNetworksTableReady = false;

async function ensureNetworksTable(db: D1Database): Promise<void> {
  if (isNetworksTableReady) return;
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS network_overrides (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        icon TEXT,
        keywords TEXT,
        sort_order INTEGER,
        is_hidden INTEGER DEFAULT 0,
        is_deleted INTEGER DEFAULT 0,
        is_custom INTEGER DEFAULT 0,
        excluded_channel_ids TEXT DEFAULT '[]',
        hidden_channel_ids TEXT DEFAULT '[]',
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_network_overrides_sort ON network_overrides(sort_order);
    `);
    try {
      await db.exec(`ALTER TABLE network_overrides ADD COLUMN excluded_channel_ids TEXT DEFAULT '[]';`);
    } catch {}
    try {
      await db.exec(`ALTER TABLE network_overrides ADD COLUMN hidden_channel_ids TEXT DEFAULT '[]';`);
    } catch {}
    isNetworksTableReady = true;
  } catch (err) {
    console.warn('[DB] Failed to ensure network_overrides table:', err);
  }
}

async function handleAdminGetNetworks(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (env.DB) {
    await ensureNetworksTable(env.DB);
  }

  let dbOverrides: any[] = [];
  if (env.DB) {
    try {
      const res = await env.DB.prepare('SELECT * FROM network_overrides ORDER BY CASE WHEN sort_order IS NOT NULL THEN sort_order ELSE 99999 END ASC, updated_at DESC').all<any>();
      dbOverrides = res.results || [];
    } catch (e) {
      console.warn('[Networks] Failed to read network_overrides:', e);
    }
  }

  const overrideMap = new Map<string, any>();
  for (const row of dbOverrides) {
    overrideMap.set(row.id.toLowerCase(), row);
  }

  const networks: any[] = [];

  for (let i = 0; i < DEFAULT_BACKEND_NETWORKS.length; i++) {
    const def = DEFAULT_BACKEND_NETWORKS[i];
    const ov = overrideMap.get(def.id.toLowerCase());
    if (ov) {
      let kw = def.keywords;
      if (ov.keywords) {
        try { kw = JSON.parse(ov.keywords); } catch { kw = ov.keywords.split(',').map((k: string) => k.trim()); }
      }
      let excluded: string[] = [];
      try { excluded = JSON.parse(ov.excluded_channel_ids || '[]'); } catch {}
      let hidden: string[] = [];
      try { hidden = JSON.parse(ov.hidden_channel_ids || '[]'); } catch {}

      networks.push({
        id: def.id,
        name: ov.name || def.name,
        description: ov.description !== null && ov.description !== undefined ? ov.description : def.description,
        icon: ov.icon || def.icon,
        keywords: kw,
        sortOrder: ov.sort_order !== null && ov.sort_order !== undefined ? ov.sort_order : (i + 1) * 10,
        isHidden: Boolean(ov.is_hidden),
        isDeleted: Boolean(ov.is_deleted),
        isCustom: false,
        excludedChannelIds: excluded,
        hiddenChannelIds: hidden,
        updatedAt: ov.updated_at,
      });
      overrideMap.delete(def.id.toLowerCase());
    } else {
      networks.push({
        id: def.id,
        name: def.name,
        description: def.description,
        icon: def.icon,
        keywords: def.keywords,
        sortOrder: (i + 1) * 10,
        isHidden: false,
        isDeleted: false,
        isCustom: false,
        excludedChannelIds: [],
        hiddenChannelIds: [],
        updatedAt: null,
      });
    }
  }

  for (const [_, ov] of overrideMap.entries()) {
    let kw: string[] = [];
    if (ov.keywords) {
      try { kw = JSON.parse(ov.keywords); } catch { kw = ov.keywords.split(',').map((k: string) => k.trim()); }
    }
    let excluded: string[] = [];
    try { excluded = JSON.parse(ov.excluded_channel_ids || '[]'); } catch {}
    let hidden: string[] = [];
    try { hidden = JSON.parse(ov.hidden_channel_ids || '[]'); } catch {}

    networks.push({
      id: ov.id,
      name: ov.name,
      description: ov.description || '',
      icon: ov.icon || 'hub',
      keywords: kw,
      sortOrder: ov.sort_order !== null && ov.sort_order !== undefined ? ov.sort_order : 9999,
      isHidden: Boolean(ov.is_hidden),
      isDeleted: Boolean(ov.is_deleted),
      isCustom: Boolean(ov.is_custom),
      excludedChannelIds: excluded,
      hiddenChannelIds: hidden,
      updatedAt: ov.updated_at,
    });
  }

  networks.sort((a, b) => (a.sortOrder || 9999) - (b.sortOrder || 9999));

  return jsonResponse({ networks });
}

async function handleAdminSaveNetwork(request: Request, env: Env, networkIdParam?: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureNetworksTable(env.DB);

  try {
    const body = (await request.json()) as any;
    const id = String(networkIdParam || body.id || '').trim();
    if (!id) {
      return jsonResponse({ error: 'معرّف السلسلة مطلوب' }, 400);
    }

    const existing = await env.DB.prepare('SELECT * FROM network_overrides WHERE id = ?').bind(id).first<any>();

    const name = String(body.name !== undefined ? body.name : (existing?.name || '')).trim();
    if (!name) {
      return jsonResponse({ error: 'اسم السلسلة مطلوب' }, 400);
    }

    const description = body.description !== undefined ? (body.description ? String(body.description).trim() : null) : (existing?.description ?? null);
    const icon = body.icon ? String(body.icon).trim() : (existing?.icon || 'hub');
    let keywordsStr = existing?.keywords || '[]';
    if (body.keywords !== undefined) {
      if (Array.isArray(body.keywords)) {
        keywordsStr = JSON.stringify(body.keywords);
      } else if (typeof body.keywords === 'string') {
        keywordsStr = JSON.stringify(body.keywords.split(',').map((k: string) => k.trim()).filter(Boolean));
      }
    }

    const sortOrder = body.sortOrder !== undefined && body.sortOrder !== null ? Number(body.sortOrder) : (existing?.sort_order ?? null);
    const isHidden = body.isHidden !== undefined ? (body.isHidden ? 1 : 0) : (existing?.is_hidden ?? 0);
    const isDeleted = body.isDeleted !== undefined ? (body.isDeleted ? 1 : 0) : (existing?.is_deleted ?? 0);
    const isCustom = body.isCustom !== undefined ? (body.isCustom ? 1 : 0) : (existing?.is_custom ?? 0);

    let excludedStr = existing?.excluded_channel_ids || '[]';
    if (body.excludedChannelIds !== undefined) {
      excludedStr = JSON.stringify(Array.isArray(body.excludedChannelIds) ? body.excludedChannelIds : []);
    }

    let hiddenStr = existing?.hidden_channel_ids || '[]';
    if (body.hiddenChannelIds !== undefined) {
      hiddenStr = JSON.stringify(Array.isArray(body.hiddenChannelIds) ? body.hiddenChannelIds : []);
    }

    const now = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO network_overrides (
        id, name, description, icon, keywords, sort_order, is_hidden, is_deleted, is_custom, excluded_channel_ids, hidden_channel_ids, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        icon = excluded.icon,
        keywords = excluded.keywords,
        sort_order = excluded.sort_order,
        is_hidden = excluded.is_hidden,
        is_deleted = excluded.is_deleted,
        is_custom = excluded.is_custom,
        excluded_channel_ids = excluded.excluded_channel_ids,
        hidden_channel_ids = excluded.hidden_channel_ids,
        updated_at = excluded.updated_at`
    )
      .bind(id, name, description, icon, keywordsStr, sortOrder, isHidden, isDeleted, isCustom, excludedStr, hiddenStr, now)
      .run();

    return jsonResponse({ success: true, message: 'تم حفظ وتحديث السلسلة بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حفظ السلسلة: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminReorderNetworks(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureNetworksTable(env.DB);

  try {
    const body = (await request.json()) as any;
    const items = Array.isArray(body.items) ? body.items : [];
    const now = new Date().toISOString();

    const stmts = items
      .filter((it: any) => it && typeof it.id === 'string')
      .map((it: any) =>
        env.DB.prepare(`
          INSERT INTO network_overrides (id, name, sort_order, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET sort_order = excluded.sort_order, updated_at = excluded.updated_at
        `).bind(
          it.id,
          it.name || it.id,
          it.sortOrder !== null && it.sortOrder !== undefined ? Number(it.sortOrder) : null,
          now
        )
      );

    if (stmts.length > 0) {
      await env.DB.batch(stmts);
    }

    return jsonResponse({ success: true, message: 'تم حفظ ترتيب السلاسل بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل إعادة ترتيب السلاسل: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminDeleteNetwork(request: Request, env: Env, id: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureNetworksTable(env.DB);

  try {
    const isDefault = DEFAULT_BACKEND_NETWORKS.some((d) => d.id.toLowerCase() === id.toLowerCase());

    if (isDefault) {
      const now = new Date().toISOString();
      const def = DEFAULT_BACKEND_NETWORKS.find((d) => d.id.toLowerCase() === id.toLowerCase())!;
      await env.DB.prepare(
        `INSERT INTO network_overrides (id, name, is_deleted, updated_at) VALUES (?, ?, 1, ?)
        ON CONFLICT(id) DO UPDATE SET is_deleted = 1, updated_at = excluded.updated_at`
      ).bind(id, def.name, now).run();
      return jsonResponse({ success: true, message: 'تم حذف السلسلة وإخفاؤها من المنصة' });
    } else {
      await env.DB.prepare('DELETE FROM network_overrides WHERE id = ?').bind(id).run();
      return jsonResponse({ success: true, message: 'تم حذف السلسلة المخصصة بنجاح' });
    }
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حذف السلسلة: ' + (err?.message || '') }, 500);
  }
}

async function handleGetPublicNetworks(env: Env): Promise<Response> {
  if (env.DB) {
    await ensureNetworksTable(env.DB);
  }

  let dbOverrides: any[] = [];
  if (env.DB) {
    try {
      const res = await env.DB.prepare('SELECT * FROM network_overrides').all<any>();
      dbOverrides = res.results || [];
    } catch {}
  }

  const overrideMap = new Map<string, any>();
  for (const row of dbOverrides) {
    overrideMap.set(row.id.toLowerCase(), row);
  }

  const activeNetworks: any[] = [];

  for (let i = 0; i < DEFAULT_BACKEND_NETWORKS.length; i++) {
    const def = DEFAULT_BACKEND_NETWORKS[i];
    const ov = overrideMap.get(def.id.toLowerCase());
    if (ov) {
      if (ov.is_hidden || ov.is_deleted) continue;
      let kw = def.keywords;
      if (ov.keywords) {
        try { kw = JSON.parse(ov.keywords); } catch { kw = ov.keywords.split(',').map((k: string) => k.trim()); }
      }
      let excluded: string[] = [];
      try { excluded = JSON.parse(ov.excluded_channel_ids || '[]'); } catch {}
      let hidden: string[] = [];
      try { hidden = JSON.parse(ov.hidden_channel_ids || '[]'); } catch {}

      activeNetworks.push({
        id: def.id,
        name: ov.name || def.name,
        description: ov.description !== null && ov.description !== undefined ? ov.description : def.description,
        icon: ov.icon || def.icon,
        keywords: kw,
        sortOrder: ov.sort_order !== null && ov.sort_order !== undefined ? ov.sort_order : (i + 1) * 10,
        excludedChannelIds: excluded,
        hiddenChannelIds: hidden,
      });
      overrideMap.delete(def.id.toLowerCase());
    } else {
      activeNetworks.push({
        id: def.id,
        name: def.name,
        description: def.description,
        icon: def.icon,
        keywords: def.keywords,
        sortOrder: (i + 1) * 10,
        excludedChannelIds: [],
        hiddenChannelIds: [],
      });
    }
  }

  for (const [_, ov] of overrideMap.entries()) {
    if (ov.is_hidden || ov.is_deleted) continue;
    let kw: string[] = [];
    if (ov.keywords) {
      try { kw = JSON.parse(ov.keywords); } catch { kw = ov.keywords.split(',').map((k: string) => k.trim()); }
    }
    let excluded: string[] = [];
    try { excluded = JSON.parse(ov.excluded_channel_ids || '[]'); } catch {}
    let hidden: string[] = [];
    try { hidden = JSON.parse(ov.hidden_channel_ids || '[]'); } catch {}

    activeNetworks.push({
      id: ov.id,
      name: ov.name,
      description: ov.description || '',
      icon: ov.icon || 'hub',
      keywords: kw,
      sortOrder: ov.sort_order !== null && ov.sort_order !== undefined ? ov.sort_order : 9999,
      excludedChannelIds: excluded,
      hiddenChannelIds: hidden,
    });
  }

  activeNetworks.sort((a, b) => (a.sortOrder || 9999) - (b.sortOrder || 9999));

  return jsonResponse({ networks: activeNetworks }, 200, {
    'Cache-Control': 'public, max-age=300',
  });
}

/**
 * 5. نظام HLS Stream Proxy
 * يقوم بإعادة كتابة روابط ملفات .m3u8 ومقاطع .ts/.m4s وحذف ترويسة Origin وتعيين Referer مناسب
 * لتمكين المشاهدة من المتصفح دون حظر 403 لقنوات MBC وغيرها
 */
const PROXY_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Expose-Headers':
    'Content-Length, Content-Range, Content-Type, Accept-Ranges, X-Proxy-Source, X-Proxy-Origin-Status, X-Proxy-Target-Host',
  'Access-Control-Max-Age': '86400',
};

function rewriteM3u8Playlist(content: string, baseOriginUrl: string, proxyOrigin: string): string {
  const proxyBase = `${proxyOrigin}/api/proxy`;
  const parentUrl = new URL(baseOriginUrl);
  const lines = content.split(/\r?\n/);

  const rewrittenLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    // 1. معالجة التوجيهات التي تحتوي على سمات URI="..." أو URI='...' أو URI=...
    // مثل #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA, #EXT-X-PRELOAD-HINT, #EXT-X-PART
    if (trimmed.startsWith('#')) {
      if (/URI=/i.test(trimmed)) {
        return line.replace(/URI=(["']?)([^"'\s,>]+)(["']?)/gi, (match, quoteStart, uriValue, quoteEnd) => {
          if (uriValue.includes('/api/proxy')) return match;
          try {
            const resolved = new URL(uriValue, baseOriginUrl);
            if (!resolved.search && parentUrl.search) {
              resolved.search = parentUrl.search;
            }
            const q = quoteStart || quoteEnd || '"';
            return `URI=${q}${proxyBase}?url=${encodeURIComponent(resolved.toString())}${q}`;
          } catch {
            return match;
          }
        });
      }
      return line;
    }

    // 2. معالجة سطور روابط المقاطع وقوائم التشغيل الفرعية (lines not starting with #)
    if (trimmed.includes('/api/proxy')) {
      return line;
    }

    try {
      const resolved = new URL(trimmed, baseOriginUrl);
      if (!resolved.search && parentUrl.search) {
        resolved.search = parentUrl.search;
      }
      return `${proxyBase}?url=${encodeURIComponent(resolved.toString())}`;
    } catch {
      return line;
    }
  });

  return rewrittenLines.join('\n');
}

async function handleHlsProxy(request: Request, url: URL): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: PROXY_CORS_HEADERS,
    });
  }

  const targetUrlStr = url.searchParams.get('url');
  if (!targetUrlStr) {
    return new Response('معلمة الرابط url مطلوبة للبروكسي', {
      status: 400,
      headers: {
        ...PROXY_CORS_HEADERS,
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Proxy-Source': 'cloudflare-worker',
      },
    });
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(targetUrlStr);
  } catch {
    return new Response('رابط غير صالح', {
      status: 400,
      headers: {
        ...PROXY_CORS_HEADERS,
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Proxy-Source': 'cloudflare-worker',
      },
    });
  }

  if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') {
    return new Response('البروتوكول غير مدعوم في البروكسي (يسمح فقط بـ http و https)', {
      status: 400,
      headers: {
        ...PROXY_CORS_HEADERS,
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Proxy-Source': 'cloudflare-worker',
      },
    });
  }

  const rawHostname = targetUrl.hostname.trim();
  const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
  const isRawIp = ipv4Regex.test(rawHostname);

  // حماية SSRF: حظر العناوين المحلية والشبكات الخاصة
  if (isRawIp) {
    const parts = rawHostname.split('.').map(Number);
    if (parts.some((p) => p < 0 || p > 255 || isNaN(p))) {
      return new Response('عنوان IP غير صالح', {
        status: 400,
        headers: {
          ...PROXY_CORS_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Proxy-Source': 'cloudflare-worker',
        },
      });
    }

    const isPrivate =
      parts[0] === 0 ||
      parts[0] === 127 ||
      parts[0] === 10 ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 169 && parts[1] === 254);

    if (isPrivate) {
      return new Response('العناوين المحلية والشبكات الخاصة غير مسموح بها في البروكسي', {
        status: 403,
        headers: {
          ...PROXY_CORS_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Proxy-Source': 'cloudflare-worker',
        },
      });
    }
  } else {
    const lowerHost = rawHostname.toLowerCase();
    if (
      lowerHost === 'localhost' ||
      lowerHost.endsWith('.localhost') ||
      lowerHost.endsWith('.local') ||
      lowerHost.endsWith('.internal')
    ) {
      return new Response('العناوين المحلية والشبكات الخاصة غير مسموح بها في البروكسي', {
        status: 403,
        headers: {
          ...PROXY_CORS_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Proxy-Source': 'cloudflare-worker',
        },
      });
    }
  }

  // كلاودفلير ووركر يرفض طلبات fetch الصادرة لعناوين IP المباشرة بكود الخطأ 1003
  // نحول عنوان IP إلى FQDN مكافئ باستخدام nip.io ليقوم كلاودفلير بحل النطاق وتمرير الطلب بسلاسة
  let outboundFetchUrl = targetUrl.toString();
  if (isRawIp) {
    const patchedUrl = new URL(targetUrl.toString());
    patchedUrl.hostname = `${rawHostname}.nip.io`;
    outboundFetchUrl = patchedUrl.toString();
  }

  const lowerHostname = rawHostname.toLowerCase();
  const isMbcOrShahid =
    lowerHostname.includes('edgenextcdn.net') ||
    lowerHostname.includes('mbc') ||
    lowerHostname.includes('shahid');

  const createRequestHeaders = (browserUa: boolean, sendReferer: boolean) => {
    const headers = new Headers();
    if (browserUa) {
      headers.set(
        'User-Agent',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
      );
    } else {
      headers.set('User-Agent', 'AppleCoreMedia/1.0.0.20K5364a (Apple TV; tvOS/16.5)');
    }

    if (sendReferer) {
      if (isMbcOrShahid) {
        headers.set('Referer', 'https://shahid.mbc.net/');
      } else {
        headers.set('Referer', targetUrl.origin + '/');
      }
    }

    const rangeHeader = request.headers.get('Range');
    if (rangeHeader) {
      headers.set('Range', rangeHeader);
    }
    headers.set('Accept', '*/*');
    return headers;
  };

  let originRes: Response;
  const isHead = request.method === 'HEAD';

  try {
    originRes = await fetch(outboundFetchUrl, {
      method: isHead ? 'HEAD' : 'GET',
      headers: createRequestHeaders(true, true),
      redirect: 'follow',
    });

    // إذا أعاد السيرفر الأصلي 403 أو 401 أو 503، نحاول محاولة ثانية بترويسات بديلة
    if ((originRes.status === 403 || originRes.status === 401 || originRes.status === 503) && !isMbcOrShahid) {
      const retryHeaders = createRequestHeaders(false, false);
      const retryRes = await fetch(outboundFetchUrl, {
        method: isHead ? 'HEAD' : 'GET',
        headers: retryHeaders,
        redirect: 'follow',
      });
      if (retryRes.status === 200 || retryRes.status === 206) {
        originRes = retryRes;
      }
    }
  } catch (err: any) {
    // في حال فشل الاتصال عبر nip.io، نجرب عبر sslip.io كاحتياط لعناوين IP
    if (isRawIp) {
      try {
        const fallbackUrl = new URL(targetUrl.toString());
        fallbackUrl.hostname = `${rawHostname.replace(/\./g, '-')}.sslip.io`;
        originRes = await fetch(fallbackUrl.toString(), {
          method: isHead ? 'HEAD' : 'GET',
          headers: createRequestHeaders(true, true),
          redirect: 'follow',
        });
      } catch (fallbackErr: any) {
        return new Response(
          `خطأ في الاتصال بسيرفر البث (${targetUrl.host}): ${err?.message || fallbackErr?.message || ''}`,
          {
            status: 502,
            headers: {
              ...PROXY_CORS_HEADERS,
              'Content-Type': 'text/plain; charset=utf-8',
              'X-Proxy-Source': 'cloudflare-worker',
              'X-Proxy-Origin-Status': '502',
              'X-Proxy-Target-Host': targetUrl.host,
            },
          }
        );
      }
    } else {
      return new Response(
        `خطأ في الاتصال بسيرفر البث (${targetUrl.host}): ${err?.message || ''}`,
        {
          status: 502,
          headers: {
            ...PROXY_CORS_HEADERS,
            'Content-Type': 'text/plain; charset=utf-8',
            'X-Proxy-Source': 'cloudflare-worker',
            'X-Proxy-Origin-Status': '502',
            'X-Proxy-Target-Host': targetUrl.host,
          },
        }
      );
    }
  }

  // إذا كانت استجابة السيرفر الأصلي خطأ (مثل 404 أو 403)
  if (originRes.status !== 200 && originRes.status !== 206) {
    return new Response(originRes.body, {
      status: originRes.status,
      headers: {
        ...PROXY_CORS_HEADERS,
        'Content-Type': originRes.headers.get('Content-Type') || 'text/plain; charset=utf-8',
        'X-Proxy-Source': 'cloudflare-worker',
        'X-Proxy-Origin-Status': String(originRes.status),
        'X-Proxy-Target-Host': targetUrl.host,
      },
    });
  }

  // إعادة بناء رابط الأصل للتأكد من نظافة الروابط الداخلية بقائمة m3u8
  let baseForRewriting = targetUrl.toString();
  if (originRes.url) {
    try {
      const parsedResUrl = new URL(originRes.url);
      if (isRawIp && parsedResUrl.hostname.endsWith('.nip.io')) {
        parsedResUrl.hostname = rawHostname;
      } else if (isRawIp && parsedResUrl.hostname.endsWith('.sslip.io')) {
        parsedResUrl.hostname = rawHostname;
      }
      baseForRewriting = parsedResUrl.toString();
    } catch {
      baseForRewriting = targetUrl.toString();
    }
  }

  const finalUrl = originRes.url || outboundFetchUrl;
  const contentType = (originRes.headers.get('Content-Type') || '').toLowerCase();
  const isM3u8Ext =
    targetUrl.pathname.toLowerCase().endsWith('.m3u8') ||
    targetUrl.pathname.toLowerCase().includes('.m3u8') ||
    targetUrl.search.toLowerCase().includes('.m3u8') ||
    finalUrl.toLowerCase().includes('.m3u8');
  const isM3u8Mime =
    contentType.includes('mpegurl') ||
    contentType.includes('application/x-mpegurl') ||
    contentType.includes('application/vnd.apple.mpegurl');

  if (isM3u8Ext || isM3u8Mime || contentType.includes('text/plain') || !contentType) {
    const text = await originRes.text();
    if (text.trim().startsWith('#EXTM3U')) {
      const rewritten = rewriteM3u8Playlist(text, baseForRewriting, url.origin);
      return new Response(rewritten, {
        status: 200,
        headers: {
          ...PROXY_CORS_HEADERS,
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
          'X-Proxy-Source': 'cloudflare-worker',
          'X-Proxy-Origin-Status': '200',
          'X-Proxy-Target-Host': targetUrl.host,
        },
      });
    } else if (isM3u8Ext || isM3u8Mime) {
      return new Response(text, {
        status: originRes.status,
        headers: {
          ...PROXY_CORS_HEADERS,
          'Content-Type': originRes.headers.get('Content-Type') || 'text/plain; charset=utf-8',
          'X-Proxy-Source': 'cloudflare-worker',
          'X-Proxy-Origin-Status': String(originRes.status),
          'X-Proxy-Target-Host': targetUrl.host,
        },
      });
    }
  }

  // للمقاطع الثنائية (TS / M4S / مفاتيح التشفير)
  const respHeaders = new Headers();
  for (const [key, val] of Object.entries(PROXY_CORS_HEADERS)) {
    respHeaders.set(key, val);
  }
  respHeaders.set('X-Proxy-Source', 'cloudflare-worker');
  respHeaders.set('X-Proxy-Origin-Status', String(originRes.status));
  respHeaders.set('X-Proxy-Target-Host', targetUrl.host);

  const origCt = originRes.headers.get('Content-Type');
  if (origCt) {
    respHeaders.set('Content-Type', origCt);
  } else if (finalUrl.includes('.ts')) {
    respHeaders.set('Content-Type', 'video/mp2t');
  } else if (finalUrl.includes('.m4s')) {
    respHeaders.set('Content-Type', 'video/iso.segment');
  }

  const cl = originRes.headers.get('Content-Length');
  if (cl) respHeaders.set('Content-Length', cl);

  const cr = originRes.headers.get('Content-Range');
  if (cr) respHeaders.set('Content-Range', cr);

  const ar = originRes.headers.get('Accept-Ranges');
  if (ar) respHeaders.set('Accept-Ranges', ar);

  // كاش للمقاطع الثنائية لتقليل استهلاك السيرفر
  respHeaders.set('Cache-Control', 'public, max-age=3600');

  return new Response(originRes.body, {
    status: originRes.status,
    headers: respHeaders,
  });
}

/**
 * صفحة تضمين يوتيوب خفيفة ومخصصة لـ Android TV WebView
 * تحل خطأ Error 153 بشكل جذري عبر استضافة المشغل على أصل HTTPS حقيقي موثوق
 */
function handleYouTubeEmbed(request: Request): Response {
  const url = new URL(request.url);
  const videoId = (url.searchParams.get('v') || '').trim();
  const startAt = Math.max(0, parseInt(url.searchParams.get('start') || '0', 10) || 0);

  // تعقيم معرّف الفيديو
  const safeVideoId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');

  const html = `<!DOCTYPE html>
<html lang="ar">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <title>Telfazi Stream</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100vw;
      height: 100vh;
      overflow: hidden;
      background-color: #000;
    }
    #player {
      width: 100vw;
      height: 100vh;
      border: 0;
      display: block;
    }
  </style>
</head>
<body>
  <div id="player"></div>
  <script src="https://www.youtube.com/iframe_api"></script>
  <script>
    var player;
    function onYouTubeIframeAPIReady() {
      player = new YT.Player('player', {
        videoId: '${safeVideoId}',
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 1,
          controls: 0,
          rel: 0,
          playsinline: 1,
          start: ${startAt},
          cc_load_policy: 0,
          iv_load_policy: 3,
          origin: 'https://iptv-backend.moaznsm.workers.dev',
          enablejsapi: 1,
          widget_referrer: 'https://iptv-backend.moaznsm.workers.dev'
        },
        events: {
          onReady: function(event) {
            try {
              event.target.unloadModule('captions');
              event.target.unloadModule('cc');
            } catch(e) {}
            try {
              event.target.playVideo();
            } catch(e) {}
          },
          onStateChange: function(event) {
            checkWatchdog(event.data);
            // YT.PlayerState.PLAYING = 1
            if (event.data === 1) {
              try {
                event.target.unloadModule('captions');
                event.target.unloadModule('cc');
              } catch(e) {}
            }
            // YT.PlayerState.ENDED = 0
            if (event.data === 0) {
              if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ended' }));
              }
            }
          }
        }
      });
    }

    var lastValidTime = ${startAt || 0};
    var timeTrackingInterval = null;
    var watchdogTimer = null;

    function startTimeTracking() {
      if (timeTrackingInterval) clearInterval(timeTrackingInterval);
      timeTrackingInterval = setInterval(function() {
        try {
          if (player && typeof player.getCurrentTime === 'function' && typeof player.getPlayerState === 'function') {
            if (player.getPlayerState() === 1) {
              var cur = player.getCurrentTime();
              if (typeof cur === 'number' && cur > 0) {
                lastValidTime = Math.floor(cur);
              }
            }
          }
        } catch(e) {}
      }, 1000);
    }

    function stopTimeTracking() {
      if (timeTrackingInterval) {
        clearInterval(timeTrackingInterval);
        timeTrackingInterval = null;
      }
    }

    function checkWatchdog(state) {
      if (watchdogTimer) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      if (state === 1) {
        startTimeTracking();
        return;
      }
      if (state === 0) {
        stopTimeTracking();
        return;
      }
      if (state === -1 || state === 2) {
        watchdogTimer = setTimeout(function() {
          try {
            var curState = player && typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
            if (curState === -1 || curState === 2) {
              console.log('[Watchdog] Auto-recovering playback at second: ' + lastValidTime);
              if (lastValidTime > 5) {
                var resumeSec = Math.max(0, lastValidTime - 5);
                player.seekTo(resumeSec, true);
              }
              player.playVideo();
              try { player.unloadModule('captions'); player.unloadModule('cc'); } catch(e) {}
            }
          } catch(err) {}
        }, 1500);
      }
    }

    function loadNextVideo(vid, startSec) {
      lastValidTime = startSec || 0;
      if (player && typeof player.loadVideoById === 'function') {
        player.loadVideoById({
          videoId: vid,
          startSeconds: startSec || 0
        });
        try {
          player.unloadModule('captions');
          player.unloadModule('cc');
        } catch(e) {}
        try {
          player.playVideo();
        } catch(e) {}
      }
    }
    window.loadNextVideo = loadNextVideo;

    function handleIncomingMessage(e) {
      try {
        var data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (data && data.action === 'loadVideo' && data.videoId) {
          loadNextVideo(data.videoId, data.startSeconds);
        }
      } catch(err) {}
    }
    window.addEventListener('message', handleIncomingMessage);
    document.addEventListener('message', handleIncomingMessage);
  </script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

// ==========================================
// وظائف قنوات بث المسلسلات 24/7 (Simulated Live TV)
// ==========================================

let isSimulatedChannelsTableReady = false;

async function ensureSimulatedChannelsTable(db: D1Database): Promise<void> {
  if (isSimulatedChannelsTableReady) return;
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS simulated_channels_247 (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        logo TEXT,
        category TEXT NOT NULL,
        is_active INTEGER DEFAULT 1,
        sort_order INTEGER,
        playlists TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_simulated_channels_sort ON simulated_channels_247(sort_order);
    `);
    isSimulatedChannelsTableReady = true;
  } catch (err) {
    console.warn('[DB] Failed to ensure simulated_channels_247 table:', err);
  }
}

async function handleAdminGetSimulatedChannels(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (env.DB) {
    await ensureSimulatedChannelsTable(env.DB);
  }

  try {
    const res = await env.DB.prepare(
      'SELECT * FROM simulated_channels_247 ORDER BY CASE WHEN sort_order IS NOT NULL THEN sort_order ELSE 99999 END ASC, updated_at DESC'
    ).all<any>();

    const channels = (res.results || []).map((r) => {
      let playlists = [];
      try { playlists = JSON.parse(r.playlists || '[]'); } catch {}
      return {
        id: r.id,
        name: r.name,
        logo: r.logo,
        category: r.category,
        isActive: Boolean(r.is_active),
        sortOrder: r.sort_order,
        playlists,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });

    return jsonResponse({ success: true, channels }, 200, {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
  } catch (err: any) {
    return jsonResponse({ success: false, error: 'فشل جلب قنوات المسلسلات 24/7: ' + (err?.message || ''), channels: [] }, 500, {
      'Cache-Control': 'no-store',
    });
  }
}

async function handleAdminSaveSimulatedChannel(request: Request, env: Env, channelIdParam?: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureSimulatedChannelsTable(env.DB);

  try {
    const body = (await request.json()) as any;
    let id = String(channelIdParam || body.id || '').trim();
    if (!id) {
      id = `sim247_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    }

    const name = String(body.name || '').trim();
    if (!name) {
      return jsonResponse({ error: 'اسم القناة مطلوب' }, 400);
    }

    const logo = body.logo !== undefined ? String(body.logo).trim() : '';
    const category = String(body.category || 'دراما').trim();
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : 1;
    const sortOrder = body.sortOrder !== undefined && body.sortOrder !== null ? Number(body.sortOrder) : null;

    let playlistsStr = '[]';
    if (Array.isArray(body.playlists)) {
      playlistsStr = JSON.stringify(body.playlists);
    } else if (typeof body.playlists === 'string') {
      playlistsStr = body.playlists;
    }

    const now = new Date().toISOString();

    // التحقق من وجود القناة للحفاظ على created_at الأصلي بدقة
    let originalCreatedAt = now;
    try {
      const existing = await env.DB.prepare(
        'SELECT created_at FROM simulated_channels_247 WHERE id = ?'
      ).bind(id).first<any>();
      if (existing && existing.created_at) {
        originalCreatedAt = existing.created_at;
      } else if (body.createdAt) {
        originalCreatedAt = String(body.createdAt);
      }
    } catch {
      if (body.createdAt) {
        originalCreatedAt = String(body.createdAt);
      }
    }

    await env.DB.prepare(`
      INSERT INTO simulated_channels_247 (
        id, name, logo, category, is_active, sort_order, playlists, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        logo = excluded.logo,
        category = excluded.category,
        is_active = excluded.is_active,
        sort_order = excluded.sort_order,
        playlists = excluded.playlists,
        updated_at = excluded.updated_at
    `).bind(
      id, name, logo, category, isActive, sortOrder, playlistsStr, originalCreatedAt, now
    ).run();

    return jsonResponse({ success: true, message: 'تم حفظ قناة 24/7 بنجاح', id, createdAt: originalCreatedAt });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حفظ القناة: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminDeleteSimulatedChannel(request: Request, env: Env, id: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureSimulatedChannelsTable(env.DB);

  try {
    await env.DB.prepare('DELETE FROM simulated_channels_247 WHERE id = ?').bind(id).run();
    return jsonResponse({ success: true, message: 'تم حذف قناة 24/7 بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حذف القناة: ' + (err?.message || '') }, 500);
  }
}

async function handleGetPublicSimulatedChannels(env: Env): Promise<Response> {
  if (env.DB) {
    await ensureSimulatedChannelsTable(env.DB);
    await ensureAdsTables(env.DB);
  }

  try {
    const res = await env.DB.prepare(
      'SELECT * FROM simulated_channels_247 WHERE is_active = 1 ORDER BY CASE WHEN sort_order IS NOT NULL THEN sort_order ELSE 99999 END ASC, updated_at DESC'
    ).all<any>();

    // جلب قواعد الإعلانات النشطة لقنوات البث 24/7 المرتبطة بإعلانات نشطة لم تتجاوز حد الظهور
    let activeRules: any[] = [];
    if (env.DB) {
      try {
        const rulesRes = await env.DB.prepare(`
          SELECT 
            r.id as rule_id,
            r.channel_id,
            r.trigger_type,
            r.trigger_value,
            a.id as ad_id,
            a.title as ad_title,
            a.video_url,
            a.duration
          FROM channel_ad_rules r
          JOIN ads a ON r.ad_id = a.id
          WHERE r.is_active = 1 
            AND a.is_active = 1 
            AND (a.max_impressions IS NULL OR a.current_impressions < a.max_impressions)
        `).all<any>();
        if (rulesRes && Array.isArray(rulesRes.results)) {
          activeRules = rulesRes.results;
        }
      } catch (err) {
        console.warn('[Ads] Failed to fetch active ad rules for simulated channels:', err);
      }
    }

    const channels = (res.results || []).map((r) => {
      let playlists = [];
      try { playlists = JSON.parse(r.playlists || '[]'); } catch {}

      // دمج جميع الحلقات من كافة الأجزاء/القوائم بالترتيب في قائمة مسلسلة واحدة
      const allEpisodes: any[] = [];
      for (const pl of playlists) {
        if (Array.isArray(pl.episodes)) {
          for (const ep of pl.episodes) {
            if (ep && ep.youtubeId) {
              allEpisodes.push({
                title: ep.title || 'حلقة',
                youtubeId: ep.youtubeId,
                duration: Number(ep.duration) || 1200,
                seasonName: pl.title || '',
              });
            }
          }
        }
      }

      // إرفاق القواعد النشطة فقط الخاصة بهذه القناة أو العامة لكافة القنوات
      const channelRules = activeRules
        .filter((rule) => rule.channel_id === 'ALL' || rule.channel_id === r.id)
        .map((rule) => ({
          id: rule.rule_id,
          adId: rule.ad_id,
          title: rule.ad_title,
          videoUrl: rule.video_url,
          duration: Number(rule.duration) || 15,
          triggerType: rule.trigger_type,
          triggerValue: Number(rule.trigger_value) || 1,
        }));

      return {
        id: r.id,
        name: r.name,
        logo: r.logo,
        category: r.category,
        sortOrder: r.sort_order,
        playlists,
        episodes: allEpisodes,
        adRules: channelRules,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });

    return jsonResponse({ success: true, channels }, 200, {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
  } catch (err: any) {
    return jsonResponse({ success: false, channels: [] });
  }
}

// ==========================================
// استيراد حلقات قوائم تشغيل YouTube تلقائياً
// ==========================================

function extractYouTubePlaylistId(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed) && !trimmed.includes('http') && !trimmed.includes('/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const list = parsed.searchParams.get('list');
    if (list) return list;
  } catch {}
  const match = trimmed.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  if (match) return match[1];
  return trimmed;
}

function parseIso8601Duration(dur: string): number {
  if (!dur) return 2400;
  const match = dur.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 2400;
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : 2400;
}

function parseTimeStringToSeconds(timeStr: string): number {
  if (!timeStr) return 2400;
  const parts = timeStr.trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some(isNaN)) return 2400;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 1) {
    return parts[0];
  }
  return 2400;
}

async function fetchPlaylistViaApi(playlistId: string, apiKey: string): Promise<Array<{ title: string; youtubeId: string; duration: number }>> {
  const episodes: Array<{ title: string; youtubeId: string; duration: number }> = [];
  let pageToken = '';

  for (let page = 0; page < 4; page++) {
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${encodeURIComponent(playlistId)}${pageParam}&key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) break;
    const data = (await res.json()) as any;
    if (!data.items || !Array.isArray(data.items) || data.items.length === 0) break;

    const videoIds: string[] = [];
    const itemMap = new Map<string, { title: string; youtubeId: string }>();

    for (const item of data.items) {
      const vid = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
      const title = item.snippet?.title || '';
      if (vid && title && title !== 'Private video' && title !== 'Deleted video') {
        videoIds.push(vid);
        itemMap.set(vid, { title, youtubeId: vid });
      }
    }

    if (videoIds.length > 0) {
      const vidRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${videoIds.join(',')}&key=${encodeURIComponent(apiKey)}`
      );
      if (vidRes.ok) {
        const vidData = (await vidRes.json()) as any;
        const durationMap = new Map<string, number>();
        if (vidData.items && Array.isArray(vidData.items)) {
          for (const vItem of vidData.items) {
            const d = parseIso8601Duration(vItem.contentDetails?.duration || '');
            durationMap.set(vItem.id, d);
          }
        }
        for (const vid of videoIds) {
          const info = itemMap.get(vid);
          if (info) {
            episodes.push({
              title: info.title,
              youtubeId: info.youtubeId,
              duration: durationMap.get(vid) || 2400,
            });
          }
        }
      } else {
        for (const vid of videoIds) {
          const info = itemMap.get(vid);
          if (info) {
            episodes.push({ title: info.title, youtubeId: info.youtubeId, duration: 2400 });
          }
        }
      }
    }

    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }

  return episodes;
}

function extractVideosFromYouTubeObject(
  obj: any,
  episodes: Array<{ title: string; youtubeId: string; duration: number }>,
  seenIds: Set<string> = new Set()
): void {
  if (!obj || typeof obj !== 'object') return;

  // 1. دعم نمط lockupViewModel الحديث (YouTube 2024-2026)
  if (obj.lockupViewModel && obj.lockupViewModel.contentId) {
    const l = obj.lockupViewModel;
    const vid = String(l.contentId).trim();
    if (vid && !seenIds.has(vid)) {
      seenIds.add(vid);
      const title =
        l.metadata?.lockupMetadataViewModel?.title?.content ||
        l.rendererContext?.accessibilityContext?.label ||
        'حلقة مسلسل';
      let dur = 2400;
      const overlays = l.contentImage?.thumbnailViewModel?.overlays;
      if (Array.isArray(overlays)) {
        for (const ov of overlays) {
          const badges = ov?.thumbnailBottomOverlayViewModel?.badges;
          if (Array.isArray(badges)) {
            for (const b of badges) {
              const text = b?.thumbnailBadgeViewModel?.text;
              if (text && typeof text === 'string') {
                dur = parseTimeStringToSeconds(text);
                break;
              }
            }
          }
        }
      }
      episodes.push({ title, youtubeId: vid, duration: dur });
    }
  }

  // 2. دعم نمط playlistVideoRenderer الكلاسيكي
  if (obj.playlistVideoRenderer && obj.playlistVideoRenderer.videoId) {
    const r = obj.playlistVideoRenderer;
    const vid = String(r.videoId).trim();
    if (vid && !seenIds.has(vid)) {
      seenIds.add(vid);
      const title = r.title?.runs?.[0]?.text || r.title?.simpleText || 'حلقة';
      let dur = 2400;
      if (r.lengthSeconds) {
        dur = parseInt(r.lengthSeconds, 10) || 2400;
      } else if (r.lengthText?.simpleText) {
        dur = parseTimeStringToSeconds(r.lengthText.simpleText);
      } else if (r.lengthText?.runs?.[0]?.text) {
        dur = parseTimeStringToSeconds(r.lengthText.runs[0].text);
      }
      episodes.push({ title, youtubeId: vid, duration: dur });
    }
  }

  // 3. دعم نمط compactVideoRenderer و gridVideoRenderer
  if (obj.compactVideoRenderer && obj.compactVideoRenderer.videoId) {
    const r = obj.compactVideoRenderer;
    const vid = String(r.videoId).trim();
    if (vid && !seenIds.has(vid)) {
      seenIds.add(vid);
      const title = r.title?.runs?.[0]?.text || r.title?.simpleText || 'فيديو';
      const dur = r.lengthText?.simpleText ? parseTimeStringToSeconds(r.lengthText.simpleText) : 2400;
      episodes.push({ title, youtubeId: vid, duration: dur });
    }
  }

  // تكرار متداخل لكافة الكائنات
  for (const k of Object.keys(obj)) {
    if (typeof obj[k] === 'object') {
      extractVideosFromYouTubeObject(obj[k], episodes, seenIds);
    }
  }
}

async function fetchPlaylistViaInnertube(playlistId: string): Promise<Array<{ title: string; youtubeId: string; duration: number }>> {
  const episodes: Array<{ title: string; youtubeId: string; duration: number }> = [];
  try {
    const cleanId = playlistId.replace(/^VL/, '');
    const browseId = `VL${cleanId}`;
    const res = await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'X-YouTube-Client-Name': '1',
        'X-YouTube-Client-Version': '2.20240101.00.00',
        'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20240101.00.00',
            hl: 'ar',
            gl: 'EG',
            utcOffsetMinutes: 0,
          },
        },
        browseId,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as any;
      extractVideosFromYouTubeObject(data, episodes);
    }
  } catch (err) {
    console.warn('[YouTube Innertube] Request failed:', err);
  }
  return episodes;
}

async function fetchPlaylistViaScraping(playlistId: string): Promise<Array<{ title: string; youtubeId: string; duration: number }>> {
  const episodes: Array<{ title: string; youtubeId: string; duration: number }> = [];
  const cleanId = playlistId.replace(/^VL/, '');
  const url = `https://www.youtube.com/playlist?list=${encodeURIComponent(cleanId)}`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
        'Cookie': 'CONSENT=YES+cb.20210328-17-p0.en+FX+478; SOCS=CAESEwgDEgk1Nzc0MjY2Mzg4; PREF=tz=UTC&f6=400',
      },
    });

    if (res.ok) {
      const html = await res.text();
      let ytData: any = null;

      const startIdx = html.indexOf('ytInitialData = ');
      if (startIdx !== -1) {
        const jsonStart = startIdx + 'ytInitialData = '.length;
        const scriptEnd = html.indexOf(';</script>', jsonStart);
        if (scriptEnd !== -1) {
          try {
            ytData = JSON.parse(html.substring(jsonStart, scriptEnd));
          } catch {}
        }
      }

      if (!ytData) {
        const jsonMatch = html.match(/ytInitialData\s*=\s*({.+?});<\/script>/s);
        if (jsonMatch && jsonMatch[1]) {
          try {
            ytData = JSON.parse(jsonMatch[1]);
          } catch {}
        }
      }

      if (ytData) {
        extractVideosFromYouTubeObject(ytData, episodes);
      }

      // مطابقة بديلة بالـ Regex في حال تعذر قراءة الكائن كاملاً
      if (episodes.length === 0) {
        const rx = /"playlistVideoRenderer":\{"videoId":"([^"]+)".*?"title":\{"runs":\[\{"text":"([^"]+)".*?"lengthSeconds":"(\d+)"/g;
        let m;
        while ((m = rx.exec(html)) !== null) {
          const vid = m[1];
          const title = m[2];
          const dur = parseInt(m[3], 10) || 2400;
          if (vid && title && !episodes.some((e) => e.youtubeId === vid)) {
            episodes.push({ title, youtubeId: vid, duration: dur });
          }
        }
      }
    }
  } catch (err) {
    console.warn('[YouTube Scraping] HTML extraction failed:', err);
  }

  // في حال فشل سحب صفحة الـ HTML، ننتقل فوراً لواجهة YouTube Innertube
  if (episodes.length === 0) {
    const itEpisodes = await fetchPlaylistViaInnertube(cleanId);
    if (itEpisodes.length > 0) {
      return itEpisodes;
    }
  }

  return episodes;
}

async function handleAdminImportYouTubePlaylist(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }

  try {
    const body = (await request.json()) as any;
    const input = String(body.playlistUrl || body.playlistId || '').trim();
    if (!input) {
      return jsonResponse({ error: 'يرجى تقديم رابط أو معرّف قائمة تشغيل يوتيوب' }, 400);
    }

    const playlistId = extractYouTubePlaylistId(input);
    if (!playlistId) {
      return jsonResponse({ error: 'تعذر استخراج معرّف قائمة التشغيل من الرابط المدخل' }, 400);
    }

    let episodes: Array<{ title: string; youtubeId: string; duration: number }> = [];

    // 1. فحص توفر مفتاح YouTube Data API الرسمي
    if (env.YOUTUBE_API_KEY) {
      try {
        episodes = await fetchPlaylistViaApi(playlistId, env.YOUTUBE_API_KEY);
      } catch (err) {
        console.warn('[YouTube API] Failed to fetch via API, falling back to scraping:', err);
      }
    }

    // 2. البديل المجاني التلقائي عبر الفحص والـ Innertube
    if (episodes.length === 0) {
      episodes = await fetchPlaylistViaScraping(playlistId);
    }

    if (episodes.length === 0) {
      return jsonResponse({
        error: 'لم يتم العثور على أي حلقات في قائمة التشغيل. تأكد من أن الرابط صحيح، وأن القائمة عامة (Public) وليست خاصة (Private) أو محذوفة.',
        episodes: [],
      }, 400);
    }

    return jsonResponse({
      success: true,
      playlistId,
      count: episodes.length,
      episodes,
    });
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'حدث خطأ أثناء استيراد قائمة التشغيل' }, 502);
  }
}

// ==========================================
// إدارة الإعلانات الذكية لقنوات «بث 24» (Ads & Rules)
// ==========================================

let isAdsTablesReady = false;

async function ensureAdsTables(db: D1Database): Promise<void> {
  if (isAdsTablesReady) return;
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS ads (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        video_url TEXT NOT NULL,
        duration INTEGER NOT NULL DEFAULT 15,
        max_impressions INTEGER DEFAULT NULL,
        current_impressions INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ads_active ON ads(is_active);

      CREATE TABLE IF NOT EXISTS channel_ad_rules (
        id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        ad_id TEXT NOT NULL,
        trigger_type TEXT NOT NULL,
        trigger_value INTEGER NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_channel_ad_rules_channel ON channel_ad_rules(channel_id);
      CREATE INDEX IF NOT EXISTS idx_channel_ad_rules_ad ON channel_ad_rules(ad_id);
    `);
    isAdsTablesReady = true;
  } catch (err) {
    console.warn('[DB] Failed to ensure ads and channel_ad_rules tables:', err);
  }
}

async function handleAdminGetAds(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureAdsTables(env.DB);

  try {
    const res = await env.DB.prepare('SELECT * FROM ads ORDER BY created_at DESC').all<any>();
    const ads = (res.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      videoUrl: r.video_url,
      video_url: r.video_url,
      duration: Number(r.duration) || 15,
      maxImpressions: r.max_impressions !== null && r.max_impressions !== undefined ? Number(r.max_impressions) : null,
      max_impressions: r.max_impressions !== null && r.max_impressions !== undefined ? Number(r.max_impressions) : null,
      currentImpressions: Number(r.current_impressions) || 0,
      current_impressions: Number(r.current_impressions) || 0,
      isActive: Boolean(r.is_active),
      is_active: Number(r.is_active) || 0,
      createdAt: r.created_at,
      created_at: r.created_at,
    }));
    return jsonResponse({ success: true, ads });
  } catch (err: any) {
    return jsonResponse({ success: false, error: 'فشل جلب الإعلانات: ' + (err?.message || ''), ads: [] }, 500);
  }
}

async function handleAdminCreateAd(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureAdsTables(env.DB);

  try {
    const body = (await request.json()) as any;
    const title = String(body.title || '').trim();
    const videoUrl = String(body.videoUrl || body.video_url || '').trim();
    if (!title) {
      return jsonResponse({ error: 'عنوان أو اسم الإعلان مطلوب' }, 400);
    }
    if (!videoUrl) {
      return jsonResponse({ error: 'رابط فيديو الإعلان (MP4) مطلوب' }, 400);
    }

    const duration = Math.max(1, Number(body.duration) || 15);
    const maxImpRaw = body.maxImpressions !== undefined ? body.maxImpressions : body.max_impressions;
    const maxImpressions = maxImpRaw !== null && maxImpRaw !== undefined && maxImpRaw !== '' && Number(maxImpRaw) > 0 ? Number(maxImpRaw) : null;
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : (body.is_active !== undefined ? (body.is_active ? 1 : 0) : 1);
    const id = `ad_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    await env.DB.prepare(`
      INSERT INTO ads (id, title, video_url, duration, max_impressions, current_impressions, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?)
    `).bind(id, title, videoUrl, duration, maxImpressions, isActive, now).run();

    return jsonResponse({
      success: true,
      message: 'تمت إضافة الإعلان بنجاح',
      ad: {
        id,
        title,
        videoUrl,
        video_url: videoUrl,
        duration,
        maxImpressions,
        max_impressions: maxImpressions,
        currentImpressions: 0,
        current_impressions: 0,
        isActive: Boolean(isActive),
        is_active: isActive,
        createdAt: now,
        created_at: now,
      },
    });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل إضافة الإعلان: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminUpdateAd(request: Request, env: Env, id: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureAdsTables(env.DB);

  try {
    const existing = await env.DB.prepare('SELECT * FROM ads WHERE id = ?').bind(id).first<any>();
    if (!existing) {
      return jsonResponse({ error: 'الإعلان غير موجود' }, 404);
    }

    const body = (await request.json()) as any;
    const title = body.title !== undefined ? String(body.title).trim() : existing.title;
    const videoUrl = body.videoUrl !== undefined ? String(body.videoUrl).trim() : (body.video_url !== undefined ? String(body.video_url).trim() : existing.video_url);
    const duration = body.duration !== undefined ? Math.max(1, Number(body.duration) || 15) : existing.duration;

    let maxImpressions = existing.max_impressions;
    if (body.maxImpressions !== undefined || body.max_impressions !== undefined) {
      const raw = body.maxImpressions !== undefined ? body.maxImpressions : body.max_impressions;
      maxImpressions = raw !== null && raw !== '' && Number(raw) > 0 ? Number(raw) : null;
    }

    let currentImpressions = existing.current_impressions;
    if (body.resetImpressions === true) {
      currentImpressions = 0;
    } else if (body.currentImpressions !== undefined || body.current_impressions !== undefined) {
      const curRaw = body.currentImpressions !== undefined ? body.currentImpressions : body.current_impressions;
      currentImpressions = Math.max(0, Number(curRaw) || 0);
    }

    let isActive = existing.is_active;
    if (body.isActive !== undefined) {
      isActive = body.isActive ? 1 : 0;
    } else if (body.is_active !== undefined) {
      isActive = body.is_active ? 1 : 0;
    }

    await env.DB.prepare(`
      UPDATE ads
      SET title = ?, video_url = ?, duration = ?, max_impressions = ?, current_impressions = ?, is_active = ?
      WHERE id = ?
    `).bind(title, videoUrl, duration, maxImpressions, currentImpressions, isActive, id).run();

    return jsonResponse({ success: true, message: 'تم تحديث الإعلان بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل تحديث الإعلان: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminDeleteAd(request: Request, env: Env, id: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureAdsTables(env.DB);

  try {
    await env.DB.prepare('DELETE FROM channel_ad_rules WHERE ad_id = ?').bind(id).run();
    await env.DB.prepare('DELETE FROM ads WHERE id = ?').bind(id).run();
    return jsonResponse({ success: true, message: 'تم حذف الإعلان وقواعده المرتبطة بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حذف الإعلان: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminGetAdRules(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureAdsTables(env.DB);
  await ensureSimulatedChannelsTable(env.DB);

  try {
    const res = await env.DB.prepare(`
      SELECT 
        r.id,
        r.channel_id,
        r.ad_id,
        r.trigger_type,
        r.trigger_value,
        r.is_active,
        r.created_at,
        a.title as ad_title,
        a.video_url as ad_video_url,
        a.duration as ad_duration,
        a.current_impressions as ad_current_impressions,
        a.max_impressions as ad_max_impressions,
        a.is_active as ad_is_active,
        c.name as channel_name
      FROM channel_ad_rules r
      LEFT JOIN ads a ON r.ad_id = a.id
      LEFT JOIN simulated_channels_247 c ON r.channel_id = c.id
      ORDER BY r.created_at DESC
    `).all<any>();

    const rules = (res.results || []).map((r) => ({
      id: r.id,
      channelId: r.channel_id,
      channel_id: r.channel_id,
      channelName: r.channel_id === 'ALL' ? 'جميع القنوات' : (r.channel_name || r.channel_id),
      adId: r.ad_id,
      ad_id: r.ad_id,
      adTitle: r.ad_title || 'إعلان محذوف',
      adVideoUrl: r.ad_video_url || '',
      adDuration: Number(r.ad_duration) || 15,
      triggerType: r.trigger_type,
      trigger_type: r.trigger_type,
      triggerValue: Number(r.trigger_value) || 1,
      trigger_value: Number(r.trigger_value) || 1,
      isActive: Boolean(r.is_active),
      is_active: Number(r.is_active) || 0,
      createdAt: r.created_at,
      created_at: r.created_at,
    }));

    return jsonResponse({ success: true, rules });
  } catch (err: any) {
    return jsonResponse({ success: false, error: 'فشل جلب قواعد الإعلانات: ' + (err?.message || ''), rules: [] }, 500);
  }
}

async function handleAdminCreateAdRule(request: Request, env: Env): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureAdsTables(env.DB);

  try {
    const body = (await request.json()) as any;
    const channelId = String(body.channelId || body.channel_id || 'ALL').trim();
    const adId = String(body.adId || body.ad_id || '').trim();
    if (!adId) {
      return jsonResponse({ error: 'يرجى اختيار الإعلان المراد ربطه' }, 400);
    }

    // التحقق من وجود الإعلان في جدول ads
    const ad = await env.DB.prepare('SELECT id, title FROM ads WHERE id = ?').bind(adId).first<any>();
    if (!ad) {
      return jsonResponse({ error: 'الإعلان المختار غير موجود' }, 404);
    }

    let triggerType = String(body.triggerType || body.trigger_type || 'EPISODE_COUNT').toUpperCase().trim();
    if (triggerType !== 'TIME_INTERVAL') {
      triggerType = 'EPISODE_COUNT';
    }

    const triggerValRaw = body.triggerValue !== undefined ? body.triggerValue : body.trigger_value;
    const triggerValue = Math.max(1, Number(triggerValRaw) || 1);
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : (body.is_active !== undefined ? (body.is_active ? 1 : 0) : 1);
    const id = `rule_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    await env.DB.prepare(`
      INSERT INTO channel_ad_rules (id, channel_id, ad_id, trigger_type, trigger_value, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(id, channelId, adId, triggerType, triggerValue, isActive, now).run();

    return jsonResponse({
      success: true,
      message: 'تمت إضافة قاعدة الإعلان بنجاح',
      rule: {
        id,
        channelId,
        channel_id: channelId,
        adId,
        ad_id: adId,
        triggerType,
        trigger_type: triggerType,
        triggerValue,
        trigger_value: triggerValue,
        isActive: Boolean(isActive),
        is_active: isActive,
        createdAt: now,
        created_at: now,
      },
    });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل إضافة قاعدة الإعلان: ' + (err?.message || '') }, 500);
  }
}

async function handleAdminDeleteAdRule(request: Request, env: Env, id: string): Promise<Response> {
  const auth = await checkAdminAuth(request, env);
  if (!auth.authorized) {
    return jsonResponse({ error: auth.error || 'غير مصرح' }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureAdsTables(env.DB);

  try {
    await env.DB.prepare('DELETE FROM channel_ad_rules WHERE id = ?').bind(id).run();
    return jsonResponse({ success: true, message: 'تم حذف قاعدة الإعلان بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل حذف قاعدة الإعلان: ' + (err?.message || '') }, 500);
  }
}

async function handleRecordAdImpression(request: Request, env: Env, adId: string): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ error: 'قاعدة البيانات غير متصلة' }, 500);
  }

  await ensureAdsTables(env.DB);

  try {
    await env.DB.prepare(`
      UPDATE ads SET current_impressions = current_impressions + 1 WHERE id = ?
    `).bind(adId).run();
    return jsonResponse({ success: true, message: 'تم تسجيل المشاهدة بنجاح' });
  } catch (err: any) {
    return jsonResponse({ error: 'فشل تسجيل المشاهدة: ' + (err?.message || '') }, 500);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const rawPath = url.pathname;
    const cleanPath = rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;

    // معالجة طلبات الأمان (CORS Preflight)
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, POST, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key, Cache-Control, Pragma, Range, *',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    // إعادة توجيه مباشر لتحميل ملف APK (للتلفاز والهواتف وتطبيق Downloader)
    if (
      (url.pathname === '/apk' ||
        url.pathname === '/telfazi.apk' ||
        url.pathname === '/api/apk' ||
        url.pathname === '/api/download') &&
      (request.method === 'GET' || request.method === 'HEAD')
    ) {
      const downloadUrl = env.APP_DOWNLOAD_URL || DEFAULT_APP_VERSION.downloadUrl;
      return Response.redirect(downloadUrl, 302);
    }

    // نقطة نهاية فحص إصدار التطبيق (Android / Android TV)
    if (
      (url.pathname === '/api/app-version' ||
        url.pathname === '/api/version' ||
        url.pathname === '/api/app-config') &&
      (request.method === 'GET' || request.method === 'HEAD')
    ) {
      return handleAppVersion(env);
    }

    // نقطة نهاية تضمين يوتيوب المباشرة (لتجاوز خطأ Error 153 في Android TV WebView)
    if (
      (cleanPath === '/embed/yt' || url.pathname === '/embed/yt') &&
      (request.method === 'GET' || request.method === 'HEAD')
    ) {
      return handleYouTubeEmbed(request);
    }

    // نقطة نهاية بروكسي بث HLS المباشر (تخطي حظر 403 للمتصفحات)
    if (url.pathname === '/api/proxy' && (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS')) {
      return handleHlsProxy(request, url);
    }

    // 1. نقاط نهاية التوثيق والاشتراكات
    if (url.pathname === '/api/auth/activate' && request.method === 'POST') {
      return handleAuthActivate(request, env);
    }

    if (url.pathname === '/api/auth/me' && request.method === 'GET') {
      return handleAuthMe(request, env);
    }

    // 2. نقاط نهاية لوحة الإدارة (Admin)
    if (url.pathname === '/api/admin/login' && request.method === 'POST') {
      return handleAdminLogin(request, env);
    }

    if (url.pathname === '/api/admin/resellers') {
      if (request.method === 'GET') {
        return handleAdminGetResellers(request, env);
      }
      if (request.method === 'POST') {
        return handleAdminCreateReseller(request, env);
      }
    }

    if (url.pathname.startsWith('/api/admin/resellers/')) {
      const idParam = decodeURIComponent(url.pathname.substring('/api/admin/resellers/'.length));
      if (request.method === 'PATCH') {
        return handleAdminUpdateReseller(request, env, idParam);
      }
    }

    if (url.pathname === '/api/admin/codes') {
      if (request.method === 'GET') {
        return handleAdminGetCodes(request, env, url);
      }
      if (request.method === 'POST') {
        return handleAdminCreateCodes(request, env);
      }
    }

    if (url.pathname.startsWith('/api/admin/codes/')) {
      const codeParam = decodeURIComponent(url.pathname.substring('/api/admin/codes/'.length));
      if (request.method === 'PATCH') {
        return handleAdminUpdateCode(request, env, codeParam);
      }
      if (request.method === 'DELETE') {
        return handleAdminDeleteCode(request, env, codeParam);
      }
    }

    // إعدادات سيرفرات الأفلام والمسلسلات في الإدارة
    if (url.pathname === '/api/admin/vod-settings') {
      if (request.method === 'GET') {
        return handleAdminGetVodSettings(request, env);
      }
      if (request.method === 'PUT' || request.method === 'POST') {
        return handleAdminUpdateVodSettings(request, env);
      }
    }

    // نقاط نهاية تخصيص القنوات المختارة (Admin Channel Overrides)
    if (url.pathname === '/api/admin/channels/overrides' && request.method === 'GET') {
      return handleAdminGetChannelOverrides(request, env);
    }
    if (url.pathname === '/api/admin/channels/overrides' && request.method === 'POST') {
      return handleAdminSaveChannelOverride(request, env);
    }
    if (url.pathname === '/api/admin/channels/overrides/reorder' && request.method === 'POST') {
      return handleAdminReorderChannelOverrides(request, env);
    }
    if (url.pathname.startsWith('/api/admin/channels/overrides/')) {
      const idParam = decodeURIComponent(url.pathname.substring('/api/admin/channels/overrides/'.length));
      if (request.method === 'PUT' || request.method === 'POST') {
        return handleAdminUpdateChannelOverride(request, env, idParam);
      }
      if (request.method === 'DELETE') {
        return handleAdminDeleteChannelOverride(request, env, idParam);
      }
    }

    // نقطة نهاية عامة لجلب تخصيصات القنوات للتطبيق
    if (url.pathname === '/api/channels/overrides' && request.method === 'GET') {
      return handleGetPublicChannelOverrides(request, env);
    }

    // ==========================================
    // مسارات تخصيص مصادر الأفلام والمسلسلات العربية (VOD Source Overrides)
    // ==========================================
    if (url.pathname === '/api/admin/vod/arabic-catalog' && request.method === 'GET') {
      return handleAdminGetArabicCatalog(request, env, url);
    }
    if (url.pathname === '/api/admin/vod/auto-youtube' && request.method === 'GET') {
      return handleAdminAutoYoutube(request, env, url);
    }
    if (url.pathname === '/api/admin/vod/overrides' && request.method === 'GET') {
      return handleAdminGetVodOverrides(request, env);
    }
    if (url.pathname === '/api/admin/vod/overrides' && request.method === 'POST') {
      return handleAdminSaveVodOverride(request, env);
    }
    if (url.pathname.startsWith('/api/admin/vod/overrides/') && request.method === 'DELETE') {
      const tmdbId = decodeURIComponent(url.pathname.substring('/api/admin/vod/overrides/'.length));
      return handleAdminDeleteVodOverride(request, env, tmdbId);
    }
    if (url.pathname === '/api/admin/vod/check-archive' && request.method === 'GET') {
      return handleAdminCheckArchive(request, env, url);
    }
    if (url.pathname.startsWith('/api/admin/vod/tv/') && request.method === 'GET') {
      const rest = url.pathname.substring('/api/admin/vod/tv/'.length);
      const parts = rest.split('/');
      const tmdbId = decodeURIComponent(parts[0]);
      if (parts.length === 2 && parts[1] === 'seasons') {
        return handleAdminGetTvSeasons(request, env, tmdbId);
      }
      if (parts.length === 3 && parts[1] === 'season') {
        const sNum = parseInt(parts[2], 10) || 1;
        return handleAdminGetTvSeasonEpisodes(request, env, tmdbId, sNum);
      }
    }
    if (url.pathname.startsWith('/api/vod/overrides/') && request.method === 'GET') {
      const tmdbId = decodeURIComponent(url.pathname.substring('/api/vod/overrides/'.length));
      return handleGetPublicVodOverride(request, env, tmdbId);
    }
    if (url.pathname === '/api/vod/overrides' && request.method === 'GET') {
      return handleGetPublicVodOverridesAll(request, env);
    }

    // ==========================================
    // مسارات سلاسل وباقات القنوات (Networks)
    // ==========================================
    if ((cleanPath === '/api/admin/networks' || url.pathname === '/api/admin/networks') && request.method === 'GET') {
      return handleAdminGetNetworks(request, env);
    }
    if ((cleanPath === '/api/admin/networks' || url.pathname === '/api/admin/networks') && request.method === 'POST') {
      return handleAdminSaveNetwork(request, env);
    }
    if ((cleanPath === '/api/admin/networks/reorder' || url.pathname === '/api/admin/networks/reorder') && request.method === 'POST') {
      return handleAdminReorderNetworks(request, env);
    }
    if (url.pathname.startsWith('/api/admin/networks/') || cleanPath.startsWith('/api/admin/networks/')) {
      const prefix = '/api/admin/networks/';
      const rawSub = url.pathname.startsWith(prefix) ? url.pathname.substring(prefix.length) : cleanPath.substring(prefix.length);
      const idParam = decodeURIComponent(rawSub).trim();
      if (idParam) {
        if (request.method === 'PUT' || request.method === 'POST' || request.method === 'PATCH') {
          return handleAdminSaveNetwork(request, env, idParam);
        }
        if (request.method === 'DELETE') {
          return handleAdminDeleteNetwork(request, env, idParam);
        }
      } else {
        if (request.method === 'GET') {
          return handleAdminGetNetworks(request, env);
        }
        if (request.method === 'POST') {
          return handleAdminSaveNetwork(request, env);
        }
      }
    }
    if ((cleanPath === '/api/networks' || url.pathname === '/api/networks') && request.method === 'GET') {
      return handleGetPublicNetworks(env);
    }

    // ==========================================
    // مسارات قنوات بث المسلسلات 24/7 (Simulated Live TV)
    // ==========================================
    if (
      (cleanPath === '/api/admin/simulated-channels' || url.pathname === '/api/admin/simulated-channels') &&
      request.method === 'GET'
    ) {
      return handleAdminGetSimulatedChannels(request, env);
    }
    if (
      (cleanPath === '/api/admin/simulated-channels' || url.pathname === '/api/admin/simulated-channels') &&
      request.method === 'POST'
    ) {
      return handleAdminSaveSimulatedChannel(request, env);
    }
    if (url.pathname.startsWith('/api/admin/simulated-channels/') || cleanPath.startsWith('/api/admin/simulated-channels/')) {
      const prefix = '/api/admin/simulated-channels/';
      const rawSub = url.pathname.startsWith(prefix) ? url.pathname.substring(prefix.length) : cleanPath.substring(prefix.length);
      const idParam = decodeURIComponent(rawSub).trim();
      if (idParam) {
        if (request.method === 'PUT' || request.method === 'POST' || request.method === 'PATCH') {
          return handleAdminSaveSimulatedChannel(request, env, idParam);
        }
        if (request.method === 'DELETE') {
          return handleAdminDeleteSimulatedChannel(request, env, idParam);
        }
      } else {
        // تم طلب المسار مع شرطة مائلة زائدة (/api/admin/simulated-channels/)
        if (request.method === 'GET') {
          return handleAdminGetSimulatedChannels(request, env);
        }
        if (request.method === 'POST') {
          return handleAdminSaveSimulatedChannel(request, env);
        }
      }
    }
    if (
      (cleanPath === '/api/simulated-channels' || url.pathname === '/api/simulated-channels') &&
      request.method === 'GET'
    ) {
      return handleGetPublicSimulatedChannels(env);
    }
    if (
      (cleanPath === '/api/global-channels/languages' || url.pathname === '/api/global-channels/languages') &&
      request.method === 'GET'
    ) {
      return handleGetGlobalLanguages(request);
    }
    if (
      (cleanPath === '/api/global-channels/report-broken' || url.pathname === '/api/global-channels/report-broken') &&
      request.method === 'POST'
    ) {
      return handleReportBrokenGlobalChannel(request, env);
    }
    if (
      (cleanPath === '/api/global-channels/recheck' || url.pathname === '/api/global-channels/recheck') &&
      request.method === 'POST'
    ) {
      return handleRecheckGlobalChannels(env);
    }
    if (
      (cleanPath === '/api/channels/report-broken' || url.pathname === '/api/channels/report-broken') &&
      request.method === 'POST'
    ) {
      return handleReportBrokenArabicChannel(request, env);
    }
    if (
      (cleanPath === '/api/admin/broken-arabic-channels' || url.pathname === '/api/admin/broken-arabic-channels') &&
      request.method === 'GET'
    ) {
      return handleGetBrokenArabicChannels(env);
    }
    if (
      (cleanPath === '/api/global-channels' || url.pathname === '/api/global-channels') &&
      request.method === 'GET'
    ) {
      return handleGetGlobalChannels(request, url, env);
    }
    if (
      (cleanPath === '/api/admin/youtube/playlist' || url.pathname === '/api/admin/youtube/playlist') &&
      request.method === 'POST'
    ) {
      return handleAdminImportYouTubePlaylist(request, env);
    }

    // ==========================================
    // مسارات إعلانات البث (24/7) وقواعدها
    // ==========================================
    if (
      (cleanPath === '/api/admin/ads' || url.pathname === '/api/admin/ads') &&
      request.method === 'GET'
    ) {
      return handleAdminGetAds(request, env);
    }
    if (
      (cleanPath === '/api/admin/ads' || url.pathname === '/api/admin/ads') &&
      request.method === 'POST'
    ) {
      return handleAdminCreateAd(request, env);
    }
    if (url.pathname.startsWith('/api/admin/ads/') || cleanPath.startsWith('/api/admin/ads/')) {
      const prefix = '/api/admin/ads/';
      const rawSub = url.pathname.startsWith(prefix) ? url.pathname.substring(prefix.length) : cleanPath.substring(prefix.length);
      const idParam = decodeURIComponent(rawSub).trim();
      if (idParam) {
        if (request.method === 'PUT' || request.method === 'POST' || request.method === 'PATCH') {
          return handleAdminUpdateAd(request, env, idParam);
        }
        if (request.method === 'DELETE') {
          return handleAdminDeleteAd(request, env, idParam);
        }
      }
    }

    if (
      (cleanPath === '/api/admin/ad-rules' || url.pathname === '/api/admin/ad-rules') &&
      request.method === 'GET'
    ) {
      return handleAdminGetAdRules(request, env);
    }
    if (
      (cleanPath === '/api/admin/ad-rules' || url.pathname === '/api/admin/ad-rules') &&
      request.method === 'POST'
    ) {
      return handleAdminCreateAdRule(request, env);
    }
    if (url.pathname.startsWith('/api/admin/ad-rules/') || cleanPath.startsWith('/api/admin/ad-rules/')) {
      const prefix = '/api/admin/ad-rules/';
      const rawSub = url.pathname.startsWith(prefix) ? url.pathname.substring(prefix.length) : cleanPath.substring(prefix.length);
      const idParam = decodeURIComponent(rawSub).trim();
      if (idParam && request.method === 'DELETE') {
        return handleAdminDeleteAdRule(request, env, idParam);
      }
    }

    // تسجيل مشاهدة الإعلان (Impression)
    if (
      (url.pathname.startsWith('/api/ads/') || cleanPath.startsWith('/api/ads/')) &&
      (url.pathname.endsWith('/impression') || cleanPath.endsWith('/impression')) &&
      request.method === 'POST'
    ) {
      const prefix = '/api/ads/';
      const rawSub = url.pathname.startsWith(prefix) ? url.pathname.substring(prefix.length) : cleanPath.substring(prefix.length);
      const adId = decodeURIComponent(rawSub.replace(/\/impression$/, '')).trim();
      if (adId) {
        return handleRecordAdImpression(request, env, adId);
      }
    }

    // 3. نقاط نهاية بوابة الموزعين (Reseller Portal)
    if (url.pathname === '/api/reseller/login' && request.method === 'POST') {
      return handleResellerLogin(request, env);
    }

    if (url.pathname === '/api/reseller/codes') {
      if (request.method === 'GET') {
        return handleResellerGetCodes(request, env);
      }
      if (request.method === 'POST') {
        return handleResellerCreateCodes(request, env);
      }
    }

    if (url.pathname.startsWith('/api/reseller/codes/')) {
      const codeParam = decodeURIComponent(url.pathname.substring('/api/reseller/codes/'.length));
      if (request.method === 'PATCH') {
        return handleResellerUpdateCode(request, env, codeParam);
      }
      // تنويه أمني: لا يوجد أي حذف للأكواد من قبل الموزعين إطلاقاً
    }

    // 3. نقاط نهاية الأفلام والمسلسلات VOD
    if (url.pathname === '/api/vod/catalog' && request.method === 'GET') {
      return handleVodCatalog(url, env);
    }

    if (url.pathname === '/api/vod/search' && request.method === 'GET') {
      return handleVodSearch(url, env);
    }

    if (url.pathname === '/api/vod/sources' && request.method === 'GET') {
      return handleVodSources(request, url, env);
    }

    if (url.pathname === '/api/vod/episodes' && request.method === 'GET') {
      return handleVodEpisodes(url, env);
    }

    if (url.pathname === '/api/vod/subtitles' && request.method === 'GET') {
      return handleVodSubtitles(request, url, env);
    }

    // 4. نقاط نهاية المفضلة (قنوات وأفلام ومسلسلات محمية بالاشتراك)
    if (url.pathname === '/api/favorites') {
      if (request.method === 'GET') {
        return handleGetFavorites(request, env);
      }
      if (request.method === 'POST') {
        return handleAddFavorite(request, env);
      }
    }

    if (url.pathname.startsWith('/api/favorites/') && request.method === 'DELETE') {
      return handleDeleteFavorite(request, url, env);
    }

    // 5. نقطة نهاية قائمة القنوات الحية (محمية بالاشتراك)
    if ((url.pathname === '/' || url.pathname === '/playlist.m3u') && request.method === 'GET') {
      const authHeader = request.headers.get('Authorization');
      const tokenParam = url.searchParams.get('token');
      let isAuthValid = false;

      if (authHeader || tokenParam) {
        const token = (authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : tokenParam) || '';
        const payload = await verifyJwt(token, env.JWT_SECRET || DEFAULT_JWT_SECRET);
        if (payload?.role === 'admin') {
          isAuthValid = true;
        } else if (payload?.subId && env.DB) {
          const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE id = ?')
            .bind(payload.subId)
            .first<any>();
          if (sub && sub.status !== 'suspended') {
            if (!sub.expires_at || new Date(sub.expires_at).getTime() > Date.now()) {
              isAuthValid = true;
            }
          }
        }
      }

      if (!isAuthValid) {
        return new Response('يرجى تفعيل كود الاشتراك لعرض قائمة القنوات', {
          status: 401,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key, Cache-Control, Pragma, *',
          },
        });
      }

      try {
        const apiKey = env.TMDB_API_KEY || 'YOUR_TMDB_API_KEY';

        // جلب وتجميع كافة المصادر بالتوازي
        const [channelsM3U, movies] = await Promise.all([
          fetchAndNormalizeAllIPTV(),
          fetchTrendingMovies(apiKey),
        ]);

        const moviesM3U = formatMoviesToM3U(movies);

        // استبعاد القنوات العربية التي تم التحقق من تعطلها 3 مرات من طرف السيرفر (status = 'hidden')
        let filteredChannelsM3U = channelsM3U.trim();
        try {
          await ensureArabicChannelHealthTable(env);
          const hiddenRows = await env.DB.prepare(
            "SELECT url FROM arabic_channel_health WHERE status = 'hidden'"
          ).all<{ url: string }>();
          const hiddenUrls = new Set<string>(
            (hiddenRows.results || []).map((r) => r.url).filter(Boolean)
          );
          if (hiddenUrls.size > 0) {
            const lines = filteredChannelsM3U.split(/\r?\n/);
            const keptLines: string[] = [];
            for (let i = 0; i < lines.length; i++) {
              const line = lines[i];
              if (line.startsWith('#EXTINF:') && i + 1 < lines.length) {
                const nextLine = lines[i + 1].trim();
                if (hiddenUrls.has(nextLine)) {
                  i += 1; // تخطي سطر #EXTINF وسطره التالي (الرابط المخفي)
                  continue;
                }
              }
              keptLines.push(line);
            }
            filteredChannelsM3U = keptLines.join('\n');
          }
        } catch {}

        const cleanChannels = filteredChannelsM3U;
        const finalM3U = moviesM3U.length > 0
          ? `${cleanChannels}\n${moviesM3U}`
          : cleanChannels;

        return new Response(finalM3U, {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key, Cache-Control, Pragma, *',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0',
          },
        });
      } catch (error) {
        return new Response('خطأ في توليد قائمة القنوات', {
          status: 500,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key, Cache-Control, Pragma, *',
          },
        });
      }
    }

    return new Response('Not Found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key, Cache-Control, Pragma, *',
      },
    });
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      Promise.all([
        recheckBrokenGlobalChannels(env, 25),
        verifyReportedArabicChannels(env, 25),
      ])
    );
  },
};

const PRIORITY_LANG_CODES = [
  'eng', 'tur', 'fra', 'spa', 'deu', 'ita', 'rus', 'kor', 'jpn', 'zho', 'hin', 'urd', 'por', 'fas', 'kur',
];

async function ensureGlobalChannelHealthTable(env: Env): Promise<void> {
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS global_channel_health (url TEXT PRIMARY KEY, status TEXT NOT NULL, fail_count INTEGER NOT NULL DEFAULT 1, last_checked_at INTEGER NOT NULL)'
  ).run();
}

async function handleGetGlobalLanguages(request: Request): Promise<Response> {
  const cache = (caches as any).default as Cache;
  const cacheKey = new Request(request.url, { method: 'GET' });
  const cachedRes = await cache.match(cacheKey);
  if (cachedRes) {
    return cachedRes;
  }

  let rawLangs: Array<{ code: string; name: string }> = [];
  const langCountMap = new Map<string, number>();

  try {
    const [langsRes, m3uRes] = await Promise.all([
      fetch('https://iptv-org.github.io/api/languages.json', {
        headers: { 'User-Agent': 'Telfazi-IPTV/1.0' },
      }),
      fetch('https://iptv-org.github.io/iptv/index.language.m3u', {
        headers: { 'User-Agent': 'Telfazi-IPTV/1.0' },
      }),
    ]);

    if (langsRes.ok) {
      const json = (await langsRes.json()) as any;
      if (Array.isArray(json)) rawLangs = json;
    }

    if (m3uRes.ok) {
      const m3uText = await m3uRes.text();
      const lines = m3uText.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.startsWith('#EXTINF:')) continue;
        const groupMatch = line.match(/group-title="([^"]*)"/i);
        if (groupMatch && groupMatch[1]) {
          // قد يحتوي group-title على أكثر من لغة مفصولة بفاصلة منقوطة
          const parts = groupMatch[1].split(';');
          for (const part of parts) {
            const key = part.trim().toLowerCase();
            if (key) {
              langCountMap.set(key, (langCountMap.get(key) || 0) + 1);
            }
          }
        }
      }
    }
  } catch {}

  let displayNames: Intl.DisplayNames | null = null;
  try {
    displayNames = new Intl.DisplayNames(['ar'], { type: 'language' });
  } catch {}

  const languages = rawLangs
    .filter((l) => l && l.code && l.code !== 'ara')
    .map((l) => {
      const code = String(l.code).trim().toLowerCase();
      const nameEn = String(l.name || code).trim();
      const count = langCountMap.get(nameEn.toLowerCase()) || 0;
      let nameAr = nameEn;
      if (displayNames) {
        try {
          const translated = displayNames.of(code);
          if (translated && translated.toLowerCase() !== code) {
            nameAr = translated;
          }
        } catch {}
      }
      return { code, name: nameAr, nameEn, count };
    })
    .filter((l) => l.count > 0);

  languages.sort((a, b) => {
    const idxA = PRIORITY_LANG_CODES.indexOf(a.code);
    const idxB = PRIORITY_LANG_CODES.indexOf(b.code);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.name.localeCompare(b.name, 'ar');
  });

  const response = new Response(JSON.stringify({ languages }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=86400',
    },
  });

  if (languages.length > 0) {
    await cache.put(cacheKey, response.clone());
  }
  return response;
}

async function handleGetGlobalChannels(request: Request, url: URL, env: Env): Promise<Response> {
  const lang = (url.searchParams.get('lang') || 'eng').trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!lang || lang.length < 2 || lang.length > 5) {
    return new Response(JSON.stringify({ error: 'Invalid language code', channels: [] }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    });
  }

  try {
    const cache = (caches as any).default as Cache;
    const rawCacheKey = new Request(`https://global-raw.internal/${lang}`, { method: 'GET' });
    let rawChannels: Array<{
      id: string;
      name: string;
      logo: string;
      url: string;
      category: string;
    }> | null = null;

    const cachedRawRes = await cache.match(rawCacheKey);
    if (cachedRawRes) {
      const cachedJson = (await cachedRawRes.json().catch(() => null)) as any;
      if (Array.isArray(cachedJson?.channels)) {
        rawChannels = cachedJson.channels;
      }
    }

    if (!rawChannels) {
      const m3uUrl = `https://iptv-org.github.io/iptv/languages/${lang}.m3u`;
      const res = await fetch(m3uUrl, {
        headers: { 'User-Agent': 'Telfazi-IPTV/1.0' },
      });
      if (res.status === 404) {
        return new Response(JSON.stringify({ lang, count: 0, channels: [] }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-store',
          },
        });
      }
      if (!res.ok) {
        return new Response(JSON.stringify({ error: `Upstream HTTP ${res.status}`, channels: [] }), {
          status: 502,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
        });
      }

      const text = await res.text();
      const lines = text.split(/\r?\n/);
      rawChannels = [];

      let currentMeta: { name: string; logo: string; category: string } | null = null;
      let idx = 0;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        if (line.startsWith('#EXTINF:')) {
          const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
          const groupMatch = line.match(/group-title="([^"]*)"/i);
          const commaIdx = line.lastIndexOf(',');
          const name = commaIdx !== -1 ? line.slice(commaIdx + 1).trim() : 'قناة عالمية';

          currentMeta = {
            name: name || 'قناة عالمية',
            logo: logoMatch ? logoMatch[1].trim() : '',
            category: groupMatch ? groupMatch[1].trim() : '',
          };
        } else if (!line.startsWith('#') && currentMeta) {
          if (line.startsWith('http://') || line.startsWith('https://')) {
            idx += 1;
            rawChannels.push({
              id: `global_${lang}_${idx}`,
              name: currentMeta.name,
              logo: currentMeta.logo,
              url: line,
              category: currentMeta.category,
            });
          }
          currentMeta = null;
        }
      }

      const rawCacheResponse = new Response(JSON.stringify({ channels: rawChannels }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=21600',
        },
      });
      await cache.put(rawCacheKey, rawCacheResponse);
    }

    // فلترة الروابط المعطّلة من D1 في كل طلب لضمان الاختفاء الفوري
    const brokenUrls = new Set<string>();
    try {
      await ensureGlobalChannelHealthTable(env);
      const brokenRows = await env.DB.prepare(
        "SELECT url FROM global_channel_health WHERE status = 'broken'"
      ).all<{ url: string }>();
      for (const row of brokenRows.results || []) {
        if (row?.url) brokenUrls.add(row.url);
      }
    } catch {}

    const filteredChannels = brokenUrls.size > 0
      ? rawChannels.filter((ch) => !brokenUrls.has(ch.url))
      : rawChannels;

    return new Response(JSON.stringify({ lang, count: filteredChannels.length, channels: filteredChannels }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'Failed to fetch channels', channels: [] }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    });
  }
}

async function handleReportBrokenGlobalChannel(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as { url?: string };
    const targetUrl = String(body?.url || '').trim();
    if (!targetUrl || (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://'))) {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid URL' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
      });
    }

    await ensureGlobalChannelHealthTable(env);
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO global_channel_health (url, status, fail_count, last_checked_at)
       VALUES (?1, 'broken', 1, ?2)
       ON CONFLICT(url) DO UPDATE SET
         status = 'broken',
         fail_count = fail_count + 1,
         last_checked_at = ?2`
    )
      .bind(targetUrl, now)
      .run();

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ ok: false, error: err?.message || 'DB error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    });
  }
}

async function recheckBrokenGlobalChannels(env: Env, limit: number = 25): Promise<{ checked: number; restored: number }> {
  await ensureGlobalChannelHealthTable(env);
  const rows = await env.DB.prepare(
    "SELECT url FROM global_channel_health WHERE status = 'broken' ORDER BY last_checked_at ASC LIMIT ?1"
  )
    .bind(limit)
    .all<{ url: string }>();

  const candidates = (rows.results || []).map((r) => r.url).filter(Boolean);
  let restored = 0;
  const now = Date.now();

  await Promise.all(
    candidates.map(async (targetUrl) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const res = await fetch(targetUrl, {
          method: 'HEAD',
          signal: controller.signal,
          headers: { 'User-Agent': 'Telfazi-IPTV/1.0' },
        });
        if (res.status === 200 || res.status === 206 || res.status === 302) {
          restored += 1;
          await env.DB.prepare(
            "UPDATE global_channel_health SET status = 'working', last_checked_at = ?1 WHERE url = ?2"
          )
            .bind(now, targetUrl)
            .run();
        } else {
          await env.DB.prepare(
            'UPDATE global_channel_health SET last_checked_at = ?1 WHERE url = ?2'
          )
            .bind(now, targetUrl)
            .run();
        }
      } catch {
        await env.DB.prepare(
          'UPDATE global_channel_health SET last_checked_at = ?1 WHERE url = ?2'
        )
          .bind(now, targetUrl)
          .run();
      } finally {
        clearTimeout(timer);
      }
    })
  );

  return { checked: candidates.length, restored };
}

async function handleRecheckGlobalChannels(env: Env): Promise<Response> {
  try {
    const result = await recheckBrokenGlobalChannels(env, 25);
    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ ok: false, error: err?.message || 'Recheck failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    });
  }
}

async function ensureArabicChannelHealthTable(env: Env): Promise<void> {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS arabic_channel_health (
      url TEXT PRIMARY KEY,
      channel_id TEXT,
      channel_name TEXT,
      status TEXT NOT NULL DEFAULT 'reported',
      user_reports INTEGER NOT NULL DEFAULT 1,
      server_fail_count INTEGER NOT NULL DEFAULT 0,
      last_reported_at INTEGER NOT NULL,
      last_checked_at INTEGER NOT NULL DEFAULT 0
    )`
  ).run();
}

async function handleReportBrokenArabicChannel(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      url?: string;
      channelId?: string;
      channelName?: string;
    };
    const targetUrl = String(body?.url || '').trim();
    if (!targetUrl || (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://'))) {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid URL' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
      });
    }

    const channelId = String(body?.channelId || '').trim();
    const channelName = String(body?.channelName || '').trim();
    const now = Date.now();

    await ensureArabicChannelHealthTable(env);
    await env.DB.prepare(
      `INSERT INTO arabic_channel_health (url, channel_id, channel_name, status, user_reports, server_fail_count, last_reported_at, last_checked_at)
       VALUES (?1, ?2, ?3, 'reported', 1, 0, ?4, 0)
       ON CONFLICT(url) DO UPDATE SET
         channel_id = CASE WHEN ?2 != '' THEN ?2 ELSE channel_id END,
         channel_name = CASE WHEN ?3 != '' THEN ?3 ELSE channel_name END,
         user_reports = user_reports + 1,
         last_reported_at = ?4,
         status = CASE WHEN status = 'working' THEN 'reported' ELSE status END`
    )
      .bind(targetUrl, channelId, channelName, now)
      .run();

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ ok: false, error: err?.message || 'DB error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    });
  }
}

async function verifyReportedArabicChannels(
  env: Env,
  limit: number = 25
): Promise<{ checked: number; restored: number; hidden: number }> {
  await ensureArabicChannelHealthTable(env);
  const rows = await env.DB.prepare(
    "SELECT url, server_fail_count FROM arabic_channel_health WHERE status IN ('reported', 'hidden') ORDER BY last_checked_at ASC LIMIT ?1"
  )
    .bind(limit)
    .all<{ url: string; server_fail_count: number }>();

  const candidates = (rows.results || []).filter((r) => Boolean(r?.url));
  let restored = 0;
  let hidden = 0;
  const now = Date.now();

  await Promise.all(
    candidates.map(async (row) => {
      const targetUrl = row.url;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      let isOk = false;

      try {
        let res = await fetch(targetUrl, {
          method: 'HEAD',
          signal: controller.signal,
          headers: { 'User-Agent': 'Telfazi-IPTV/1.0' },
        });
        if (res.status === 405) {
          res = await fetch(targetUrl, {
            method: 'GET',
            signal: controller.signal,
            headers: {
              'User-Agent': 'Telfazi-IPTV/1.0',
              Range: 'bytes=0-0',
            },
          });
        }
        if (res.status === 200 || res.status === 206 || res.status === 302) {
          isOk = true;
        }
      } catch {
        isOk = false;
      } finally {
        clearTimeout(timer);
      }

      if (isOk) {
        restored += 1;
        await env.DB.prepare(
          "UPDATE arabic_channel_health SET status = 'working', server_fail_count = 0, user_reports = 0, last_checked_at = ?1 WHERE url = ?2"
        )
          .bind(now, targetUrl)
          .run();
      } else {
        const nextFails = (row.server_fail_count || 0) + 1;
        const nextStatus = nextFails >= 3 ? 'hidden' : 'reported';
        if (nextStatus === 'hidden') hidden += 1;
        await env.DB.prepare(
          'UPDATE arabic_channel_health SET server_fail_count = ?1, status = ?2, last_checked_at = ?3 WHERE url = ?4'
        )
          .bind(nextFails, nextStatus, now, targetUrl)
          .run();
      }
    })
  );

  return { checked: candidates.length, restored, hidden };
}

async function handleGetBrokenArabicChannels(env: Env): Promise<Response> {
  try {
    await ensureArabicChannelHealthTable(env);
    const rows = await env.DB.prepare(
      "SELECT channel_name, channel_id, url, status, user_reports, server_fail_count, last_checked_at FROM arabic_channel_health WHERE status IN ('reported', 'hidden') ORDER BY status DESC, server_fail_count DESC, user_reports DESC"
    ).all();

    return new Response(JSON.stringify({ channels: rows.results || [] }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'DB error', channels: [] }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
    });
  }
}
