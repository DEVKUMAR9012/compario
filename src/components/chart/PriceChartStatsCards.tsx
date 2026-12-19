import type { useChartSeriesBuilder } from './useChartSeriesBuilder';
import { type Range } from './chartTypes';
import { formatInr } from './chartFormat';

interface StatsProps {
  computed: ReturnType<typeof useChartSeriesBuilder>;
  range: Range;
  savingsVsPeak: number;
  gapToTarget: number | null;
}

export function PriceChartStatsCards({ computed, range, savingsVsPeak, gapToTarget }: StatsProps) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 shadow-2xs">
        <p className="text-[11px] font-medium text-slate-500">Lowest Price</p>
        <p className="mt-1 text-lg font-extrabold tabular-nums text-emerald-700 sm:text-xl">
          {computed.allTimeLow ? formatInr(computed.allTimeLow) : '—'}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500">Best tracked bucket</p>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <p className="text-[11px] font-medium text-slate-500">Average Price</p>
        <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900 sm:text-xl">
          {computed.windowAverage || computed.displayCurrentPrice
            ? formatInr(computed.windowAverage || computed.displayCurrentPrice)
            : '—'}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500">
          {computed.isLowHistory
            ? computed.availableListings.length >= 2
              ? 'Live multi-store avg'
              : 'Day-1 baseline price'
            : `Across ${range} window`}
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <p className="text-[11px] font-medium text-slate-500">Highest Price</p>
        <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900 sm:text-xl">
          {computed.peakPrice > 0 ? formatInr(computed.peakPrice) : '—'}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500">Peak listed price</p>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <p className="text-[11px] font-medium text-slate-500">Savings vs Peak</p>
        <p className="mt-1 text-lg font-extrabold tabular-nums text-slate-900 sm:text-xl">
          {formatInr(savingsVsPeak)}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500">
          {gapToTarget !== null
            ? gapToTarget <= 0
              ? 'Below target alert'
              : `${formatInr(gapToTarget)} above target`
            : 'Verified drop'}
        </p>
      </div>
    </div>
  );
}
