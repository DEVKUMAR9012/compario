import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';

const TRACKING_PARAM_EXACT = new Set([
  'ref',
  'ref_',
  'tag',
  'qid',
  'sr',
  'keywords',
  'lid',
  'marketplace',
  'sattr',
  'st',
  'otracker',
  'fm',
  'iid',
  'pd_rd_r',
  'pd_rd_w',
  'pd_rd_wg',
  'pf_rd_p',
  'pf_rd_r',
  'pf_rd_s',
  'pf_rd_t',
  'pf_rd_i',
  'gclid',
  'fbclid',
]);

const STORE_PATTERNS = [
  { match: (h) => h.includes('amazon.') || h === 'amzn.in' || h === 'amzn.to' || h.endsWith('.amzn.to'), name: 'Amazon' },
  { match: (h) => h.includes('flipkart.') || h === 'fkrt.it' || h.endsWith('.fkrt.it'), name: 'Flipkart' },
  { match: (h) => h.includes('croma.'), name: 'Croma' },
  { match: (h) => h.includes('reliancedigital.'), name: 'Reliance Digital' },
  { match: (h) => h.includes('myntra.'), name: 'Myntra' },
  { match: (h) => h.includes('ajio.'), name: 'Ajio' },
  { match: (h) => h.includes('tatacliq.'), name: 'Tata Cliq' },
  { match: (h) => h.includes('jiomart.'), name: 'JioMart' },
  { match: (h) => h.includes('vijaysales.'), name: 'Vijay Sales' },
  { match: (h) => h.includes('nykaa.'), name: 'Nykaa' },
  { match: (h) => h.includes('meesho.'), name: 'Meesho' },
  { match: (h) => h.includes('snapdeal.'), name: 'Snapdeal' },
  { match: (h) => h.includes('boat-lifestyle.'), name: 'boAt' },
  { match: (h) => h.includes('bigbasket.'), name: 'BigBasket' },
  { match: (h) => h.includes('titan.co.in') || h === 'titanworld.com', name: 'Titan' },
  { match: (h) => h.includes('sangeethamobiles.'), name: 'Sangeetha Mobiles' },
  { match: (h) => h.includes('poorvika.'), name: 'Poorvika' },
  { match: (h) => h.includes('tirabeauty.'), name: 'Tira' },
  { match: (h) => h.includes('healthkart.'), name: 'HealthKart' },
  { match: (h) => h.includes('1mg.'), name: 'Tata 1mg' },
  { match: (h) => h.includes('pepperfry.'), name: 'Pepperfry' },
  { match: (h) => h.includes('ikea.'), name: 'IKEA' },
  { match: (h) => h.includes('decathlon.'), name: 'Decathlon' },
  { match: (h) => h.includes('firstcry.'), name: 'FirstCry' },
  { match: (h) => h.includes('lenskart.'), name: 'Lenskart' },
  { match: (h) => h.includes('wakefit.'), name: 'Wakefit' },
  { match: (h) => h.includes('blinkit.'), name: 'Blinkit' },
  { match: (h) => h.includes('zepto'), name: 'Zepto' },
  { match: (h) => h.includes('crossword.'), name: 'Crossword' },
  { match: (h) => h.includes('cardekho.'), name: 'CarDekho' },
  { match: (h) => h.includes('carwale.'), name: 'CarWale' },
  { match: (h) => h.includes('bikewale.'), name: 'BikeWale' },
  { match: (h) => h.includes('bikedekho.'), name: 'BikeDekho' },
  { match: (h) => h.includes('zigwheels.'), name: 'ZigWheels' },
  { match: (h) => h.includes('91wheels.'), name: '91Wheels' },
  { match: (h) => h.includes('cars24.'), name: 'Cars24' },
  { match: (h) => h.includes('spinny.'), name: 'Spinny' },
  { match: (h) => h.includes('v3cars.'), name: 'V3Cars' },
  { match: (h) => h.includes('autocarindia.'), name: 'Autocar India' },
  { match: (h) => h.includes('olx.'), name: 'OLX India' },
  { match: (h) => h.includes('bajaao.'), name: 'Bajaao' },
  { match: (h) => h.includes('woodenstreet.'), name: 'Wooden Street' },
  { match: (h) => h.includes('urbanladder.'), name: 'Urban Ladder' },
  { match: (h) => h.includes('indiamart.'), name: 'IndiaMART' },
  { match: (h) => h.includes('royalenfield.'), name: 'Royal Enfield' },
  { match: (h) => h.includes('marutisuzuki.'), name: 'Maruti Suzuki' },
  { match: (h) => h.includes('hindustantimes.'), name: 'HT Auto' },
];

const NAMED_HTML_ENTITIES = {
  amp: '&',
  apos: "'",
  copy: '©',
  euro: '€',
  gt: '>',
  hellip: '…',
  ldquo: '“',
  lsquo: '‘',
  lt: '<',
  mdash: '—',
  middot: '·',
  nbsp: ' ',
  ndash: '–',
  quot: '"',
  reg: '®',
  rdquo: '”',
  rsquo: '’',
  trade: '™',
};

/** Decode common HTML entities and repair scraper text that arrived as UTF-8 decoded as Latin-1. */
export function sanitizeScrapedText(value) {
  let text = String(value ?? '');

  for (let pass = 0; pass < 2; pass += 1) {
    text = text.replace(/&(#(?:x[\da-f]+|\d+)|[a-z][a-z\d]+);/gi, (entity, code) => {
      if (code[0] === '#') {
        const isHex = code[1]?.toLowerCase() === 'x';
        const point = Number.parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10);
        if (Number.isInteger(point) && point > 0 && point <= 0x10ffff) {
          try {
            return String.fromCodePoint(point);
          } catch {
            return entity;
          }
        }
        return entity;
      }
      return NAMED_HTML_ENTITIES[code.toLowerCase()] ?? entity;
    });
  }

  for (let pass = 0; pass < 2 && /[ÃÂâ€]/.test(text); pass += 1) {
    const repaired = text.replace(/[\u0020-\u00ff]+/g, (segment) => {
      if (!/[ÃÂâ€]/.test(segment)) return segment;
      const candidate = Buffer.from(segment, 'latin1').toString('utf8');
      const markerCount = (value) => (value.match(/[ÃÂâ€]/g) || []).length;
      return candidate.includes('\uFFFD') || markerCount(candidate) >= markerCount(segment)
        ? segment
        : candidate;
    });
    if (repaired === text) break;
    text = repaired;
  }

  return text
    .replace(/\u00c2(?=\s|$)/g, '')
    .replace(/[\u00a0\u200b-\u200d\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFC');
}

export function isExcludedInternationalDomain(rawUrl, storeName = '') {
  const cleanStore = String(storeName || '').trim().toLowerCase();
  if (
    cleanStore &&
    (/\bdesertcart\b/.test(cleanStore) ||
      /\bubuy\b/.test(cleanStore) ||
      /\bmygsm\b/.test(cleanStore) ||
      /\betoren\b/.test(cleanStore) ||
      /\.(ae|sa)\b/.test(cleanStore))
  ) {
    return true;
  }

  let host;
  try {
    host = new URL(String(rawUrl || '')).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return true;
  }

  return (
    host.endsWith('.ae') ||
    host.endsWith('.sa') ||
    /(^|\.)mygsm\.me$/.test(host) ||
    /(^|\.)etoren\.com$/.test(host) ||
    /(^|\.)desertcart\./.test(host) ||
    /(^|\.)ubuy\./.test(host)
  );
}

const DESKTOP_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-IN,en;q=0.9',
  'Cache-Control': 'no-cache',
};

const MAX_REDIRECTS = 8;
const FETCH_TIMEOUT_MS = 12_000;

export class ScrapeError extends Error {
  constructor(message, code, statusCode = 422, meta = {}) {
    super(message);
    this.name = 'ScrapeError';
    this.code = code;
    this.statusCode = statusCode;
    Object.assign(this, meta);
  }
}

// ─── URL VALIDATION & SSRF PROTECTION ────────────────────────────────────────

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function isPrivateIpv4(ip) {
  const n = ipv4ToInt(ip);
  if (n === null) return false;

  const first = (n >>> 24) & 0xff;
  const second = (n >>> 16) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8
  if (first === 10) return true; // 10.0.0.0/8
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10
  if (first === 127) return true; // 127.0.0.0/8
  if (first === 169 && second === 254) return true; // 169.254.0.0/16
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12
  if (first === 192 && second === 168) return true; // 192.168.0.0/16
  if (first >= 224) return true; // multicast / reserved
  return false;
}

export function isPrivateOrLoopbackIp(rawIp) {
  const ip = String(rawIp || '').replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const ipType = net.isIP(ip);
  if (ipType === 4) return isPrivateIpv4(ip);
  if (ipType === 6) {
    if (ip === '::1' || ip === '::') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 ULA
    if (/^fe[89ab]/.test(ip)) return true; // fe80::/10 link-local
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
      // Hex IPv4-mapped form e.g. ::ffff:7f00:1
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateIpv4(v4);
        }
      }
    }
    return false;
  }
  return false;
}

function isBlockedHostname(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIP(host)) {
    return isPrivateOrLoopbackIp(host);
  }
  return false;
}

export function validateProductUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new ScrapeError('Please provide a product URL.', 'INVALID_URL', 400);
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ScrapeError('Please enter a valid http or https URL.', 'INVALID_URL', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ScrapeError('Only http and https URLs are supported.', 'INVALID_URL', 400);
  }

  if (parsed.username || parsed.password) {
    throw new ScrapeError('URLs containing credentials are not allowed.', 'INVALID_URL', 400);
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new ScrapeError(
      'Local, loopback, and private network URLs are blocked.',
      'SSRF_BLOCKED',
      400
    );
  }

  return parsed;
}

async function assertSafePublicAddress(hostname, dnsLookup = dns.lookup) {
  if (isBlockedHostname(hostname)) {
    throw new ScrapeError(
      'Local, loopback, and private network URLs are blocked.',
      'SSRF_BLOCKED',
      400
    );
  }
  if (net.isIP(hostname)) return;

  try {
    const records = await dnsLookup(hostname, { all: true });
    for (const record of records) {
      if (isPrivateOrLoopbackIp(record.address)) {
        throw new ScrapeError(
          'Resolved IP address belongs to a private or loopback range.',
          'SSRF_BLOCKED',
          400
        );
      }
    }
  } catch (err) {
    if (err instanceof ScrapeError) throw err;
    // Let fetch handle DNS lookup errors if offline or mocked
  }
}

// ─── CANONICALIZATION & STORE DETECTION ──────────────────────────────────────

export function detectStore(hostnameOrUrl) {
  let host = String(hostnameOrUrl || '').trim().toLowerCase();
  if (host.includes('://')) {
    try {
      host = new URL(host).hostname.toLowerCase();
    } catch {
      return 'Online Store';
    }
  }
  host = host.replace(/^www\./, '');

  for (const entry of STORE_PATTERNS) {
    if (entry.match(host)) return entry.name;
  }

  const stripped = host
    .replace(/^(www|m|shop|store|in)\./, '')
    .replace(/\.(co\.in|com\.au|co\.uk|com|in|org|net|io|shop|store)$/i, '');

  const primary = stripped.split('.')[0] || host;
  if (!primary) return 'Online Store';

  return primary
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function canonicalizeUrl(rawUrl) {
  const parsed = validateProductUrl(rawUrl);
  const host = parsed.hostname.toLowerCase();

  // Strip tracking parameters
  for (const key of Array.from(parsed.searchParams.keys())) {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_') || TRACKING_PARAM_EXACT.has(lower)) {
      parsed.searchParams.delete(key);
    }
  }

  parsed.hash = '';

  // Normalize Amazon ASIN URLs: /dp/ASIN or /gp/product/ASIN or /gp/aw/d/ASIN
  if (host.includes('amazon.')) {
    const asinMatch = parsed.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i);
    if (asinMatch) {
      const asin = asinMatch[1].toUpperCase();
      return `https://${host}/dp/${asin}`;
    }
    // Strip trailing /ref=... path segment on other Amazon URLs
    parsed.pathname = parsed.pathname.replace(/\/ref=[^/]*\/?$/, '');
  }

  parsed.searchParams.sort();
  return parsed.toString();
}

export function buildAffiliateUrl(rawUrl, store) {
  const clean = String(rawUrl || '').trim();
  if (!clean) return clean;

  const detectedStore = store || detectStore(clean);
  try {
    const parsed = new URL(clean);
    if (detectedStore === 'Amazon') {
      const tag = (process.env.AMAZON_AFFILIATE_TAG || '').trim();
      if (tag) {
        parsed.searchParams.set('tag', tag);
        return parsed.toString();
      }
    } else if (detectedStore === 'Flipkart') {
      const affid = (process.env.FLIPKART_AFFILIATE_ID || '').trim();
      if (affid) {
        parsed.searchParams.set('affid', affid);
        return parsed.toString();
      }
    }
  } catch {
    return clean;
  }
  return clean;
}

// ─── PARSING HELPERS ─────────────────────────────────────────────────────────

function parseScaledIndianNumber(rawNumber, scaleWord) {
  const numeric = Number(String(rawNumber || '').replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const scale = String(scaleWord || '').trim().toLowerCase();
  const isCompactLakh = scale === 'l';
  const multiplier = scale.startsWith('c')
    ? 10_000_000
    : scale.startsWith('l') && (!isCompactLakh || numeric < 500)
      ? 100_000
      : 1;
  const total = Math.round(numeric * multiplier);
  return Number.isFinite(total) && total > 0 ? total : null;
}

/**
 * Strict INR price parser for free-text web snippets: requires explicit currency symbol (₹/Rs/INR)
 * or Indian scale word (Lakh/Crore) so years/specs ("2026", "350cc") are never treated as prices.
 */
export function parseCurrencyAmount(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  }
  const text = String(raw || '').trim();
  if (!text) return null;

  // Match scaled ranges first (e.g. "Rs. 7.85 - 9.15 Lakh", "₹6.46 to 9.45 Lakh", "₹1.37L")
  const scaledRange =
    text.match(
      /(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d{1,3})?)\s*(?:(?:[-–—]|\bto\b)\s*(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,3})?\s*)?(crores?|cr\b|lakhs?|lacs?|l(?![a-z/]))/i
    ) ||
    text.match(
      /\b(\d[\d,]*(?:\.\d{1,3})?)\s*(?:(?:[-–—]|\bto\b)\s*\d[\d,]*(?:\.\d{1,3})?\s*)?(crores?|lakhs?|lacs?)\b/i
    );
  if (scaledRange) {
    return parseScaledIndianNumber(scaledRange[1], scaledRange[2]);
  }

  const currencyFirst = text.match(/(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d{1,3})?)/i);
  if (currencyFirst) {
    return parseScaledIndianNumber(currencyFirst[1], '');
  }

  return null;
}

export function parsePrice(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
  }
  const text = String(raw || '').trim();
  if (!text) return null;

  const strictScaled =
    text.match(
      /(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d{1,3})?)\s*(?:(?:[-–—]|\bto\b)\s*(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,3})?\s*)?(crores?|cr\b|lakhs?|lacs?|l(?![a-z/]))/i
    ) ||
    text.match(
      /\b(\d[\d,]*(?:\.\d{1,3})?)\s*(?:(?:[-–—]|\bto\b)\s*\d[\d,]*(?:\.\d{1,3})?\s*)?(crores?|lakhs?|lacs?)\b/i
    );
  if (strictScaled) {
    return parseScaledIndianNumber(strictScaled[1], strictScaled[2]);
  }

  const match = text.match(/(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
  if (!match) return null;

  return parseScaledIndianNumber(match[1], '');
}

function cleanText(text) {
  return sanitizeScrapedText(text);
}

function stripStoreTitleSuffix(title) {
  return cleanText(title)
    .replace(/\s*[:|-]\s*(Amazon\.in|Amazon\.com|Flipkart\.com|Flipkart|Croma|Reliance Digital|Myntra|Ajio|Tata CLiQ|JioMart|Vijay Sales|Nykaa|Snapdeal).*$/i, '')
    .replace(/^Buy\s+/i, '')
    .trim();
}

export function buildNormalizedName(title, brand = '') {
  let cleaned = cleanText(title)
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:with|free|limited|bank|exchange|offer|emi|new|latest)[^)]*\)/gi, ' ')
    .replace(/\b(?:with bank offer|limited time deal|free delivery|best price in india|online at best price|5g smartphone)\b/gi, ' ');

  const normBrand = cleanText(brand).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const tokens = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const result = [];
  if (normBrand) {
    for (const bt of normBrand.split(/\s+/)) {
      if (bt && !result.includes(bt)) result.push(bt);
    }
  }
  for (const t of tokens) {
    if (result[result.length - 1] === t) continue;
    if (normBrand && result.length <= normBrand.split(/\s+/).length && result.includes(t)) continue;
    result.push(t);
  }
  return result.slice(0, 12).join(' ').trim();
}

export function classifyCategory(title = '', url = '', contextText = '') {
  const text = `${title} ${url} ${contextText}`.toLowerCase();

  const rules = [
    {
      category: 'Accessories',
      pattern: /\b(chargers?|adapters?|power\s*banks?|usb[-\s]?c|hdmi|cables?|docks?|hubs?|cases?|covers?|tempered glass|screen guards?|mechanical keyboards?|gaming m(?:ouse|ice)|wireless m(?:ouse|ice)|portable ssds?|external ssds?|pen drives?|styluses)\b/,
    },
    {
      category: 'Tablets',
      pattern: /\b(ipads?|tablets?|galaxy tab|xiaomi pad|oneplus pad|lenovo tab|redmi pad|kindles?|e-?readers?|surface pro)\b/,
    },
    {
      category: 'Smart TVs',
      pattern: /\b(smart\s*tvs?|qled\s*tvs?|oled\s*tvs?|led\s*tvs?|4k\s*tvs?|google\s*tvs?|android\s*tvs?|televisions?|bravia|projectors?)\b/,
    },
    {
      category: 'Speakers & Audio',
      pattern: /\b(soundbars?|bluetooth speakers?|portable speakers?|party speakers?|home theatres?|subwoofers?|studio monitors?|echo dot|echo pop|alexa speakers?|marshall (?:emberton|acton|stanmore|willen)|jbl (?:flip|charge|boombox|partybox|go))\b/,
    },
    {
      category: 'PC Components',
      pattern: /\b(ryzen|intel core|processors?|cpus?|motherboards?|ddr[45]\s*ram|desktop ram|nvme|m\.2\s*ssd|internal ssds?|internal hdds?|power supply|smps|pc cabinets?|liquid coolers?|cpu coolers?|geforce|rtx\s*\d+|radeon|graphics cards?)\b/,
    },
    {
      category: 'Networking & Printers',
      pattern: /\b(wi-?fi\s*routers?|mesh wi-?fi|routers?|modems?|range extenders?|inktank|ecotank|laserjet|printers?|scanners?|webcams?|network switches?|nas drives?)\b/,
    },
    {
      category: 'Headphones',
      pattern: /\b(headphones?|earphones?|earbuds?|airpods|neckbands?|tws|headsets?|wh-?1000\w*|wf-?1000\w*|bose quietcomfort)\b/,
    },
    {
      category: 'Smartwatches',
      pattern: /\b(smartwatch(?:es)?|smart\s*watch(?:es)?|apple watch|galaxy watch|pixel watch|garmin|fitness bands?|amazfit)\b/,
    },
    {
      category: 'Laptops',
      pattern: /\b(laptops?|macbooks?|notebooks?|ultrabooks?|chromebooks?|thinkpad|ideapad|vivobook|zenbook|pavilion|inspiron|rog strix)\b/,
    },
    {
      category: 'Monitors',
      pattern: /\b(monitors?|ultrawides?|curved displays?|4k displays?|gaming displays?|ips panels?)\b/,
    },
    {
      category: 'Gaming',
      pattern: /\b(playstation|ps5|ps4|xbox|nintendo switch|steam deck|rog ally|gaming consoles?|dualsense|controllers?)\b/,
    },
    {
      category: 'Cameras',
      pattern: /\b(mirrorless|dslr|cameras?|gopro|insta360|action cams?|camcorders?|dji osmo|drones?|lenses?)\b/,
    },
    {
      category: 'Smartphones',
      pattern: /\b(iphones?|smartphones?|galaxy s\d+|galaxy a\d+|galaxy z|pixel \d+|oneplus \d+|oneplus nord|redmi|realme|poco|iqoo|vivo|oppo|nothing phone|motorola edge|moto g)\b/,
    },
    {
      category: 'Appliances',
      pattern: /\b(refrigerators?|double door fridge|washing\s*machines?|front load|top load|air\s*conditioners?|split\s*ac|inverter\s*ac|window\s*ac|dishwashers?|vacuum\s*cleaners?|robot\s*vacuums?|water\s*purifiers?|ro\s*purifiers?|air\s*purifiers?|geysers?|water heaters?|ceiling\s*fans?)\b/,
    },
    {
      category: 'Beauty',
      pattern: /\b(sunscreens?|moisturi[sz]ers?|face\s*serums?|niacinamide|vitamin\s*c\s*serum|face\s*wash(?:es)?|cleansers?|shampoos?|conditioners?|perfumes?|eau\s*de\s*parfum|deodorants?|trimmers?|beard\s*trimmers?|hair\s*dryers?|straighteners?|airwraps?|lipsticks?|foundations?|mascaras?|skincare|cosmetics?|body\s*lotions?|grooming\s*kits?)\b/,
    },
    {
      category: 'Books',
      pattern: /\b(paperbacks?|hardcovers?|atomic\s*habits|psychology\s*of\s*money|indian\s*polity|laxmikanth|ncert|novels?|fiction\s*books?|self[- ]help\s*books?|upsc|textbooks?|study\s*guides?|bestsellers?|stationery|fountain\s*pens?)\b/,
    },
    {
      category: 'Grocery',
      pattern: /\b(instant\s*coffee|coffee\s*powder|coffee\s*beans|nescafe|tata\s*tea|green\s*tea|almonds|cashews|walnuts|olive\s*oil|cooking\s*oil|mustard\s*oil|desi\s*ghee|basmati\s*rice|oats|muesli|peanut\s*butter|cornflakes|chocolates?|ferrero\s*rocher|detergents?|surf\s*excel|dishwash\s*gel|laundry\s*pods?|grocery)\b/,
    },
    {
      category: 'Sports',
      pattern: /\b(dumbbells?|barbells?|kettlebells?|treadmills?|exercise\s*bikes?|yoga\s*mats?|badminton\s*rackets?|shuttlecocks?|cricket\s*bats?|footballs?|basketballs?|bicycles?|mountain\s*bikes?|whey\s*protein|creatine|mass\s*gainer|skipping\s*ropes?|resistance\s*bands?|fitness\s*gear|sportswear)\b/,
    },
    {
      category: 'Fashion',
      pattern: /\b(t-?shirts?|polo\s*shirts?|shirts?|jeans|denim|trousers?|chinos|sneakers?|running\s*shoes?|casual\s*shoes?|formal\s*shoes?|shoes|sandals?|clogs?|crocs|loafers?|slippers?|kurtas?|kurtis?|sarees?|lehengas?|dresses|jackets?|hoodies?|sweatshirts?|apparel|footwear|handbags?|tote\s*bags?|backpacks?|luggage|suitcases?|sunglasses|belts|wallets?)\b/,
    },
    {
      category: 'Home & Kitchen',
      pattern: /\b(microwaves?|otg\s*ovens?|air\s*fryers?|mixer\s*grinders?|blenders?|juicers?|induction\s*cooktops?|rice\s*cookers?|coffee\s*makers?|pressure\s*cookers?|cookware|non-?stick\s*pans?|mattress(?:es)?|office\s*chairs?|study\s*desks?|study\s*tables?|recliners?|sofas?|wardrobes?)\b/,
    },
    {
      category: 'Bikes & Scooters',
      pattern: /\b(motorcycles?|motorbikes?|scooters?|scooty|two[- ]wheelers?|royal\s*enfield|hunter\s*350|classic\s*350|meteor\s*350|himalayan|bullet\s*350|yamaha\s*(?:r15|mt[- ]?15|fz)|ktm\s*(?:duke|rc)|bajaj\s*(?:pulsar|dominar|chetak)|tvs\s*(?:apache|jupiter|ntorq|raider|iqube)|honda\s*(?:activa|shine|cb\d+|sp\s*125)|hero\s*(?:splendor|xtreme|xoom)|ola\s*s1|ather\s*(?:450|rizta)|suzuki\s*(?:access|gixxer|burgman))\b/,
    },
    {
      category: 'Cars & Vehicles',
      pattern: /\b(cars?|suvs?|sedans?|hatchbacks?|ev\s*cars?|maruti\s*(?:suzuki\s*)?(?:swift|baleno|brezza|dzire|alto|wagonr|ertiga|fronx|grand\s*vitara)|hyundai\s*(?:creta|i20|verna|venue|exter)|tata\s*(?:punch|nexon|harrier|safari|altroz|tiago|curvv)|mahindra\s*(?:thar|scorpio|xuv\d*|bolero)|kia\s*(?:seltos|sonet|carens)|toyota\s*(?:fortuner|innova|hyryder)|honda\s*(?:city|amaze|elevate)|mg\s*(?:hector|comet|windsor)|skoda\s*(?:slavia|kushaq)|volkswagen\s*(?:virtus|taigun))\b/,
    },
    {
      category: 'Musical Instruments',
      pattern: /\b(guitars?|acoustic\s*guitars?|electric\s*guitars?|bass\s*guitars?|digital\s*pianos?|musical\s*keyboards?|ukuleles?|violins?|drum\s*kits?|cajons?|flutes?|harmoniums?|synthesizers?|studio\s*monitors?)\b/,
    },
  ];

  for (const rule of rules) {
    if (rule.pattern.test(text)) return rule.category;
  }
  return 'General';
}

function isAntiBotPage(html, title, statusCode = 200) {
  const lowerHtml = String(html || '').toLowerCase();
  const lowerTitle = String(title || '').toLowerCase();

  if (
    lowerHtml.includes('type the characters you see in this image') ||
    lowerHtml.includes('enter the characters you see below') ||
    lowerHtml.includes("sorry, we just need to make sure you're not a robot") ||
    lowerHtml.includes('api-services-support@amazon') ||
    lowerHtml.includes('cf-browser-verification') ||
    lowerHtml.includes('challenges.cloudflare.com') ||
    lowerTitle.includes('robot check') ||
    lowerTitle.includes('just a moment...') ||
    lowerTitle.includes('attention required!')
  ) {
    return true;
  }

  if ((statusCode === 403 || statusCode === 429) && !lowerHtml.includes('application/ld+json')) {
    return true;
  }
  return false;
}

// ─── JSON-LD EXTRACTION ──────────────────────────────────────────────────────

function isProductType(typeValue) {
  if (typeof typeValue === 'string') return typeValue.toLowerCase() === 'product';
  if (Array.isArray(typeValue)) {
    return typeValue.some((t) => typeof t === 'string' && t.toLowerCase() === 'product');
  }
  return false;
}

function findProductNode(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findProductNode(item);
      if (found) return found;
    }
    return null;
  }
  if (isProductType(node['@type'])) return node;
  if (Array.isArray(node['@graph'])) {
    const found = findProductNode(node['@graph']);
    if (found) return found;
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      const found = findProductNode(val);
      if (found) return found;
    }
  }
  return null;
}

function extractImagesFromJsonLd(imageField) {
  const out = [];
  const list = Array.isArray(imageField) ? imageField : [imageField];
  for (const item of list) {
    if (!item) continue;
    if (typeof item === 'string') out.push(item.trim());
    else if (typeof item === 'object') {
      const u = item.url || item.contentUrl || item['@id'];
      if (typeof u === 'string' && u.trim()) out.push(u.trim());
    }
  }
  return out.filter(Boolean);
}

function extractOfferFromJsonLd(offersField) {
  if (!offersField) return {};
  const list = Array.isArray(offersField) ? offersField : [offersField];
  const offer = list.find((o) => o && typeof o === 'object') || {};
  const nested = Array.isArray(offer.offers) ? offer.offers[0] || {} : {};
  const target = offer.price !== undefined || offer.lowPrice !== undefined ? offer : nested;

  const price = parsePrice(target.price ?? target.lowPrice ?? target.highPrice);
  const mrp = parsePrice(target.highPrice);
  const currency = typeof target.priceCurrency === 'string' ? target.priceCurrency.toUpperCase() : 'INR';
  const avail = String(target.availability || '').toLowerCase();
  const inStock = avail
    ? !avail.includes('outofstock') && !avail.includes('soldout') && !avail.includes('discontinued')
    : true;
  const seller =
    typeof target.seller === 'string'
      ? target.seller
      : typeof target.seller?.name === 'string'
        ? target.seller.name
        : '';

  return { price, mrp, currency, inStock, seller: cleanText(seller) };
}

function extractJsonLdLayer($) {
  let productNode = null;
  $('script[type="application/ld+json"]').each((_i, el) => {
    if (productNode) return;
    const raw = $(el).text().trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      productNode = findProductNode(parsed);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  });

  if (!productNode) return {};

  const title = cleanText(productNode.name);
  const brand = cleanText(
    typeof productNode.brand === 'string' ? productNode.brand : productNode.brand?.name
  );
  const images = extractImagesFromJsonLd(productNode.image);
  const offerData = extractOfferFromJsonLd(productNode.offers);
  const specs = {};

  if (Array.isArray(productNode.additionalProperty)) {
    for (const prop of productNode.additionalProperty) {
      if (Object.keys(specs).length >= 10) break;
      const k = cleanText(prop?.name);
      const v = cleanText(prop?.value);
      if (k && v && k.length <= 60 && v.length <= 150) {
        specs[k] = v;
      }
    }
  }

  return {
    title,
    brand,
    images,
    ...offerData,
    specs,
  };
}

// ─── STORE-SPECIFIC CSS EXTRACTION ───────────────────────────────────────────

function firstNonEmptyText($, selectors) {
  for (const sel of selectors) {
    const el = $(sel).first();
    const txt = cleanText(el.text());
    if (txt) return txt;
  }
  return '';
}

function firstValidPrice($, selectors) {
  for (const sel of selectors) {
    const nodes = $(sel);
    for (let i = 0; i < nodes.length; i += 1) {
      const p = parsePrice($(nodes[i]).text() || $(nodes[i]).attr('content'));
      if (p !== null) return p;
    }
  }
  return null;
}

function extractTableSpecs($, rowSelectors, specs) {
  for (const sel of rowSelectors) {
    $(sel).each((_i, row) => {
      if (Object.keys(specs).length >= 10) return;
      const cells = $(row).find('th, td');
      if (cells.length >= 2) {
        const key = cleanText($(cells[0]).text()).replace(/:$/, '');
        const val = cleanText($(cells[1]).text());
        if (key && val && key.length <= 60 && val.length <= 150 && !specs[key]) {
          specs[key] = val;
        }
      }
    });
  }
}

function extractStoreLayer($, store) {
  const specs = {};
  let title = '';
  let price = null;
  let mrp = null;
  let brand = '';
  let seller = '';
  let inStock = true;
  const images = [];

  if (store === 'Amazon') {
    title = firstNonEmptyText($, ['#productTitle', 'h1#title span', 'h1#title']);
    price = firstValidPrice($, [
      '#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen',
      '#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price) .a-offscreen',
      '.priceToPay .a-offscreen',
      '.a-price:not(.a-text-price) .a-offscreen',
      '.a-price:not(.a-text-price) .a-price-whole',
      '#priceblock_ourprice',
      '#priceblock_dealprice',
      '#priceblock_saleprice',
    ]);
    mrp = firstValidPrice($, [
      '.basisPrice .a-text-price .a-offscreen',
      '.a-text-price .a-offscreen',
      '#priceblock_strikeprice',
    ]);

    const imgEl = $('#landingImage, #imgBlkFront, .imgTagWrapper img').first();
    const imgUrl = imgEl.attr('data-old-hires') || imgEl.attr('src');
    if (imgUrl) images.push(imgUrl.trim());

    const byline = firstNonEmptyText($, ['#bylineInfo', 'tr.po-brand td.a-span9']);
    brand = byline
      .replace(/^Visit the\s+/i, '')
      .replace(/\s+Store$/i, '')
      .replace(/^Brand:\s*/i, '')
      .trim();

    seller = firstNonEmptyText($, ['#sellerProfileTriggerId', '#merchant-info']);
    const availText = firstNonEmptyText($, ['#availability span', '#outOfStock']).toLowerCase();
    if (availText && (availText.includes('currently unavailable') || availText.includes('out of stock'))) {
      inStock = false;
    }

    extractTableSpecs(
      $,
      [
        '#productDetails_techSpec_section_1 tr',
        '#productDetails_detailBullets_sections1 tr',
        'table.a-keyvalue tr',
        'table.a-normal tr',
      ],
      specs
    );
    if (Object.keys(specs).length === 0) {
      $('#feature-bullets li span.a-list-item').each((idx, el) => {
        if (Object.keys(specs).length >= 6) return;
        const bullet = cleanText($(el).text());
        if (bullet && bullet.length <= 150) {
          specs[`Highlight ${idx + 1}`] = bullet;
        }
      });
    }
  } else if (store === 'Flipkart') {
    title = firstNonEmptyText($, ['span.VU-ZEz', 'span.B_NuCI', 'h1._6EBuvT', 'h1']);
    price = firstValidPrice($, ['div.Nx9bqj.CxhGGd', 'div.Nx9bqj', 'div._30jeq3._16Jk6d', 'div._30jeq3']);
    mrp = firstValidPrice($, ['div.yRaY8j', 'div._3I9_wc._2p6lqe']);
    const imgUrl = $('img.DByuf4, img._0DkuPH, img._396cs4').first().attr('src');
    if (imgUrl) images.push(imgUrl.trim());
    seller = firstNonEmptyText($, ['#sellerName span']);
    const bodyText = cleanText($('body').text()).toLowerCase();
    if (bodyText.includes('currently out of stock') || bodyText.includes('sold out')) {
      inStock = false;
    }
    extractTableSpecs($, ['table._0ZhAN9 tr', 'div._1UhVsV tr', 'table tr'], specs);
  } else if (store === 'Croma') {
    title = firstNonEmptyText($, ['h1.pd-title', 'h1']);
    price = firstValidPrice($, ['.new-price .amount', '[data-testid="new-price"]', '.pdp-price']);
    mrp = firstValidPrice($, ['.old-price .amount']);
    const imgUrl = $('.pdp-gallery img, .product-image img').first().attr('src');
    if (imgUrl) images.push(imgUrl.trim());
    extractTableSpecs($, ['.cp-specification tr', 'table tr'], specs);
  } else if (store === 'Reliance Digital') {
    title = firstNonEmptyText($, ['h1.pdp__title', 'h1']);
    price = firstValidPrice($, ['.pdp__offerPrice', '.OfferPrice', '[itemprop="price"]']);
    mrp = firstValidPrice($, ['.pdp__mrpPrice']);
    const imgUrl = $('.pdp__main-image img, img.pdp-image').first().attr('src');
    if (imgUrl) images.push(imgUrl.trim());
    extractTableSpecs($, ['.pdp__specification tr', 'table tr'], specs);
  } else if (store === 'Myntra') {
    title = firstNonEmptyText($, ['h1.pdp-name', 'h1.pdp-title', 'h1']);
    brand = firstNonEmptyText($, ['h1.pdp-title']);
    price = firstValidPrice($, ['.pdp-price strong', '.pdp-price']);
    mrp = firstValidPrice($, ['.pdp-mrp s', '.pdp-mrp']);
    const imgUrl = $('.image-grid-image').first().attr('style')?.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
    if (imgUrl) images.push(imgUrl.trim());
  } else {
    title = firstNonEmptyText($, ['h1[itemprop="name"]', 'h1.product-title', 'h1']);
    price = firstValidPrice($, ['[itemprop="price"]', '.product-price', '.price']);
    extractTableSpecs($, ['table tr'], specs);
  }

  return { title, price, mrp, brand, seller, inStock, images, specs };
}

// ─── META / OPENGRAPH EXTRACTION ─────────────────────────────────────────────

function extractMetaLayer($) {
  const title = stripStoreTitleSuffix(
    $('meta[property="og:title"]').attr('content') ||
      $('meta[name="twitter:title"]').attr('content') ||
      $('title').text()
  );

  const ogImage =
    $('meta[property="og:image"]').attr('content') ||
    $('meta[name="twitter:image"]').attr('content') ||
    '';

  const price =
    parsePrice($('meta[property="product:price:amount"]').attr('content')) ||
    parsePrice($('meta[property="og:price:amount"]').attr('content')) ||
    parsePrice($('meta[itemprop="price"]').attr('content'));

  const currency = cleanText(
    $('meta[property="product:price:currency"]').attr('content') ||
      $('meta[property="og:price:currency"]').attr('content') ||
      'INR'
  ).toUpperCase();

  const brand = cleanText(
    $('meta[property="product:brand"]').attr('content') ||
      $('meta[itemprop="brand"]').attr('content')
  );

  return {
    title,
    images: ogImage ? [ogImage.trim()] : [],
    price,
    currency: currency || 'INR',
    brand,
  };
}

export function extractSpecsFromTitle(title = '', _category = '') {
  const raw = cleanText(title);
  if (!raw) return {};

  const out = {};

  // Match paired RAM + Storage (e.g., "8GB + 128GB", "16GB RAM, 512GB SSD")
  const ramExplicit = raw.match(/\b(\d{1,2})\s*GB\s*(?:RAM|Memory|Unified Memory)\b/i);
  const ramPlusMatch = raw.match(/\b(\d{1,2})\s*GB\s*[+/]\s*(\d{2,4}\s*(?:GB|TB))\b/i);
  if (ramExplicit) {
    out.RAM = `${ramExplicit[1]} GB`;
  } else if (ramPlusMatch) {
    out.RAM = `${ramPlusMatch[1]} GB`;
    out.Storage = ramPlusMatch[2].replace(/^(\d+)\s*(GB|TB)$/i, (_, n, u) => `${n} ${u.toUpperCase()}`);
  }

  if (!out.Storage) {
    const storageMatches = Array.from(raw.matchAll(/\b(64|128|256|512|1024)\s*GB\b|\b(1|2|4)\s*TB\b/gi));
    if (storageMatches.length > 0) {
      const m = storageMatches[storageMatches.length - 1];
      out.Storage = m[0].replace(/^(\d+)\s*(GB|TB)$/i, (_, n, u) => `${n} ${u.toUpperCase()}`);
    }
  }

  // Screen / Display size e.g. 6.7-inch, 27", 15.6 inch
  const displayMatch = raw.match(/\b(\d{1,2}(?:\.\d{1,2})?)\s*(?:-?\s*inch(?:es)?|"|”)\b/i);
  if (displayMatch) {
    out.Display = `${displayMatch[1]}"`;
  }

  // Resolution e.g. 4K UHD, QHD+, FHD+, Full HD
  const resMatch = raw.match(/\b(4K\s*UHD|4K|UHD|WQHD\+?|QHD\+?|FHD\+?|Full\s*HD|Retina|Liquid Retina|Super Retina XDR|AMOLED|LTPO AMOLED|OLED|IPS)\b/i);
  if (resMatch) {
    out.Display = out.Display ? `${out.Display} ${resMatch[1]}` : resMatch[1];
  }

  // Refresh Rate
  const hzMatch = raw.match(/\b(60|90|120|144|165|180|240)\s*Hz\b/i);
  if (hzMatch) {
    out['Refresh Rate'] = `${hzMatch[1]}Hz`;
  }

  // Chipset / Processor
  const cpuMatch = raw.match(
    /\b(Apple\s*M[1-5](?:\s*(?:Pro|Max|Ultra))?|A1[4-9]\s*(?:Pro\s*)?Bionic|Snapdragon\s+[4678]\s*(?:s\s*)?Gen\s*\d+|Snapdragon\s+\d{3}|Exynos\s+\d{4}[a-z]?|MediaTek\s+Dimensity\s+\d{3,4}[a-z0-9\s]*|Dimensity\s+\d{3,4}[a-z]?|Intel\s*Core\s*(?:Ultra\s*\d+|i[3579](?:-\d{4,5}[A-Z]*)?)|AMD\s*Ryzen\s*[3579]\s*(?:\d{4}[A-Z]*)?)\b/i
  );
  if (cpuMatch) {
    out.Processor = cleanText(cpuMatch[1]);
  }

  // Battery mAh / Hours
  const batteryMah = raw.match(/\b([3-9]\d{3})\s*mAh\b/i);
  const batteryHr = raw.match(/\b(\d{1,3})\s*(?:Hrs?|Hours?)\s*(?:Playback|Battery|Backup)?\b/i);
  if (batteryMah) {
    out.Battery = `${batteryMah[1]} mAh`;
  } else if (batteryHr && Number(batteryHr[1]) <= 120) {
    out.Battery = `${batteryHr[1]} Hours`;
  }

  // Connectivity
  const connTokens = [];
  if (/\b5G\b/i.test(raw)) connTokens.push('5G');
  const btMatch = raw.match(/\bBluetooth\s*(?:v?\d(?:\.\d)?)?\b/i);
  if (btMatch) connTokens.push(cleanText(btMatch[0]));
  if (/\bANC\b|Active Noise Cancel/i.test(raw)) connTokens.push('Active Noise Cancellation');
  if (connTokens.length > 0) {
    out.Connectivity = connTokens.join(', ');
  }

  return out;
}

function extractBankOffers($, store) {
  const containers =
    store === 'Amazon'
      ? '#itembox-InstantBankDiscount, #sopp_feature_div, #promoPriceBlockMessage_feature_div, #tradeInInstantSavings'
      : store === 'Flipkart'
        ? '._3j4Zjq, .k91u4s, .I\\+eqAE'
        : '.bank-offer, .offer-list li';

  const seen = new Set();
  const offers = [];
  $(containers).each((_i, el) => {
    if (offers.length >= 4) return;
    const txt = cleanText($(el).text());
    if (!txt || txt.length < 12 || txt.length > 220) return;
    if (!/\b(HDFC|ICICI|SBI|Axis|Kotak|Citibank|HSBC|RBL|American Express|Bank|EMI|Exchange|SuperCoin|Cashback)\b/i.test(txt)) {
      return;
    }
    const bankMatch = txt.match(/\b(HDFC|ICICI|SBI|Axis|Kotak|HSBC|OneCard|No-Cost EMI|Exchange)\b/i);
    const amountMatch = txt.match(/(?:₹|rs\.?|inr)\s*([\d,]+)/i);
    const discountValue = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : 0;
    const key = txt.slice(0, 80).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    offers.push({
      bank: bankMatch ? bankMatch[1] : store,
      title: txt.slice(0, 140),
      discountText: discountValue > 0 ? `-₹${discountValue.toLocaleString('en-IN')}` : '',
      discountValue: Number.isFinite(discountValue) && discountValue > 0 && discountValue <= 50000 ? discountValue : 0,
      maxDiscount: 0,
    });
  });
  return offers;
}

// ─── PUBLIC EXTRACTION & SCRAPING API ────────────────────────────────────────

export function parseProductHtml(html, finalUrl, statusCode = 200) {
  const canonicalUrl = canonicalizeUrl(finalUrl);
  const store = detectStore(canonicalUrl);
  const $ = cheerio.load(String(html || ''));
  const docTitle = cleanText($('title').text());

  if (isAntiBotPage(html, docTitle, statusCode)) {
    throw new ScrapeError(
      `${store} blocked automated access with an anti-bot or CAPTCHA check.`,
      'SCRAPE_BLOCKED',
      422,
      { store, canonicalUrl }
    );
  }

  const jsonLd = extractJsonLdLayer($);
  const storeCss = extractStoreLayer($, store);
  const meta = extractMetaLayer($);

  const title = stripStoreTitleSuffix(jsonLd.title || storeCss.title || meta.title);
  const price = jsonLd.price ?? storeCss.price ?? meta.price;
  const mrpCandidate = jsonLd.mrp ?? storeCss.mrp;
  const mrp = mrpCandidate && price && mrpCandidate > price ? mrpCandidate : undefined;
  const brand = cleanText(jsonLd.brand || storeCss.brand || meta.brand);
  const currency = jsonLd.currency || meta.currency || 'INR';
  const inStock = jsonLd.inStock !== undefined ? jsonLd.inStock : storeCss.inStock;
  const seller = cleanText(jsonLd.seller || storeCss.seller);

  const imageSet = new Set([
    ...(jsonLd.images || []),
    ...(storeCss.images || []),
    ...(meta.images || []),
  ]);
  const images = Array.from(imageSet).filter((u) => /^https?:\/\//i.test(u));
  const image = images[0] || '';

  const breadcrumbs = cleanText(
    $('#wayfinding-breadcrumbs_feature_div, .breadcrumb, nav[aria-label="breadcrumb"]').text()
  );
  const category = classifyCategory(title, canonicalUrl, breadcrumbs);
  const normalizedName = buildNormalizedName(title, brand);

  const rawSpecs = { ...(storeCss.specs || {}), ...(jsonLd.specs || {}) };
  const titleSpecs = extractSpecsFromTitle(title, category);
  const hasStorageKey = Object.keys(rawSpecs).some((k) => /storage/i.test(k));
  const hasRamKey = Object.keys(rawSpecs).some((k) => /\bram\b|\bmemory\b/i.test(k) && !/storage/i.test(k));
  for (const [k, v] of Object.entries(titleSpecs)) {
    if (k === 'Storage' && hasStorageKey) continue;
    if (k === 'RAM' && hasRamKey) continue;
    if (!rawSpecs[k]) {
      rawSpecs[k] = v;
    }
  }
  const cappedSpecs = Object.fromEntries(Object.entries(rawSpecs).slice(0, 12));
  const bankOffers = extractBankOffers($, store);

  if (!title || price === null) {
    throw new ScrapeError(
      `Could not extract product price from ${store}. The page may be dynamic or blocked.`,
      'PRICE_NOT_FOUND',
      422,
      { store, canonicalUrl }
    );
  }

  return {
    title,
    normalizedName,
    brand,
    category,
    image,
    images,
    specs: cappedSpecs,
    ...(mrp ? { mrp } : {}),
    ...(bankOffers.length > 0 ? { bankOffers } : {}),
    listing: {
      store,
      url: canonicalUrl,
      canonicalUrl,
      price,
      ...(mrp ? { mrp } : {}),
      currency,
      inStock,
      seller,
      shipping: '',
      lastCheckedAt: new Date(),
    },
  };
}

export async function resolveRedirectsSafely(
  rawUrl,
  { fetchImpl = globalThis.fetch, dnsLookup = dns.lookup } = {}
) {
  let currentUrl = validateProductUrl(rawUrl).toString();
  await assertSafePublicAddress(new URL(currentUrl).hostname, dnsLookup);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response;
    try {
      response = await fetchImpl(currentUrl, {
        method: 'GET',
        headers: DESKTOP_HEADERS,
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new ScrapeError('Timed out waiting for store page response.', 'FETCH_TIMEOUT', 504, {
          store: detectStore(currentUrl),
          canonicalUrl: canonicalizeUrl(currentUrl),
        });
      }
      throw new ScrapeError(`Failed to fetch URL: ${err.message}`, 'FETCH_FAILED', 502, {
        store: detectStore(currentUrl),
        canonicalUrl: canonicalizeUrl(currentUrl),
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers?.get?.('location');
      if (!location) break;
      const nextUrl = new URL(location, currentUrl).toString();
      validateProductUrl(nextUrl);
      await assertSafePublicAddress(new URL(nextUrl).hostname, dnsLookup);
      currentUrl = nextUrl;
      continue;
    }

    const effectiveUrl = response.url || currentUrl;
    validateProductUrl(effectiveUrl);
    await assertSafePublicAddress(new URL(effectiveUrl).hostname, dnsLookup);

    const html = await response.text();
    return {
      finalUrl: effectiveUrl,
      canonicalUrl: canonicalizeUrl(effectiveUrl),
      status: response.status,
      html,
    };
  }

  throw new ScrapeError('Too many redirects while resolving URL.', 'TOO_MANY_REDIRECTS', 422, {
    store: detectStore(currentUrl),
    canonicalUrl: canonicalizeUrl(currentUrl),
  });
}

export async function scrapeProductFromUrl(rawUrl, options = {}) {
  const { finalUrl, status, html } = await resolveRedirectsSafely(rawUrl, options);
  return parseProductHtml(html, finalUrl, status);
}
