import axios from 'axios';
import { isSerperConfigured } from './crossStoreMatcher.js';

const FOOD_CACHE_TTL_MS = 30 * 60 * 1000;
const placesCache = new Map();
const platformsCache = new Map();

export function clearFoodCache() {
  placesCache.clear();
  platformsCache.clear();
}

function normalizeSpace(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCached(cacheMap, key) {
  const entry = cacheMap.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt >= FOOD_CACHE_TTL_MS) {
    cacheMap.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(cacheMap, key, data) {
  if (cacheMap.size > 200) {
    const oldestKey = cacheMap.keys().next().value;
    if (oldestKey) cacheMap.delete(oldestKey);
  }
  cacheMap.set(key, { createdAt: Date.now(), data });
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const values = [lat1, lng1, lat2, lng2].map(Number);
  if (values.some((n) => !Number.isFinite(n))) return null;
  const [aLat, aLng, bLat, bLng] = values;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * sinLng * sinLng;
  const km = 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(km * 10) / 10;
}

export function parseCostForTwo(text = '') {
  const raw = normalizeSpace(text);
  if (!raw) return null;
  const match = raw.match(
    /(?:average\s*cost|cost\s*for\s*two|approx\.?[^₹]*|₹)\s*₹?\s*([\d,]{2,6})\s*(?:for\s*two|for\s*2)/i
  ) || raw.match(/₹\s*([\d,]{2,6})\s*for\s*(?:two|2)/i);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(num) && num >= 50 && num <= 25000 ? num : null;
}

export function parseDishPriceMentions(text = '', dishQuery = '') {
  const raw = normalizeSpace(text);
  if (!raw) return [];
  const results = [];
  const seen = new Set();

  // Match patterns like "Chicken Biryani ₹349" or "Paneer Tikka - ₹290"
  const regex = /([A-Za-z][A-Za-z0-9\s&'()/-]{2,42}?)\s*(?:[-–:@|]|\bis\b)?\s*(?:₹|Rs\.?\s*)\s*([\d,]{2,5})/gi;
  let m;
  while ((m = regex.exec(raw)) !== null) {
    const trailing = raw.slice(m.index + m[0].length, m.index + m[0].length + 24);
    const label = normalizeSpace(m[1])
      .replace(/^(?:popular\s*(?:items|dishes)|menu|highlights|best\s*sellers?|items)\s*[:\-–]\s*/i, '')
      .replace(/^(and|or|with|for|at|from)\s+/i, '');
    const price = Number(m[2].replace(/,/g, ''));
    if (
      !label ||
      label.length < 3 ||
      /average\s*cost|cost\s*for\b|approx|for\s*(?:two|2)|delivery|discount|off\b|save|upto|above|minimum/i.test(label) ||
      /^\s*for\s*(?:two|2)/i.test(trailing) ||
      !Number.isFinite(price) ||
      price < 20 ||
      price > 5000
    ) {
      continue;
    }
    const key = `${label.toLowerCase()}::${price}`;
    if (seen.has(key)) continue;
    seen.add(key);

    let matchesQuery = false;
    if (dishQuery) {
      const qTokens = dishQuery
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      const lLower = label.toLowerCase();
      matchesQuery = qTokens.some((t) => lLower.includes(t));
    }

    results.push({ dish: label, price, matchesQuery });
    if (results.length >= 6) break;
  }

  return results;
}

const PLATFORM_RULES = [
  { key: 'zomato', name: 'Zomato', hostPattern: /(?:^|\.)zomato\.com$/i },
  { key: 'swiggy', name: 'Swiggy', hostPattern: /(?:^|\.)swiggy\.com$/i },
  { key: 'magicpin', name: 'Magicpin', hostPattern: /(?:^|\.)magicpin\.in$/i },
  { key: 'eatsure', name: 'EatSure', hostPattern: /(?:^|\.)eatsure\.com$/i },
  { key: 'eazydiner', name: 'EazyDiner', hostPattern: /(?:^|\.)eazydiner\.com$/i },
  { key: 'ondc', name: 'ONDC / Mystore', hostPattern: /(?:^|\.)(?:mystore\.in|bajajfinservmarkets\.in)$/i },
];

export function detectFoodPlatform(url = '', displayedLink = '') {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    for (const rule of PLATFORM_RULES) {
      if (rule.hostPattern.test(host)) {
        return rule;
      }
    }
  } catch {
    // Fall back to displayedLink check if URL invalid
  }

  const disp = String(displayedLink || '').toLowerCase();
  for (const rule of PLATFORM_RULES) {
    if (disp.includes(rule.key)) {
      return rule;
    }
  }
  return { key: 'direct', name: 'Restaurant Direct' };
}

export function normalizeFoodPlatformUrl(rawUrl = '') {
  const input = String(rawUrl || '').trim();
  if (!input) return '';
  try {
    const u = new URL(input);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    // Reject opaque Google redirect wrappers like https://www.google.com/goto?url=CAES...
    if (/(?:^|\.)google\.[a-z.]+$/i.test(u.hostname) && u.pathname.startsWith('/goto')) {
      const target = u.searchParams.get('url') || u.searchParams.get('q') || '';
      if (/^https?:\/\//i.test(target)) {
        return normalizeFoodPlatformUrl(target);
      }
      return '';
    }
    return u.toString();
  } catch {
    return '';
  }
}

export function buildFoodPlatformSearchUrls(restaurant, area = '', dish = '') {
  const qRestaurant = normalizeSpace([restaurant, area].filter(Boolean).join(' '));
  const qMenu = normalizeSpace([restaurant, dish, area].filter(Boolean).join(' '));
  return {
    Zomato: `https://www.zomato.com/search?q=${encodeURIComponent(qRestaurant)}`,
    Swiggy: `https://www.swiggy.com/search?query=${encodeURIComponent(qMenu || qRestaurant)}`,
    Magicpin: `https://magicpin.in/india/New-Delhi/All/Search/?query=${encodeURIComponent(qRestaurant)}`,
    EatSure: `https://www.eatsure.com/search?q=${encodeURIComponent(qRestaurant)}`,
  };
}

export async function searchNearbyRestaurants(
  { area = '', query = '', lat = null, lng = null, limit = 15 } = {},
  { axiosImpl = axios, timeoutMs = 10000 } = {}
) {
  if (!isSerperConfigured()) {
    const err = new Error('SERPER_API_KEY is required for live nearby restaurant search.');
    err.statusCode = 503;
    err.code = 'SERPER_UNCONFIGURED';
    throw err;
  }

  const cleanArea = normalizeSpace(area);
  const cleanQuery = normalizeSpace(query);
  const hasCoords =
    lat !== null &&
    lng !== null &&
    lat !== '' &&
    lng !== '' &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lng));
  const latNum = hasCoords ? Number(lat) : null;
  const lngNum = hasCoords ? Number(lng) : null;

  const baseTerm = cleanQuery ? `${cleanQuery} restaurants` : 'popular restaurants';
  const searchQuery = cleanArea ? `${baseTerm} in ${cleanArea}` : `${baseTerm} near me India`;
  const ll = hasCoords ? `@${latNum.toFixed(4)},${lngNum.toFixed(4)},14z` : '';

  const cacheKey = `${searchQuery.toLowerCase()}::${ll}`;
  const cached = getCached(placesCache, cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const payload = { q: searchQuery, gl: 'in' };
  if (ll) payload.ll = ll;

  const response = await axiosImpl.post('https://google.serper.dev/places', payload, {
    headers: {
      'X-API-Key': process.env.SERPER_API_KEY,
      'Content-Type': 'application/json',
    },
    timeout: timeoutMs,
  });

  const rawPlaces = Array.isArray(response?.data?.places) ? response.data.places : [];
  const maxItems = Math.max(1, Math.min(25, Number(limit) || 15));

  const restaurants = rawPlaces
    .slice(0, maxItems)
    .map((p, idx) => {
      const distKm =
        hasCoords && p.latitude !== undefined && p.longitude !== undefined
          ? haversineKm(latNum, lngNum, p.latitude, p.longitude)
          : null;
      const safeWebsite = normalizeFoodPlatformUrl(p.website || '');
      return {
        id: String(p.cid || `place-${idx}-${normalizeSpace(p.title).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
        name: normalizeSpace(p.title),
        address: normalizeSpace(p.address),
        category: normalizeSpace(p.category || 'Restaurant'),
        rating: typeof p.rating === 'number' ? p.rating : Number(p.rating) || null,
        ratingCount: typeof p.ratingCount === 'number' ? p.ratingCount : Number(p.ratingCount) || null,
        priceLevel: normalizeSpace(p.priceLevel || ''),
        latitude: Number.isFinite(Number(p.latitude)) ? Number(p.latitude) : null,
        longitude: Number.isFinite(Number(p.longitude)) ? Number(p.longitude) : null,
        distanceKm: distKm,
        website: safeWebsite,
        cid: p.cid ? String(p.cid) : '',
      };
    })
    .filter((r) => Boolean(r.name));

  if (hasCoords) {
    restaurants.sort((a, b) => {
      if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
      if (a.distanceKm !== null) return -1;
      if (b.distanceKm !== null) return 1;
      return (b.rating || 0) - (a.rating || 0);
    });
  }

  const out = {
    query: searchQuery,
    area: cleanArea || (hasCoords ? `${latNum.toFixed(3)}, ${lngNum.toFixed(3)}` : 'India'),
    restaurants,
    cached: false,
    source: 'serper-places',
  };
  setCached(placesCache, cacheKey, out);
  return out;
}

export async function findRestaurantPlatforms(
  { restaurant = '', area = '', dish = '', website = '' } = {},
  { axiosImpl = axios, timeoutMs = 10000 } = {}
) {
  const cleanRestaurant = normalizeSpace(restaurant);
  if (!cleanRestaurant) {
    const err = new Error('Restaurant name is required.');
    err.statusCode = 400;
    throw err;
  }
  if (!isSerperConfigured()) {
    const err = new Error('SERPER_API_KEY is required for live food platform lookup.');
    err.statusCode = 503;
    err.code = 'SERPER_UNCONFIGURED';
    throw err;
  }

  const cleanArea = normalizeSpace(area);
  const cleanDish = normalizeSpace(dish);
  const cacheKey = `${cleanRestaurant.toLowerCase()}::${cleanArea.toLowerCase()}::${cleanDish.toLowerCase()}`;
  const cached = getCached(platformsCache, cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const queryParts = [cleanRestaurant, cleanArea, cleanDish]
    .filter(Boolean)
    .join(' ');
  const serperQuery = `${queryParts} site:zomato.com OR site:swiggy.com OR site:magicpin.in OR site:eatsure.com OR site:eazydiner.com`;

  const response = await axiosImpl.post(
    'https://google.serper.dev/search',
    { q: serperQuery, gl: 'in', hl: 'en', num: 10 },
    {
      headers: {
        'X-API-Key': process.env.SERPER_API_KEY,
        'Content-Type': 'application/json',
      },
      timeout: timeoutMs,
    }
  );

  const organic = Array.isArray(response?.data?.organic) ? response.data.organic : [];
  const byPlatform = new Map();

  for (const item of organic) {
    const cleanUrl = normalizeFoodPlatformUrl(item.link || '');
    const platform = detectFoodPlatform(cleanUrl || item.displayedLink || '', item.displayedLink || '');
    if (!cleanUrl && !byPlatform.has(platform.name)) {
      // Keep snippet/rating metadata if a Google wrapper held Swiggy/Zomato rating, with search fallback URL
      const fallbacks = buildFoodPlatformSearchUrls(cleanRestaurant, cleanArea, cleanDish);
      const fallbackUrl = fallbacks[platform.name];
      if (!fallbackUrl) continue;
      byPlatform.set(platform.name, {
        platform: platform.name,
        platformKey: platform.key,
        url: fallbackUrl,
        urlType: 'search_fallback',
        title: normalizeSpace(item.title || cleanRestaurant),
        snippet: normalizeSpace(item.snippet || ''),
        rating: typeof item.rating === 'number' ? item.rating : Number(item.rating) || null,
        ratingCount: typeof item.ratingCount === 'number' ? item.ratingCount : Number(item.ratingCount) || null,
        costForTwo: parseCostForTwo(`${item.title || ''} ${item.snippet || ''}`),
        dishMentions: parseDishPriceMentions(item.snippet || '', cleanDish),
      });
      continue;
    }
    if (!cleanUrl) continue;

    const candidate = {
      platform: platform.name,
      platformKey: platform.key,
      url: cleanUrl,
      urlType: 'verified_listing',
      title: normalizeSpace(item.title || cleanRestaurant),
      snippet: normalizeSpace(item.snippet || ''),
      rating: typeof item.rating === 'number' ? item.rating : Number(item.rating) || null,
      ratingCount: typeof item.ratingCount === 'number' ? item.ratingCount : Number(item.ratingCount) || null,
      costForTwo: parseCostForTwo(`${item.title || ''} ${item.snippet || ''}`),
      dishMentions: parseDishPriceMentions(item.snippet || '', cleanDish),
    };

    const existing = byPlatform.get(platform.name);
    if (!existing) {
      byPlatform.set(platform.name, candidate);
    } else {
      // Upgrade search_fallback with verified direct link or richer rating/cost metadata
      const score = (x) =>
        (x.urlType === 'verified_listing' ? 10 : 0) +
        (x.rating ? 4 : 0) +
        (x.costForTwo ? 3 : 0) +
        (x.dishMentions?.length ? 2 : 0);
      if (score(candidate) > score(existing)) {
        byPlatform.set(platform.name, {
          ...candidate,
          costForTwo: candidate.costForTwo ?? existing.costForTwo,
          rating: candidate.rating ?? existing.rating,
          ratingCount: candidate.ratingCount ?? existing.ratingCount,
          dishMentions: candidate.dishMentions.length > 0 ? candidate.dishMentions : existing.dishMentions,
        });
      }
    }
  }

  const safeWebsite = normalizeFoodPlatformUrl(website);
  if (safeWebsite && !byPlatform.has('Restaurant Direct')) {
    const directPlat = detectFoodPlatform(safeWebsite);
    if (directPlat.key === 'direct') {
      byPlatform.set('Restaurant Direct', {
        platform: 'Restaurant Direct',
        platformKey: 'direct',
        url: safeWebsite,
        urlType: 'verified_listing',
        title: `${cleanRestaurant} Official Ordering / Site`,
        snippet: 'Direct restaurant website (zero aggregator commission possible).',
        rating: null,
        ratingCount: null,
        costForTwo: null,
        dishMentions: [],
      });
    }
  }

  // Ensure all primary Indian food delivery platforms are accessible even if unindexed in top 10
  const fallbackUrls = buildFoodPlatformSearchUrls(cleanRestaurant, cleanArea, cleanDish);
  for (const [platName, searchUrl] of Object.entries(fallbackUrls)) {
    if (!byPlatform.has(platName)) {
      byPlatform.set(platName, {
        platform: platName,
        platformKey: platName.toLowerCase(),
        url: searchUrl,
        urlType: 'search_fallback',
        title: `Search "${cleanRestaurant}" on ${platName}`,
        snippet: `Open ${platName} to inspect live dish menu, coupons & delivery fee for your exact location.`,
        rating: null,
        ratingCount: null,
        costForTwo: null,
        dishMentions: [],
      });
    }
  }

  const order = ['Zomato', 'Swiggy', 'Magicpin', 'EatSure', 'EazyDiner', 'ONDC / Mystore', 'Restaurant Direct'];
  const platforms = Array.from(byPlatform.values()).sort((a, b) => {
    if (a.urlType !== b.urlType) return a.urlType === 'verified_listing' ? -1 : 1;
    const ai = order.indexOf(a.platform);
    const bi = order.indexOf(b.platform);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  const out = {
    restaurant: cleanRestaurant,
    area: cleanArea,
    dish: cleanDish,
    platforms,
    cached: false,
    source: 'serper-search',
  };
  setCached(platformsCache, cacheKey, out);
  return out;
}

const DISH_STOP_WORDS = new Set([
  'veg',
  'non',
  'with',
  'and',
  'the',
  'in',
  'of',
  'special',
  'classic',
  'regular',
  'medium',
  'large',
  'small',
  'full',
  'half',
  'plate',
  'combo',
  'pcs',
  'pieces',
]);

export function tokenizeDishName(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !DISH_STOP_WORDS.has(t));
}

export function dishSimilarity(nameA = '', nameB = '') {
  const aTokens = tokenizeDishName(nameA);
  const bTokens = tokenizeDishName(nameB);
  if (aTokens.length === 0 || bTokens.length === 0) return 0;
  const aSet = new Set(aTokens);
  const bSet = new Set(bTokens);
  let overlap = 0;
  for (const t of aSet) {
    if (bSet.has(t)) overlap += 1;
  }
  return overlap / Math.max(aSet.size, bSet.size);
}

export function normalizeCartBreakdown(raw = {}) {
  const items = Array.isArray(raw.items)
    ? raw.items
        .map((it) => {
          const name = normalizeSpace(it?.name || '');
          const qty = Math.max(1, Math.round(Number(it?.qty || 1)));
          const unitPrice = Math.max(0, Number(it?.unitPrice ?? it?.price ?? 0));
          const lineTotal =
            Number.isFinite(Number(it?.lineTotal)) && Number(it.lineTotal) > 0
              ? Number(it.lineTotal)
              : unitPrice * qty;
          return { name, qty, unitPrice: Math.round(unitPrice * 100) / 100, lineTotal: Math.round(lineTotal * 100) / 100 };
        })
        .filter((it) => it.name && it.lineTotal > 0)
    : [];

  const computedItemSubtotal = items.reduce((s, it) => s + it.lineTotal, 0);
  const itemSubtotal =
    computedItemSubtotal > 0
      ? computedItemSubtotal
      : Math.max(0, Number(raw.itemSubtotal || 0));

  const deliveryFee = Math.max(0, Number(raw.deliveryFee || 0));
  const packagingFee = Math.max(0, Number(raw.packagingFee || 0));
  const platformFee = Math.max(0, Number(raw.platformFee || 0));
  const explicitGst = raw.gstAmount !== undefined && raw.gstAmount !== null && raw.gstAmount !== ''
    ? Math.max(0, Number(raw.gstAmount))
    : null;
  const gstAmount =
    explicitGst !== null
      ? explicitGst
      : raw.applyStandardGst
        ? Math.round(itemSubtotal * 0.05)
        : 0;

  const couponDiscount = Math.max(0, Number(raw.couponDiscount || 0));
  const bankDiscount = Math.max(0, Number(raw.bankDiscount || 0));
  const totalDiscount = couponDiscount + bankDiscount;

  const computedTotal = Math.max(
    0,
    Math.round((itemSubtotal + deliveryFee + packagingFee + platformFee + gstAmount - totalDiscount) * 100) / 100
  );
  const parsedDomTotal = Number(raw.finalTotal || 0);
  const finalTotal =
    raw.preferParsedTotal && Number.isFinite(parsedDomTotal) && parsedDomTotal > 0
      ? Math.round(parsedDomTotal * 100) / 100
      : computedTotal;

  return {
    platform: normalizeSpace(raw.platform || 'Platform'),
    restaurantName: normalizeSpace(raw.restaurantName || ''),
    couponCode: normalizeSpace(raw.couponCode || ''),
    membershipLabel: normalizeSpace(raw.membershipLabel || ''),
    capturedAt: raw.capturedAt || new Date().toISOString(),
    source: raw.source || 'manual',
    items,
    itemSubtotal: Math.round(itemSubtotal * 100) / 100,
    deliveryFee: Math.round(deliveryFee * 100) / 100,
    packagingFee: Math.round(packagingFee * 100) / 100,
    platformFee: Math.round(platformFee * 100) / 100,
    gstAmount: Math.round(gstAmount * 100) / 100,
    couponDiscount: Math.round(couponDiscount * 100) / 100,
    bankDiscount: Math.round(bankDiscount * 100) / 100,
    finalTotal,
  };
}

export function compareFoodCarts(rawCarts = []) {
  const normalized = (Array.isArray(rawCarts) ? rawCarts : [])
    .map(normalizeCartBreakdown)
    .filter((c) => c.itemSubtotal > 0 || c.finalTotal > 0);

  if (normalized.length === 0) {
    return {
      carts: [],
      cheapest: null,
      mostExpensive: null,
      savings: 0,
      savingsPercent: 0,
      dishMatches: [],
    };
  }

  const sorted = [...normalized].sort((a, b) => a.finalTotal - b.finalTotal);
  const cheapest = sorted[0];
  const mostExpensive = sorted[sorted.length - 1];
  const savings = Math.max(0, Math.round((mostExpensive.finalTotal - cheapest.finalTotal) * 100) / 100);
  const savingsPercent =
    mostExpensive.finalTotal > 0 ? Math.round((savings / mostExpensive.finalTotal) * 100) : 0;

  // Build dish-by-dish alignment matrix across platforms using primary cart as anchor
  const anchor = sorted[0];
  const dishMatches = [];
  const usedByPlatform = new Map(sorted.map((c) => [c.platform, new Set()]));

  for (const item of anchor.items) {
    const perPlatform = {
      [anchor.platform]: {
        name: item.name,
        qty: item.qty,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      },
    };
    usedByPlatform.get(anchor.platform)?.add(item.name);

    for (let i = 1; i < sorted.length; i += 1) {
      const other = sorted[i];
      const usedSet = usedByPlatform.get(other.platform);
      let bestMatch = null;
      let bestScore = 0;

      for (const candidate of other.items) {
        if (usedSet?.has(candidate.name)) continue;
        const sim = dishSimilarity(item.name, candidate.name);
        if (sim >= 0.45 && sim > bestScore) {
          bestScore = sim;
          bestMatch = candidate;
        }
      }

      if (bestMatch) {
        usedSet?.add(bestMatch.name);
        perPlatform[other.platform] = {
          name: bestMatch.name,
          qty: bestMatch.qty,
          unitPrice: bestMatch.unitPrice,
          lineTotal: bestMatch.lineTotal,
        };
      }
    }

    const prices = Object.values(perPlatform).map((p) => p.lineTotal);
    const minLine = Math.min(...prices);
    const maxLine = Math.max(...prices);
    dishMatches.push({
      dishName: item.name,
      perPlatform,
      cheapestLineTotal: minLine,
      maxLineDiff: Math.round((maxLine - minLine) * 100) / 100,
    });
  }

  return {
    carts: sorted,
    cheapest: {
      platform: cheapest.platform,
      finalTotal: cheapest.finalTotal,
      restaurantName: cheapest.restaurantName,
    },
    mostExpensive: {
      platform: mostExpensive.platform,
      finalTotal: mostExpensive.finalTotal,
    },
    savings,
    savingsPercent,
    dishMatches,
  };
}
