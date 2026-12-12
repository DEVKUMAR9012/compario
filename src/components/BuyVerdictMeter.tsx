import { CheckCircle2, Clock, TrendingDown } from 'lucide-react';

interface BuyVerdictMeterProps {
  currentBestPrice: number;
  lowestPrice: number;
  highestPrice: number;
  avgPrice90D: number;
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
}: BuyVerdictMeterProps) {
  if (!(currentBestPrice > 0)) return null;

  const isBestTime =
    (lowestPrice > 0 && currentBestPrice <= lowestPrice * 1.03) ||
    (avgPrice90D > 0 && currentBestPrice <= avgPrice90D * 0.9);
  const isWait = !isBestTime && avgPrice90D > 0 && currentBestPrice > avgPrice90D * 1.1;

  const verdict = isBestTime
    ? {
        label: 'Best Time to Buy',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        dotClass: 'bg-emerald-600 ring-emerald-200',
        Icon: CheckCircle2,
      }
    : isWait
      ? {
          label: 'Wait for Price Drop',
          badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
          dotClass: 'bg-rose-600 ring-rose-200',
          Icon: Clock,
        }
      : {
          label: 'Fair Price',
          badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
          dotClass: 'bg-amber-500 ring-amber-200',
          Icon: TrendingDown,
        };

  const diffFromAvg = avgPrice90D > 0 ? Math.round(avgPrice90D - currentBestPrice) : 0;
  let recommendation = 'Set a price alert below to get notified when it drops further.';
  if (isBestTime) {
    if (diffFromAvg > 0) {
      recommendation = `${formatInr(diffFromAvg)} below its 90-day average — great time to buy.`;
    } else {
      recommendation = 'At or within 3% of its lowest tracked price.';
    }
  } else if (isWait) {
    recommendation = `${formatInr(Math.abs(diffFromAvg))} above its 90-day average — set a price alert below.`;
  } else if (diffFromAvg > 0) {
    recommendation = `${formatInr(diffFromAvg)} below its 90-day average — steady market price.`;
  } else if (avgPrice90D > 0) {
    recommendation = 'Priced within normal range of its 90-day average.';
  }

  const lowBound = Math.min(lowestPrice > 0 ? lowestPrice : currentBestPrice, currentBestPrice);
  const highBound = Math.max(highestPrice > 0 ? highestPrice : currentBestPrice, currentBestPrice);
  const span = highBound - lowBound;

  const currentPos =
    span > 0 ? clamp(((currentBestPrice - lowBound) / span) * 100, 4, 96) : isBestTime ? 15 : 50;
  const avgPos =
    span > 0 && avgPrice90D > 0
      ? clamp(((avgPrice90D - lowBound) / span) * 100, 6, 94)
      : null;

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
            title={`90D Avg: ${formatInr(avgPrice90D)}`}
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
        <span>Low: {formatInr(lowBound)}</span>
        {avgPrice90D > 0 && <span>90D Avg: {formatInr(avgPrice90D)}</span>}
        <span>High: {formatInr(highBound)}</span>
      </div>

      <p className="mt-2.5 text-xs font-medium text-text-primary">{recommendation}</p>
    </div>
  );
}
