import { PRICE_FLOOR_RATIO, PRICE_CEILING_RATIO } from '../../shared/indianStores.js';
import {
  buildSearchQuery, computeMatchScore, isSerperConfigured, MATCH_THRESHOLD,
  normalizeStoreName, searchSerperShopping,
} from './crossStoreMatcher.js';
import { canonicalizeUrl, isExcludedInternationalDomain } from './urlScraper.js';

export function isBlockedScrape(error) {
  return error?.code === 'SCRAPE_BLOCKED' || Number(error?.statusCode ?? error?.status ?? error?.response?.status) === 403 ||
    /\b(?:captcha|403)\b/i.test(error?.message || '');
}

function identity(listing) {
  try {
    const url = new URL(canonicalizeUrl(listing.canonicalUrl || listing.url));
    const host = url.hostname.replace(/^(?:www|m)\./, '');
    if (host === 'amazon.in' && url.pathname.startsWith('/dp/')) return host + url.pathname;
    if (host === 'flipkart.com' && url.searchParams.get('pid')) return host + ':' + url.searchParams.get('pid');
    if (host === 'google.com' && url.searchParams.get('prds')) return host + ':' + url.searchParams.get('prds');
    return url.href;
  } catch {
    return '';
  }
}

// A fallback must identify the same offer. A similar title alone cannot
// establish that a different URL still sells the tracked variant.
function verifiedRefresh(product, listing, offers) {
  const key = identity(listing);
  const store = normalizeStoreName(listing.store, listing.canonicalUrl || listing.url);
  if (!key || !store || !(listing.price > 0)) return null;
  for (const offer of offers) {
    const url = offer.canonicalUrl || offer.url;
    if (identity(offer) !== key || normalizeStoreName(offer.store, url) !== store ||
        isExcludedInternationalDomain(url, offer.store) || offer.inStock === false ||
        String(offer.currency || 'INR').toUpperCase() !== 'INR' ||
        !Number.isFinite(offer.price) || offer.price <= 0 ||
        offer.price < listing.price * PRICE_FLOOR_RATIO || offer.price > listing.price * PRICE_CEILING_RATIO) continue;
    const score = computeMatchScore(product, offer);
    if (!score.matched || score.score < MATCH_THRESHOLD) continue;
    const checked = new Date(offer.lastCheckedAt);
    if (!Number.isFinite(checked.getTime()) || checked <= new Date(listing.lastCheckedAt || 0)) continue;
    return { ...listing, price: Math.round(offer.price), inStock: true, lastCheckedAt: checked };
  }
  return null;
}

export function createBlockedRefresh({
  search = searchSerperShopping,
  limit = process.env.SERPER_MONITOR_MAX_LOOKUPS,
} = {}) {
  // Off unless the operator allocates a budget. Reserve before awaiting I/O.
  let remaining = Math.min(50, Math.max(0, Math.floor(Number(limit) || 0)));
  return async (product, failures) => {
    if (!remaining || !failures.length || (search === searchSerperShopping && !isSerperConfigured())) return [];
    const query = buildSearchQuery(product);
    if (!query) return [];
    remaining--;
    const offers = await search(query, { timeoutMs: 4500 });
    return failures.map(({ listing }) => verifiedRefresh(product, listing, offers)).filter(Boolean);
  };
}
