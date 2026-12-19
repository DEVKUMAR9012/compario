export function formatInr(amount: number) {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

export function formatMonthYear(iso?: string | null) {
  if (!iso) return 'Today';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Recently';
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(ts);
}

export const PRIORITY_SPEC_ORDER = [
  'Display',
  'Processor',
  'Camera',
  'Battery',
  'RAM',
  'Storage',
  'Internal Storage',
  'Memory Storage Capacity',
  'Refresh Rate',
  'Connectivity',
  'OS',
  'Operating System',
  'Rating',
];

export function parseNumericMetric(specKey: string, value: string): number | null {
  const key = specKey.toLowerCase();
  const val = String(value || '').trim();
  if (!val) return null;

  if (/\bram\b|storage|memory/i.test(key)) {
    const tb = val.match(/(\d+(?:\.\d+)?)\s*tb/i);
    if (tb) return Number(tb[1]) * 1024;
    const gb = val.match(/(\d+(?:\.\d+)?)\s*gb/i);
    if (gb) return Number(gb[1]);
  }
  if (/battery/i.test(key)) {
    const mah = val.match(/(\d{3,5})\s*mah/i);
    if (mah) return Number(mah[1]);
    const hrs = val.match(/(\d+(?:\.\d+)?)\s*hours?/i);
    if (hrs) return Number(hrs[1]);
  }
  if (/refresh/i.test(key)) {
    const hz = val.match(/(\d{2,3})\s*hz/i);
    if (hz) return Number(hz[1]);
  }
  if (/rating/i.test(key)) {
    const rating = val.match(/(\d(?:\.\d)?)\s*\/\s*5/);
    if (rating) return Number(rating[1]);
  }
  return null;
}
