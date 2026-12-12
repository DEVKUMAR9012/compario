import type { PriceHistoryPoint } from '../types/trackedProduct';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

function indiaDayKey(timestamp: number) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

/** Collapse same-day retailer observations to the lowest real price recorded that day. */
export function getDailyBestPriceHistory(history: PriceHistoryPoint[]): PriceHistoryPoint[] {
  const bestByDay = new Map<string, { point: PriceHistoryPoint; timestamp: number }>();

  for (const point of history || []) {
    const timestamp = new Date(point.recordedAt).getTime();
    const price = Number(point.price);
    if (point.inStock === false || !Number.isFinite(timestamp) || !Number.isFinite(price) || price <= 0) continue;

    const day = indiaDayKey(timestamp);
    const previous = bestByDay.get(day);
    if (!previous || price < Number(previous.point.price)) {
      bestByDay.set(day, {
        point: { ...point, price, recordedAt: new Date(timestamp).toISOString() },
        timestamp,
      });
    }
  }

  return Array.from(bestByDay.values())
    .sort((a, b) => a.timestamp - b.timestamp)
    .map(({ point }) => point);
}

export function getPriceHistoryReadiness(history: PriceHistoryPoint[]) {
  const dailyPoints = getDailyBestPriceHistory(history);
  const first = dailyPoints.length ? new Date(dailyPoints[0].recordedAt).getTime() : 0;
  const last = dailyPoints.length ? new Date(dailyPoints[dailyPoints.length - 1].recordedAt).getTime() : 0;

  return {
    dailyPoints,
    hasMultipleDays: dailyPoints.length >= 2,
    coversNinetyDays: dailyPoints.length >= 2 && last - first >= NINETY_DAYS_MS,
  };
}
