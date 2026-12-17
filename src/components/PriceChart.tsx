import { type Key, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { motion } from 'framer-motion';
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  TrendingDown,
} from 'lucide-react';
import { isExcludedInternationalStoreUrl } from '../lib/indianStores';
import {
  getRobustLiveAnchor,
  getVerifiedListings,
  isTrustedStore,
  isVerifiedListing,
} from '../lib/listingFilter';
import { getStoreLogo } from '../lib/logos';
import { sanitizeDailyBestPriceHistory } from '../lib/priceHistoryData.js';
import type { PriceHistoryPoint, StoreListing } from '../types/trackedProduct';

type Range = '7D' | '30D' | '90D' | '6M' | '1Y' | 'ALL';
type CurveMode = 'monotone' | 'stepAfter';

interface PriceChartProps {
  productId?: string;
  productTitle?: string;
  priceHistory?: PriceHistoryPoint[];
  listings?: StoreListing[];
  currentBestPrice?: number;
  currentBestStore?: string;
  lowestPrice?: number;
  mrp?: number;
  userTargetPrice?: number;
  onSetPriceAlert?: (suggestedTarget?: number) => void;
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

interface DotRenderProps {
  cx?: number;
  cy?: number;
  index?: number;
  key?: Key | null;
}

interface AlertLabelProps {
  viewBox?: { x?: number; y?: number; width?: number; height?: number };
  price: number;
}

const DAYS_MAP: Record<Exclude<Range, 'ALL'>, number> = {
  '7D': 7,
  '30D': 30,
  '90D': 90,
  '6M': 180,
  '1Y': 365,
};

const BEST_PRICE_COLOR = '#10B981';
const BEST_PRICE_STROKE = '#059669';
const STORE_LINE_COLORS = ['#0F172A', '#6366F1', '#0284C7', '#0F766E', '#D97706', '#64748B'];
const BAR_ACCENT_CLASSES = [
  'bg-gradient-to-r from-emerald-600 to-emerald-400',
  'bg-indigo-500',
  'bg-slate-900',
  'bg-slate-400',
];

const INR_AXIS_STEPS = [
  10, 20, 25, 50, 100, 200, 250, 500, 1_000, 2_000, 2_500, 5_000, 10_000, 20_000, 50_000,
  100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000,
];

const TRUSTED_STORE_NAMES =
  /amazon|flipkart|croma|reliance\s*digital|vijay\s*sales|tata\s*cliq|jiomart|poorvika|sangeetha|lotus\s*electronics|apple|samsung/i;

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

function decodeStoreDataKey(dataKey?: string) {
  if (!dataKey || !dataKey.startsWith('store__')) return null;
  try {
    return decodeURIComponent(dataKey.slice('store__'.length));
  } catch {
    return dataKey.slice('store__'.length);
  }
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
  const targetStep = span > 0 ? span / 4.5 : Math.max(minimum * 0.08, 50);
  const step = INR_AXIS_STEPS.reduce(
    (closest, candidate) =>
      Math.abs(Math.log(candidate / targetStep)) < Math.abs(Math.log(closest / targetStep))
        ? candidate
        : closest,
    INR_AXIS_STEPS[0]
  );
  const lower = Math.max(0, Math.floor(minimum / step) * step);
  let upper = Math.ceil(maximum / step) * step;
  if (upper <= lower) upper = lower + step;

  const ticks: number[] = [];
  for (let tick = lower; tick <= upper + step / 2 && ticks.length < 10; tick += step) {
    ticks.push(tick);
  }
  return { domain: [lower, upper] as [number, number], ticks };
}

function formatAxisDate(
  timestamp: number,
  includeYear = false,
  monthOnly = false,
  timeOnly = false
) {
  if (timeOnly) {
    return new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    }).format(timestamp);
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    ...(monthOnly ? {} : { day: '2-digit' as const }),
    ...(includeYear ? { year: '2-digit' as const } : {}),
  }).format(timestamp);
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

function TargetAlertPillLabel({ viewBox, price }: AlertLabelProps) {
  const labelText = `Alert ${formatInr(price)}`;
  const pillWidth = Math.max(88, Math.round(labelText.length * 6.3 + 18));
  const minX = (viewBox?.x ?? 0) + 6;
  const x = Math.max(minX, (viewBox?.x ?? 0) + (viewBox?.width ?? 0) - pillWidth - 22);
  const y = Math.max(4, (viewBox?.y ?? 0) - 24);
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect
        x={0}
        y={0}
        width={pillWidth}
        height={21}
        rx={6}
        fill="#FFFBEB"
        stroke="#FCD34D"
        strokeWidth={1}
      />
      <text
        x={pillWidth / 2}
        y={14}
        textAnchor="middle"
        fill="#B45309"
        fontSize={10}
        fontWeight={700}
        fontFamily="inherit"
      >
        {labelText}
      </text>
    </g>
  );
}

function BuyTimingGauge({
  score,
  statusLabel,
  volatility,
  actionLabel,
  actionTone,
  isMinimized,
  onToggleMinimize,
}: {
  score: number;
  statusLabel: string;
  volatility: 'Low' | 'Moderate' | 'High' | 'Baseline';
  actionLabel: string;
  actionTone: 'emerald' | 'amber' | 'rose';
  isMinimized: boolean;
  onToggleMinimize: () => void;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 84;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - clamped / 100);
  const actionColor =
    actionTone === 'emerald'
      ? 'text-emerald-600'
      : actionTone === 'amber'
        ? 'text-amber-600'
        : 'text-rose-600';

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-sm font-bold text-slate-900">Smart Buy-Timing Score</h4>
          <p className="mt-0.5 text-xs text-slate-500">
            {isMinimized
              ? `Score ${clamped}/100 · ${actionLabel} (${volatility} volatility)`
              : 'Derived from historical price percentile & spread'}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-expanded={!isMinimized}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
        >
          <span>{isMinimized ? 'Expand' : 'Minimize'}</span>
          {isMinimized ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </button>
      </div>

      {!isMinimized && (
        <>
          <div className="relative mx-auto mt-3 flex max-w-[230px] flex-col items-center">
            <svg viewBox="0 0 220 124" className="w-full overflow-visible" aria-label={`Buy timing score ${clamped} out of 100`}>
              <defs>
                <linearGradient id="comparioGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#F59E0B" />
                  <stop offset="48%" stopColor="#10B981" />
                  <stop offset="100%" stopColor="#059669" />
                </linearGradient>
              </defs>
              <path
                d="M 26 108 A 84 84 0 0 1 194 108"
                fill="none"
                stroke="#EEF2F6"
                strokeWidth={14}
                strokeLinecap="round"
              />
              <motion.path
                d="M 26 108 A 84 84 0 0 1 194 108"
                fill="none"
                stroke="url(#comparioGaugeGrad)"
                strokeWidth={14}
                strokeLinecap="round"
                strokeDasharray={arcLength}
                initial={{ strokeDashoffset: arcLength }}
                animate={{ strokeDashoffset: dashOffset }}
                transition={{ duration: 0.75, ease: 'easeOut' }}
              />
            </svg>

            <div className="-mt-12 text-center">
              <p className="text-4xl font-extrabold tracking-tight tabular-nums text-slate-950">
                {clamped}
              </p>
              <p className={`mt-0.5 text-xs font-semibold ${actionColor}`}>{statusLabel}</p>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-xs">
            <span className="text-slate-500">
              Volatility: <strong className="font-semibold text-slate-900">{volatility}</strong>
            </span>
            <span className="text-slate-500">
              Action: <strong className={`font-semibold ${actionColor}`}>{actionLabel}</strong>
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export default function PriceChart({
  productId,
  productTitle = '',
  priceHistory = [],
  listings = [],
  currentBestPrice = 0,
  currentBestStore = '',
  lowestPrice = 0,
  mrp,
  userTargetPrice,
  onSetPriceAlert,
}: PriceChartProps) {
  const [range, setRange] = useState<Range>('90D');
  const [viewMode, setViewMode] = useState<'best' | 'compare'>('best');
  const [curveMode, setCurveMode] = useState<CurveMode>('monotone');
  const [showBestSeries, setShowBestSeries] = useState(true);
  const [enabledStoreKeys, setEnabledStoreKeys] = useState<string[] | null>(null);
  const [draftTargetPrice, setDraftTargetPrice] = useState<number | null>(null);
  const [showAllStores, setShowAllStores] = useState(false);
  const [isChartMinimized, setIsChartMinimized] = useState(false);
  const [isBreakdownMinimized, setIsBreakdownMinimized] = useState(false);
  const [isGaugeMinimized, setIsGaugeMinimized] = useState(false);
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, getClockSnapshot);
  const listingsIdentity = JSON.stringify(
    (listings || [])
      .map((listing) => [
        storeKey(listing.store),
        Number(listing.price),
        listing.inStock,
        listing.currency,
        listing.canonicalUrl || listing.url,
      ])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  );

  const resetIdentity = `${productId || ''}::${currentBestPrice}::${currentBestStore}::${listingsIdentity}`;
  const [prevResetIdentity, setPrevResetIdentity] = useState(resetIdentity);
  if (prevResetIdentity !== resetIdentity) {
    setPrevResetIdentity(resetIdentity);
    if (draftTargetPrice !== null) setDraftTargetPrice(null);
    if (enabledStoreKeys !== null) setEnabledStoreKeys(null);
  }

  const computed = useMemo(() => {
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
            !TRUSTED_STORE_NAMES.test(point.store) &&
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
        (!trustedAnchor || (lowestPrice >= trustedAnchor * 0.55 && lowestPrice <= trustedAnchor * 1.55))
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
            point.price >= bestPoint.price * 0.55 &&
            point.price <= bestPoint.price * 1.55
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

  const storeSeries = useMemo(
    () =>
      computed.allStoreKeys.map((key, index) => ({
        key,
        label: computed.storeLabels.get(key) || key,
        dataKey: storeDataKey(key),
        color: STORE_LINE_COLORS[index % STORE_LINE_COLORS.length],
        hasData: computed.chartData.some((pt) => pt[storeDataKey(key)] !== null),
      })),
    [computed.allStoreKeys, computed.chartData, computed.storeLabels]
  );

  // Default: overlay top 3 stores alongside Best Price (Amazon, Flipkart, Croma)
  const activeStoreKeys = useMemo(() => {
    if (enabledStoreKeys !== null) return enabledStoreKeys;
    return storeSeries
      .filter((s) => s.hasData)
      .slice(0, 3)
      .map((s) => s.key);
  }, [enabledStoreKeys, storeSeries]);

  const toggleStorePill = (key: string) => {
    setEnabledStoreKeys((prev) => {
      const current = prev ?? activeStoreKeys;
      return current.includes(key) ? current.filter((k) => k !== key) : [...current, key];
    });
  };

  const selectViewMode = (mode: 'best' | 'compare') => {
    setViewMode(mode);
    setShowBestSeries(true);
    if (mode === 'compare') {
      setEnabledStoreKeys(storeSeries.filter((s) => s.hasData).map((s) => s.key));
    } else {
      setEnabledStoreKeys(null);
    }
  };

  // Interactive target slider bounds
  const sliderMin = Math.max(
    100,
    Math.floor(((computed.allTimeLow || computed.displayCurrentPrice || 1000) * 0.8) / 100) * 100
  );
  const sliderMax = Math.max(
    sliderMin + 500,
    Math.ceil(((computed.windowHigh || computed.displayCurrentPrice || 1000) * 1.05) / 100) * 100
  );
  const sliderStep = sliderMax - sliderMin > 25_000 ? 500 : sliderMax - sliderMin > 5_000 ? 100 : 50;
  const effectiveTargetPrice =
    draftTargetPrice ??
    (userTargetPrice && userTargetPrice > 0
      ? Math.round(userTargetPrice)
      : computed.displayCurrentPrice > 0
        ? Math.max(
          sliderMin,
          Math.round((computed.displayCurrentPrice * 0.95) / sliderStep) * sliderStep
        )
        : null);

  const visibleSeries = storeSeries.filter((s) => activeStoreKeys.includes(s.key) && s.hasData);

  const chartPrices = computed.chartData
    .flatMap((row) => [
      ...(showBestSeries ? [row.bestPrice] : []),
      ...visibleSeries.map((s) => row[s.dataKey]),
    ])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0);

  const referenceValues = [
    computed.windowAverage,
    computed.allTimeLow,
    effectiveTargetPrice,
  ].filter((v): v is number => v !== null && Number.isFinite(v) && v > 0);

  const allValues = [...chartPrices, ...referenceValues];
  const minVal = allValues.length ? Math.min(...allValues) : 0;
  const maxVal = allValues.length ? Math.max(...allValues) : 0;
  const roundedAxis = allValues.length
    ? getRoundedPriceAxis(Math.max(0, Math.floor(minVal * 0.96)), Math.ceil(maxVal * 1.04))
    : { domain: [0, 100] as [number, number], ticks: [0, 50, 100] };

  const windowAverageLabel = range === 'ALL' ? 'All-Time Avg' : `${range} Average`;
  const chartSpansMultipleYears =
    new Set(computed.chartData.map((point) => new Date(point.timestamp).getFullYear())).size > 1;
  const chartSpanDays =
    computed.chartData.length >= 2
      ? (computed.chartData[computed.chartData.length - 1].timestamp - computed.chartData[0].timestamp) /
      (24 * 60 * 60 * 1000)
      : 0;

  const comparisonListings = showAllStores
    ? computed.availableListings
    : computed.availableListings.slice(0, 6);
  const comparisonPrices = computed.availableListings.map((l) => Math.round(l.price));
  const minStorePrice = comparisonPrices[0] || computed.displayCurrentPrice;
  const maxStorePrice = comparisonPrices[comparisonPrices.length - 1] || minStorePrice;

  const savingsVsPeak = Math.max(0, computed.peakPrice - computed.displayCurrentPrice);
  const gapToTarget =
    effectiveTargetPrice && computed.displayCurrentPrice > 0
      ? computed.displayCurrentPrice - effectiveTargetPrice
      : null;
  const clampedTargetSlider =
    effectiveTargetPrice !== null
      ? Math.min(sliderMax, Math.max(sliderMin, effectiveTargetPrice))
      : sliderMin;
  const targetSliderPct =
    sliderMax > sliderMin
      ? Math.round(((clampedTargetSlider - sliderMin) / (sliderMax - sliderMin)) * 100)
      : 50;

  const renderGlowingBestDot = (props: DotRenderProps) => {
    if (props.index !== computed.bestBucketIndex || props.cx == null || props.cy == null) {
      return <g key={props.key ?? props.index} />;
    }
    return (
      <g key={props.key ?? props.index}>
        <circle cx={props.cx} cy={props.cy} r={10} fill="#10B981" fillOpacity={0.22} />
        <circle cx={props.cx} cy={props.cy} r={5.5} fill="#FFFFFF" />
        <circle cx={props.cx} cy={props.cy} r={3.5} fill="#059669" />
      </g>
    );
  };

  const allMinimized =
    isChartMinimized &&
    (computed.availableListings.length === 0 || isBreakdownMinimized) &&
    isGaugeMinimized;

  const toggleAllPanels = () => {
    const next = !allMinimized;
    setIsChartMinimized(next);
    setIsBreakdownMinimized(next);
    setIsGaugeMinimized(next);
  };

  return (
    <div className="w-full space-y-4 sm:space-y-5">
      {/* Top Product & Signal Header (Above Main Chart Card) */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {productTitle && (
              <h3 className="truncate text-lg font-bold tracking-tight text-slate-950 sm:text-xl">
                {productTitle}
              </h3>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
              {computed.isLowHistory
                ? 'Live Baseline Active'
                : computed.allTimeLow && computed.displayCurrentPrice <= computed.allTimeLow * 1.01
                  ? `Lowest in ${range}`
                  : 'Verified Price Trend'}
            </span>
            <span className="inline-flex items-center rounded-full border border-slate-200/80 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              Verified Data · Outliers filtered
            </span>
          </div>

          {computed.displayCurrentPrice > 0 && (
            <div className="mt-1.5 flex flex-wrap items-baseline gap-2.5">
              <span className="text-2xl font-extrabold leading-tight tracking-tight tabular-nums text-slate-950 sm:text-[32px]">
                {formatInr(computed.displayCurrentPrice)}
              </span>
              {computed.pctVsAvg !== null && computed.pctVsAvg !== 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${computed.pctVsAvg > 0
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-rose-50 text-rose-700'
                    }`}
                >
                  {computed.pctVsAvg > 0 ? (
                    <>
                      <TrendingDown className="h-3 w-3" />↓ {computed.pctVsAvg}% vs avg
                    </>
                  ) : (
                    <>↑ {Math.abs(computed.pctVsAvg)}% vs avg</>
                  )}
                </span>
              )}
              {computed.peakPrice > computed.displayCurrentPrice && (
                <span className="text-xs font-medium text-slate-400 line-through tabular-nums sm:text-sm">
                  {formatInr(computed.peakPrice)} {mrp && mrp > 0 ? 'MRP' : 'Peak'}
                </span>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={toggleAllPanels}
          className="inline-flex shrink-0 cursor-pointer items-center self-start rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100"
        >
          {allMinimized ? 'Expand All' : 'Minimize All'}
        </button>
      </div>

      {/* Main Chart Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
        {/* Card Title + Minimize */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h4 className="text-xs font-bold tracking-tight text-slate-900 sm:text-sm">
              Price Trend (INR)
            </h4>
            {isChartMinimized && computed.displayCurrentPrice > 0 && (
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                · Current {formatInr(computed.displayCurrentPrice)}
                {computed.allTimeLow ? ` · Low ${formatInr(computed.allTimeLow)}` : ''}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsChartMinimized((v) => !v)}
            aria-expanded={!isChartMinimized}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <span>{isChartMinimized ? 'Expand' : 'Minimize'}</span>
            {isChartMinimized ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {!isChartMinimized && (
          <>
            {/* Unified Single-Toolbar Row */}
            <div className="mt-3 flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
              {/* Left Controls: Mode + Range + Smooth/Exact */}
              <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2 sm:gap-2.5">
                <div className="inline-flex shrink-0 items-center rounded-xl border border-slate-200/90 bg-slate-50/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => selectViewMode('best')}
                    className={`cursor-pointer rounded-lg px-3 py-1 text-[11px] font-semibold transition-all ${viewMode === 'best'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                      }`}
                  >
                    Best Price
                  </button>
                  <button
                    type="button"
                    onClick={() => selectViewMode('compare')}
                    className={`cursor-pointer rounded-lg px-3 py-1 text-[11px] font-semibold transition-all ${viewMode === 'compare'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                      }`}
                  >
                    Compare Stores
                  </button>
                </div>

                <span className="hidden h-5 w-px bg-slate-200 sm:block" />

                <div className="flex max-w-full min-w-0 shrink-0 items-center overflow-x-auto rounded-xl border border-slate-200/90 bg-white p-0.5">
                  {(['7D', '30D', '90D', '6M', '1Y', 'ALL'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRange(value)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${range === value
                        ? 'bg-[#0F172A] text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-900'
                        }`}
                    >
                      {value}
                    </button>
                  ))}
                </div>

                <div className="inline-flex shrink-0 items-center rounded-xl border border-slate-200/90 bg-slate-50/70 p-0.5">
                  {(
                    [
                      ['monotone', 'Smooth'],
                      ['stepAfter', 'Exact'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setCurveMode(mode)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${curveMode === mode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                        }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Right Controls: Store Series Legend Pills */}
              <div className="flex w-full max-w-full min-w-0 items-center gap-1.5 overflow-x-auto pb-1 lg:w-auto lg:flex-wrap lg:justify-end lg:overflow-visible lg:pb-0">
                <button
                  type="button"
                  onClick={() => setShowBestSeries((v) => !v)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all ${showBestSeries
                    ? 'border-emerald-200/90 bg-white text-slate-900 shadow-2xs'
                    : 'border-slate-200/70 bg-slate-50/60 text-slate-400 hover:text-slate-700'
                    }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: showBestSeries ? BEST_PRICE_COLOR : '#CBD5E1' }}
                  />
                  Best Price
                </button>

                {storeSeries
                  .filter((s) => s.hasData)
                  .map((series) => {
                    const active = activeStoreKeys.includes(series.key);
                    return (
                      <button
                        key={series.key}
                        type="button"
                        onClick={() => toggleStorePill(series.key)}
                        className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all ${active
                          ? 'border-slate-200 bg-white text-slate-900 shadow-2xs'
                          : 'border-slate-200/60 bg-slate-50/60 text-slate-400 hover:text-slate-700'
                          }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: active ? series.color : '#CBD5E1' }}
                        />
                        {series.label}
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Chart Area */}
            {chartPrices.length === 0 ? (
              <div className="mt-5 flex h-[220px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-600 sm:h-[270px]">
                <Clock className="h-4 w-4 text-emerald-700" />
                <span>Select at least one series or wider timeframe to display price history.</span>
              </div>
            ) : (
              <div className="mt-3 h-[235px] w-full sm:mt-4 sm:h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={computed.chartData}
                    margin={{ top: 18, right: 18, left: -2, bottom: 6 }}
                  >
                    <defs>
                      <linearGradient id="comparioEmeraldFade" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10B981" stopOpacity={0.22} />
                        <stop offset="100%" stopColor="#10B981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#EEF2F6" strokeDasharray="3 4" vertical={false} />
                    <XAxis
                      dataKey="timestamp"
                      type="number"
                      scale="time"
                      domain={['dataMin', 'dataMax']}
                      tickFormatter={(value) =>
                        formatAxisDate(
                          Number(value),
                          chartSpansMultipleYears,
                          chartSpanDays > 120,
                          chartSpanDays <= 2
                        )
                      }
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                      tickMargin={8}
                      minTickGap={38}
                    />
                    <YAxis
                      type="number"
                      domain={roundedAxis.domain}
                      ticks={roundedAxis.ticks}
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                      tickFormatter={formatCompactInr}
                      width={48}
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
                      cursor={{ stroke: '#CBD5E1', strokeWidth: 1, strokeDasharray: '3 4' }}
                    />

                    {computed.windowAverage !== null && (
                      <ReferenceLine
                        y={computed.windowAverage}
                        stroke="#CBD5E1"
                        strokeDasharray="4 4"
                      />
                    )}

                    {effectiveTargetPrice && effectiveTargetPrice > 0 && (
                      <ReferenceLine
                        y={effectiveTargetPrice}
                        stroke="#F59E0B"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        label={<TargetAlertPillLabel price={effectiveTargetPrice} />}
                      />
                    )}

                    {showBestSeries && (
                      <Area
                        type={curveMode}
                        dataKey="bestPrice"
                        name="Best Price"
                        stroke={BEST_PRICE_COLOR}
                        strokeWidth={2.75}
                        fill="url(#comparioEmeraldFade)"
                        fillOpacity={1}
                        connectNulls
                        dot={renderGlowingBestDot}
                        activeDot={{
                          r: 5.5,
                          fill: BEST_PRICE_STROKE,
                          stroke: '#FFFFFF',
                          strokeWidth: 2.5,
                        }}
                      />
                    )}

                    {visibleSeries.map((series) => (
                      <Line
                        key={series.key}
                        type={curveMode}
                        dataKey={series.dataKey}
                        name={series.label}
                        stroke={series.color}
                        strokeWidth={1.65}
                        dot={false}
                        activeDot={{ r: 4, fill: series.color, stroke: '#FFFFFF', strokeWidth: 2 }}
                        connectNulls
                      />
                    ))}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Interactive Target Price Alert Slider */}
            {effectiveTargetPrice !== null && computed.displayCurrentPrice > 0 && (
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-4">
                <div className="flex shrink-0 items-center justify-between gap-2.5 sm:justify-start">
                  <span className="text-xs font-semibold text-slate-700">Target Price Alert Line</span>
                  <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold tabular-nums text-amber-800">
                    {formatInr(effectiveTargetPrice)}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-end sm:gap-3.5">
                  <div className="flex flex-1 items-center gap-2.5 sm:max-w-md lg:max-w-lg">
                    <span className="text-[11px] font-medium tabular-nums text-slate-400">
                      {formatCompactInr(sliderMin)}
                    </span>
                    <input
                      type="range"
                      min={sliderMin}
                      max={sliderMax}
                      step={sliderStep}
                      value={clampedTargetSlider}
                      onChange={(e) => setDraftTargetPrice(Number(e.target.value))}
                      aria-label="Target price alert threshold"
                      style={{
                        background: `linear-gradient(to right, #F59E0B 0%, #F59E0B ${targetSliderPct}%, #E2E8F0 ${targetSliderPct}%, #E2E8F0 100%)`,
                      }}
                      className="h-2 w-full min-w-0 cursor-pointer appearance-none rounded-full accent-amber-500 sm:h-1.5"
                    />
                    <span className="text-[11px] font-medium tabular-nums text-slate-400">
                      {formatCompactInr(sliderMax)}
                    </span>
                  </div>

                  {onSetPriceAlert && (
                    <button
                      type="button"
                      onClick={() => onSetPriceAlert(effectiveTargetPrice)}
                      className="inline-flex w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 sm:w-auto sm:py-1.5"
                    >
                      <BellRing className="h-3.5 w-3.5" />
                      Save Alert
                    </button>
                  )}
                </div>
              </div>
            )}

          </>
        )}
      </div>

      {/* 4 Fintech Stat Cards (Clean Standalone Row Below Chart Card) */}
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

      {/* Bottom 2-Column Intelligence Row: Cross-Store Price Breakdown + Smart Buy-Timing Gauge */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
        {/* Cross-Store Price Breakdown (Ranked Horizontal Bars) */}
        {computed.availableListings.length > 0 && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5 lg:col-span-7">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">Cross-Store Price Breakdown</h4>
                  <span className="rounded-full border border-emerald-100 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {computed.availableListings.length} Verified
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isBreakdownMinimized
                    ? `Best: ${computed.availableListings[0].store} at ${formatInr(minStorePrice)}`
                    : 'Ranked horizontal bars make the spread instantly scannable'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBreakdownMinimized((v) => !v)}
                aria-expanded={!isBreakdownMinimized}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                <span>{isBreakdownMinimized ? 'Expand' : 'Minimize'}</span>
                {isBreakdownMinimized ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {!isBreakdownMinimized && (
              <>
                <div className="mt-4 space-y-3.5">
                  {comparisonListings.map((listing, index) => {
                    const price = Math.round(listing.price);
                    const diff = price - minStorePrice;
                    const barWidth =
                      maxStorePrice === minStorePrice
                        ? 60
                        : 46 + ((price - minStorePrice) / (maxStorePrice - minStorePrice)) * 54;
                    const logo = getStoreLogo(listing.store, listing.canonicalUrl || listing.url);
                    const barColor = BAR_ACCENT_CLASSES[Math.min(index, BAR_ACCENT_CLASSES.length - 1)];

                    return (
                      <div key={`${listing.store}-${listing.canonicalUrl || listing.url}`}>
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white p-0.5">
                              {logo ? (
                                <img src={logo} alt="" className="h-full w-full object-contain" />
                              ) : (
                                <span className="text-[10px] font-bold text-slate-500">
                                  {listing.store.slice(0, 1)}
                                </span>
                              )}
                            </div>
                            <span className="truncate text-xs font-semibold text-slate-900">
                              {listing.store}
                            </span>
                            {index === 0 ? (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold tracking-wide text-emerald-700">
                                BEST DEAL
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium tabular-nums text-slate-400">
                                +{formatInr(diff)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-bold tabular-nums ${index === 0 ? 'text-emerald-700' : 'text-slate-900'
                                }`}
                            >
                              {formatInr(price)}
                            </span>
                            <a
                              href={listing.affiliateUrl || listing.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${listing.store} deal`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </div>

                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${barWidth}%` }}
                            transition={{ duration: 0.55, ease: 'easeOut', delay: index * 0.05 }}
                            className={`h-full rounded-full ${barColor}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {computed.availableListings.length > 6 && (
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllStores((v) => !v)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                    >
                      {showAllStores
                        ? 'Show fewer'
                        : `Show all ${computed.availableListings.length} verified stores`}
                      {showAllStores ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Smart Buy-Timing Score Semicircle Gauge */}
        <div
          className={
            computed.availableListings.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
          }
        >
          <BuyTimingGauge
            score={computed.timingScore}
            statusLabel={computed.timingMeta.statusLabel}
            volatility={computed.volatility}
            actionLabel={computed.timingMeta.actionLabel}
            actionTone={computed.timingMeta.actionTone}
            isMinimized={isGaugeMinimized}
            onToggleMinimize={() => setIsGaugeMinimized((v) => !v)}
          />
        </div>
      </div>

      {/* Bottom Verification Metadata & Interactive Chart Legend Pills */}
      <div className="flex flex-col gap-3 border-t border-slate-200/70 pt-3 text-xs text-slate-500 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            {computed.isLowHistory
              ? `Day 1 baseline from ${computed.observationCount} observation${computed.observationCount === 1 ? '' : 's'} (auto-checks every 6h)`
              : `Verified price data from ${computed.observationCount} observations across ${computed.distinctHistoryDays} days`}
          </span>
          {computed.filteredOutCount > 0 && (
            <span className="text-slate-400">
              · {computed.filteredOutCount} outlier observation{computed.filteredOutCount === 1 ? '' : 's'} excluded
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {computed.displayCurrentPrice > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 tabular-nums">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Current Price ({formatInr(computed.displayCurrentPrice)})
            </span>
          )}
          {(computed.windowAverage || computed.displayCurrentPrice) > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 tabular-nums">
              <span className="w-3 border-t-2 border-dashed border-slate-400" />
              Average ({formatInr(computed.windowAverage || computed.displayCurrentPrice)})
            </span>
          )}
          {computed.allTimeLow && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 tabular-nums">
              <span className="w-3 border-t-2 border-dotted border-slate-500" />
              All-Time Low ({formatInr(computed.allTimeLow)})
            </span>
          )}
          {effectiveTargetPrice && effectiveTargetPrice > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 tabular-nums">
              <span className="w-3 border-t-2 border-dashed border-amber-500" />
              Target Alert ({formatInr(effectiveTargetPrice)})
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
