const FOOD_CACHE_TTL_MS = 30 * 60 * 1000;

export const placesCache = new Map();

export const platformsCache = new Map();

export const geoCache = new Map();

export function clearFoodCache() {
  placesCache.clear();
  platformsCache.clear();
  geoCache.clear();
}

export function getCached(cacheMap, key) {
  const entry = cacheMap.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt >= FOOD_CACHE_TTL_MS) {
    cacheMap.delete(key);
    return null;
  }
  return entry.data;
}

export function setCached(cacheMap, key, data) {
  if (cacheMap.size > 200) {
    const oldestKey = cacheMap.keys().next().value;
    if (oldestKey) cacheMap.delete(oldestKey);
  }
  cacheMap.set(key, { createdAt: Date.now(), data });
}
