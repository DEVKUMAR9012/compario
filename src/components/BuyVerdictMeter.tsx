import { CheckCircle2, Clock, TrendingDown } from 'lucide-react';
import { getPriceHistoryReadiness } from '../lib/priceHistory';
import { getVerifiedListings } from '../lib/listingFilter';
import type { PriceHistoryPoint, StoreListing } from '../types/trackedProduct';

interface BuyVerdictMeterProps {
  currentBestPrice: number;
  lowestPrice: number;
  highestPrice: number;
  avgPrice90D: number;
  priceHistory: PriceHistoryPoint[];
  listings?: StoreListing[];
  variant?: 'default' | 'compact';
}

function clamp(val: number, min: number, max: number) {
  return Math.min(max, Math.max(min, val));
}

function formatInr(amount: number) {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

export default function BuyVerdictMeter({
  currentBestPrice,
  lowestPrice,
  highestPrice,
  avgPrice90D,
  priceHistory,
  listings = [],
  variant = 'default',
}: BuyVerdictMeterProps) {
  if (!(currentBestPrice > 0)) return null;

  const history = getPriceHistoryReadiness(priceHistory || []);
  const storePriceMap = new Map<string, number>();
  for (const listing of getVerifiedListings(listings, currentBestPrice)) {
    if (listing.inStock === false) continue;
    const key = listing.store.trim().toLowerCase();
    const price = Math.round(Number(listing.price));
    const previous = storePriceMap.get(key);
    if (Number.isFinite(price) && price > 0 && (previous === undefined || price < previous)) {
      storePriceMap.set(key, price);
    }
  }
  const verifiedPrices = Array.from(storePriceMap.values());
  const liveLow = verifiedPrices.length ? Math.min(...verifiedPrices) : 0;
  const liveHigh = verifiedPrices.length ? Math.max(...verifiedPrices) : 0;
  const liveAverage = verifiedPrices.length >= 2
    ? Math.round(verifiedPrices.reduce((sum, price) => sum + price, 0) / verifiedPrices.length)
    : 0;
  const comparisonLow = liveLow || lowestPrice;
  const comparisonHigh = liveHigh || highestPrice;
  const comparisonAverage = history.hasMultipleDays && avgPrice90D > 0
    ? avgPrice90D
    : liveAverage || avgPrice90D;
  const baselineIsBest =
    (liveLow > 0 && currentBestPrice <= liveLow * 1.03) ||
    (liveAverage > 0 && currentBestPrice <= liveAverage * 0.9);
  const baselineIsWait = !baselineIsBest && liveAverage > 0 && currentBestPrice > liveAverage * 1.1;
  const baselineBarClass = baselineIsBest
    ? 'bg-emerald-600'
    : baselineIsWait ? 'bg-rose-600' : 'bg-amber-500';
  const baselineDotClass = baselineIsBest
    ? 'bg-emerald-700 ring-emerald-200'
    : baselineIsWait ? 'bg-rose-600 ring-rose-200' : 'bg-amber-600 ring-amber-200';
  const hasMultiDay =
    (history.hasMultipleDays && comparisonAverage > 0 && comparisonLow > 0 && comparisonHigh > 0) ||
    (verifiedPrices.length >= 2 && liveAverage > 0);

  if (!hasMultiDay) {
    if (variant === 'compact') {
      return (
        <div className="bg-surface border border-border rounded-xl p-4 shadow-sm flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mb-1.5">
              Deal Verdict
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3 py-1 text-xs font-semibold text-white">
              Monitoring Active
            </span>
          </div>
          <div className="flex-1 max-w-[170px] text-right">
            <div className="text-xs font-bold tabular-nums text-slate-900 mb-1">
              {formatInr(currentBestPrice)}
            </div>
            <div className="relative h-1.5 w-full rounded-full bg-slate-200">
              <div className={`h-full w-1/2 rounded-full ${baselineBarClass}`} />
              <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-3 w-3 rounded-full border-2 border-white shadow ring-2 ${baselineDotClass}`} />
            </div>
            <div className="mt-1.5 text-[11px] text-text-secondary">
              Day 1 baseline recorded
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="mb-6 rounded-xl border border-border bg-background/60 p-4 text-sm text-text-secondary">
        Price history is building. Trend comparisons appear after real prices are recorded on multiple days.
      </div>
    );
  }

  const averageLabel = history.hasMultipleDays
    ? history.coversNinetyDays ? '90-day average' : 'typical average'
    : liveAverage > 0 ? 'live store average' : 'typical average';

  const isBestTime =
    (comparisonLow > 0 && currentBestPrice <= comparisonLow * 1.03) ||
    (comparisonAverage > 0 && currentBestPrice <= comparisonAverage * 0.9);
  const isWait = !isBestTime && comparisonAverage > 0 && currentBestPrice > comparisonAverage * 1.1;

  const verdict = isBestTime
    ? {
        label: 'Best Time to Buy',
        compactClass: 'bg-emerald-700 text-white',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        dotClass: 'bg-emerald-600 ring-emerald-200',
        Icon: CheckCircle2,
      }
    : isWait
      ? {
          label: 'Wait for Price Drop',
          compactClass: 'bg-rose-600 text-white',
          badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
          dotClass: 'bg-rose-600 ring-rose-200',
          Icon: Clock,
        }
      : {
          label: 'Fair Price',
          compactClass: 'bg-amber-600 text-white',
          badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
          dotClass: 'bg-amber-500 ring-amber-200',
          Icon: TrendingDown,
        };

  const diffFromAvg = comparisonAverage > 0 ? Math.round(comparisonAverage - currentBestPrice) : 0;
  let recommendation = 'Set a price alert below to get notified when it drops further.';
  let compactSub = 'Within typical range';
  if (isBestTime) {
    if (diffFromAvg > 0) {
      recommendation = `${formatInr(diffFromAvg)} below its ${averageLabel}.`;
      compactSub = `${formatInr(diffFromAvg)} below ${averageLabel}`;
    } else {
      recommendation = 'At or within 3% of its lowest tracked price.';
      compactSub = 'Near all-time low';
    }
  } else if (isWait) {
    recommendation = `${formatInr(Math.abs(diffFromAvg))} above its ${averageLabel} — set a price alert below.`;
    compactSub = `${formatInr(Math.abs(diffFromAvg))} above ${averageLabel}`;
  } else if (diffFromAvg > 0) {
    recommendation = `${formatInr(diffFromAvg)} below its ${averageLabel}.`;
    compactSub = `${formatInr(diffFromAvg)} below ${averageLabel}`;
  } else if (comparisonAverage > 0) {
    recommendation = `Priced within its ${averageLabel}.`;
    compactSub = `Near ${averageLabel}`;
  }

  const lowBound = Math.min(comparisonLow > 0 ? comparisonLow : currentBestPrice, currentBestPrice);
  const highBound = Math.max(comparisonHigh > 0 ? comparisonHigh : currentBestPrice, currentBestPrice);
  const span = highBound - lowBound;

  const currentPos =
    span > 0 ? clamp(((currentBestPrice - lowBound) / span) * 100, 6, 94) : isBestTime ? 18 : 50;
  const avgPos =
    span > 0 && comparisonAverage > 0
      ? clamp(((comparisonAverage - lowBound) / span) * 100, 6, 94)
      : null;
  const compactBarClass = isBestTime ? 'bg-emerald-600' : isWait ? 'bg-rose-600' : 'bg-amber-500';
  const compactDotClass = isBestTime
    ? 'bg-emerald-700 ring-emerald-200'
    : isWait
      ? 'bg-rose-600 ring-rose-200'
      : 'bg-amber-600 ring-amber-200';

  if (variant === 'compact') {
    return (
      <div className="bg-surface border border-border rounded-xl p-4 shadow-sm flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mb-1.5">
            Deal Verdict
          </div>
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${verdict.compactClass}`}
          >
            {verdict.label}
          </span>
        </div>

        <div className="flex-1 max-w-[180px]">
          <div className="relative h-4 mb-1">
            <span
              style={{ left: `${currentPos}%` }}
              className="absolute -translate-x-1/2 text-[11px] font-bold tabular-nums text-slate-900 whitespace-nowrap"
            >
              {formatInr(currentBestPrice)}
            </span>
          </div>
          <div className="relative h-1.5 w-full rounded-full bg-slate-200">
            <div
              style={{ width: `${currentPos}%` }}
              className={`h-full rounded-full ${compactBarClass}`}
            />
            {avgPos !== null && (
              <div
                style={{ left: `${avgPos}%` }}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-2.5 w-0.5 bg-slate-500 rounded-full"
              />
            )}
            <div
              style={{ left: `${currentPos}%` }}
              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-3 w-3 rounded-full border-2 border-white shadow ring-2 ${compactDotClass}`}
            />
          </div>
          <div className="mt-1.5 text-[11px] text-text-secondary text-right truncate">
            {compactSub}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-6 rounded-xl border border-border bg-background/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
          Buy Now or Wait?
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${verdict.badgeClass}`}
        >
          <verdict.Icon className="w-3.5 h-3.5" />
          <span>{verdict.label}</span>
        </span>
      </div>

      {/* Price Position Bar */}
      <div className="relative pt-2 pb-1">
        <div className="h-2.5 w-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 opacity-85" />
        {avgPos !== null && (
          <div
            title={`${averageLabel}: ${formatInr(comparisonAverage)}`}
            style={{ left: `${avgPos}%` }}
            className="absolute top-1.5 -translate-x-1/2 w-0.5 h-3.5 bg-slate-700/70 rounded-full"
          />
        )}
        <div
          title={`Current: ${formatInr(currentBestPrice)}`}
          style={{ left: `${currentPos}%` }}
          className={`absolute top-1 -translate-x-1/2 w-4 h-4 rounded-full border-2 border-white shadow ring-4 ${verdict.dotClass}`}
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-text-secondary">
        <span className="tabular-nums">Low: {formatInr(lowBound)}</span>
        {comparisonAverage > 0 && (
          <span className="tabular-nums">
            {history.hasMultipleDays ? history.coversNinetyDays ? '90D Avg' : 'Tracked Avg' : 'Store Avg'}: {formatInr(comparisonAverage)}
          </span>
        )}
        <span className="tabular-nums">High: {formatInr(highBound)}</span>
      </div>

      <p className="mt-2.5 text-xs font-medium text-text-primary">{recommendation}</p>
    </div>
  );
}
