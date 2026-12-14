import { useMemo, useState, useSyncExternalStore } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BellRing, CheckCircle2, Clock } from 'lucide-react';
import { isExcludedInternationalStoreUrl } from '../lib/indianStores';
import type { PriceHistoryPoint, StoreListing } from '../types/trackedProduct';

type Range = '7D' | '30D' | '90D' | '6M' | '1Y' | 'ALL';
type ChartView = 'best' | 'stores';

interface PriceChartProps {
  priceHistory?: PriceHistoryPoint[];
  listings?: StoreListing[];
  currentBestPrice?: number;
  currentBestStore?: string;
  lowestPrice?: number;
  userTargetPrice?: number;
  onSetPriceAlert?: () => void;
}

interface HistoryObservation {
  timestamp: number;
  price: number;
  store: string;
  storeKey: string;
  inStock: boolean;
}

interface ChartPoint {
  timestamp: number;
  bestPrice: number | null;
  bestStore: string;
  [key: string]: number | string | null;
}

interface TooltipRow {
  value?: number | string | null;
  name?: string;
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

const DAYS_MAP: Record<Exclude<Range, 'ALL'>, number> = {
  '7D': 7,
  '30D': 30,
  '90D': 90,
  '6M': 180,
  '1Y': 365,
};

const STORE_LINE_COLORS = ['#059669', '#334155', '#0f766e', '#0284c7', '#d97706', '#475569'];
const BEST_PRICE_COLOR = '#059669';
const INR_AXIS_STEPS = [
  10, 20, 25, 50, 100, 200, 250, 500, 1_000, 2_000, 2_500, 5_000, 10_000, 20_000, 50_000,
  100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000,
];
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

function storeKey(store: string) {
  return store.trim().toLowerCase();
}

function storeDataKey(key: string) {
  return `store__${encodeURIComponent(key)}`;
}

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

function formatInr(value: number) {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

function formatCompactInr(value: number) {
  const rounded = Math.round(value);
  const compact = (scaled: number) =>
    scaled.toLocaleString('en-IN', { maximumFractionDigits: 1 }).replace(/\.0$/, '');
  if (rounded >= 10_000_000) return `₹${compact(rounded / 10_000_000)}Cr`;
  if (rounded >= 100_000) return `₹${compact(rounded / 100_000)}L`;
  if (rounded >= 1_000) return `₹${compact(rounded / 1_000)}k`;
  return `₹${rounded}`;
}

function getRoundedPriceAxis(minimum: number, maximum: number) {
  const span = Math.max(0, maximum - minimum);
  const targetStep = span > 0 ? span / 5 : Math.max(minimum * 0.08, 50);
  const step = INR_AXIS_STEPS.reduce((closest, candidate) =>
    Math.abs(Math.log(candidate / targetStep)) < Math.abs(Math.log(closest / targetStep))
      ? candidate
      : closest,
  INR_AXIS_STEPS[0]);
  const lower = Math.floor(minimum / step) * step;
  let upper = Math.ceil(maximum / step) * step;
  if (upper <= lower) upper = lower + step;

  const ticks: number[] = [];
  for (let tick = lower; tick <= upper + step / 2 && ticks.length < 12; tick += step) {
    ticks.push(tick);
  }
  return { domain: [lower, upper] as [number, number], ticks };
}

function formatAxisDate(timestamp: number) {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit' }).format(timestamp);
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

function CustomPriceTooltip({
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

  const visibleRows = payload.filter((row) => row.value !== null && row.value !== undefined);
  if (visibleRows.length === 0) return null;

  return (
    <div className="min-w-48 rounded-xl bg-slate-900 px-3.5 py-2.5 text-white shadow-xl border border-slate-700/80">
      <p className="mb-1.5 text-xs font-semibold text-white">
        {formatTooltipDate(timestamp, todayDayKey)}
      </p>
      <div className="space-y-1.5">
        {visibleRows.map((row, idx) => {
          const price = Number(row.value);
          const point = row.payload;
          const key = String(row.name || '').replace(/^store__/, '');
          const store =
            visibleRows.length === 1
              ? point?.bestStore || storeLabels.get(key) || row.name || 'Store'
              : storeLabels.get(key) || row.name || 'Store';
          const pctDiff =
            averagePrice && averagePrice > 0
              ? Math.round((Math.abs(price - averagePrice) / averagePrice) * 1000) / 10
              : null;
          const isBelow = averagePrice !== null && price < averagePrice;
          const isAbove = averagePrice !== null && price > averagePrice;

          return (
            <div key={`${store}-${price}-${idx}`} className="text-xs leading-snug">
              <div className="text-slate-200">
                Price: <span className="font-semibold text-white">{formatInr(price)}</span>
              </div>
              <div className="text-slate-300">Store: {store}</div>
              {pctDiff !== null && pctDiff > 0 && (
                <div
                  className={`mt-0.5 text-[11px] font-medium ${
                    isBelow ? 'text-emerald-400' : isAbove ? 'text-rose-400' : 'text-slate-400'
                  }`}
                >
                  {isBelow
                    ? `▼ ${pctDiff}% below ${averageLabel.toLowerCase()}`
                    : `▲ ${pctDiff}% above ${averageLabel.toLowerCase()}`}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function isVerifiedListing(listing: StoreListing) {
  if (
    listing.inStock === false ||
    !(Number(listing.price) > 0) ||
    String(listing.currency || 'INR').toUpperCase() !== 'INR' ||
    isExcludedInternationalStoreUrl(listing.canonicalUrl || listing.url)
  ) {
    return false;
  }
  try {
    return ['http:', 'https:'].includes(new URL(listing.canonicalUrl || listing.url).protocol);
  } catch {
    return false;
  }
}

export default function PriceChart({
  priceHistory = [],
  listings = [],
  currentBestPrice = 0,
  currentBestStore = '',
  lowestPrice = 0,
  userTargetPrice,
  onSetPriceAlert,
}: PriceChartProps) {
  const [range, setRange] = useState<Range>('90D');
  const [view, setView] = useState<ChartView>('best');
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, getClockSnapshot);

  const computed = useMemo(() => {
    const todayDayKey = indiaDayKey(now);
    const excludedStoreKeys = new Set(
      listings
        .filter((listing) => isExcludedInternationalStoreUrl(listing.canonicalUrl || listing.url))
        .map((listing) => storeKey(listing.store))
    );

    const verifiedByStore = new Map<string, StoreListing>();
    for (const listing of listings) {
      if (!isVerifiedListing(listing)) continue;
      const key = storeKey(listing.store);
      const previous = verifiedByStore.get(key);
      if (!previous || listing.price < previous.price) verifiedByStore.set(key, listing);
    }
    const verifiedListings = Array.from(verifiedByStore.values()).sort((a, b) => a.price - b.price);
    const availableListings = verifiedListings.filter((listing) => listing.inStock !== false);

    const rawHistory: HistoryObservation[] = (priceHistory || [])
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
          (point.inStock ? Number.isFinite(point.price) && point.price > 0 : true)
      )
      .sort((a, b) => a.timestamp - b.timestamp);

    // Seed with current live listing baseline if priceHistory is empty
    const history: HistoryObservation[] =
      rawHistory.length > 0
        ? rawHistory
        : currentBestPrice > 0
          ? [
              {
                timestamp: now - 4 * 60 * 60 * 1000,
                price: Math.round(currentBestPrice),
                store: currentBestStore || verifiedListings[0]?.store || 'Online Store',
                storeKey: storeKey(currentBestStore || verifiedListings[0]?.store || 'Online Store'),
                inStock: true,
              },
            ]
          : [];

    const distinctHistoryDays = new Set(history.map((point) => indiaDayKey(point.timestamp)));
    const isLowHistory = distinctHistoryDays.size < 2;

    const earliestTs = history[0]?.timestamp ?? now;
    const cutoff =
      range === 'ALL'
        ? Math.min(earliestTs, now - 7 * 24 * 60 * 60 * 1000)
        : now - DAYS_MAP[range] * 24 * 60 * 60 * 1000;

    const observationsInRange = history.filter(
      (point) => point.timestamp >= cutoff && point.timestamp <= now
    );

    const dailyBest = new Map<string, { price: number; timestamp: number }>();
    for (const point of observationsInRange) {
      if (!point.inStock || point.price <= 0) continue;
      const day = indiaDayKey(point.timestamp);
      const previous = dailyBest.get(day);
      if (!previous || point.price < previous.price) {
        dailyBest.set(day, { price: point.price, timestamp: point.timestamp });
      }
    }
    const dailyPrices = Array.from(dailyBest.values()).map(({ price }) => price);
    const windowAverage = dailyPrices.length >= 2
      ? Math.round(dailyPrices.reduce((sum, price) => sum + price, 0) / dailyPrices.length)
      : null;

    const allTimeLow =
      lowestPrice > 0 && !isLowHistory
        ? Math.round(lowestPrice)
        : history
            .filter((point) => point.inStock && point.price > 0)
            .reduce<number | null>(
              (min, point) => (min === null ? point.price : Math.min(min, point.price)),
              null
            );

    const storeLabels = new Map<string, string>();
    for (const listing of verifiedListings) storeLabels.set(storeKey(listing.store), listing.store);
    for (const point of history) {
      if (!storeLabels.has(point.storeKey)) storeLabels.set(point.storeKey, point.store);
    }

    const verifiedStoreKeys = Array.from(verifiedByStore.keys());
    const allStoreKeys = Array.from(new Set(history.map((point) => point.storeKey)));
    const rangeEvents = new Map<number, HistoryObservation[]>();
    for (const point of observationsInRange) {
      const current = rangeEvents.get(point.timestamp) || [];
      current.push(point);
      rangeEvents.set(point.timestamp, current);
    }

    const currentByStore = new Map<string, { price: number | null; store: string }>();
    for (const point of history) {
      if (point.timestamp >= cutoff) break;
      currentByStore.set(point.storeKey, {
        price: point.inStock && point.price > 0 ? point.price : null,
        store: point.store,
      });
    }

    const timestamps = Array.from(rangeEvents.keys()).sort((a, b) => a - b);
    if (currentByStore.size > 0 && (timestamps.length === 0 || timestamps[0] > cutoff)) {
      timestamps.unshift(cutoff);
    }

    const chartData: ChartPoint[] = [];
    for (const timestamp of timestamps) {
      const events = rangeEvents.get(timestamp) || [];
      for (const point of events) {
        currentByStore.set(point.storeKey, {
          price: point.inStock && point.price > 0 ? point.price : null,
          store: point.store,
        });
      }

      const available = Array.from(currentByStore.entries())
        .filter(([, value]) => value.price !== null)
        .sort((a, b) => Number(a[1].price) - Number(b[1].price));
      const best = available[0];
      const row: ChartPoint = {
        timestamp,
        bestPrice: best ? best[1].price : null,
        bestStore: best ? storeLabels.get(best[0]) || best[1].store : '',
      };
      for (const key of allStoreKeys) {
        row[storeDataKey(key)] = currentByStore.get(key)?.price ?? null;
      }
      chartData.push(row);
    }

    // Ensure at least two baseline points so step chart renders cleanly even on Day 1
    if (chartData.length === 1) {
      const only = chartData[0];
      const anchorTs = Math.max(cutoff, only.timestamp - 6 * 60 * 60 * 1000);
      if (anchorTs < only.timestamp) {
        chartData.unshift({ ...only, timestamp: anchorTs });
      }
      if (now > only.timestamp) {
        chartData.push({ ...only, timestamp: now });
      }
    } else if (chartData.length >= 2) {
      const last = chartData[chartData.length - 1];
      if (now - last.timestamp > 30 * 60 * 1000) {
        chartData.push({ ...last, timestamp: now });
      }
    }

    const latestPoint = chartData[chartData.length - 1];
    const displayCurrentPrice =
      Number(latestPoint?.bestPrice || 0) || Math.round(currentBestPrice || 0);

    return {
      todayDayKey,
      verifiedListings,
      availableListings,
      verifiedStoreKeys,
      storeLabels,
      observationCount: rawHistory.length || (currentBestPrice > 0 ? 1 : 0),
      distinctHistoryDays: Math.max(distinctHistoryDays.size, currentBestPrice > 0 ? 1 : 0),
      isLowHistory,
      chartData,
      windowAverage,
      allTimeLow,
      displayCurrentPrice,
    };
  }, [currentBestPrice, currentBestStore, listings, lowestPrice, now, priceHistory, range]);

  const storeSeries = computed.verifiedStoreKeys.map((key, index) => ({
    key,
    label: computed.storeLabels.get(key) || key,
    dataKey: storeDataKey(key),
    color: STORE_LINE_COLORS[index % STORE_LINE_COLORS.length],
  }));

  const referenceValues = [
    computed.windowAverage,
    computed.allTimeLow,
    userTargetPrice && userTargetPrice > 0 ? userTargetPrice : null,
  ].filter((v): v is number => v !== null && Number.isFinite(v) && v > 0);

  const chartPrices = computed.chartData
    .flatMap((row) =>
      view === 'best'
        ? [row.bestPrice]
        : storeSeries.map((s) => row[s.dataKey])
    )
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0);

  const allValues = [...chartPrices, ...referenceValues];
  const minPrice = allValues.length ? Math.min(...allValues) : 0;
  const maxPrice = allValues.length ? Math.max(...allValues) : 0;
  const spread = maxPrice - minPrice;
  const pad = Math.max(Math.round(minPrice * 0.08), Math.round(spread * 0.18), 25);
  const roundedAxis = allValues.length
    ? getRoundedPriceAxis(Math.max(0, minPrice - pad), maxPrice + pad)
    : { domain: [0, 100] as [number, number], ticks: [0, 50, 100] };
  const yDomain = roundedAxis.domain;
  const yTicks = roundedAxis.ticks;
  const windowAverageLabel = range === 'ALL' ? 'All-Time Average' : `${range} Average`;

  const selectedSeriesHasData =
    view === 'best'
      ? computed.chartData.some((point) => point.bestPrice !== null)
      : storeSeries.some((series) =>
          computed.chartData.some((point) => point[series.dataKey] !== null)
        );

  const showStoreComparisonBars =
    view === 'stores' && computed.isLowHistory && computed.availableListings.length >= 1;

  return (
    <div className="w-full">
      {/* Header Row: Title + Best Price/Compare Stores Toggle + Range Selector */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-base font-bold text-slate-900">Price Trend (INR)</h3>
          <div className="flex items-center rounded-full border border-slate-200 bg-slate-50 p-0.5">
            {(
              [
                ['best', 'Best Price'],
                ['stores', 'Compare Stores'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setView(value)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  view === value
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          {(['7D', '30D', '90D', '6M', '1Y', 'ALL'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setRange(value)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                range === value
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      {/* Main Chart Body */}
      {showStoreComparisonBars ? (
        <div className="h-[270px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={computed.availableListings}
              layout="vertical"
              margin={{ top: 10, right: 20, left: 6, bottom: 6 }}
              barCategoryGap="24%"
            >
              <CartesianGrid stroke="#E2E8F0" horizontal={false} />
              <XAxis
                type="number"
                domain={[0, 'dataMax']}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickFormatter={formatCompactInr}
              />
              <YAxis
                type="category"
                dataKey="store"
                width={110}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
              />
              <Tooltip
                cursor={{ fill: '#F1F5F9' }}
                formatter={(value: unknown) => [formatInr(Number(value || 0)), 'Live price']}
                contentStyle={{
                  backgroundColor: '#0F172A',
                  color: '#FFFFFF',
                  borderRadius: 10,
                  border: '1px solid #334155',
                  fontSize: 12,
                }}
              />
              <Bar dataKey="price" name="Live price" radius={[0, 6, 6, 0]}>
                {computed.availableListings.map((listing, index) => (
                  <Cell
                    key={`${listing.store}-${listing.url}`}
                    fill={index === 0 ? BEST_PRICE_COLOR : '#64748B'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : !selectedSeriesHasData ? (
        <div className="flex h-[270px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-600">
          <Clock className="h-4 w-4 text-emerald-700" />
          <span>No in-stock price observations recorded in this timeframe yet.</span>
        </div>
      ) : (
        <div className="h-[270px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {view === 'best' ? (
              <AreaChart data={computed.chartData} margin={{ top: 14, right: 16, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id="comparioBestPriceFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#059669" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="timestamp"
                  type="number"
                  scale="time"
                  domain={['dataMin', 'dataMax']}
                  tickFormatter={formatAxisDate}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  minTickGap={34}
                />
                <YAxis
                  type="number"
                  domain={yDomain}
                ticks={yTicks}
                allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={formatCompactInr}
                  width={56}
                />
                <Tooltip
                  content={
                    <CustomPriceTooltip
                      averagePrice={computed.windowAverage}
                      averageLabel={windowAverageLabel}
                      todayDayKey={computed.todayDayKey}
                      storeLabels={computed.storeLabels}
                    />
                  }
                  cursor={{ stroke: '#94A3B8', strokeDasharray: '3 4' }}
                />
                {computed.windowAverage !== null && (
                  <ReferenceLine
                    y={computed.windowAverage}
                    stroke="#64748B"
                    strokeDasharray="4 4"
                    label={{
                      value: `${windowAverageLabel}: ${formatInr(computed.windowAverage)}`,
                      position: 'insideTopLeft',
                      fill: '#475569',
                      fontSize: 11,
                      fontWeight: 500,
                    }}
                  />
                )}
                {userTargetPrice && userTargetPrice > 0 && (
                  <ReferenceLine
                    y={userTargetPrice}
                    stroke="#D97706"
                    strokeDasharray="3 3"
                    label={{
                      value: `Alert Target: ${formatInr(userTargetPrice)}`,
                      position: 'insideTopLeft',
                      fill: '#B45309',
                      fontSize: 11,
                      fontWeight: 500,
                    }}
                  />
                )}
                {computed.allTimeLow !== null && (
                  <ReferenceLine
                    y={computed.allTimeLow}
                    stroke="#0F766E"
                    strokeDasharray="2 3"
                    label={{
                      value: `All-Time Low: ${formatInr(computed.allTimeLow)}`,
                      position: 'insideBottomLeft',
                      fill: '#0F766E',
                      fontSize: 11,
                      fontWeight: 500,
                    }}
                  />
                )}
                <Area
                  type="stepAfter"
                  dataKey="bestPrice"
                  name="Best Price"
                  stroke={BEST_PRICE_COLOR}
                  strokeWidth={2}
                  fill="url(#comparioBestPriceFill)"
                  fillOpacity={1}
                  connectNulls={false}
                  dot={false}
                  activeDot={{ r: 5, fill: BEST_PRICE_COLOR, stroke: '#fff', strokeWidth: 2 }}
                />
              </AreaChart>
            ) : (
              <LineChart data={computed.chartData} margin={{ top: 14, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="timestamp"
                  type="number"
                  scale="time"
                  domain={['dataMin', 'dataMax']}
                  tickFormatter={formatAxisDate}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  minTickGap={34}
                />
                <YAxis
                  type="number"
                  domain={yDomain}
                  ticks={yTicks}
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={formatCompactInr}
                  width={56}
                />
                <Tooltip
                  content={
                    <CustomPriceTooltip
                      averagePrice={computed.windowAverage}
                      averageLabel={windowAverageLabel}
                      todayDayKey={computed.todayDayKey}
                      storeLabels={computed.storeLabels}
                    />
                  }
                  cursor={{ stroke: '#94A3B8', strokeDasharray: '3 4' }}
                />
                <Legend verticalAlign="top" height={28} iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                {computed.windowAverage !== null && (
                  <ReferenceLine y={computed.windowAverage} stroke="#64748B" strokeDasharray="4 4" />
                )}
                {computed.allTimeLow !== null && (
                  <ReferenceLine y={computed.allTimeLow} stroke="#0F766E" strokeDasharray="2 3" />
                )}
                {userTargetPrice && userTargetPrice > 0 && (
                  <ReferenceLine y={userTargetPrice} stroke="#D97706" strokeDasharray="3 3" />
                )}
                {storeSeries.map((series) => (
                  <Line
                    key={series.key}
                    type="stepAfter"
                    dataKey={series.dataKey}
                    name={series.label}
                    stroke={series.color}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                    connectNulls={false}
                  />
                ))}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}

      {/* Footer Row: Verified Data Note + Legend */}
      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-slate-600">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          <span>
            {computed.isLowHistory
              ? `Live price baseline from ${computed.observationCount} observation${computed.observationCount === 1 ? '' : 's'} today (auto-checks every 6h)`
              : `Verified price data from ${computed.observationCount} observation${computed.observationCount === 1 ? '' : 's'} over ${computed.distinctHistoryDays} days`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-700">
          {computed.displayCurrentPrice > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              <span>Current Price ({formatInr(computed.displayCurrentPrice)})</span>
            </span>
          )}
          {computed.windowAverage !== null && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 border-t-2 border-dashed border-slate-500" />
              <span>{windowAverageLabel} ({formatInr(computed.windowAverage)})</span>
            </span>
          )}
          {computed.allTimeLow !== null && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 border-t-2 border-dotted border-teal-700" />
              <span>All-Time Low ({formatInr(computed.allTimeLow)})</span>
            </span>
          )}
          {userTargetPrice && userTargetPrice > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-amber-800">
              <span className="w-3 border-t-2 border-dotted border-amber-600" />
              <span>Target Alert ({formatInr(userTargetPrice)})</span>
            </span>
          ) : (
            onSetPriceAlert && (
              <button
                type="button"
                onClick={onSetPriceAlert}
                className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold cursor-pointer"
              >
                <BellRing className="h-3 w-3" />
                <span>Set Target Alert</span>
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
