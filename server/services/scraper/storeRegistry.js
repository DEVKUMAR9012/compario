import { validateProductUrl } from './ssrfGuard.js';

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

export { isExcludedInternationalDomain } from '../../../shared/indianStores.js';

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
