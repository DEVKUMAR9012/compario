import { type ChartPoint } from './chartTypes';
import { indiaDayKey, decodeStoreDataKey, storeKey, BEST_PRICE_COLOR, formatInr } from './chartFormat';

interface TooltipRow {
  value?: number | string | null;
  name?: string;
  dataKey?: string;
  color?: string;
  payload?: ChartPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: TooltipRow[];
  label?: number | string;
  averagePrice: number | null;
  averageLabel: string;
  todayDayKey: string;
  storeLabels: Map<string, string>;
}

function formatTooltipDate(timestamp: number, todayDayKey: string) {
  const dateLabel = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(timestamp);
  const timeLabel = new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(timestamp);
  return `${dateLabel}${indiaDayKey(timestamp) === todayDayKey ? ' (Today)' : ''} · ${timeLabel}`;
}

export function CustomPriceTooltip({
  active,
  payload,
  label,
  averagePrice,
  averageLabel,
  todayDayKey,
  storeLabels,
}: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  const timestamp = Number(payload[0]?.payload?.timestamp ?? label);
  if (!Number.isFinite(timestamp)) return null;

  const visibleRows = payload
    .filter((row) => row.value !== null && row.value !== undefined && Number.isFinite(Number(row.value)))
    .sort((a, b) => Number(a.value) - Number(b.value));
  if (visibleRows.length === 0) return null;

  return (
    <div className="min-w-52 rounded-2xl border border-white/25 bg-slate-700/75 px-4 py-3 text-white shadow-[0_14px_34px_-10px_rgba(15,23,42,0.4)] backdrop-blur-md">
      <p className="mb-2 text-[11px] font-medium tracking-wide text-slate-200/90">
        {formatTooltipDate(timestamp, todayDayKey)}
      </p>
      <div className="space-y-1.5">
        {visibleRows.map((row, idx) => {
          const price = Number(row.value);
          const point = row.payload;
          const decodedKey = decodeStoreDataKey(row.dataKey);
          const isBestSeries = row.dataKey === 'bestPrice';
          const resolvedStore = isBestSeries
            ? point?.bestStore || 'Best Store'
            : (decodedKey && storeLabels.get(decodedKey)) ||
            storeLabels.get(storeKey(String(row.name || ''))) ||
            row.name ||
            'Store';
          const pctDiff =
            averagePrice && averagePrice > 0
              ? Math.round((Math.abs(price - averagePrice) / averagePrice) * 1000) / 10
              : null;
          const priceDelta = averagePrice === null ? null : Math.round(price - averagePrice);
          const isBelow = averagePrice !== null && price < averagePrice;

          return (
            <div key={`${row.dataKey || resolvedStore}-${idx}`} className="text-xs">
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-slate-200">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: row.color || BEST_PRICE_COLOR }}
                  />
                  <span className="font-medium">
                    {isBestSeries ? `Best (${resolvedStore})` : resolvedStore}
                  </span>
                </span>
                <span className="font-bold tabular-nums text-white">{formatInr(price)}</span>
              </div>
              {idx === 0 && pctDiff !== null && pctDiff > 0 && (
                <p
                  className={`mt-1 text-[11px] font-medium ${isBelow ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                >
                  {isBelow
                    ? `↓ ${formatInr(Math.abs(priceDelta || 0))} (${pctDiff}%) below ${averageLabel.toLowerCase()}`
                    : `↑ ${formatInr(Math.abs(priceDelta || 0))} (${pctDiff}%) above ${averageLabel.toLowerCase()}`}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
