import { searchLocality } from './outletMatch.js';
import axios from 'axios';
import { coordinates, haversineKm, reverseGeocodeCoords } from './geocoder.js';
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
    family: 4,
  });
  const data = response.data || {};
  const center = String(data.ll || '').match(/^@?(-?[\d.]+),\s*(-?[\d.]+)(?:,|$)/);
  return {
    places: Array.isArray(data.places) ? data.places : [],
    center: center ? coordinates(center[1], center[2]) : null,
  };
}

function venuePhoto(place) {
  for (const value of [place.thumbnailUrl, place.imageUrl, place.photoUrl, place.thumbnail]) {
    if (typeof value !== 'string' || !URL.canParse(value)) continue;
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) continue;
    if (/(^|\.)(googleusercontent\.com|ggpht\.com|gstatic\.com|zmtcdn\.com|swiggy\.com|magicpin\.in)$/i.test(url.hostname)) {
      return url.href;
    }
  }
  return null;
}

function mapSerperPlace(
  p,
  idx,
  { origin, areaForUrls, fallbackKind = 'Restaurant' }
) {
  const point = coordinates(p.latitude, p.longitude);
  const distKm = origin && point ? haversineKm(origin.lat, origin.lng, point.lat, point.lng) : null;
  const rating = Number.parseFloat(String(p.rating));
  const reviews = Number(String(p.ratingCount ?? '').replaceAll(',', ''));
  const safeWebsite = normalizeFoodPlatformUrl(p.website || '');
  const name = normalizeSpace(p.title);
  const category = normalizeSpace(p.category || p.type || (fallbackKind === 'Hotel' ? 'Hotel' : 'Restaurant'));
  const venueKind = /\b(hotels?|resort|inn|suites|palace|lodge|lodging|hostel|motel)\b/i.test(
    category
  )
    ? 'Hotel'
    : fallbackKind === 'Hotel' && !/\b(restaurant|cafe|bakery|bistro|bar|dhaba|kitchen)\b/i.test(category)
      ? 'Hotel'
      : 'Restaurant';
  return {
    id: String(p.cid || p.placeId || `place-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`),
    name,
    address: normalizeSpace(p.address),
    category,
    venueKind,
    photoUrl: venuePhoto(p),
    rating: rating > 0 && rating <= 5 ? rating : null,
    ratingCount: Number.isSafeInteger(reviews) && reviews > 0 ? reviews : null,
    priceLevel: normalizeSpace(p.priceLevel || ''),
    latitude: point?.lat ?? null,
    longitude: point?.lng ?? null,
    distanceKm: distKm,
    website: safeWebsite,
    cid: p.cid ? String(p.cid) : '',
    platformSearchUrls: buildFoodPlatformSearchUrls(name, searchLocality(p.address, areaForUrls)),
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
  const gps = coordinates(lat, lng);
  if (!gps && (lat != null || lng != null)) {
    throw Object.assign(new Error('Provide valid latitude and longitude.'), { statusCode: 400 });
  }
  const hasCoords = Boolean(gps);
  const latNum = gps?.lat;
  const lngNum = gps?.lng;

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

  const maxItems = Math.max(1, Math.min(25, Number(limit) || 18));
  const cacheKey = `${searchQuery.toLowerCase()}::${cleanVenueType}::${ll}`;
  const cached = getCached(placesCache, cacheKey);
  if (cached) {
    return { ...cached, restaurants: cached.restaurants.slice(0, maxItems), cached: true };
  }

  // Both searches must use one reference point. A map centre is not the user's GPS position.
  const requests = [primaryQuery, secondaryQuery].filter(Boolean);
  const responses = await Promise.allSettled(
    requests.map(q => fetchSerperPlaces(q, ll, { axiosImpl, timeoutMs }))
  );
  if (responses.every(result => result.status === 'rejected')) throw responses[0].reason;
  const pages = responses.map(result => result.status === 'fulfilled' ? result.value : null);
  const origin = gps || pages.find(page => page?.center)?.center;
  const restaurants = [];
  const seen = new Set();
  const count = Math.max(...pages.map(page => page?.places.length || 0));
  for (let i = 0; i < count; i++) {
    for (const [index, page] of pages.entries()) {
      const place = page?.places[i];
      if (!place) continue;
      const venue = mapSerperPlace(place, i + index * 100, {
        origin, areaForUrls: resolvedArea || cleanArea, cleanQuery,
        fallbackKind: index === 1 || cleanVenueType === 'hotels' ? 'Hotel' : 'Restaurant',
      });
      if (!venue.name) continue;
      const key = place.cid || place.placeId || [venue.name, venue.address].join('|').toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      restaurants.push(venue);
    }
  }

  // Rank the complete response before applying the requested page size.
  if (origin) {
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
    distanceOrigin: gps ? 'gps' : origin ? 'map' : null,
    cached: false,
    source: 'serper-maps',
  };
  setCached(placesCache, cacheKey, out);
  return { ...out, restaurants: restaurants.slice(0, maxItems) };
}
