import { type Range } from './chartTypes';

export const DAYS_MAP: Record<Exclude<Range, 'ALL'>, number> = {
  '7D': 7,
  '30D': 30,
  '90D': 90,
  '6M': 180,
  '1Y': 365,
};

export const BEST_PRICE_COLOR = '#10B981';

export const BEST_PRICE_STROKE = '#059669';

export const STORE_LINE_COLORS = ['#0F172A', '#6366F1', '#0284C7', '#0F766E', '#D97706', '#64748B'];

const INR_AXIS_STEPS = [
  10, 20, 25, 50, 100, 200, 250, 500, 1_000, 2_000, 2_500, 5_000, 10_000, 20_000, 50_000,
  100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000,
];

export function storeKey(store: string) {
  return store.trim().toLowerCase();
}

export function storeDataKey(key: string) {
  return `store__${encodeURIComponent(key)}`;
}

export function decodeStoreDataKey(dataKey?: string) {
  if (!dataKey || !dataKey.startsWith('store__')) return null;
  try {
    return decodeURIComponent(dataKey.slice('store__'.length));
  } catch {
    return dataKey.slice('store__'.length);
  }
}

export function indiaDayKey(timestamp: number) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function formatInr(value: number) {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function formatCompactInr(value: number) {
  const rounded = Math.round(value);
  const compact = (scaled: number) =>
    scaled.toLocaleString('en-IN', { maximumFractionDigits: 1 }).replace(/\.0$/, '');
  if (rounded >= 10_000_000) return `₹${compact(rounded / 10_000_000)}Cr`;
  if (rounded >= 100_000) return `₹${compact(rounded / 100_000)}L`;
  if (rounded >= 1_000) return `₹${compact(rounded / 1_000)}k`;
  return `₹${rounded}`;
}

export function getRoundedPriceAxis(minimum: number, maximum: number) {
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

export function formatAxisDate(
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
