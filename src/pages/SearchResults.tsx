import { useSearchParams } from 'react-router-dom';
import { looksLikeShoppingUrl, normalizeShoppingUrl } from '../lib/api';
import { TrackProductLink } from './search/TrackProductLink';
import { useSearchResults } from './search/useSearchResults';
import { SearchCategories } from './search/SearchCategories';
import { SearchFilters } from './search/SearchFilters';
import { RefreshCw, X, Loader2, SlidersHorizontal } from 'lucide-react';
import { ITEMS_PER_PAGE } from './search/searchConfig';
import ProductCard from '../components/ProductCard';
import { LiveStoreResults } from './search/LiveStoreResults';

export default function SearchResults() {
  const [params] = useSearchParams();
  const query = params.get('q') || '';
  const link = params.get('trackUrl') || (looksLikeShoppingUrl(query) ? query : '');
  if (link) {
    const url = normalizeShoppingUrl(link);
    return <TrackProductLink key={url} url={url} />;
  }

  return <SearchCatalog />;
}

function SearchCatalog() {
  const model = useSearchResults();
  const {
    queryParam, discoverNotices, selectedBrands, minPrice, setMinPrice, maxPrice,
    setMaxPrice, selectedStores, hasPriceDropOnly, setHasPriceDropOnly, sortBy, setSortBy,
    setVisibleCount, discoverPage, loadMoreSentinelRef, wishlistIds, isLoading,
    triggerDiscover, isDiscovering, hasActiveFilters, trimmedQuery, effectiveLiveQuery,
    products, totalItems, hasMoreLocal, handleBrandToggle, handleStoreToggle,
    clearAllFilters, currentCategoryObj,
  } = model;
  return (
    <div className="flex flex-col pb-20">
      {/* Category Navigation Pills */}
      <SearchCategories {...model} />

      <div className="flex flex-col md:flex-row gap-8">
        {/* Left Sidebar Filters */}
        <SearchFilters {...model} />

        {/* Right Product Grid */}
        <div className="flex-1">
          {/* Header & Sort Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-sm">
            <div>
              <h1 className="text-2xl font-bold text-text-primary mb-1">
                {queryParam
                  ? `Search results for "${queryParam}"`
                  : currentCategoryObj
                    ? currentCategoryObj.name
                    : 'All Tracked Products'}
              </h1>
              <p className="text-sm text-text-secondary">
                Showing {products.length} of {totalItems} items
                {currentCategoryObj && ` in ${currentCategoryObj.name}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => triggerDiscover(discoverPage)}
                disabled={isDiscovering}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isDiscovering ? 'animate-spin' : ''}`} />
                <span>{isDiscovering ? 'Searching Stores...' : 'Fetch Live Store Results'}</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="text-sm text-text-secondary whitespace-nowrap">Sort by:</span>
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as typeof sortBy);
                    setVisibleCount(ITEMS_PER_PAGE);
                  }}
                  className="bg-background border border-border rounded-xl px-3 py-2 text-sm text-text-primary focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none cursor-pointer shadow-sm transition-all"
                >
                  <option value="relevance">Featured &amp; Popular</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                  <option value="drop-desc">Biggest Price Drop</option>
                  <option value="popular">Most Tracked</option>
                </select>
              </div>
            </div>
          </div>

          {discoverNotices.length > 0 && (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              {discoverNotices[0]}
            </div>
          )}

          {/* Active Filter Pills */}
          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-2 mb-6">
              <span className="text-xs text-text-secondary font-medium mr-1">Active filters:</span>
              {selectedBrands.map((b) => (
                <button
                  key={b}
                  onClick={() => handleBrandToggle(b)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                >
                  <span>{b}</span>
                  <X className="w-3 h-3" />
                </button>
              ))}
              {selectedStores.map((s) => (
                <button
                  key={s}
                  onClick={() => handleStoreToggle(s)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                >
                  <span>{s}</span>
                  <X className="w-3 h-3" />
                </button>
              ))}
              {hasPriceDropOnly && (
                <button
                  onClick={() => setHasPriceDropOnly(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success/10 text-success text-xs font-semibold hover:bg-success/20 transition-colors"
                >
                  <span>Price Drops Only</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {(minPrice || maxPrice) && (
                <button
                  onClick={() => {
                    setMinPrice('');
                    setMaxPrice('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-background border border-border text-text-secondary text-xs font-semibold hover:text-text-primary transition-colors"
                >
                  <span>
                    ₹{minPrice || 0} - ₹{maxPrice || '∞'}
                  </span>
                  <X className="w-3 h-3" />
                </button>
              )}
              <button
                onClick={clearAllFilters}
                className="text-xs text-emerald-700 font-medium hover:underline ml-2"
              >
                Reset all
              </button>
            </div>
          )}

          {/* Product Grid */}
          {isLoading || (isDiscovering && products.length === 0) ? (
            <div className="bg-surface border border-border rounded-2xl p-12 text-center flex flex-col items-center">
              <Loader2 className="w-10 h-10 text-emerald-700 animate-spin mb-4" />
              <h3 className="text-base font-semibold text-text-primary mb-1">
                {isDiscovering
                  ? 'Searching live stores (Amazon, Flipkart, Croma, Reliance Digital)...'
                  : 'Loading tracked products...'}
              </h3>
              <p className="text-xs text-text-secondary">
                Extracting live prices and matching across stores.
              </p>
            </div>
          ) : products.length > 0 ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 mb-6">
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} isWishlisted={wishlistIds.has(p.id)} />
                ))}
              </div>

              {/* Scroll Sentinel & Force Load More Similar Products */}
              <div
                ref={loadMoreSentinelRef}
                className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface/80 px-5 py-6 text-center mb-8"
              >
                {isDiscovering ? (
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-800">
                    <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
                    <span>
                      Loading more similar{' '}
                      {currentCategoryObj ? currentCategoryObj.name.toLowerCase() : 'products'} from
                      Indian stores...
                    </span>
                  </div>
                ) : (
                  <>
                    <p className="text-xs text-text-secondary">
                      Showing <strong className="text-text-primary">{products.length}</strong> of{' '}
                      <strong className="text-text-primary">{totalItems}</strong> tracked{' '}
                      {currentCategoryObj ? currentCategoryObj.name.toLowerCase() : 'products'}
                      {hasMoreLocal
                        ? ' — keep scrolling to load more'
                        : ' — scroll or click below to discover more similar products'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (hasMoreLocal) {
                          setVisibleCount((prev) => prev + ITEMS_PER_PAGE);
                        } else {
                          triggerDiscover(discoverPage);
                        }
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>
                        {hasMoreLocal
                          ? `Show More Products (${totalItems - products.length} more ready)`
                          : `Load More Similar ${currentCategoryObj ? currentCategoryObj.name : 'Products'}`}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </>
          ) : !trimmedQuery ? (
            <div className="bg-surface border border-border rounded-2xl p-12 text-center flex flex-col items-center">
              <SlidersHorizontal className="w-12 h-12 text-text-secondary/40 mb-4" />
              <h3 className="text-lg font-bold text-text-primary mb-2">
                No tracked products found here yet
              </h3>
              <p className="text-sm text-text-secondary max-w-md mb-6">
                {hasActiveFilters
                  ? 'Try clearing your active filters, or use the search bar above to find another product.'
                  : 'Search by product name or paste a product URL in the search bar above, or search live stores below.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                {hasActiveFilters && (
                  <button
                    onClick={clearAllFilters}
                    className="px-6 py-2.5 bg-primary text-white font-semibold rounded-xl text-sm hover:bg-primary/90 transition-all shadow-sm cursor-pointer"
                  >
                    Clear all filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => triggerDiscover(discoverPage)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-700 text-white font-semibold rounded-xl text-sm hover:bg-emerald-800 transition-all shadow-sm cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Search Live Stores</span>
                </button>
              </div>
            </div>
          ) : null}

          {/* Live Across Indian Stores (Serper Google Shopping India) */}
          {effectiveLiveQuery && (
            <LiveStoreResults {...model} />
          )}
        </div>
      </div>
    </div>
  );
}
