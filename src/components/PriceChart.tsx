import { useState, useMemo } from 'react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { Clock } from 'lucide-react';
import type { PriceHistoryPoint } from '../types/trackedProduct';

interface PriceChartProps {
  priceHistory?: PriceHistoryPoint[];
  currentPrice?: number;
  avgPrice90D?: number;
}

const DAYS_MAP: Record<'7D' | '30D' | '90D' | '6M' | '1Y', number> = {
  '7D': 7,
  '30D': 30,
  '90D': 90,
  '6M': 180,
  '1Y': 365,
};

export default function PriceChart({
  priceHistory = [],
  currentPrice = 0,
}: PriceChartProps) {
  const [range, setRange] = useState<'7D' | '30D' | '90D' | '6M' | '1Y'>('90D');

  const { data, isEarlyTracking } = useMemo(() => {
    const days = DAYS_MAP[range];
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;

    const sorted = [...priceHistory]
      .filter((pt) => Number.isFinite(Number(pt.price)) && Number(pt.price) > 0)
      .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());

    const inRange = sorted.filter((pt) => {
      const ts = new Date(pt.recordedAt).getTime();
      return Number.isFinite(ts) && ts >= cutoff;
    });

    const source = inRange.length > 0 ? inRange : sorted;

    if (source.length < 2) {
      const point = source[0];
      const livePrice = point ? Math.round(Number(point.price)) : Math.round(currentPrice);
      const label = point
        ? new Date(point.recordedAt).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          })
        : 'Today';
      const store = point?.store || 'Current Store';

      return {
        isEarlyTracking: true,
        data:
          livePrice > 0
            ? [
                { date: label, price: livePrice, store },
                { date: 'Now', price: livePrice, store },
              ]
            : [],
      };
    }

    return {
      isEarlyTracking: false,
      data: source.map((pt) => ({
        date: new Date(pt.recordedAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        }),
        price: Math.round(Number(pt.price)),
        store: pt.store || 'Store',
      })),
    };
  }, [priceHistory, range, currentPrice]);

  if (data.length === 0) {
    return (
      <div className="flex h-[250px] items-center justify-center text-sm text-text-secondary">
        No price history recorded yet. Refresh prices to start tracking history.
      </div>
    );
  }

  const prices = data.map((d) => d.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const padding = Math.max(200, Math.round((maxPrice - minPrice) * 0.2));

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="text-xs text-text-secondary">
          {isEarlyTracking ? (
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <Clock className="w-3.5 h-3.5 text-emerald-700" />
              Tracking started recently — price history updates automatically every few hours
            </span>
          ) : (
            <span>{priceHistory.length} recorded price points</span>
          )}
        </div>
        <div className="flex bg-background border border-border p-1 rounded-lg">
          {(['7D', '30D', '90D', '6M', '1Y'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                range === r
                  ? 'bg-surface shadow-sm text-text-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#047857" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#047857" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
            <XAxis
              dataKey="date"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: '#6B7280' }}
              minTickGap={30}
            />
            <YAxis
              domain={[Math.max(0, minPrice - padding), maxPrice + padding]}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: '#6B7280' }}
              tickFormatter={(val) => (val >= 1000 ? `₹${(val / 1000).toFixed(0)}k` : `₹${val}`)}
              width={55}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#0F172A',
                color: '#FFFFFF',
                borderRadius: '8px',
                border: 'none',
                boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
              }}
              itemStyle={{ color: '#FFFFFF' }}
              formatter={(value: unknown, _name: unknown, item: { payload?: { store?: string } }) => [
                `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`,
                item?.payload?.store || 'Price',
              ]}
              labelStyle={{ color: '#94A3B8', marginBottom: '4px' }}
            />
            <Area
              type="monotone"
              dataKey="price"
              stroke="#047857"
              strokeWidth={2}
              dot={data.length <= 5 ? { r: 4, fill: '#047857' } : false}
              fillOpacity={1}
              fill="url(#colorPrice)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
