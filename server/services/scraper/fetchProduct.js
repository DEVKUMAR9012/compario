import dns from 'node:dns/promises';
import { validateProductUrl, assertSafePublicAddress, ScrapeError } from './ssrfGuard.js';
import { detectStore, canonicalizeUrl } from './storeRegistry.js';
import { parseProductHtml } from './htmlExtractors.js';

const DESKTOP_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-IN,en;q=0.9',
  'Cache-Control': 'no-cache',
};

const MAX_REDIRECTS = 8;

const FETCH_TIMEOUT_MS = 12_000;

export async function resolveRedirectsSafely(
  rawUrl,
  { fetchImpl = globalThis.fetch, dnsLookup = dns.lookup } = {}
) {
  let currentUrl = validateProductUrl(rawUrl).toString();
  await assertSafePublicAddress(new URL(currentUrl).hostname, dnsLookup);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetchImpl(currentUrl, {
        method: 'GET',
        headers: DESKTOP_HEADERS,
        redirect: 'manual',
        signal: controller.signal,
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.get?.('location');
        await response.body?.cancel?.();
        if (!location) break;
        const next = validateProductUrl(new URL(location, currentUrl).href);
        await assertSafePublicAddress(next.hostname, dnsLookup);
        currentUrl = next.href;
        continue;
      }

      const effective = validateProductUrl(response.url || currentUrl);
      if (effective.hostname !== new URL(currentUrl).hostname) {
        await assertSafePublicAddress(effective.hostname, dnsLookup);
      }
      // Keep the deadline active through the response body, not just the headers.
      return {
        finalUrl: effective.href,
        canonicalUrl: canonicalizeUrl(effective.href),
        status: response.status,
        html: await response.text(),
      };
    } catch (err) {
      if (err instanceof ScrapeError) throw err;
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
