import dns from 'node:dns';
import { cleanText } from './brandAndVariant.js';
import { parsePrice, canonicalizeUrl, isExcludedInternationalDomain, buildAffiliateUrl, parseCurrencyAmount } from '../urlScraper.js';
import { normalizeStoreName } from './storeNames.js';

// Also applies to standalone catalog sync jobs that don't import the HTTP server.
export function preferIPv4() {
  dns.setDefaultResultOrder('ipv4first');
}

export const SEARCH_TIMEOUT_MS = 12_000;

export const LIVE_SHOPPING_TIMEOUT_MS = 8_500;

const LIVE_WEB_TIMEOUT_MS = 10_000;

const SERPER_ENDPOINT = 'https://google.serper.dev/shopping';

const SERPER_WEB_ENDPOINT = 'https://google.serper.dev/search';

const SERPER_CACHE_TTL_MS = 30 * 60 * 1000;

const SERPER_CACHE_MAX_ENTRIES = 500;

const serperShoppingCache = new Map();

const serperWebCache = new Map();

const inFlightSerperRequests = new Map();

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

export function describeSerperFailure(error) {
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
  serperWebCache.clear();
  inFlightSerperRequests.clear();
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

function metric(endpoint, outcome, details = {}) {
  console.info(JSON.stringify({ event: 'serper', endpoint, outcome, ...details }));
}

async function postSerper(endpoint, url, init, fetchImpl) {
  const start = Date.now();
  let status;
  try {
    const response = await fetchImpl(url, init);
    status = response.status;
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(formatSerperHttpError(status, error?.message || error?.error || ''));
    }
    const data = await response.json();
    metric(endpoint, 'success', {
      status, elapsedMs: Date.now() - start,
      credits: Number.isFinite(data?.credits) ? data.credits : null,
    });
    return data;
  } catch (error) {
    metric(endpoint, 'failed', { status, elapsedMs: Date.now() - start, credits: null });
    throw error;
  }
}

async function cachedRequest(endpoint, cache, key, bypass, run) {
  const flightKey = endpoint + ':' + key;
  if (!bypass) {
    const hit = getFreshLruEntry(cache, key);
    const pending = inFlightSerperRequests.get(flightKey);
    if (hit || pending) {
      metric(endpoint, hit ? 'cache' : 'coalesced', { credits: 0 });
      return { items: hit ? hit.items : await pending, cached: true };
    }
  }
  const promise = run();
  if (!bypass) inFlightSerperRequests.set(flightKey, promise);
  try {
    const items = await promise;
    pruneAndSetCacheEntry(cache, key, items);
    return { items, cached: false };
  } finally {
    if (inFlightSerperRequests.get(flightKey) === promise) inFlightSerperRequests.delete(flightKey);
  }
}

function cloneSerperItems(items) {
  return items.map((item) => ({
    ...item,
    lastCheckedAt: new Date(item.lastCheckedAt),
  }));
}

function pruneAndSetCacheEntry(cacheMap, cacheKey, items) {
  if (cacheMap.has(cacheKey)) {
    cacheMap.delete(cacheKey);
  } else if (cacheMap.size >= SERPER_CACHE_MAX_ENTRIES) {
    const oldestKey = cacheMap.keys().next().value;
    if (oldestKey !== undefined) {
      cacheMap.delete(oldestKey);
    }
  }
  cacheMap.set(cacheKey, {
    expiresAt: Date.now() + SERPER_CACHE_TTL_MS,
    items,
  });
}

function getFreshLruEntry(cacheMap, cacheKey) {
  const hit = cacheMap.get(cacheKey);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    cacheMap.delete(cacheKey);
    return null;
  }
  // O(1) LRU promotion
  cacheMap.delete(cacheKey);
  cacheMap.set(cacheKey, hit);
  return hit;
}

export async function fetchSerperShoppingCached(
  query,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = LIVE_SHOPPING_TIMEOUT_MS,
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
  const cacheKey = JSON.stringify([cleanQuery.toLowerCase(), gl, hl, safePage, Math.max(15, safeNum)]);

  const runRequest = async () => {
    if (fetchImpl === globalThis.fetch) preferIPv4();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const data = await postSerper('shopping', SERPER_ENDPOINT, {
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
      }, fetchImpl);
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
        if (!rawUrl || !title || price === null || item?.inStock === false ||
            /out\s*of\s*stock|sold\s*out/i.test(item?.availability || '') ||
            (item?.currency && String(item.currency).toUpperCase() !== 'INR')) continue;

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

      return mapped;
    } finally {
      clearTimeout(timer);
    }
  };

  const { items, cached } = await cachedRequest('shopping', serperShoppingCache, cacheKey, bypassCache, runRequest);
  return { items: cloneSerperItems(items.slice(0, safeNum)), cached };
}

export async function fetchSerperWebOffers(
  query,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = LIVE_WEB_TIMEOUT_MS,
    gl = 'in',
    hl = 'en',
    page = 1,
    bypassCache = false,
  } = {}
) {
  const apiKey = getSerperApiKey();
  const cleanQuery = cleanText(query);
  if (!apiKey || !cleanQuery) {
    return { items: [], cached: false };
  }

  const safePage = Math.max(1, Math.min(10, Math.floor(Number(page) || 1)));
  const cacheKey = JSON.stringify([cleanQuery.toLowerCase(), gl, hl, safePage]);

  const runWebRequest = async () => {
    if (fetchImpl === globalThis.fetch) preferIPv4();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const searchQ = /\bprice\b/i.test(cleanQuery) ? cleanQuery : `${cleanQuery} price India`;
    try {
      const data = await postSerper('web', SERPER_WEB_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({
          q: searchQ,
          gl,
          hl,
          num: 12,
          ...(safePage > 1 ? { page: safePage } : {}),
        }),
        signal: controller.signal,
      }, fetchImpl);
      const organic = Array.isArray(data?.organic) ? data.organic : [];
      const now = new Date();
      const mapped = [];

      for (const item of organic) {
        const rawUrl = item?.link || '';
        const title = cleanText(item?.title || '');
        if (!rawUrl || !title) continue;
        // Skip opaque Google redirect links
        if (/^https?:\/\/(?:www\.)?google\.[^/]+\/goto/i.test(rawUrl)) continue;

        let canonical;
        try {
          canonical = canonicalizeUrl(rawUrl);
        } catch {
          continue;
        }
        if (isExcludedInternationalDomain(canonical, item?.displayedLink || '')) continue;

        const price = parseCurrencyAmount(
          `${item?.priceRange || ''} ${item?.snippet || ''} ${title}`
        );
        if (price === null || price <= 0) continue;

        const store = normalizeStoreName(item?.displayedLink || item?.source || '', canonical);
        const rawImage = cleanText(item?.imageUrl || item?.thumbnailUrl || '');
        const image = /^https?:\/\//i.test(rawImage) ? rawImage : '';
        const cleanDisplayTitle = title
          .replace(/\s*[-|:]\s*(CarDekho|CarWale|BikeWale|BikeDekho|ZigWheels|91Wheels|Cars24|Spinny|Amazon\.in|Flipkart).*$/i, '')
          .trim() || title;

        mapped.push({
          store,
          title: cleanDisplayTitle,
          price,
          url: canonical,
          canonicalUrl: canonical,
          affiliateUrl: buildAffiliateUrl(canonical, store),
          image,
          rating: parseRatingValue(item?.rating),
          ratingCount: parseRatingCountValue(item?.ratingCount ?? item?.reviews),
          shipping: cleanText(item?.snippet || '').slice(0, 110),
          seller: store,
          inStock: true,
          lastCheckedAt: now,
        });
      }

      return mapped;
    } finally {
      clearTimeout(timer);
    }
  };

  const { items, cached } = await cachedRequest('web', serperWebCache, cacheKey, bypassCache, runWebRequest);
  return { items: cloneSerperItems(items), cached };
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

export async function searchSerpApiShopping(query, { fetchImpl = globalThis.fetch, timeoutMs = SEARCH_TIMEOUT_MS } = {}) {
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
