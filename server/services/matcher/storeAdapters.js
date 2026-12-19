import { cleanText } from './brandAndVariant.js';
import { parsePrice, canonicalizeUrl, isExcludedInternationalDomain } from '../urlScraper.js';
import * as cheerio from 'cheerio';
import { SEARCH_TIMEOUT_MS, searchSerpApiShopping } from './serperClient.js';

const DESKTOP_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-IN,en;q=0.9',
};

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

export const DEFAULT_ADAPTERS = [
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

export async function runStoreAdapters(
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
