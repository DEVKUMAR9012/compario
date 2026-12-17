import * as cheerio from 'cheerio';
import {
  buildAffiliateUrl,
  buildNormalizedName,
  canonicalizeUrl,
  classifyCategory,
  detectStore,
  isExcludedInternationalDomain,
  sanitizeScrapedText,
  parsePrice,
} from './urlScraper.js';

export const MATCH_THRESHOLD = 0.62;

const SEARCH_TIMEOUT_MS = 12_000;

const DESKTOP_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-IN,en;q=0.9',
};

const ACCESSORY_PATTERNS = [
  { label: 'back cover', re: /\bback\s+covers?\b/i },
  { label: 'screen guard', re: /\bscreen\s+guards?\b/i },
  { label: 'case', re: /\bcases?\b/i },
  { label: 'cover', re: /\bcovers?\b/i },
  { label: 'tempered', re: /\btempered\b/i },
  { label: 'protector', re: /\bprotectors?\b/i },
  { label: 'charger', re: /\bchargers?\b/i },
  { label: 'cable', re: /\bcables?\b/i },
  { label: 'adapter', re: /\badapters?\b/i },
  { label: 'pouch', re: /\bpouch(?:es)?\b/i },
  { label: 'skin', re: /\bskins?\b/i },
  { label: 'strap', re: /\bstraps?\b/i },
  { label: 'band', re: /\bbands?\b/i },
  { label: 'stand', re: /\bstands?\b/i },
  { label: 'sleeve', re: /\bsleeves?\b/i },
  { label: 'replacement', re: /\breplacement\b/i },
  { label: 'refurbished', re: /\brefurbished\b/i },
  { label: 'renewed', re: /\brenewed\b/i },
  { label: 'bundle', re: /\bbundles?\b/i },
  { label: 'combo', re: /\bcombos?\b/i },
  { label: 'multi-pack', re: /\bpack\s+of\s+\d+\b/i },
];

const TIER_TOKENS = new Set([
  'pro',
  'max',
  'plus',
  'ultra',
  'mini',
  'lite',
  'fe',
  'se',
  'air',
  'fold',
  'flip',
]);

const STOPWORDS_AND_NOISE = new Set([
  'with',
  'for',
  'and',
  'the',
  'in',
  'on',
  'of',
  'by',
  'to',
  'new',
  'latest',
  'edition',
  'offer',
  'offers',
  'bank',
  'emi',
  'free',
  'delivery',
  'limited',
  'deal',
  'smartphone',
  'mobile',
  'phone',
  'laptop',
  'wireless',
  'bluetooth',
  '5g',
  '4g',
  'black',
  'white',
  'blue',
  'silver',
  'gold',
  'green',
  'red',
  'pink',
  'purple',
  'yellow',
  'orange',
  'grey',
  'gray',
  'titanium',
  'midnight',
  'starlight',
  'onyx',
  'graphite',
  'obsidian',
  'porcelain',
  'cream',
  'matte',
  'space',
  'natural',
  'desert',
]);

function cleanText(val) {
  return sanitizeScrapedText(val);
}

function extractPriceValue(item) {
  if (!item || typeof item !== 'object') return null;
  const raw = item.price ?? item.currentBestPrice ?? item.listing?.price;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function normalizeForTokens(text) {
  return cleanText(text)
    .toLowerCase()
    // Join capacity numbers and units: "128 GB" -> "128gb"
    .replace(/\b(\d+(?:\.\d+)?)\s*(gb|tb)\b/gi, '$1$2')
    // Join short alpha prefix + 3+ digit model codes: "WH 1000XM5" -> "wh1000xm5"
    .replace(/\b([a-z]{1,2})\s+(\d{3,}[a-z0-9]*)\b/gi, '$1$2')
    // Join hyphenated model codes like "WH-1000XM5" -> "wh1000xm5"
    .replace(/([a-z]+)-(\d+[a-z0-9]*)/gi, '$1$2')
    .replace(/([a-z0-9]+)-([a-z0-9]+)/gi, '$1$2')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeProduct(title, brand = '') {
  const combined = `${brand ? `${brand} ` : ''}${title || ''}`;
  const normalized = normalizeForTokens(combined);
  const rawTokens = normalized.split(' ').filter(Boolean);

  const uniqueCore = new Set();
  const modelTokens = new Set();
  const ramCapacities = new Set();
  const storageCapacities = new Set();
  const tiers = new Set();

  for (const token of rawTokens) {
    const capMatch = token.match(/^(\d+(?:\.\d+)?)(gb|tb)$/);
    if (capMatch) {
      const amount = Number(capMatch[1]);
      const unit = capMatch[2];
      if (unit === 'tb' || amount >= 64) {
        storageCapacities.add(token);
      } else {
        ramCapacities.add(token);
      }
      modelTokens.add(token);
      uniqueCore.add(token);
      continue;
    }

    if (TIER_TOKENS.has(token)) {
      tiers.add(token);
      modelTokens.add(token);
      uniqueCore.add(token);
      continue;
    }

    if (STOPWORDS_AND_NOISE.has(token)) {
      continue;
    }

    uniqueCore.add(token);
    if (/\d/.test(token) && !/^(202[0-9]|100)$/.test(token)) {
      modelTokens.add(token);
    }
  }

  return {
    core: uniqueCore,
    model: modelTokens,
    ram: ramCapacities,
    storage: storageCapacities,
    tiers,
  };
}

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const val of a) {
    if (!b.has(val)) return false;
  }
  return true;
}

function diceSimilarity(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let overlap = 0;
  for (const item of setA) {
    if (setB.has(item)) overlap += 1;
  }
  return (2 * overlap) / (setA.size + setB.size);
}

function hasModelNumberConflict(srcModel, candModel) {
  const srcDigits = Array.from(srcModel).filter((t) => !/^\d+(?:\.\d+)?(?:gb|tb)$/.test(t));
  const candDigits = Array.from(candModel).filter((t) => !/^\d+(?:\.\d+)?(?:gb|tb)$/.test(t));
  if (srcDigits.length === 0) return false;
  if (candDigits.length === 0) return true;
  // Every source alphanumeric model identifier should appear in candidate (and vice versa if pure digits)
  const srcHasMatch = srcDigits.some((t) => candModel.has(t));
  return !srcHasMatch;
}

function explicitVariantTokens(text) {
  const value = cleanText(text).toLowerCase();
  const capacities = new Set();
  const sizes = new Set();
  for (const match of value.matchAll(/\b(\d+(?:\.\d+)?)\s*(gb|tb)\b/g)) {
    capacities.add(`${Number(match[1])}${match[2]}`);
  }
  for (const match of value.matchAll(/\b(\d{2,3})\s*(?:inches?\b|in\b|["”])/g)) {
    sizes.add(`${Number(match[1])}inch`);
  }
  return { capacities, sizes };
}

/**
 * Compute similarity score between a tracked source product and a candidate listing/product.
 */
export function computeMatchScore(source, candidate, { skipPriceSanity = false } = {}) {
  const reasons = [];
  const srcTitle = cleanText(source?.title || source?.normalizedName || '');
  const candTitle = cleanText(candidate?.title || candidate?.normalizedName || '');

  if (!srcTitle || !candTitle) {
    return { score: 0, matched: false, reasons: ['Missing title for comparison'] };
  }

  // 1. Accessory & Noise Guard
  for (const { label, re } of ACCESSORY_PATTERNS) {
    if (re.test(candTitle) && !re.test(srcTitle)) {
      return {
        score: 0,
        matched: false,
        reasons: [`Rejected by accessory/noise guard ("${label}" in candidate)`],
      };
    }
  }

  // 2. Price Sanity Guard
  const srcPrice = extractPriceValue(source);
  const candPrice = extractPriceValue(candidate);
  if (!skipPriceSanity && srcPrice !== null && candPrice !== null) {
    if (candPrice < 0.45 * srcPrice || candPrice > 1.85 * srcPrice) {
      return {
        score: 0,
        matched: false,
        reasons: [
          `Rejected by price sanity guard (candidate ₹${candPrice} vs source ₹${srcPrice})`,
        ],
      };
    }
  }

  const srcTokens = tokenizeProduct(srcTitle, source?.brand);
  const candTokens = tokenizeProduct(candTitle, candidate?.brand);
  const srcVariants = explicitVariantTokens(srcTitle);
  const candVariants = explicitVariantTokens(candTitle);

  for (const [label, sourceValues, candidateValues] of [
    ['capacity', srcVariants.capacities, candVariants.capacities],
    ['display size', srcVariants.sizes, candVariants.sizes],
  ]) {
    if (sourceValues.size > 0 && !setsEqual(sourceValues, candidateValues)) {
      return {
        score: 0,
        matched: false,
        reasons: [
          `Conflicting ${label} variant (${[...sourceValues].join('/')} vs ${[...candidateValues].join('/') || 'not specified'})`,
        ],
      };
    }
  }

  // 3. Variant Conflict Guard (Storage, RAM, Tier, Brand, Model Number)
  if (srcTokens.storage.size > 0 && candTokens.storage.size > 0) {
    if (!setsEqual(srcTokens.storage, candTokens.storage)) {
      return {
        score: 0,
        matched: false,
        reasons: [
          `Conflicting storage variant (${[...srcTokens.storage].join('/')} vs ${[...candTokens.storage].join('/')})`,
        ],
      };
    }
  }

  if (srcTokens.ram.size > 0 && candTokens.ram.size > 0) {
    if (!setsEqual(srcTokens.ram, candTokens.ram)) {
      return {
        score: 0,
        matched: false,
        reasons: [
          `Conflicting RAM variant (${[...srcTokens.ram].join('/')} vs ${[...candTokens.ram].join('/')})`,
        ],
      };
    }
  }

  if (!setsEqual(srcTokens.tiers, candTokens.tiers)) {
    return {
      score: 0,
      matched: false,
      reasons: [
        `Conflicting model tier (${[...srcTokens.tiers].join('/') || 'standard'} vs ${[...candTokens.tiers].join('/') || 'standard'})`,
      ],
    };
  }

  const srcBrand = cleanText(source?.brand || inferBrandFromTitle(srcTitle)).toLowerCase();
  const candBrand = cleanText(candidate?.brand || inferBrandFromTitle(candTitle)).toLowerCase();
  if (srcBrand && candBrand && srcBrand !== candBrand) {
    return {
      score: 0,
      matched: false,
      reasons: [`Conflicting brand (${source.brand} vs ${candidate.brand})`],
    };
  }

  if (hasModelNumberConflict(srcTokens.model, candTokens.model)) {
    return {
      score: 0,
      matched: false,
      reasons: ['Conflicting model number identifier'],
    };
  }

  // 4. Weighted Similarity Score
  const coreSim = diceSimilarity(srcTokens.core, candTokens.core);
  const hasModelTokens = srcTokens.model.size > 0 || candTokens.model.size > 0;
  const modelSim = hasModelTokens ? diceSimilarity(srcTokens.model, candTokens.model) : coreSim;

  let brandScore = 0.5;
  if (srcBrand && candBrand && srcBrand === candBrand) {
    brandScore = 1.0;
  } else if (srcBrand && candTokens.core.has(srcBrand.split(/\s+/)[0])) {
    brandScore = 1.0;
  } else if (!srcBrand && !candBrand) {
    brandScore = 0.75;
  }

  const score = Math.min(1, modelSim * 0.45 + coreSim * 0.4 + brandScore * 0.15);
  const rounded = Math.round(score * 1000) / 1000;
  const matched = rounded >= MATCH_THRESHOLD;

  reasons.push(
    `core=${coreSim.toFixed(2)}`,
    `model=${modelSim.toFixed(2)}`,
    `brand=${brandScore.toFixed(2)}`
  );

  return { score: rounded, matched, reasons };
}

// ─── SEARCH QUERY & HTML PARSERS ─────────────────────────────────────────────

export function buildSearchQuery(product) {
  const brand = cleanText(product?.brand);
  const rawTitle = cleanText(product?.title || product?.normalizedName || '')
    .replace(/\(([^)]*)\)/g, ' $1 ')
    .replace(/\[[^\]]*\]/g, ' ');

  const tokens = rawTitle
    .replace(/\b(\d+)\s*(gb|tb)\b/gi, '$1$2')
    .split(/[\s,|/–-]+/)
    .map((t) => t.trim())
    .filter((t) => t && !STOPWORDS_AND_NOISE.has(t.toLowerCase()));

  const result = [];
  if (brand) {
    for (const part of brand.split(/\s+/)) {
      if (part && !result.some((w) => w.toLowerCase() === part.toLowerCase())) {
        result.push(part);
      }
    }
  }
  for (const t of tokens) {
    if (result.length >= 7) break;
    if (!result.some((w) => w.toLowerCase() === t.toLowerCase())) {
      result.push(t);
    }
  }
  return result.slice(0, 7).join(' ').trim();
}

function safeCandidateListing({ store, title, href, origin, priceRaw, image }) {
  const cleanTitle = cleanText(title);
  const price = parsePrice(priceRaw);
  if (!cleanTitle || !href || price === null) return null;

  let resolvedUrl;
  let canonical;
  try {
    resolvedUrl = new URL(href, origin).toString();
    canonical = canonicalizeUrl(resolvedUrl);
  } catch {
    return null;
  }

  return {
    store,
    title: cleanTitle,
    url: canonical,
    canonicalUrl: canonical,
    price,
    image: image && /^https?:\/\//i.test(image) ? image.trim() : '',
    inStock: true,
    seller: '',
    shipping: '',
    lastCheckedAt: new Date(),
  };
}

export function parseAmazonSearchHtml(html) {
  const $ = cheerio.load(String(html || ''));
  const results = [];

  $('[data-component-type="s-search-result"]').each((_i, el) => {
    const asin = $(el).attr('data-asin')?.trim();
    if (!asin) return;
    const linkEl = $(el).find('h2 a[href], a.a-link-normal[href*="/dp/"]').first();
    const title = cleanText($(el).find('h2 a span, h2 span').first().text());
    const href = linkEl.attr('href') || `/dp/${asin}`;
    const priceRaw =
      $(el).find('.a-price:not(.a-text-price) .a-offscreen').first().text() ||
      $(el).find('.a-price .a-price-whole').first().text();
    const image = $(el).find('img.s-image').first().attr('src') || '';

    const item = safeCandidateListing({
      store: 'Amazon',
      title,
      href,
      origin: 'https://www.amazon.in',
      priceRaw,
      image,
    });
    if (item) results.push(item);
  });

  return results;
}

export function parseFlipkartSearchHtml(html) {
  const $ = cheerio.load(String(html || ''));
  const results = [];
  const seen = new Set();

  $('div[data-id], div.tUxRFH, div._1AtVbE, div.slAVV4, div.cPHDOP').each((_i, el) => {
    const linkEl = $(el).is('a[href*="/p/"]') ? $(el) : $(el).find('a[href*="/p/"]').first();
    const href = linkEl.attr('href');
    if (!href) return;

    const title =
      cleanText($(el).find('div.KzDlHZ, a.wjcEIp, a.s1Q9rs, div._4rR01T').first().text()) ||
      cleanText(linkEl.attr('title'));
    const priceRaw = $(el).find('div.Nx9bqj, div._30jeq3').first().text();
    const image = $(el).find('img.DByuf4, img._396cs4, img').first().attr('src') || '';

    const item = safeCandidateListing({
      store: 'Flipkart',
      title,
      href,
      origin: 'https://www.flipkart.com',
      priceRaw,
      image,
    });
    if (item && !seen.has(item.canonicalUrl)) {
      seen.add(item.canonicalUrl);
      results.push(item);
    }
  });

  return results;
}

export function parseCromaSearchHtml(html) {
  const $ = cheerio.load(String(html || ''));
  const results = [];
  const seen = new Set();

  $('li.product-item, div.product-item, [data-testid="product-card"]').each((_i, el) => {
    const linkEl = $(el).find('h3.product-title a, a[href*="/p/"], a[href]').first();
    const href = linkEl.attr('href');
    const title = cleanText(
      $(el).find('h3.product-title, .product-title').first().text() || linkEl.attr('title')
    );
    const priceRaw = $(el)
      .find('.new-price .amount, .amount, .pdp-price, [data-testid="price"]')
      .first()
      .text();
    const image =
      $(el).find('img').first().attr('src') || $(el).find('img').first().attr('data-src') || '';

    const item = safeCandidateListing({
      store: 'Croma',
      title,
      href,
      origin: 'https://www.croma.com',
      priceRaw,
      image,
    });
    if (item && !seen.has(item.canonicalUrl)) {
      seen.add(item.canonicalUrl);
      results.push(item);
    }
  });

  return results;
}

export function parseRelianceSearchHtml(html) {
  const $ = cheerio.load(String(html || ''));
  const results = [];
  const seen = new Set();

  $('li.grid, div.sp__product, div.product-card').each((_i, el) => {
    const linkEl = $(el).find('a[href]').first();
    const href = linkEl.attr('href');
    const title = cleanText(
      $(el).find('.sp__name, .product-title').first().text() || linkEl.attr('title')
    );
    const priceRaw = $(el)
      .find('.sp__price, .offer-price, .TextWeb__Text-sc-1cyx778-0')
      .first()
      .text();
    const image =
      $(el).find('img').first().attr('src') || $(el).find('img').first().attr('data-src') || '';

    const item = safeCandidateListing({
      store: 'Reliance Digital',
      title,
      href,
      origin: 'https://www.reliancedigital.in',
      priceRaw,
      image,
    });
    if (item && !seen.has(item.canonicalUrl)) {
      seen.add(item.canonicalUrl);
      results.push(item);
    }
  });

  return results;
}

// ─── LIVE SEARCH FETCHERS ────────────────────────────────────────────────────

async function fetchTextWithTimeout(url, { fetchImpl = globalThis.fetch, timeoutMs = SEARCH_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: DESKTOP_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

const DEFAULT_ADAPTERS = [
  {
    store: 'Amazon',
    buildUrl: (q) => `https://www.amazon.in/s?k=${encodeURIComponent(q)}`,
    parse: parseAmazonSearchHtml,
  },
  {
    store: 'Flipkart',
    buildUrl: (q) => `https://www.flipkart.com/search?q=${encodeURIComponent(q)}`,
    parse: parseFlipkartSearchHtml,
  },
  {
    store: 'Croma',
    buildUrl: (q) => `https://www.croma.com/searchB?q=${encodeURIComponent(q)}`,
    parse: parseCromaSearchHtml,
  },
  {
    store: 'Reliance Digital',
    buildUrl: (q) => `https://www.reliancedigital.in/search?q=${encodeURIComponent(q)}`,
    parse: parseRelianceSearchHtml,
  },
];

const SERPER_ENDPOINT = 'https://google.serper.dev/shopping';
const SERPER_CACHE_TTL_MS = 30 * 60 * 1000;
const SERPER_CACHE_MAX_ENTRIES = 500;
const serperShoppingCache = new Map();

const STORE_SOURCE_PATTERNS = [
  [/\bboat(?:\s*lifestyle)?\b/i, 'boAt'],
  [/\bbig\s*basket\b|\bbigbasket\b/i, 'BigBasket'],
  [/\btitan\b/i, 'Titan'],
  [/\bamazon\b|amzn\./i, 'Amazon'],
  [/\bflipkart\b|fkrt\./i, 'Flipkart'],
  [/\bcroma\b/i, 'Croma'],
  [/\breliance\s*digital\b/i, 'Reliance Digital'],
  [/\bmyntra\b/i, 'Myntra'],
  [/\bajio\b/i, 'Ajio'],
  [/\btata\s*cliq\b/i, 'Tata Cliq'],
  [/\bvijay\s*sales\b/i, 'Vijay Sales'],
  [/\bjiomart\b/i, 'JioMart'],
  [/\bnykaa\b/i, 'Nykaa'],
  [/\bmeesho\b/i, 'Meesho'],
  [/\bsnapdeal\b/i, 'Snapdeal'],
  [/\bsangeetha\b/i, 'Sangeetha Mobiles'],
  [/\bpoorvika\b/i, 'Poorvika'],
  [/\btira\b/i, 'Tira'],
  [/\bhealthkart\b/i, 'HealthKart'],
  [/\b1mg\b|\btata\s*1mg\b/i, 'Tata 1mg'],
  [/\bpepperfry\b/i, 'Pepperfry'],
  [/\bikea\b/i, 'IKEA'],
  [/\bdecathlon\b/i, 'Decathlon'],
  [/\bblinkit\b/i, 'Blinkit'],
  [/\bzepto\b/i, 'Zepto'],
  [/\bswiggy\b/i, 'Swiggy Instamart'],
  [/\bfirstcry\b/i, 'FirstCry'],
  [/\blenskart\b/i, 'Lenskart'],
  [/\bwakefit\b/i, 'Wakefit'],
  [/\bcrossword\b/i, 'Crossword'],
];

function getSerperApiKey() {
  const key = (process.env.SERPER_API_KEY || '').trim();
  return key && !key.startsWith('your_') ? key : '';
}

function formatSerperHttpError(status, providerMessage = '') {
  const statusHint = {
    401: 'API key was not accepted; check SERPER_API_KEY.',
    403: 'request was forbidden; check Serper account access and key permissions.',
    429: 'request limit or account quota was reached.',
  }[status] || (status >= 500 ? 'Serper is temporarily unavailable.' : 'request failed.');
  const detail = cleanText(providerMessage).slice(0, 180);
  return `Serper HTTP ${status}: ${detail ? `${detail}. ${statusHint}` : statusHint}`;
}

function describeSerperFailure(error) {
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') {
    return 'Serper request timed out.';
  }
  const message = String(error?.message || 'Serper request failed.');
  if (/fetch failed|ENOTFOUND|ECONNRESET|ECONNREFUSED/i.test(message)) {
    return 'The backend could not reach the Serper API.';
  }
  return message;
}

export function isSerperConfigured() {
  return Boolean(getSerperApiKey());
}

export function clearSerperCache() {
  serperShoppingCache.clear();
}

export function normalizeStoreName(sourceRaw, canonicalUrl = '') {
  let detected = 'Online Store';
  let host = '';
  if (canonicalUrl) {
    detected = detectStore(canonicalUrl);
    try {
      host = new URL(canonicalUrl).hostname.toLowerCase();
    } catch {
      host = '';
    }
  }

  const isAggregatorHost =
    host === 'google.com' ||
    host.endsWith('.google.com') ||
    host.endsWith('.google.co.in') ||
    host.includes('shopping.google.');

  if (!isAggregatorHost && detected && detected !== 'Online Store' && detected !== 'Google') {
    return detected;
  }

  const source = cleanText(sourceRaw);
  for (const [pattern, label] of STORE_SOURCE_PATTERNS) {
    if (pattern.test(source)) return label;
  }
  return source || (isAggregatorHost ? 'Online Store' : detected || 'Online Store');
}

const TRUSTED_INDIAN_RETAILER_HOSTS = [
  /(^|\.)amazon\.in$/i,
  /(^|\.)flipkart\.com$/i,
  /(^|\.)croma\.com$/i,
  /(^|\.)reliancedigital\.in$/i,
  /(^|\.)vijaysales\.com$/i,
  /(^|\.)tatacliq\.com$/i,
  /(^|\.)jiomart\.com$/i,
  /(^|\.)poorvika\.com$/i,
  /(^|\.)sangeethamobiles\.com$/i,
  /(^|\.)lotuselectronics\.com$/i,
];

function isTrustedIndianRetailer(listing) {
  const url = listing?.canonicalUrl || listing?.url || '';
  if (isExcludedInternationalDomain(url, listing?.store)) return false;
  if (String(listing?.currency || 'INR').toUpperCase() !== 'INR') return false;
  try {
    const parsed = new URL(url);
    if (TRUSTED_INDIAN_RETAILER_HOSTS.some((pattern) => pattern.test(parsed.hostname))) return true;
    const host = parsed.hostname.toLowerCase();
    return (
      ((host === 'samsung.com' || host.endsWith('.samsung.com')) && /^\/in(?:\/|$)/i.test(parsed.pathname)) ||
      ((host === 'apple.com' || host.endsWith('.apple.com')) && /^\/in(?:\/|$)/i.test(parsed.pathname))
    );
  } catch {
    return false;
  }
}

function median(values) {
  if (!values.length) return null;
  const middle = Math.floor(values.length / 2);
  return values.length % 2
    ? values[middle]
    : Math.round((values[middle - 1] + values[middle]) / 2);
}

function getTrustedAnchorPrice(source, candidates = []) {
  const sourceListings = Array.isArray(source?.listings) ? source.listings : [];
  const trustedPrices = [...sourceListings, ...candidates]
    .filter((listing) => listing?.inStock !== false && isTrustedIndianRetailer(listing))
    .map(extractPriceValue)
    .filter((price) => price !== null)
    .sort((a, b) => a - b);

  if (trustedPrices.length > 0) {
    // The lower half keeps a high-priced variant or scraper glitch from pulling the anchor up.
    return median(trustedPrices.slice(0, Math.ceil(trustedPrices.length / 2)));
  }

  return extractPriceValue(source);
}

export function filterListingsByAnchorPrice(source, candidates = []) {
  const anchorPrice = getTrustedAnchorPrice(source, candidates);
  if (!(anchorPrice > 0)) {
    return { listings: candidates, filteredOutCount: 0, anchorPrice: null };
  }

  const minimum = anchorPrice * 0.55;
  const maximum = anchorPrice * 1.55;
  const listings = [];
  let filteredOutCount = 0;
  for (const listing of candidates) {
    const price = extractPriceValue(listing);
    if (price === null || price < minimum || price > maximum) {
      filteredOutCount += 1;
    } else {
      listings.push(listing);
    }
  }

  return { listings, filteredOutCount, anchorPrice };
}

function parseRatingValue(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > 5) return null;
  return Math.round(num * 10) / 10;
}

function parseRatingCountValue(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const cleaned = typeof raw === 'number' ? raw : Number(String(raw).replace(/[^\d]/g, ''));
  return Number.isFinite(cleaned) && cleaned > 0 ? Math.round(cleaned) : null;
}

function cloneSerperItems(items) {
  const now = new Date();
  return items.map((item) => ({
    ...item,
    lastCheckedAt: now,
  }));
}

function pruneAndSetSerperCache(cacheKey, items) {
  if (serperShoppingCache.size >= SERPER_CACHE_MAX_ENTRIES) {
    const oldestKey = serperShoppingCache.keys().next().value;
    if (oldestKey !== undefined) {
      serperShoppingCache.delete(oldestKey);
    }
  }
  serperShoppingCache.set(cacheKey, {
    expiresAt: Date.now() + SERPER_CACHE_TTL_MS,
    items,
  });
}

async function fetchSerperShoppingCached(
  query,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = SEARCH_TIMEOUT_MS,
    gl = 'in',
    hl = 'en',
    num = 15,
    page = 1,
    bypassCache = false,
  } = {}
) {
  const apiKey = getSerperApiKey();
  const cleanQuery = cleanText(query);
  if (!apiKey || !cleanQuery) {
    return { items: [], cached: false };
  }

  const safeNum = Math.max(1, Math.min(40, Number(num) || 15));
  const safePage = Math.max(1, Math.min(10, Math.floor(Number(page) || 1)));
  const normKey = cleanQuery.toLowerCase();
  const cacheKey = `${normKey}${safePage > 1 ? `|p${safePage}` : ''}${
    gl === 'in' && hl === 'en' ? '' : `|${gl}|${hl}`
  }`;

  if (!bypassCache) {
    const hit = serperShoppingCache.get(cacheKey);
    if (hit) {
      if (hit.expiresAt > Date.now()) {
        return {
          items: cloneSerperItems(hit.items.slice(0, safeNum)),
          cached: true,
        };
      }
      serperShoppingCache.delete(cacheKey);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(SERPER_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey,
      },
      body: JSON.stringify({
        q: cleanQuery,
        gl,
        hl,
        num: Math.max(safeNum, 15),
        ...(safePage > 1 ? { page: safePage } : {}),
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const providerError = await res.json().catch(() => null);
      throw new Error(
        formatSerperHttpError(
          res.status,
          providerError?.message || providerError?.error || ''
        )
      );
    }

    const data = await res.json();
    const rawItems = Array.isArray(data?.shopping) ? data.shopping : [];
    const now = new Date();
    const mapped = [];

    for (const item of rawItems) {
      const title = cleanText(item?.title);
      const rawUrl =
        item?.link ||
        item?.product_link ||
        item?.url ||
        (item?.productId
          ? `https://www.google.com/search?ibp=oshop&prds=catalogid:${encodeURIComponent(item.productId)}&q=${encodeURIComponent(title || cleanQuery)}&gl=${gl}&udm=28`
          : '');
      const price = parsePrice(item?.extracted_price ?? item?.price);
      if (!rawUrl || !title || price === null) continue;

      let canonical;
      try {
        canonical = canonicalizeUrl(rawUrl);
      } catch {
        continue;
      }
      if (isExcludedInternationalDomain(canonical, item?.source)) continue;

      const store = normalizeStoreName(item?.source, canonical);
      const rawImage = cleanText(item?.imageUrl || item?.thumbnail || '');
      const image = /^https?:\/\//i.test(rawImage) ? rawImage : '';

      mapped.push({
        store,
        title,
        price,
        url: canonical,
        canonicalUrl: canonical,
        affiliateUrl: buildAffiliateUrl(canonical, store),
        image,
        rating: parseRatingValue(item?.rating),
        ratingCount: parseRatingCountValue(item?.ratingCount ?? item?.reviews),
        shipping: cleanText(item?.delivery || item?.shipping),
        seller: cleanText(item?.source),
        inStock: true,
        lastCheckedAt: now,
      });
    }

    pruneAndSetSerperCache(cacheKey, mapped);

    return {
      items: cloneSerperItems(mapped.slice(0, safeNum)),
      cached: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Search Google Shopping India via Serper.dev with a 30-minute normalized-query TTL cache.
 */
export async function searchSerperShopping(query, options = {}) {
  const { items, cached } = await fetchSerperShoppingCached(query, options);
  Object.defineProperty(items, 'cached', {
    value: cached,
    enumerable: false,
    configurable: true,
  });
  return items;
}

async function searchSerpApiShopping(query, { fetchImpl = globalThis.fetch, timeoutMs = SEARCH_TIMEOUT_MS } = {}) {
  const apiKey = (process.env.SERPAPI_KEY || '').trim();
  if (!apiKey || apiKey.startsWith('your_')) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = `https://serpapi.com/search.json?engine=google_shopping&q=${encodeURIComponent(query)}&gl=in&hl=en&api_key=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(endpoint, { method: 'GET', signal: controller.signal });
    if (!res.ok) throw new Error(`SerpAPI HTTP ${res.status}`);
    const data = await res.json();
    const items = Array.isArray(data?.shopping_results) ? data.shopping_results : [];

    const out = [];
    for (const item of items) {
      const url = item.link || item.product_link;
      const price = parsePrice(item.extracted_price ?? item.price);
      const title = cleanText(item.title);
      if (!url || !title || price === null) continue;
      let canonical;
      try {
        canonical = canonicalizeUrl(url);
      } catch {
        continue;
      }
      if (isExcludedInternationalDomain(canonical, item.source)) continue;
      const store = normalizeStoreName(item.source, canonical);
      out.push({
        store,
        title,
        url: canonical,
        canonicalUrl: canonical,
        price,
        image: item.thumbnail || '',
        inStock: true,
        seller: cleanText(item.source),
        shipping: cleanText(item.delivery),
        lastCheckedAt: new Date(),
      });
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
}

const CATEGORY_SEARCH_DEFAULTS = {
  smartphones: '5g smartphone',
  laptops: 'laptop',
  headphones: 'wireless headphones',
  smartwatches: 'smartwatch',
  monitors: 'computer monitor',
  gaming: 'gaming console',
  cameras: 'mirrorless camera',
  accessories: 'usb c fast charger ssd',
  tablets: 'iPad Air Samsung Galaxy Tab Xiaomi Pad Kindle India',
  'smart-tvs': 'Sony Bravia LG OLED Samsung 4K Smart TV India',
  'speakers-audio': 'JBL Bose Marshall Bluetooth speaker soundbar India',
  appliances: 'LG Split AC Samsung refrigerator IFB washing machine Dyson air purifier',
  'pc-components': 'AMD Ryzen Intel Core processor RTX GPU motherboard NVMe SSD',
  'networking-printers': 'TP-Link WiFi 6 router Epson EcoTank HP LaserJet printer',
  fashion: 'Nike Adidas Puma sneakers running shoes Levi jeans',
  'home-kitchen': 'Philips air fryer Prestige induction microwave mixer grinder',
  beauty: 'Minimalist niacinamide sunscreen Philips trimmer Dyson Airwrap Nykaa',
  sports: 'Yonex badminton racket dumbbells Decathlon cycle Optimum Nutrition whey',
  books: 'Atomic Habits Psychology of Money bestseller paperback books India',
  grocery: 'Nescafe coffee almonds Tata Tea peanut butter',
};

const CATEGORY_DISPLAY_NAMES = {
  smartphones: 'Smartphones',
  laptops: 'Laptops',
  headphones: 'Headphones',
  smartwatches: 'Smartwatches',
  monitors: 'Monitors',
  gaming: 'Gaming',
  cameras: 'Cameras',
  accessories: 'Accessories',
  tablets: 'Tablets',
  'smart-tvs': 'Smart TVs',
  'speakers-audio': 'Speakers & Audio',
  appliances: 'Appliances',
  'pc-components': 'PC Components',
  'networking-printers': 'Networking & Printers',
  fashion: 'Fashion',
  'home-kitchen': 'Home & Kitchen',
  beauty: 'Beauty',
  sports: 'Sports',
  books: 'Books',
  grocery: 'Grocery',
};

const KNOWN_BRANDS = [
  'Apple', 'Samsung', 'OnePlus', 'Google', 'Xiaomi', 'Redmi', 'Realme', 'Motorola',
  'Nothing', 'iQOO', 'Vivo', 'Oppo', 'Poco', 'Sony', 'Bose', 'Sennheiser', 'JBL',
  'Marshall', 'Sonos', 'Harman Kardon', 'boAt', 'Dell', 'HP', 'Lenovo', 'ASUS', 'Acer', 'MSI', 'LG', 'BenQ', 'ViewSonic',
  'Gigabyte', 'AMD', 'Intel', 'NVIDIA', 'Zotac', 'Sapphire', 'Corsair', 'Kingston', 'Western Digital', 'Seagate', 'WD',
  'TP-Link', 'Netgear', 'D-Link', 'Epson', 'Brother', 'Zebronics', 'Portronics', 'Ambrane',
  'TCL', 'Hisense', 'Haier', 'Whirlpool', 'Voltas', 'Daikin', 'Blue Star', 'IFB', 'Bosch',
  'Garmin', 'Amazfit', 'Fitbit', 'Noise', 'Canon', 'Nikon', 'Fujifilm',
  'GoPro', 'DJI', 'Insta360', 'Nintendo', 'PlayStation', 'Xbox', 'Anker', 'SanDisk',
  'Logitech', 'Razer', 'Keychron', 'Belkin', 'Crucial',
  'Nike', 'Adidas', 'Puma', 'Reebok', 'Skechers', 'Crocs', 'Levi\'s', 'Allen Solly',
  'Woodland', 'Bata', 'American Tourister', 'Samsonite', 'Skybags', 'Safari',
  'Dyson', 'Philips', 'Prestige', 'Bajaj', 'Havells', 'Kent', 'Eureka Forbes',
  'Milton', 'Cello', 'Wakefit', 'IKEA', 'Minimalist', 'L\'Oreal', 'Nivea', 'Mamaearth',
  'Maybelline', 'Cetaphil', 'Garnier', 'Plum', 'Lakme', 'Himalaya',
  'Yonex', 'Nivia', 'Cosco', 'Decathlon', 'Optimum Nutrition', 'MuscleBlaze',
  'Nescafe', 'Tata', 'Saffola', 'Ferrero Rocher', 'Surf Excel', 'Aashirvaad', 'Fortune',
  'Penguin', 'HarperCollins', 'Casio',
];

export function inferBrandFromTitle(title) {
  const lower = String(title || '').toLowerCase();
  for (const b of KNOWN_BRANDS) {
    if (new RegExp(`\\b${b.toLowerCase()}\\b`, 'i').test(lower)) return b;
  }
  return '';
}

function dedupeAndGroupCatalogOffers(items, { query = '', category = '', limit = 16 } = {}) {
  const dedupedByStoreKey = new Map();
  for (const item of items) {
    if (!item?.title || !(item.price > 0) || !item.url) continue;
    if (isExcludedInternationalDomain(item.canonicalUrl || item.url, item.store)) continue;
    const brand = inferBrandFromTitle(item.title);
    const normTitle = buildNormalizedName(item.title, brand);
    const storeLower = normalizeStoreName(item.store, item.canonicalUrl || item.url).toLowerCase();
    const key = `${storeLower}::${normTitle || item.canonicalUrl || item.url}`;

    const existing = dedupedByStoreKey.get(key);
    if (!existing || item.price < existing.price || (!existing.image && item.image)) {
      const nextBest =
        !existing || item.price < existing.price ? item : existing;
      dedupedByStoreKey.set(key, {
        ...nextBest,
        image: nextBest.image || existing?.image || '',
        rating: nextBest.rating ?? existing?.rating ?? null,
        ratingCount: nextBest.ratingCount ?? existing?.ratingCount ?? null,
      });
    }
  }

  const groups = [];
  for (const offer of dedupedByStoreKey.values()) {
    const offerBrand = inferBrandFromTitle(offer.title);
    const offerCat = classifyCategory(offer.title, offer.canonicalUrl || offer.url, query || category);

    const catLower = cleanText(category).toLowerCase();
    if (
      catLower &&
      catLower !== 'all' &&
      catLower !== 'accessories' &&
      catLower !== 'general' &&
      offerCat.toLowerCase() === 'accessories'
    ) {
      continue;
    }

    const matchingGroup = groups.find((group) => {
      if (group.offers.some((o) => o.store.toLowerCase() === offer.store.toLowerCase())) {
        return false;
      }
      const evaluation = computeMatchScore(
        { title: group.title, brand: group.brand, price: group.price },
        { title: offer.title, brand: offerBrand, price: offer.price }
      );
      return evaluation.matched;
    });

    const offerEntry = {
      store: offer.store,
      title: offer.title,
      price: offer.price,
      url: offer.url,
      affiliateUrl: offer.affiliateUrl || buildAffiliateUrl(offer.url, offer.store),
      image: offer.image || '',
      rating: offer.rating ?? null,
      ratingCount: offer.ratingCount ?? null,
      shipping: offer.shipping || '',
      seller: offer.seller || '',
    };

    if (matchingGroup) {
      matchingGroup.offers.push(offerEntry);
      matchingGroup.offers.sort((a, b) => a.price - b.price);
      const cheapest = matchingGroup.offers[0];
      matchingGroup.price = cheapest.price;
      matchingGroup.store = cheapest.store;
      matchingGroup.url = cheapest.url;
      matchingGroup.affiliateUrl = cheapest.affiliateUrl;
      matchingGroup.shipping = cheapest.shipping || matchingGroup.shipping;
      if (!matchingGroup.image && offerEntry.image) matchingGroup.image = offerEntry.image;
      if (matchingGroup.rating === null && offerEntry.rating !== null) {
        matchingGroup.rating = offerEntry.rating;
        matchingGroup.ratingCount = offerEntry.ratingCount;
      }
      matchingGroup.storeCount = matchingGroup.offers.length;
    } else {
      const idSource = offer.canonicalUrl || offer.url || offer.title;
      groups.push({
        id: Buffer.from(idSource).toString('base64url').slice(0, 24),
        title: offer.title,
        brand: offerBrand,
        category: offerCat,
        store: offer.store,
        price: offer.price,
        url: offer.url,
        affiliateUrl: offerEntry.affiliateUrl,
        image: offer.image || '',
        rating: offer.rating ?? null,
        ratingCount: offer.ratingCount ?? null,
        shipping: offer.shipping || '',
        seller: offer.seller || '',
        storeCount: 1,
        offers: [offerEntry],
      });
    }
  }

  return groups.slice(0, Math.max(1, Math.min(30, Number(limit) || 15)));
}

/**
 * Search live Indian shopping catalog via Serper.dev and group/deduplicate matching store offers.
 */
export async function searchLiveShoppingCatalog(query, options = {}) {
  const cleanQuery = cleanText(query);
  const page = Math.max(1, Math.floor(Number(options.page) || 1));
  if (!cleanQuery) {
    return {
      query: '',
      page,
      results: [],
      cached: false,
      source: 'serper',
    };
  }

  if (!isSerperConfigured()) {
    return {
      query: cleanQuery,
      page,
      results: [],
      cached: false,
      source: 'serper',
      warning: 'SERPER_API_KEY is not configured.',
    };
  }

  try {
    const { items, cached } = await fetchSerperShoppingCached(cleanQuery, {
      ...options,
      page,
    });
    const results = dedupeAndGroupCatalogOffers(items, {
      query: cleanQuery,
      category: options.category,
      limit: options.limit ?? 20,
    });

    return {
      query: cleanQuery,
      page,
      results,
      cached,
      source: 'serper',
    };
  } catch (err) {
    const reason =
      err?.name === 'AbortError' || err?.name === 'TimeoutError'
        ? 'Live Indian store search timed out — showing tracked products instead.'
        : describeSerperFailure(err);
    console.warn('[crossStoreMatcher:liveSearch]', reason);
    return {
      query: cleanQuery,
      page,
      results: [],
      cached: false,
      source: 'serper',
      warning: reason,
    };
  }
}

async function runStoreAdapters(
  query,
  selectedAdapters,
  { fetchImpl = globalThis.fetch, timeoutMs = SEARCH_TIMEOUT_MS } = {}
) {
  const searchedStores = selectedAdapters.map((a) => a.store);
  const warnings = [];
  const candidates = [];

  const adapterPromises = selectedAdapters.map(async (adapter) => {
    if (typeof adapter.search === 'function') {
      return adapter.search(query, { fetchImpl, timeoutMs });
    }
    const html = await fetchTextWithTimeout(adapter.buildUrl(query), { fetchImpl, timeoutMs });
    return adapter.parse(html);
  });

  const serpEnabled =
    Boolean((process.env.SERPAPI_KEY || '').trim()) &&
    !(process.env.SERPAPI_KEY || '').trim().startsWith('your_');

  const tasks = serpEnabled
    ? [...adapterPromises, searchSerpApiShopping(query, { fetchImpl, timeoutMs })]
    : adapterPromises;

  if (serpEnabled) searchedStores.push('Google Shopping (SerpAPI)');

  const settled = await Promise.allSettled(tasks);
  settled.forEach((outcome, idx) => {
    const label = idx < selectedAdapters.length ? selectedAdapters[idx].store : 'Google Shopping (SerpAPI)';
    if (outcome.status === 'fulfilled' && Array.isArray(outcome.value)) {
      candidates.push(
        ...outcome.value.filter((candidate) => {
          const url = candidate?.canonicalUrl || candidate?.url;
          return Boolean(url) && !isExcludedInternationalDomain(url);
        })
      );
    } else if (outcome.status === 'rejected') {
      warnings.push({
        store: label,
        reason: outcome.reason?.message || 'Store search failed',
      });
    }
  });

  return { candidates, searchedStores, warnings };
}

export async function findCrossStoreMatches(product, options = {}) {
  const {
    includeExistingStores = false,
    fetchImpl = globalThis.fetch,
    timeoutMs = SEARCH_TIMEOUT_MS,
    adapters = DEFAULT_ADAPTERS,
  } = options;

  const query = buildSearchQuery(product);
  if (!query) {
    return {
      matches: [],
      searchedStores: [],
      warnings: [{ store: 'All', reason: 'Empty search query' }],
      enrichedImage: '',
      metadata: { filteredOutCount: 0, anchorPrice: null },
    };
  }

  const existingStores = new Set(
    (Array.isArray(product?.listings) ? product.listings : [])
      .filter((listing) => !isExcludedInternationalDomain(listing.canonicalUrl || listing.url))
      .map((listing) => normalizeStoreName(listing.store, listing.canonicalUrl || listing.url).toLowerCase())
      .filter(Boolean)
  );

  let candidates = [];
  let searchedStores = [];
  let warnings = [];

  if (isSerperConfigured() && !options.adaptersOnly) {
    try {
      const serperResult = await fetchSerperShoppingCached(query, { fetchImpl, timeoutMs });
      if (serperResult.items.length > 0) {
        candidates = serperResult.items;
        searchedStores = Array.from(
          new Set(['Google Shopping (Serper)', ...serperResult.items.map((item) => item.store).filter(Boolean)])
        );
      }
    } catch (err) {
      warnings.push({
        store: 'Google Shopping (Serper)',
        reason: describeSerperFailure(err),
      });
    }
  }

  if (candidates.length === 0) {
    const selectedAdapters = includeExistingStores
      ? adapters
      : adapters.filter((a) => !existingStores.has(a.store.toLowerCase()));

    const fallback = await runStoreAdapters(
      query,
      selectedAdapters,
      { fetchImpl, timeoutMs }
    );
    candidates = fallback.candidates;
    searchedStores = fallback.searchedStores;
    warnings = [...warnings, ...fallback.warnings];
  }

  const modelMatchedCandidates = [];
  let filteredOutCount = 0;
  for (const cand of candidates) {
    let canonical;
    try {
      canonical = canonicalizeUrl(cand.canonicalUrl || cand.url);
    } catch {
      continue;
    }
    if (isExcludedInternationalDomain(canonical, cand.store)) {
      filteredOutCount += 1;
      continue;
    }
    const normalizedStore = normalizeStoreName(cand.store, canonical);
    const storeKey = normalizedStore.toLowerCase();
    if (!includeExistingStores && existingStores.has(storeKey)) continue;

    const evaluation = computeMatchScore(product, cand, { skipPriceSanity: true });
    if (!evaluation.matched || extractPriceValue(cand) === null) {
      filteredOutCount += 1;
      continue;
    }

    modelMatchedCandidates.push({
      ...cand,
      store: normalizedStore,
      url: canonical,
      canonicalUrl: canonical,
      matchScore: evaluation.score,
    });
  }

  const priceFiltered = filterListingsByAnchorPrice(product, modelMatchedCandidates);
  filteredOutCount += priceFiltered.filteredOutCount;

  // Keep the highest-scoring in-band candidate per store.
  const bestByStore = new Map();
  for (const candidate of priceFiltered.listings) {
    const storeKey = candidate.store.toLowerCase();
    const previous = bestByStore.get(storeKey);
    if (
      !previous ||
      candidate.matchScore > previous.matchScore ||
      (!previous.image && candidate.image)
    ) {
      bestByStore.set(storeKey, {
        store: candidate.store,
        url: candidate.url,
        canonicalUrl: candidate.canonicalUrl,
        affiliateUrl: buildAffiliateUrl(candidate.canonicalUrl, candidate.store),
        price: Math.round(Number(candidate.price)),
        currency: candidate.currency || 'INR',
        inStock: candidate.inStock !== false,
        seller: candidate.seller || '',
        shipping: candidate.shipping || '',
        image: candidate.image || previous?.image || '',
        lastCheckedAt: candidate.lastCheckedAt || new Date(),
        matchScore: Math.max(candidate.matchScore, previous?.matchScore || 0),
      });
    }
  }

  const rankedMatches = Array.from(bestByStore.values()).sort((a, b) => b.matchScore - a.matchScore);
  const topImage = rankedMatches.map((m) => cleanText(m.image)).find(Boolean) || '';
  const enrichedImage = !cleanText(product?.image) ? topImage : '';
  if (enrichedImage && product && typeof product === 'object') {
    product.image = enrichedImage;
  }

  const matches = rankedMatches.map(({ matchScore: _score, ...listing }) => listing);

  return {
    matches,
    searchedStores,
    warnings,
    filteredOutCount,
    metadata: {
      filteredOutCount,
      anchorPrice: priceFiltered.anchorPrice,
    },
    ...(enrichedImage ? { enrichedImage } : {}),
  };
}

export async function discoverLiveProducts(
  rawQuery = '',
  {
    category = '',
    fetchImpl = globalThis.fetch,
    timeoutMs = SEARCH_TIMEOUT_MS,
    adapters = DEFAULT_ADAPTERS,
    limit = 16,
    page = 1,
  } = {}
) {
  const catLower = cleanText(category).toLowerCase();
  const safePage = Math.max(1, Math.min(10, Math.floor(Number(page) || 1)));
  const effectiveQuery =
    cleanText(rawQuery) || CATEGORY_SEARCH_DEFAULTS[catLower] || (catLower && catLower !== 'all' ? catLower : 'popular electronics');

  let candidates = [];
  let searchedStores = [];
  let warnings = [];

  if (isSerperConfigured()) {
    try {
      const serperRes = await fetchSerperShoppingCached(effectiveQuery, {
        fetchImpl,
        timeoutMs,
        num: Math.max(20, Number(limit) || 16),
        page: safePage,
      });
      if (serperRes.items.length > 0) {
        candidates = serperRes.items;
        searchedStores = Array.from(new Set(serperRes.items.map((i) => i.store).filter(Boolean)));
      }
    } catch (err) {
      warnings.push({
        store: 'Google Shopping (Serper)',
        reason: describeSerperFailure(err),
      });
    }
  }

  if (candidates.length === 0) {
    const adapterRes = await runStoreAdapters(
      effectiveQuery,
      adapters,
      { fetchImpl, timeoutMs }
    );
    candidates = adapterRes.candidates;
    searchedStores = adapterRes.searchedStores;
    warnings = [...warnings, ...adapterRes.warnings];
  }

  const safeLimit = Math.max(1, Math.min(40, Number(limit) || 16));
  const discovered = [];
  const seenUrls = new Set();

  for (const cand of candidates) {
    if (discovered.length >= safeLimit) break;
    if (!cand?.title || !(cand.price > 0) || !cand.canonicalUrl) continue;
    if (isExcludedInternationalDomain(cand.canonicalUrl, cand.store)) continue;
    if (seenUrls.has(cand.canonicalUrl)) continue;
    seenUrls.add(cand.canonicalUrl);

    const brand = inferBrandFromTitle(cand.title);
    const detectedCat = classifyCategory(cand.title, cand.canonicalUrl, effectiveQuery);

    // Filter out mismatched accessories when discovering for a specific non-accessory category
    if (
      catLower &&
      catLower !== 'all' &&
      catLower !== 'accessories' &&
      catLower !== 'general' &&
      detectedCat.toLowerCase() === 'accessories'
    ) {
      continue;
    }

    const finalCategory =
      detectedCat === 'General' && catLower && catLower !== 'all'
        ? CATEGORY_DISPLAY_NAMES[catLower] || category.charAt(0).toUpperCase() + category.slice(1)
        : detectedCat;

    discovered.push({
      title: cand.title,
      normalizedName: buildNormalizedName(cand.title, brand),
      brand,
      category: finalCategory,
      image: cand.image || '',
      images: cand.image ? [cand.image] : [],
      listing: {
        store: normalizeStoreName(cand.store, cand.canonicalUrl),
        url: cand.canonicalUrl,
        canonicalUrl: cand.canonicalUrl,
        price: cand.price,
        currency: cand.currency || 'INR',
        inStock: cand.inStock !== false,
        seller: cand.seller || '',
        shipping: cand.shipping || '',
        lastCheckedAt: cand.lastCheckedAt || new Date(),
      },
    });
  }

  return {
    items: discovered,
    searchedStores,
    warnings,
  };
}
