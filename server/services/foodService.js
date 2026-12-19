import axios from 'axios';
import { isSerperConfigured } from './crossStoreMatcher.js';

const FOOD_CACHE_TTL_MS = 30 * 60 * 1000;
const placesCache = new Map();
const platformsCache = new Map();
const geoCache = new Map();

export function clearFoodCache() {
  placesCache.clear();
  platformsCache.clear();
  geoCache.clear();
}

export async function reverseGeocodeCoords(
  lat,
  lng,
  { axiosImpl = axios, timeoutMs = 5000 } = {}
) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return '';
  if (typeof axiosImpl?.get !== 'function') return '';

  const key = `${latNum.toFixed(3)}::${lngNum.toFixed(3)}`;
  const cached = getCached(geoCache, key);
  if (cached !== null) return cached;

  try {
    const res = await axiosImpl.get('https://nominatim.openstreetmap.org/reverse', {
      params: { format: 'jsonv2', lat: latNum, lon: lngNum, zoom: 14, addressdetails: 1 },
      headers: {
        'User-Agent': 'ComparioApp/1.0 (+https://compario-nine.vercel.app)',
        'Accept-Language': 'en-IN,en',
      },
      timeout: timeoutMs,
    });
    const addr = res?.data?.address || {};
    const locality = normalizeSpace(
      addr.suburb ||
      addr.neighbourhood ||
      addr.city_district ||
      addr.quarter ||
      addr.town ||
      ''
    );
    const city = normalizeSpace(addr.city || addr.state_district || addr.state || '');
    const resolved = [locality, city]
      .filter(Boolean)
      .filter((part, idx, arr) => arr.findIndex((p) => p.toLowerCase() === part.toLowerCase()) === idx)
      .join(', ');
    if (resolved) {
      setCached(geoCache, key, resolved);
      return resolved;
    }
  } catch {
    // Fall through to BigDataCloud backup reverse geocoder when using live HTTP client
  }

  if (axiosImpl === axios && process.env.NODE_ENV !== 'test') {
    try {
      const bdcRes = await axiosImpl.get(
        'https://api.bigdatacloud.net/data/reverse-geocode-client',
        {
          params: { latitude: latNum, longitude: lngNum, localityLanguage: 'en' },
          timeout: timeoutMs,
        }
      );
      const bdcLocality = normalizeSpace(bdcRes?.data?.locality || '');
      const bdcCity = normalizeSpace(
        bdcRes?.data?.city || bdcRes?.data?.principalSubdivision || ''
      );
      const resolved = [bdcLocality, bdcCity]
        .filter(Boolean)
        .filter((part, idx, arr) => arr.findIndex((p) => p.toLowerCase() === part.toLowerCase()) === idx)
        .join(', ');
      if (resolved) {
        setCached(geoCache, key, resolved);
        return resolved;
      }
    } catch {
      return '';
    }
  }

  return '';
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
  const match =
    raw.match(
      /(?:average\s*cost|cost\s*for\s*two|approx\.?[^₹Rs]*|(?:₹|Rs\.?\s*))\s*(?:₹|Rs\.?\s*)?([\d,]{2,6})\s*(?:for\s*two|for\s*2)/i
    ) || raw.match(/(?:₹|Rs\.?\s*)\s*([\d,]{2,6})\s*for\s*(?:two|2)/i);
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
    Magicpin: `https://www.magicpin.in/india/All/Search/?query=${encodeURIComponent(qRestaurant)}`,
    EatSure: `https://www.eatsure.com/search?q=${encodeURIComponent(qRestaurant)}`,
  };
}

async function fetchSerperPlaces(q, ll, { axiosImpl = axios, timeoutMs = 10000 } = {}) {
  const payload = { q, gl: 'in' };
  if (ll) payload.ll = ll;
  const response = await axiosImpl.post('https://google.serper.dev/maps', payload, {
    headers: {
      'X-API-Key': process.env.SERPER_API_KEY,
      'Content-Type': 'application/json',
    },
    timeout: timeoutMs,
  });
  return Array.isArray(response?.data?.places) ? response.data.places : [];
}

function mapSerperPlace(
  p,
  idx,
  { hasCoords, latNum, lngNum, areaForUrls, cleanQuery, fallbackKind = 'Restaurant' }
) {
  const distKm =
    hasCoords && p.latitude !== undefined && p.longitude !== undefined
      ? haversineKm(latNum, lngNum, p.latitude, p.longitude)
      : null;
  const safeWebsite = normalizeFoodPlatformUrl(p.website || '');
  const name = normalizeSpace(p.title);
  const category = normalizeSpace(p.category || (fallbackKind === 'Hotel' ? 'Hotel' : 'Restaurant'));
  const venueKind = /\b(hotels?|resort|inn|suites|palace|lodge|lodging|hostel|motel)\b/i.test(
    `${category} ${name}`
  )
    ? 'Hotel'
    : fallbackKind === 'Hotel' && !/\b(restaurant|cafe|bakery|bistro|bar|dhaba|kitchen)\b/i.test(category)
      ? 'Hotel'
      : 'Restaurant';
  return {
    id: String(p.cid || `place-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
    name,
    address: normalizeSpace(p.address),
    category,
    venueKind,
    rating: typeof p.rating === 'number' ? p.rating : Number(p.rating) || null,
    ratingCount: typeof p.ratingCount === 'number' ? p.ratingCount : Number(p.ratingCount) || null,
    priceLevel: normalizeSpace(p.priceLevel || ''),
    latitude: Number.isFinite(Number(p.latitude)) ? Number(p.latitude) : null,
    longitude: Number.isFinite(Number(p.longitude)) ? Number(p.longitude) : null,
    distanceKm: distKm,
    website: safeWebsite,
    cid: p.cid ? String(p.cid) : '',
    platformSearchUrls: buildFoodPlatformSearchUrls(name, areaForUrls, cleanQuery),
  };
}

export async function searchNearbyRestaurants(
  { area = '', query = '', lat = null, lng = null, venueType = 'all', limit = 18 } = {},
  { axiosImpl = axios, timeoutMs = 10000 } = {}
) {
  if (!isSerperConfigured()) {
    const err = new Error('SERPER_API_KEY is required for live nearby restaurant search.');
    err.statusCode = 503;
    err.code = 'SERPER_UNCONFIGURED';
    throw err;
  }

  let cleanArea = normalizeSpace(area);
  const cleanQuery = normalizeSpace(query);
  const cleanVenueType =
    venueType === 'hotels' || venueType === 'restaurants' ? venueType : 'all';
  const hasCoords =
    lat !== null &&
    lng !== null &&
    lat !== '' &&
    lng !== '' &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lng));
  const latNum = hasCoords ? Number(lat) : null;
  const lngNum = hasCoords ? Number(lng) : null;

  let resolvedArea = cleanArea;
  if (
    !cleanArea &&
    hasCoords &&
    typeof axiosImpl?.get === 'function' &&
    !(process.env.NODE_ENV === 'test' && axiosImpl === axios)
  ) {
    const reverseArea = await reverseGeocodeCoords(latNum, lngNum, { axiosImpl });
    if (reverseArea) {
      cleanArea = reverseArea;
      resolvedArea = reverseArea;
    }
  }

  const locationSuffix = cleanArea ? `in ${cleanArea}` : hasCoords ? '' : 'near me India';
  const ll = hasCoords ? `@${latNum.toFixed(4)},${lngNum.toFixed(4)},14z` : '';
  const shouldDualFetchAll = cleanVenueType === 'all' && !cleanQuery;

  const restTerm = cleanQuery
    ? /\b(hotels?|restaurants?|cafes?)\b/i.test(cleanQuery)
      ? cleanQuery
      : `${cleanQuery} restaurants`
    : 'popular restaurants';
  const hotelTerm = cleanQuery
    ? /\bhotels?\b/i.test(cleanQuery)
      ? cleanQuery
      : `${cleanQuery} hotel`
    : 'hotels';

  const primaryQuery = normalizeSpace(
    cleanVenueType === 'hotels' ? `${hotelTerm} ${locationSuffix}` : `${restTerm} ${locationSuffix}`
  );
  const secondaryQuery = shouldDualFetchAll ? normalizeSpace(`${hotelTerm} ${locationSuffix}`) : '';
  const searchQuery = secondaryQuery ? `${primaryQuery} + ${secondaryQuery}` : primaryQuery;

  const cacheKey = `${searchQuery.toLowerCase()}::${cleanVenueType}::${ll}`;
  const cached = getCached(placesCache, cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const maxItems = Math.max(1, Math.min(25, Number(limit) || 18));
  const areaForUrls = resolvedArea || cleanArea;
  let restaurants = [];

  if (shouldDualFetchAll) {
    const [restRes, hotelRes] = await Promise.allSettled([
      fetchSerperPlaces(primaryQuery, ll, { axiosImpl, timeoutMs }),
      fetchSerperPlaces(secondaryQuery, ll, { axiosImpl, timeoutMs }),
    ]);

    if (restRes.status === 'rejected' && hotelRes.status === 'rejected') {
      throw restRes.reason;
    }

    const restMapped = (restRes.status === 'fulfilled' ? restRes.value : [])
      .map((p, idx) =>
        mapSerperPlace(p, idx, {
          hasCoords,
          latNum,
          lngNum,
          areaForUrls,
          cleanQuery,
          fallbackKind: 'Restaurant',
        })
      )
      .filter((r) => Boolean(r.name));

    const hotelMapped = (hotelRes.status === 'fulfilled' ? hotelRes.value : [])
      .map((p, idx) =>
        mapSerperPlace(p, idx + 100, {
          hasCoords,
          latNum,
          lngNum,
          areaForUrls,
          cleanQuery,
          fallbackKind: 'Hotel',
        })
      )
      .filter((r) => Boolean(r.name));

    const seen = new Set();
    const maxLen = Math.max(restMapped.length, hotelMapped.length);
    for (let i = 0; i < maxLen && restaurants.length < maxItems; i++) {
      for (const candidate of [restMapped[i], hotelMapped[i]]) {
        if (!candidate || restaurants.length >= maxItems) continue;
        const dedupeKey = candidate.cid ? `cid:${candidate.cid}` : `name:${candidate.name.toLowerCase()}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        restaurants.push(candidate);
      }
    }
  } else {
    const rawPlaces = await fetchSerperPlaces(primaryQuery, ll, { axiosImpl, timeoutMs });
    const seen = new Set();
    for (let idx = 0; idx < rawPlaces.length && restaurants.length < maxItems; idx++) {
      const mapped = mapSerperPlace(rawPlaces[idx], idx, {
        hasCoords,
        latNum,
        lngNum,
        areaForUrls,
        cleanQuery,
        fallbackKind: cleanVenueType === 'hotels' ? 'Hotel' : 'Restaurant',
      });
      if (!mapped.name) continue;
      const dedupeKey = mapped.cid ? `cid:${mapped.cid}` : `name:${mapped.name.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      restaurants.push(mapped);
    }
  }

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
    resolvedArea: resolvedArea || '',
    venueType: cleanVenueType,
    restaurants,
    cached: false,
    source: 'serper-maps',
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
    const snippetCost = parseCostForTwo(`${item.title || ''} ${item.snippet || ''}`);
    const snippetDishes = parseDishPriceMentions(item.snippet || '', cleanDish);
    const snippetRating = typeof item.rating === 'number' ? item.rating : Number(item.rating) || null;
    const snippetRatingCount =
      typeof item.ratingCount === 'number' ? item.ratingCount : Number(item.ratingCount) || null;

    if (!cleanUrl) {
      const existing = byPlatform.get(platform.name);
      if (existing) {
        if (existing.costForTwo === null && snippetCost !== null) {
          existing.costForTwo = snippetCost;
        }
        if (existing.rating === null && snippetRating !== null) {
          existing.rating = snippetRating;
          existing.ratingCount = existing.ratingCount ?? snippetRatingCount;
        }
        if ((!existing.dishMentions || existing.dishMentions.length === 0) && snippetDishes.length > 0) {
          existing.dishMentions = snippetDishes;
        }
        continue;
      }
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
        rating: snippetRating,
        ratingCount: snippetRatingCount,
        costForTwo: snippetCost,
        dishMentions: snippetDishes,
      });
      continue;
    }

    const candidate = {
      platform: platform.name,
      platformKey: platform.key,
      url: cleanUrl,
      urlType: 'verified_listing',
      title: normalizeSpace(item.title || cleanRestaurant),
      snippet: normalizeSpace(item.snippet || ''),
      rating: snippetRating,
      ratingCount: snippetRatingCount,
      costForTwo: snippetCost,
      dishMentions: snippetDishes,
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
      } else {
        byPlatform.set(platform.name, {
          ...existing,
          costForTwo: existing.costForTwo ?? candidate.costForTwo,
          rating: existing.rating ?? candidate.rating,
          ratingCount: existing.ratingCount ?? candidate.ratingCount,
          dishMentions: existing.dishMentions?.length > 0 ? existing.dishMentions : candidate.dishMentions,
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

  const verifiedOffers = platforms.filter((p) => p.urlType === 'verified_listing');
  const costOffers = platforms
    .filter((p) => typeof p.costForTwo === 'number' && p.costForTwo > 0)
    .sort((a, b) => a.costForTwo - b.costForTwo);
  const ratedOffers = platforms
    .filter((p) => typeof p.rating === 'number' && p.rating > 0)
    .sort((a, b) => b.rating - a.rating || (b.ratingCount || 0) - (a.ratingCount || 0));

  const cheapestByCost =
    costOffers.length >= 2
      ? {
          platform: costOffers[0].platform,
          costForTwo: costOffers[0].costForTwo,
          highestCostForTwo: costOffers[costOffers.length - 1].costForTwo,
          savingsVsHighest: Math.max(
            0,
            costOffers[costOffers.length - 1].costForTwo - costOffers[0].costForTwo
          ),
        }
      : costOffers.length === 1
        ? {
            platform: costOffers[0].platform,
            costForTwo: costOffers[0].costForTwo,
            highestCostForTwo: costOffers[0].costForTwo,
            savingsVsHighest: 0,
          }
        : null;

  const bestRated = ratedOffers[0]
    ? {
        platform: ratedOffers[0].platform,
        rating: ratedOffers[0].rating,
        ratingCount: ratedOffers[0].ratingCount,
      }
    : null;
  const hasDirectSite = platforms.some((p) => p.platformKey === 'direct');
  const snippetDishCount = platforms.reduce((acc, p) => acc + (p.dishMentions?.length || 0), 0);

  let summaryLine = `Compare ${cleanRestaurant} across Zomato, Swiggy, Magicpin & EatSure.`;
  if (cheapestByCost && cheapestByCost.savingsVsHighest > 0) {
    summaryLine = `${cheapestByCost.platform} lists lower cost-for-two (₹${cheapestByCost.costForTwo} vs ₹${cheapestByCost.highestCostForTwo} — ~₹${cheapestByCost.savingsVsHighest} cheaper).`;
  } else if (bestRated) {
    summaryLine = `${bestRated.platform} holds the highest indexed rating (${bestRated.rating}★)${hasDirectSite ? ' · Direct venue site also available.' : '.'}`;
  }

  const out = {
    restaurant: cleanRestaurant,
    area: cleanArea,
    dish: cleanDish,
    platforms,
    verdict: {
      verifiedCount: verifiedOffers.length,
      cheapestByCost,
      bestRated,
      hasDirectSite,
      snippetDishCount,
      summaryLine,
    },
    cached: false,
    source: 'serper-search',
  };
  setCached(platformsCache, cacheKey, out);
  return out;
}

const CARD_PLATFORMS = ['Swiggy', 'Zomato', 'Magicpin'];

function buildVenueCardComparison(platforms = [], dishQuery = '') {
  const byName = new Map(platforms.map((p) => [p.platform, p]));
  const dishPrices = {};
  const costPrices = {};
  let dishCount = 0;
  let costCount = 0;
  let matchedDishTitle = '';

  for (const plat of CARD_PLATFORMS) {
    const offer = byName.get(plat);
    if (!offer) continue;
    const pickedDish =
      (dishQuery && offer.dishMentions?.find((d) => d.matchesQuery)) ||
      offer.dishMentions?.[0] ||
      null;
    if (pickedDish && pickedDish.price > 0) {
      dishPrices[plat] = { price: pickedDish.price, label: pickedDish.dish };
      dishCount += 1;
      if (!matchedDishTitle) matchedDishTitle = pickedDish.dish;
    }
    if (typeof offer.costForTwo === 'number' && offer.costForTwo > 0) {
      costPrices[plat] = offer.costForTwo;
      costCount += 1;
    }
  }

  const useDishBasis = dishCount >= 2 || (dishCount === 1 && costCount === 0);
  const basis = useDishBasis ? 'dish' : costCount >= 1 ? 'cost_for_two' : 'link_only';
  const basisLabel = useDishBasis
    ? matchedDishTitle || dishQuery || 'Indexed dish'
    : basis === 'cost_for_two'
      ? 'for two'
      : 'Live rate';

  const priceEntries = [];
  const prices = {};

  for (const plat of CARD_PLATFORMS) {
    const offer = byName.get(plat) || null;
    const amount = useDishBasis
      ? dishPrices[plat]?.price ?? null
      : basis === 'cost_for_two'
        ? costPrices[plat] ?? null
        : null;
    if (typeof amount === 'number' && amount > 0) {
      priceEntries.push({ platform: plat, price: amount });
    }
    prices[plat] = {
      platform: plat,
      price: amount,
      label: useDishBasis
        ? dishPrices[plat]?.label || ''
        : amount
          ? 'for two'
          : '',
      rating: offer?.rating ?? null,
      ratingCount: offer?.ratingCount ?? null,
      url: offer?.url || '',
      urlType: offer?.urlType || 'search_fallback',
    };
  }

  const sortedAmounts = [...priceEntries].sort((a, b) => a.price - b.price);
  const cheapest = sortedAmounts[0] || null;
  const highest = sortedAmounts.length >= 2 ? sortedAmounts[sortedAmounts.length - 1] : null;
  const savingsAmount =
    cheapest && highest ? Math.max(0, highest.price - cheapest.price) : 0;

  return {
    basis,
    basisLabel,
    prices,
    cheapestPlatform: cheapest?.platform || null,
    cheapestPrice: cheapest?.price ?? null,
    highestPrice: highest?.price ?? null,
    savingsAmount,
    featuredDish: matchedDishTitle || '',
  };
}

export async function compareNearbyPlatforms(
  { restaurants = [], area = '', dish = '', limit = 8 } = {},
  { axiosImpl = axios, timeoutMs = 10000 } = {}
) {
  if (!isSerperConfigured()) {
    const err = new Error('SERPER_API_KEY is required for live multi-platform comparison.');
    err.statusCode = 503;
    err.code = 'SERPER_UNCONFIGURED';
    throw err;
  }

  const targets = (Array.isArray(restaurants) ? restaurants : [])
    .filter((r) => r && normalizeSpace(r.name))
    .slice(0, Math.max(1, Math.min(8, Number(limit) || 8)));

  if (targets.length === 0) {
    return {
      venues: [],
      overallPlatforms: [],
      recommendedPlatform: null,
      checkedCount: 0,
    };
  }

  const venues = [];
  const platformAgg = new Map();

  for (let i = 0; i < targets.length; i += 4) {
    const chunk = targets.slice(i, i + 4);
    const settled = await Promise.allSettled(
      chunk.map(async (item) => {
        const res = await findRestaurantPlatforms(
          {
            restaurant: item.name,
            area: area || item.address || '',
            dish,
            website: item.website || '',
          },
          { axiosImpl, timeoutMs }
        );
        return { item, res };
      })
    );

    for (const outcome of settled) {
      if (outcome.status !== 'fulfilled') continue;
      const { item, res } = outcome.value;
      const byPlat = Object.fromEntries(res.platforms.map((p) => [p.platform, p]));
      const cheapestPlat = res.verdict?.cheapestByCost?.platform || null;
      const cardComparison = buildVenueCardComparison(res.platforms, dish);

      venues.push({
        id: item.id || item.name,
        name: item.name,
        venueKind: item.venueKind || 'Restaurant',
        address: item.address || '',
        rating: item.rating ?? null,
        distanceKm: item.distanceKm ?? null,
        verdict: res.verdict,
        cardComparison,
        byPlatform: byPlat,
        platforms: res.platforms,
      });

      for (const p of res.platforms) {
        if (p.platformKey === 'direct') continue;
        const curr = platformAgg.get(p.platform) || {
          platform: p.platform,
          verifiedCount: 0,
          ratingSum: 0,
          ratingN: 0,
          costSum: 0,
          costN: 0,
          cheapestWins: 0,
          dishSnippetCount: 0,
        };
        if (p.urlType === 'verified_listing') curr.verifiedCount += 1;
        if (typeof p.rating === 'number' && p.rating > 0) {
          curr.ratingSum += p.rating;
          curr.ratingN += 1;
        }
        if (typeof p.costForTwo === 'number' && p.costForTwo > 0) {
          curr.costSum += p.costForTwo;
          curr.costN += 1;
        }
        if (cheapestPlat === p.platform && res.verdict?.cheapestByCost?.savingsVsHighest > 0) {
          curr.cheapestWins += 1;
        }
        curr.dishSnippetCount += p.dishMentions?.length || 0;
        platformAgg.set(p.platform, curr);
      }
    }
  }

  const overallPlatforms = Array.from(platformAgg.values())
    .map((entry) => ({
      platform: entry.platform,
      verifiedCount: entry.verifiedCount,
      totalChecked: venues.length,
      avgRating: entry.ratingN > 0 ? Math.round((entry.ratingSum / entry.ratingN) * 10) / 10 : null,
      avgCostForTwo: entry.costN > 0 ? Math.round(entry.costSum / entry.costN) : null,
      cheapestWins: entry.cheapestWins,
      dishSnippetCount: entry.dishSnippetCount,
    }))
    .sort(
      (a, b) =>
        b.cheapestWins - a.cheapestWins ||
        b.verifiedCount - a.verifiedCount ||
        (a.avgCostForTwo || 99999) - (b.avgCostForTwo || 99999) ||
        (b.avgRating || 0) - (a.avgRating || 0)
    );

  const top = overallPlatforms[0] || null;
  const recommendedPlatform = top
    ? {
        platform: top.platform,
        reason:
          top.cheapestWins > 0
            ? `Cheapest cost-for-two on ${top.cheapestWins} nearby venue${top.cheapestWins === 1 ? '' : 's'} with ${top.verifiedCount}/${top.totalChecked} verified listings.`
            : `Most indexed nearby listings (${top.verifiedCount}/${top.totalChecked})${top.avgRating ? ` · avg ${top.avgRating}★` : ''}.`,
      }
    : null;

  return {
    venues,
    overallPlatforms,
    recommendedPlatform,
    checkedCount: venues.length,
  };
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
