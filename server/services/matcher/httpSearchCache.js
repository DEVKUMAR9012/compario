// Only GET /live-search may serve a previous response on provider failure.
// Monitoring and product writes never consult this fallback.
export function withSearchCache(search, now = Date.now) {
  const cache = new Map();
  return async (query, options) => {
    const key = JSON.stringify([query.toLowerCase(), options.category, options.page, options.limit]);
    const hit = cache.get(key);
    const age = hit ? now() - hit.time : Infinity;
    if (age < 60_000) return { ...hit.data, cached: true };
    let data;
    try {
      data = await search(query, options);
    } catch (error) {
      if (age >= 30 * 60_000) throw error;
    }
    if (age < 30 * 60_000 && (!data || (data.warning && !data.results?.length))) {
      return {
        ...hit.data, cached: true, stale: true,
        warning: 'Store search is unavailable. Showing saved results from ' + new Date(hit.time).toISOString(),
      };
    }
    if (data.results?.length && !data.warning) {
      cache.delete(key);
      if (cache.size >= 64) cache.delete(cache.keys().next().value);
      cache.set(key, { data, time: now() });
    }
    return data;
  };
}
