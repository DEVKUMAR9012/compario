import type { PriceHistoryPoint } from '../types/trackedProduct';
import { getDailyBestPriceHistory } from './priceHistoryData.js';

export { getDailyBestPriceHistory } from './priceHistoryData.js';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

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
