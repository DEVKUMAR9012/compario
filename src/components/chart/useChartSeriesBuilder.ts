import { PRICE_FLOOR_RATIO, PRICE_CEILING_RATIO, TRUSTED_STORE } from '../../../shared/indianStores.js';
import { type PriceChartProps, type Range, type HistoryObservation, type ChartPoint } from './chartTypes';
import { useSyncExternalStore, useMemo } from 'react';
import { indiaDayKey, storeKey, DAYS_MAP, storeDataKey } from './chartFormat';
import { isExcludedInternationalStoreUrl } from '../../lib/indianStores';
import { type StoreListing } from '../../types/trackedProduct';
import { isVerifiedListing, isTrustedStore, getRobustLiveAnchor, getVerifiedListings } from '../../lib/listingFilter';
import { sanitizeDailyBestPriceHistory } from '../../lib/priceHistoryData.js';


let clockSnapshot = Date.now();

let clockInterval: ReturnType<typeof setInterval> | null = null;

const clockSubscribers = new Set<() => void>();

function subscribeToClock(onChange: () => void) {
  clockSubscribers.add(onChange);
  if (clockInterval === null) {
    clockInterval = setInterval(() => {
      clockSnapshot = Date.now();
      clockSubscribers.forEach((subscriber) => subscriber());
    }, 60_000);
  }
  return () => {
    clockSubscribers.delete(onChange);
    if (clockSubscribers.size === 0 && clockInterval !== null) {
      clearInterval(clockInterval);
      clockInterval = null;
    }
  };
}

function getClockSnapshot() {
  return clockSnapshot;
}

type SeriesInput = Required<Pick<PriceChartProps,
  'currentBestPrice' | 'currentBestStore' | 'listings' | 'lowestPrice' | 'priceHistory'
>> & { mrp?: number; range: Range };

export function useChartSeriesBuilder({ currentBestPrice, currentBestStore, listings, lowestPrice, mrp, priceHistory, range }: SeriesInput) {
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, getClockSnapshot);
  return useMemo(() => {
    const todayDayKey = indiaDayKey(now);
    const excludedStoreKeys = new Set(
      listings
        .filter((listing) => isExcludedInternationalStoreUrl(listing.canonicalUrl || listing.url))
        .map((listing) => storeKey(listing.store))
    );

    const rawVerifiedByStore = new Map<string, StoreListing>();
    for (const listing of listings) {
      if (!isVerifiedListing(listing) || listing.inStock === false) continue;
      const key = storeKey(listing.store);
      const previous = rawVerifiedByStore.get(key);
      if (!previous || listing.price < previous.price) rawVerifiedByStore.set(key, listing);
    }

    const rawVerifiedListings = Array.from(rawVerifiedByStore.values());
    const trustedListingsCount = rawVerifiedListings.filter(isTrustedStore).length;
    const trustedAnchor =
      getRobustLiveAnchor(rawVerifiedListings) ||
      (currentBestPrice > 0 ? Math.round(currentBestPrice) : null);

    const verifiedListings = getVerifiedListings(rawVerifiedListings, currentBestPrice)
      .filter(
        (listing) =>
          !trustedAnchor ||
          trustedListingsCount < 2 ||
          isTrustedStore(listing) ||
          listing.price >= trustedAnchor * 0.72
      )
      .sort((a, b) => a.price - b.price);

    const availableListings = verifiedListings.filter((listing) => listing.inStock !== false);
    const listingFilteredOutCount = rawVerifiedListings.length - verifiedListings.length;
    const trustedStoreKeySet = new Set(
      rawVerifiedListings.filter(isTrustedStore).map((listing) => storeKey(listing.store))
    );

    const validParsedHistory: HistoryObservation[] = (priceHistory || [])
      .filter((point) => !excludedStoreKeys.has(storeKey(point.store)))
      .map((point) => {
        const timestamp = new Date(point.recordedAt).getTime();
        const price = Math.round(Number(point.price));
        const store = String(point.store || currentBestStore || 'Store').trim();
        return {
          timestamp,
          price,
          store,
          storeKey: storeKey(store),
          inStock: point.inStock !== false,
        };
      })
      .filter(
        (point) =>
          Number.isFinite(point.timestamp) &&
          point.timestamp <= now &&
          (point.inStock ? Number.isFinite(point.price) && point.price > 0 : true)
      );

    const rawHistory: HistoryObservation[] = validParsedHistory
      .filter(
        (point) =>
          !(
            trustedListingsCount >= 2 &&
            trustedAnchor &&
            point.inStock &&
            !trustedStoreKeySet.has(point.storeKey) &&
            !TRUSTED_STORE.test(point.store) && !/apple|samsung/i.test(point.store) &&
            point.price < trustedAnchor * 0.68
          )
      )
      .sort((a, b) => a.timestamp - b.timestamp);
    const historyOutlierCount = validParsedHistory.length - rawHistory.length;

    const history: HistoryObservation[] =
      rawHistory.length > 0
        ? rawHistory
        : (availableListings[0]?.price || currentBestPrice) > 0
          ? [
            {
              timestamp: now,
              price: Math.round(availableListings[0]?.price || currentBestPrice),
              store: currentBestStore || verifiedListings[0]?.store || 'Online Store',
              storeKey: storeKey(currentBestStore || verifiedListings[0]?.store || 'Online Store'),
              inStock: true,
            },
          ]
          : [];

    const sanitizedHistory = sanitizeDailyBestPriceHistory(
      history.map((point) => ({
        price: point.price,
        store: point.store,
        inStock: point.inStock,
        recordedAt: new Date(point.timestamp).toISOString(),
      })),
      {
        anchorPrice: trustedAnchor,
        todayTimestamp: now,
        trustedStores: verifiedListings.filter(isTrustedStore).map((listing) => listing.store),
      }
    );

    const dailyHistory = sanitizedHistory.points;
    const distinctHistoryDays = new Set(
      dailyHistory.map((point) => indiaDayKey(new Date(point.recordedAt).getTime()))
    );
    const isLowHistory = distinctHistoryDays.size < 2;

    const earliestTs = dailyHistory.length ? new Date(dailyHistory[0].recordedAt).getTime() : now;
    const cutoff =
      range === 'ALL'
        ? Math.min(earliestTs, now - 7 * 24 * 60 * 60 * 1000)
        : now - DAYS_MAP[range] * 24 * 60 * 60 * 1000;

    const dailyInRange = dailyHistory.filter((point) => {
      const timestamp = new Date(point.recordedAt).getTime();
      return timestamp >= cutoff && timestamp <= now;
    });

    const dailyPrices = dailyInRange.map((point) => point.price);
    const windowAverage =
      dailyPrices.length >= 2
        ? Math.round(dailyPrices.reduce((sum, price) => sum + price, 0) / dailyPrices.length)
        : availableListings.length >= 2
          ? Math.round(
            availableListings.reduce((sum, l) => sum + Number(l.price), 0) /
            availableListings.length
          )
          : null;

    const allHistoryPrices = dailyHistory.map((point) => point.price);
    const listingPrices = availableListings.map((listing) => Math.round(listing.price));
    const fallbackLow =
      lowestPrice > 0 &&
        (!trustedAnchor || (lowestPrice >= trustedAnchor * PRICE_FLOOR_RATIO && lowestPrice <= trustedAnchor * PRICE_CEILING_RATIO))
        ? Math.round(lowestPrice)
        : null;

    const combinedValidPrices = [
      ...allHistoryPrices,
      ...listingPrices,
      ...(fallbackLow ? [fallbackLow] : []),
    ];

    const allTimeLow = combinedValidPrices.length ? Math.min(...combinedValidPrices) : null;
    const windowHigh = dailyPrices.length
      ? Math.max(...dailyPrices)
      : listingPrices.length
        ? Math.max(...listingPrices)
        : null;
    const peakPrice = Math.max(
      windowHigh || 0,
      mrp && mrp > 0 ? Math.round(mrp) : 0,
      ...listingPrices,
      0
    );

    const storeLabels = new Map<string, string>();
    for (const listing of verifiedListings) storeLabels.set(storeKey(listing.store), listing.store);
    for (const point of history) {
      if (!storeLabels.has(point.storeKey)) storeLabels.set(point.storeKey, point.store);
    }

    const allStoreKeys = Array.from(
      new Set([
        ...verifiedListings.map((listing) => storeKey(listing.store)),
        ...history.map((point) => point.storeKey),
      ])
    ).slice(0, 6);

    const observationsByDay = new Map<string, HistoryObservation[]>();
    for (const point of history) {
      if (point.timestamp < cutoff || point.timestamp > now) continue;
      const day = indiaDayKey(point.timestamp);
      const bucket = observationsByDay.get(day) || [];
      bucket.push(point);
      observationsByDay.set(day, bucket);
    }

    const rawChartData: ChartPoint[] = dailyInRange.map((bestPoint) => {
      const timestamp = new Date(bestPoint.recordedAt).getTime();
      const dayObservations = observationsByDay.get(indiaDayKey(timestamp)) || [];
      const row: ChartPoint = {
        timestamp,
        bestPrice: bestPoint.price,
        bestStore: bestPoint.store,
      };
      for (const key of allStoreKeys) {
        const storePoints = dayObservations.filter(
          (point) =>
            point.storeKey === key &&
            point.inStock &&
            point.price >= bestPoint.price * PRICE_FLOOR_RATIO &&
            point.price <= bestPoint.price * PRICE_CEILING_RATIO
        );
        row[storeDataKey(key)] = storePoints.length
          ? Math.min(...storePoints.map((point) => point.price))
          : null;
      }
      return row;
    });

    const displayCurrentPrice = Math.round(
      availableListings[0]?.price ||
      dailyHistory[dailyHistory.length - 1]?.price ||
      currentBestPrice ||
      0
    );

    const chartData: ChartPoint[] = (() => {
      if (rawChartData.length >= 2) return rawChartData;
      const basePoint: ChartPoint | null =
        rawChartData.length === 1
          ? { ...rawChartData[0] }
          : displayCurrentPrice > 0
            ? {
              timestamp: now,
              bestPrice: displayCurrentPrice,
              bestStore: availableListings[0]?.store || currentBestStore || 'Online Store',
            }
            : null;
      if (!basePoint) return [];

      for (const key of allStoreKeys) {
        if (basePoint[storeDataKey(key)] == null) {
          const liveMatch = availableListings.find((l) => storeKey(l.store) === key);
          basePoint[storeDataKey(key)] = liveMatch ? Math.round(liveMatch.price) : null;
        }
      }

      const halfDayMs = 12 * 60 * 60 * 1000;
      const endTs = Math.max(basePoint.timestamp, now);
      const startTs = Math.min(basePoint.timestamp, endTs) - halfDayMs;
      return [
        { ...basePoint, timestamp: startTs },
        { ...basePoint, timestamp: endTs },
      ];
    })();

    // Find index of the single best-price bucket (prefer latest if tied)
    let bestBucketIndex = -1;
    let bestBucketVal = Infinity;
    chartData.forEach((pt, idx) => {
      if (pt.bestPrice !== null && pt.bestPrice <= bestBucketVal) {
        bestBucketVal = pt.bestPrice;
        bestBucketIndex = idx;
      }
    });

    // Volatility (Coefficient of Variation) & Smart Buy-Timing Score (0-100)
    let volatility: 'Low' | 'Moderate' | 'High' | 'Baseline' = 'Baseline';
    if (dailyPrices.length >= 2 && windowAverage && windowAverage > 0) {
      const variance =
        dailyPrices.reduce((acc, p) => acc + (p - windowAverage) ** 2, 0) / dailyPrices.length;
      const cv = Math.sqrt(variance) / windowAverage;
      volatility = cv < 0.03 ? 'Low' : cv < 0.09 ? 'Moderate' : 'High';
    }

    const lowRef = allTimeLow ?? displayCurrentPrice;
    const highRef = Math.max(windowHigh ?? displayCurrentPrice, displayCurrentPrice);
    let timingScore = 82;
    if (highRef > lowRef && displayCurrentPrice > 0) {
      timingScore = Math.round(((highRef - displayCurrentPrice) / (highRef - lowRef)) * 100);
      timingScore = Math.max(8, Math.min(99, timingScore));
      if (displayCurrentPrice <= lowRef * 1.01) timingScore = Math.max(timingScore, 94);
    }

    const timingMeta =
      timingScore >= 85
        ? {
          statusLabel: isLowHistory ? 'Lowest Verified Today' : 'All-Time Low Window',
          actionLabel: 'Buy Now',
          actionTone: 'emerald' as const,
        }
        : timingScore >= 55
          ? {
            statusLabel: 'Fair Market Window',
            actionLabel: 'Good to Buy',
            actionTone: 'emerald' as const,
          }
          : timingScore >= 35
            ? {
              statusLabel: 'Above Typical Average',
              actionLabel: 'Set Target Alert',
              actionTone: 'amber' as const,
            }
            : {
              statusLabel: 'Near Peak Pricing',
              actionLabel: 'Wait for Drop',
              actionTone: 'rose' as const,
            };

    const pctVsAvg =
      windowAverage && windowAverage > 0 && displayCurrentPrice > 0
        ? Math.round(((windowAverage - displayCurrentPrice) / windowAverage) * 1000) / 10
        : null;

    return {
      todayDayKey,
      availableListings,
      allStoreKeys,
      storeLabels,
      observationCount: rawHistory.length || (displayCurrentPrice > 0 ? 1 : 0),
      distinctHistoryDays: Math.max(distinctHistoryDays.size, displayCurrentPrice > 0 ? 1 : 0),
      isLowHistory,
      chartData,
      bestBucketIndex,
      windowAverage,
      allTimeLow,
      windowHigh,
      peakPrice: peakPrice > displayCurrentPrice ? peakPrice : windowHigh || displayCurrentPrice,
      displayCurrentPrice,
      currentBestStore:
        availableListings[0]?.store ||
        currentBestStore ||
        dailyHistory[dailyHistory.length - 1]?.store ||
        '',
      filteredOutCount: listingFilteredOutCount + historyOutlierCount + sanitizedHistory.filteredOutCount,
      volatility,
      timingScore,
      timingMeta,
      pctVsAvg,
    };
  }, [currentBestPrice, currentBestStore, listings, lowestPrice, mrp, now, priceHistory, range]);
}
