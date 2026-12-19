import axios from 'axios';
import { haversineKm, reverseGeocodeCoords } from './geocoder.js';
import { normalizeFoodPlatformUrl, normalizeSpace, buildFoodPlatformSearchUrls } from './foodParsers.js';
import { isSerperConfigured } from '../crossStoreMatcher.js';
import { getCached, placesCache, setCached } from './foodCache.js';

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
