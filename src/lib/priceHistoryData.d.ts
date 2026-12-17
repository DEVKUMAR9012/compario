import type { PriceHistoryPoint } from '../types/trackedProduct';

export interface DailyPriceHistoryResult {
  points: PriceHistoryPoint[];
  filteredOutCount: number;
}

export function sanitizeDailyBestPriceHistory(
  history: PriceHistoryPoint[],
  options?: { anchorPrice?: number | null; todayTimestamp?: number; trustedStores?: string[] | null }
): DailyPriceHistoryResult;

export function getDailyBestPriceHistory(history: PriceHistoryPoint[]): PriceHistoryPoint[];
