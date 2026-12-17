const TRUSTED_STORE = /amazon|flipkart|croma|reliance\s*digital|vijay\s*sales|tata\s*cliq|jiomart|poorvika|sangeetha|lotus\s*electronics/i;

function indiaDayKey(timestamp) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function median(values) {
  if (values.length === 0) return null;
  const middle = Math.floor(values.length / 2);
  return values.length % 2
    ? values[middle]
    : Math.round((values[middle - 1] + values[middle]) / 2);
}

/**
 * Sanitize observed history to one lowest verified INR point per India calendar day.
 * A daily trusted-retailer cluster (or today's live anchor) rejects extreme price glitches.
 */
export function sanitizeDailyBestPriceHistory(
  history,
  { anchorPrice = null, todayTimestamp = Date.now(), trustedStores = null } = {}
) {
  const trustedStoreKeys = Array.isArray(trustedStores)
    ? new Set(trustedStores.map((store) => String(store).trim().toLowerCase()))
    : null;
  const byDay = new Map();
  for (const point of history || []) {
    const timestamp = new Date(point?.recordedAt).getTime();
    const price = Math.round(Number(point?.price));
    if (
      point?.inStock === false ||
      (point?.currency && String(point.currency).toUpperCase() !== 'INR') ||
      !Number.isFinite(timestamp) ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      continue;
    }
    const day = indiaDayKey(timestamp);
    const items = byDay.get(day) || [];
    items.push({ ...point, price, recordedAt: new Date(timestamp).toISOString(), timestamp });
    byDay.set(day, items);
  }

  let filteredOutCount = 0;
  const points = [];
  const todayKey = indiaDayKey(todayTimestamp);
  for (const [day, observations] of byDay) {
    const trustedPrices = observations
      .filter((point) => trustedStoreKeys
        ? trustedStoreKeys.has(String(point.store || '').trim().toLowerCase())
        : TRUSTED_STORE.test(String(point.store || ''))
      )
      .map((point) => point.price)
      .sort((a, b) => a - b);
    const lowerHalf = trustedPrices.slice(0, Math.ceil(trustedPrices.length / 2));
    const dayAnchor = median(lowerHalf);
    const effectiveAnchor = dayAnchor || (day === todayKey ? Number(anchorPrice) || null : null);
    const minimum = effectiveAnchor ? effectiveAnchor * 0.55 : 0;
    const maximum = effectiveAnchor ? effectiveAnchor * 1.55 : Infinity;
    const valid = observations.filter((point) => {
      const accepted = point.price >= minimum && point.price <= maximum;
      if (!accepted) filteredOutCount += 1;
      return accepted;
    });
    if (valid.length === 0) continue;

    const best = valid.reduce((lowest, point) =>
      point.price < lowest.price || (point.price === lowest.price && point.timestamp < lowest.timestamp)
        ? point
        : lowest
    );
    points.push({
      ...best,
      recordedAt: new Date(best.timestamp).toISOString(),
    });
  }

  points.sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());
  return { points, filteredOutCount };
}

export function getDailyBestPriceHistory(history) {
  return sanitizeDailyBestPriceHistory(history).points;
}
