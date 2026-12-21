import { skipToken, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { liveSearchKey, looksLikeShoppingUrl } from '../lib/api';
import { isExcludedInternationalStoreUrl } from '../lib/indianStores';
import type { LiveSearchResponse } from '../types/trackedProduct';
import ProductImage from './ProductImage';

// Reuse existing shopping results when the tracked catalog has no match.
// Never initiate provider requests or save these offers as tracked products on a homepage visit.
export function LastSearchOffers({ topic }: { topic: string }) {
  const { data } = useQuery<LiveSearchResponse>({
    queryKey: liveSearchKey(topic),
    queryFn: skipToken,
  });
  const seen = new Set<string>();
  const offers = data?.results.filter(item => {
    if (!item.title || !Number.isFinite(item.price) || item.price <= 0 ||
        !looksLikeShoppingUrl(item.url) || isExcludedInternationalStoreUrl(item.url, item.store) ||
        seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  }).slice(0, 4);
  if (!offers?.length) return null;
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Recent search offers">
      {offers.map(item => (
        <Link key={item.id} to={'/search?trackUrl=' + encodeURIComponent(item.url)}
          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 hover:border-emerald-400">
          <div className="h-16 w-16 shrink-0"><ProductImage src={item.image} alt="" /></div>
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm font-semibold text-slate-900">{item.title}</p>
            <p className="mt-1 truncate text-xs text-slate-500">{item.store}</p>
            <p className="font-bold tabular-nums text-emerald-700">₹{Math.round(item.price).toLocaleString('en-IN')}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
