import * as defaultProductStore from '../productStore.js';
import { isSerperConfigured } from './crossStoreMatcher.js';
import { extractSpecsFromTitle, parsePrice, sanitizeScrapedText } from './urlScraper.js';

const SERPER_WEB_SEARCH_ENDPOINT = 'https://google.serper.dev/search';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 400;
const specEnrichCache = new Map();

export function clearSpecEnrichCache() {
  specEnrichCache.clear();
}

function cleanText(val) {
  return sanitizeScrapedText(val);
}

function mapKgKey(rawKey) {
  const k = cleanText(rawKey).toLowerCase();
  if (/display|screen/.test(k)) return 'Display';
  if (/processor|chipset|soc|cpu/.test(k)) return 'Processor';
  if (/camera|rear camera|main camera/.test(k)) return 'Camera';
  if (/battery|playback/.test(k)) return 'Battery';
  if (/\bram\b|\bmemory\b/.test(k) && !/storage/.test(k)) return 'RAM';
  if (/storage|rom/.test(k)) return 'Storage';
  if (/operating system|\bos\b/.test(k)) return 'OS';
  if (/refresh/.test(k)) return 'Refresh Rate';
  if (/connectivity|network|bluetooth/.test(k)) return 'Connectivity';
  return '';
}

/**
 * Deterministically parse structured product specifications & verified launch/MRP price
 * from a Google Search (Serper /search) response payload without hallucinating missing data.
 */
export function parseSpecsFromSearchPayload(payload, product = {}) {
  const specs = {};
  let mrp = 0;

  if (!payload || typeof payload !== 'object') {
    return { specs, mrp };
  }

  // 1. Google Knowledge Graph attributes (when available)
  const kgAttrs = payload.knowledgeGraph?.attributes;
  if (kgAttrs && typeof kgAttrs === 'object') {
    for (const [rawKey, rawVal] of Object.entries(kgAttrs)) {
      const mapped = mapKgKey(rawKey);
      const val = cleanText(rawVal);
      if (mapped && val && val.length <= 120 && !specs[mapped]) {
        specs[mapped] = val;
      }
    }
  }

  // 2. Organic snippets (e.g., GSMArena, 91mobiles, official brand specs)
  const organic = Array.isArray(payload.organic) ? payload.organic : [];
  const snippets = organic
    .slice(0, 5)
    .map((item) => cleanText(item?.snippet || ''))
    .filter(Boolean);
  const combined = [cleanText(payload.answerBox?.snippet), ...snippets].filter(Boolean).join(' • ');

  if (combined) {
    if (!specs.Display) {
      const disp =
        combined.match(/\b(\d{1,2}(?:\.\d{1,2})?)\s*(?:″|"|inch(?:es)?)\s*(?:[A-Za-z0-9+\s-]{0,24}(?:display|AMOLED|OLED|IPS|LCD|Retina|Panel))?/i) ||
        combined.match(/\b((?:LTPO\s*)?(?:AMOLED|Super Retina XDR|OLED|IPS|4K UHD|QHD\+)[^,;•]{0,30}\d+(?:Hz)?)/i);
      if (disp) {
        specs.Display = cleanText(disp[0]).replace(/\s+display$/i, '').slice(0, 64);
      }
    }

    if (!specs.Processor) {
      const cpu = combined.match(
        /\b(Exynos\s+\d{3,4}[a-z]*|Snapdragon\s+[4678]\s*(?:s\s*)?Gen\s*\d+(?:\s*\(\d+\s*nm\))?|Apple\s*(?:A1[4-9]\s*(?:Pro)?|M[1-5](?:\s*(?:Pro|Max|Ultra))?)|MediaTek\s+Dimensity\s+\d{3,4}[a-z0-9\s-]{0,16}|Dimensity\s+\d{3,4}[a-z]*|Tensor\s+G\d+|Intel\s*Core\s*(?:Ultra\s*\d+|i[3579](?:-\d{4,5}[A-Z]*)?)|AMD\s*Ryzen\s*[3579]\s*(?:\d{4}[A-Z]*)?)\b/i
      );
      if (cpu) {
        specs.Processor = cleanText(cpu[1]).slice(0, 64);
      }
    }

    if (!specs.Battery) {
      const batt =
        combined.match(/\b([2-9],?\d{3}|1\d{4})\s*mAh(?:\s*(?:battery|Typ))?(?:\s*\((\d{2,3}W[^)]*)\))?/i) ||
        combined.match(/\bup to\s+(\d{1,3})\s*(?:hrs?|hours?)\s*(?:of\s+)?(?:battery|playback)/i);
      if (batt) {
        specs.Battery = batt[2] ? `${batt[1]} mAh (${batt[2]})` : batt[0].includes('mAh') ? `${batt[1].replace(',', '')} mAh` : `${batt[1]} Hours`;
      }
    }

    if (!specs.RAM) {
      const ram = combined.match(/\b(\d{1,2})\s*GB\s*RAM\b/i);
      if (ram) specs.RAM = `${ram[1]} GB`;
    }

    if (!specs.Storage) {
      const storage = combined.match(/\b(64|128|256|512)\s*GB\s*(?:storage|internal|ROM|SSD)?\b|\b(1|2)\s*TB\s*(?:storage|SSD)?\b/i);
      if (storage) {
        specs.Storage = cleanText(storage[0])
          .replace(/\s+(?:storage|internal|ROM|SSD)$/i, '')
          .replace(/^(\d+)\s*(GB|TB)$/i, (_, n, u) => `${n} ${u.toUpperCase()}`);
      }
    }

    if (!specs.Camera) {
      const cam = combined.match(/\b(\d{2,3}\s*MP(?:\s*\+\s*\d{1,3}\s*MP){1,2}(?:[^,;•]{0,28}camera)?|\d{2,3}\s*MP\s*(?:main|primary|triple|dual|OIS|camera)[^,;•]{0,28})/i);
      if (cam) {
        specs.Camera = cleanText(cam[1]).slice(0, 64);
      }
    }

    if (!specs['Refresh Rate']) {
      const hz = combined.match(/\b(90|120|144|165|240)\s*Hz\b/i);
      if (hz) specs['Refresh Rate'] = `${hz[1]}Hz`;
    }

    // Verified MRP / launch price (strictly requires explicit MRP or launch price framing)
    const mrpMatches = Array.from(
      combined.matchAll(/(?:MRP|M\.R\.P\.|launch(?:ed)?\s+(?:at|price)|original\s+price)\s*(?:of|:|is)?\s*(?:₹|Rs\.?|INR)\s*([\d,]+)/gi)
    );
    const currentBest = Number(product?.currentBestPrice || 0);
    for (const match of mrpMatches) {
      const candidate = parsePrice(match[1]);
      if (
        candidate &&
        candidate > 0 &&
        (currentBest <= 0 || (candidate >= currentBest && candidate <= currentBest * 2.5))
      ) {
        if (candidate > mrp) mrp = candidate;
      }
    }
  }

  // Pick up verified rating aggregate if returned by search results
  const ratedItem = organic.find((item) => Number(item?.rating) > 0 && Number(item?.rating) <= 5);
  if (ratedItem && !specs.Rating) {
    const countPart =
      Number(ratedItem.ratingCount) > 0
        ? ` (${Number(ratedItem.ratingCount).toLocaleString('en-IN')} reviews)`
        : '';
    specs.Rating = `${Number(ratedItem.rating).toFixed(1)}/5${countPart}`;
  }

  return { specs, mrp };
}

/**
 * Enrich a tracked product with factual specifications & MRP using title parsing and (at most once
 * every 7 days when specs are sparse) a cached Serper Web Search query.
 */
export async function enrichProductWithRealData(
  product,
  {
    fetchImpl = globalThis.fetch,
    store = defaultProductStore,
    force = false,
    timeoutMs = 5500,
  } = {}
) {
  if (!product?.id) return product;

  const existingSpecs =
    product.specs && typeof product.specs === 'object' && !Array.isArray(product.specs)
      ? { ...product.specs }
      : {};
  const titleSpecs = extractSpecsFromTitle(product.title, product.category);
  const mergedSpecs = { ...titleSpecs, ...existingSpecs };

  const recentlyUpdated =
    !force &&
    product.specsUpdatedAt &&
    Date.now() - new Date(product.specsUpdatedAt).getTime() < SEVEN_DAYS_MS;

  const hasEnoughSpecs = Object.keys(mergedSpecs).length >= 3;
  const maxListingMrp = Math.max(
    0,
    ...(Array.isArray(product.listings) ? product.listings.map((l) => Number(l.mrp || 0)) : [])
  );
  let nextMrp = Math.max(Number(product.mrp || 0), maxListingMrp);

  const cacheHit = !force ? specEnrichCache.get(product.id) : null;
  if (cacheHit && cacheHit.expiresAt > Date.now()) {
    Object.assign(mergedSpecs, cacheHit.specs, existingSpecs);
    if (cacheHit.mrp > nextMrp) nextMrp = cacheHit.mrp;
    return await store.updateProductEnrichment(product.id, {
      specs: Object.fromEntries(Object.entries(mergedSpecs).slice(0, 12)),
      ...(nextMrp > 0 ? { mrp: nextMrp } : {}),
    });
  }

  const canQuerySerper = isSerperConfigured() || fetchImpl !== globalThis.fetch;
  if (!recentlyUpdated && (!hasEnoughSpecs || !(nextMrp > Number(product.currentBestPrice || 0))) && canQuerySerper) {
    const apiKey = (process.env.SERPER_API_KEY || '').trim() || 'test-key';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const q = `${cleanText(product.title)} specifications MRP price India`;
      const res = await fetchImpl(SERPER_WEB_SEARCH_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({ q, gl: 'in', hl: 'en', num: 5 }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        const parsed = parseSpecsFromSearchPayload(data, product);
        for (const [k, v] of Object.entries(parsed.specs)) {
          if (!mergedSpecs[k] && v) mergedSpecs[k] = v;
        }
        if (parsed.mrp > nextMrp) {
          nextMrp = parsed.mrp;
        }
        if (specEnrichCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = specEnrichCache.keys().next().value;
          if (oldest !== undefined) specEnrichCache.delete(oldest);
        }
        specEnrichCache.set(product.id, {
          expiresAt: Date.now() + CACHE_TTL_MS,
          specs: parsed.specs,
          mrp: parsed.mrp,
        });
      }
    } catch {
      // Fall back gracefully to title-extracted specs
    } finally {
      clearTimeout(timer);
    }
  }

  const finalSpecs = Object.fromEntries(Object.entries(mergedSpecs).slice(0, 12));
  return await store.updateProductEnrichment(product.id, {
    specs: finalSpecs,
    ...(nextMrp > 0 ? { mrp: nextMrp } : {}),
    specsUpdatedAt: new Date(),
  });
}
