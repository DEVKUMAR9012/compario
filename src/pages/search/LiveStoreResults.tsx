import type { useSearchResults } from './useSearchResults';
import {
  RefreshCw,
  Loader2,
  Star,
  GitCompareArrows,
  ExternalLink,
  SlidersHorizontal,
} from 'lucide-react';
import { extractApiError } from '../../lib/api';
import ProductImage from '../../components/ProductImage';
import LogoBadge from '../../components/LogoBadge';
import { getStoreLogo } from '../../lib/logos';

export function LiveStoreResults({
  liveTrackError, trackingLiveId, livePage, loadMoreLivePageMutation, hasActiveFilters,
  effectiveLiveQuery, liveSearchData, isLiveLoading, isLiveFetching, isLiveError,
  liveError, refetchLiveSearch, liveTrackMutation, filteredLiveResults, products,
  clearAllFilters,
}: Pick<ReturnType<typeof useSearchResults>,
  'liveTrackError' | 'trackingLiveId' | 'livePage' | 'loadMoreLivePageMutation' | 'hasActiveFilters' | 'effectiveLiveQuery' | 'liveSearchData' | 'isLiveLoading' | 'isLiveFetching' | 'isLiveError' | 'liveError' | 'refetchLiveSearch' | 'liveTrackMutation' | 'filteredLiveResults' | 'products' | 'clearAllFilters'
>) {
  return (
    <section className={products.length > 0 ? 'mt-10 pt-8 border-t border-border' : ''}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-text-primary">
              Live Across Indian Stores
            </h2>
            {liveSearchData?.cached && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                Cached
              </span>
            )}
          </div>
          <p className="text-xs text-text-secondary mt-0.5">
            Live product listings found across retailers for &ldquo;{effectiveLiveQuery}&rdquo;
          </p>
        </div>

        <button
          type="button"
          onClick={() => refetchLiveSearch()}
          disabled={isLiveFetching}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface hover:border-emerald-300 text-xs font-semibold text-text-primary transition-colors self-start sm:self-auto cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLiveFetching ? 'animate-spin text-emerald-700' : ''}`} />
          <span>{isLiveFetching ? 'Refreshing...' : 'Refresh Live Results'}</span>
        </button>
      </div>

      {liveTrackError && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {liveTrackError}
        </div>
      )}

      {liveSearchData?.warning && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          {liveSearchData.warning}
        </div>
      )}

      {isLiveLoading ? (
        <div className="bg-surface border border-border rounded-2xl p-10 text-center flex flex-col items-center">
          <Loader2 className="w-8 h-8 text-emerald-700 animate-spin mb-3" />
          <p className="text-sm font-semibold text-text-primary">
            Searching live Indian stores for &ldquo;{effectiveLiveQuery}&rdquo;...
          </p>
          <p className="text-xs text-text-secondary mt-1">
            Fetching live prices, store ratings, and product images.
          </p>
        </div>
      ) : isLiveError ? (
        <div className="bg-surface border border-red-200 rounded-2xl p-8 text-center">
          <p className="text-sm font-semibold text-red-700 mb-3">
            {extractApiError(liveError, 'Could not fetch live shopping results right now.').message}
          </p>
          <button
            type="button"
            onClick={() => refetchLiveSearch()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      ) : filteredLiveResults.length > 0 ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredLiveResults.map((item) => {
              const isTrackingThis = trackingLiveId === item.id;
              const dealHref = item.affiliateUrl || item.url;
              return (
                <div
                  key={item.id}
                  className="group bg-surface border border-border rounded-xl p-4 flex flex-col h-full transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:border-emerald-200"
                >
                  <div className="relative aspect-[4/3] w-full mb-3.5 rounded-lg overflow-hidden flex items-center justify-center p-3 bg-background/60">
                    <ProductImage
                      src={item.image}
                      alt={item.title}
                      fallbackLabel={item.store}
                      className="w-full h-full object-contain mix-blend-multiply transition-transform duration-200 group-hover:scale-105"
                      iconClassName="w-10 h-10 text-emerald-700/40 mb-1"
                      labelClassName="text-xs font-medium text-text-secondary"
                    />
                    {item.storeCount > 1 && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-700 text-white shadow-sm">
                        {item.storeCount} stores
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-800">
                      <LogoBadge src={getStoreLogo(item.store, item.url)} alt={item.store} size="sm" />
                      <span>{item.store}</span>
                    </span>
                    {item.rating !== null && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        <span>{item.rating.toFixed(1)}</span>
                        {item.ratingCount !== null && (
                          <span className="text-[11px] font-normal text-text-secondary">
                            ({item.ratingCount.toLocaleString('en-IN')})
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  <h3 className="font-medium text-text-primary text-sm leading-snug line-clamp-2 mb-2">
                    {item.title}
                  </h3>

                  <div className="mt-auto pt-2">
                    <div className="text-xl font-bold text-text-primary">
                      ₹{Number(item.price || 0).toLocaleString('en-IN')}
                    </div>
                    {item.shipping ? (
                      <div className="text-[11px] text-emerald-700 font-medium mt-0.5 line-clamp-1">
                        {item.shipping}
                      </div>
                    ) : (
                      <div className="text-[11px] text-text-secondary mt-0.5">
                        {item.storeCount > 1
                          ? `Best of ${item.storeCount} matching stores`
                          : 'Live Indian store offer'}
                      </div>
                    )}

                    <div className="mt-3.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => liveTrackMutation.mutate(item)}
                        disabled={Boolean(trackingLiveId)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {isTrackingThis ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Tracking...</span>
                          </>
                        ) : (
                          <>
                            <GitCompareArrows className="w-3.5 h-3.5" />
                            <span>Track &amp; Compare</span>
                          </>
                        )}
                      </button>
                      <a
                        href={dealHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 py-2 px-2.5 rounded-lg border border-border bg-background hover:border-emerald-300 text-xs font-semibold text-text-primary transition-colors shrink-0"
                        title={`View deal on ${item.store}`}
                      >
                        <span>View Deal</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex justify-center">
            <button
              type="button"
              disabled={loadMoreLivePageMutation.isPending}
              onClick={() => loadMoreLivePageMutation.mutate(livePage + 1)}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-5 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm hover:bg-emerald-50 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loadMoreLivePageMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  <span>Loading more live offers...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Load More Live Offers</span>
                </>
              )}
            </button>
          </div>
        </>
      ) : (
        products.length === 0 && (
          <div className="bg-surface border border-border rounded-2xl p-10 text-center flex flex-col items-center">
            <SlidersHorizontal className="w-10 h-10 text-text-secondary/40 mb-3" />
            <h3 className="text-base font-bold text-text-primary mb-1.5">
              No matching products found
            </h3>
            <p className="text-xs text-text-secondary max-w-md mb-5">
              {hasActiveFilters
                ? 'Try clearing your active sidebar filters to view all live offers.'
                : 'Try another product name or paste an Amazon, Flipkart, or Croma product link in the search bar above.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
              >
                Clear all filters
              </button>
            )}
          </div>
        )
      )}
    </section>
  );
}
