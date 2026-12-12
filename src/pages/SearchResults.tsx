import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SlidersHorizontal,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Link2,
  Loader2,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import ProductCard from '../components/ProductCard';
import { CATEGORIES } from '../data/categories';
import { useAuth } from '../contexts/AuthContext';
import {
  discoverLiveProducts,
  extractApiError,
  fetchProducts,
  fetchProductStats,
  fetchWishlist,
  trackProductUrl,
} from '../lib/api';

const ITEMS_PER_PAGE = 20;
const DEFAULT_STORES = [
  'Amazon',
  'Flipkart',
  'Croma',
  'Reliance Digital',
  'Myntra',
  'Tata Cliq',
  'JioMart',
  'Vijay Sales',
];

export default function SearchResults() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const queryParam = searchParams.get('q') || '';
  const categoryParam = searchParams.get('category') || 'all';
  const trackUrlParam = searchParams.get('trackUrl') || '';

  const [urlInput, setUrlInput] = useState('');
  const [trackError, setTrackError] = useState('');
  const [discoverNotices, setDiscoverNotices] = useState<string[]>([]);

  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [selectedStores, setSelectedStores] = useState<string[]>([]);
  const [hasPriceDropOnly, setHasPriceDropOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'relevance' | 'price-asc' | 'price-desc' | 'drop-desc' | 'popular'>(
    'relevance'
  );
  const [currentPage, setCurrentPage] = useState(1);

  const autoDiscoveredKeysRef = useRef<Set<string>>(new Set());
  const trackedParamRef = useRef<string>('');

  // Reset filters when query/category changes
  useEffect(() => {
    setCurrentPage(1);
    setSelectedBrands([]);
    setMinPrice('');
    setMaxPrice('');
    setSelectedStores([]);
    setHasPriceDropOnly(false);
    setDiscoverNotices([]);
  }, [queryParam, categoryParam]);

  const { data: stats } = useQuery({
    queryKey: ['product-stats'],
    queryFn: fetchProductStats,
    staleTime: 30_000,
  });

  const { data: wishlist = [] } = useQuery({
    queryKey: ['wishlist'],
    queryFn: fetchWishlist,
    enabled: Boolean(user),
  });

  const wishlistIds = useMemo(() => new Set(wishlist.map((w) => w.productId)), [wishlist]);

  const {
    data: searchData,
    isLoading,
    isFetching,
  } = useQuery({
    queryKey: [
      'products',
      queryParam,
      categoryParam,
      selectedBrands,
      selectedStores,
      minPrice,
      maxPrice,
      hasPriceDropOnly,
      sortBy,
      currentPage,
    ],
    queryFn: () =>
      fetchProducts({
        q: queryParam || undefined,
        category: categoryParam !== 'all' ? categoryParam : undefined,
        brand: selectedBrands.length > 0 ? selectedBrands.join(',') : undefined,
        store: selectedStores.length > 0 ? selectedStores.join(',') : undefined,
        minPrice: minPrice || undefined,
        maxPrice: maxPrice || undefined,
        onlyDrops: hasPriceDropOnly || undefined,
        sort: sortBy,
        page: currentPage,
        limit: ITEMS_PER_PAGE,
      }),
  });

  const trackMutation = useMutation({
    mutationFn: (url: string) => trackProductUrl(url, { autoCompare: false }),
    onSuccess: (res) => {
      setTrackError('');
      setUrlInput('');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['products-recent-home'] });
      queryClient.invalidateQueries({ queryKey: ['product-stats'] });
      navigate(`/product/${res.product.slug || res.product.id}?autoCompare=1`);
    },
    onError: (err) => {
      setTrackError(
        extractApiError(err, 'Could not extract product details from that URL.').message
      );
    },
  });

  const discoverMutation = useMutation({
    mutationFn: () =>
      discoverLiveProducts({
        query: queryParam || undefined,
        category: categoryParam !== 'all' ? categoryParam : undefined,
        limit: 12,
      }),
    onSuccess: (res) => {
      if (res.warnings?.length > 0) {
        const failedStores = res.warnings.map((w) => w.store).join(', ');
        setDiscoverNotices([
          `Live store search warnings (${failedStores}). You can always paste any direct product URL above for instant tracking.`,
        ]);
      } else {
        setDiscoverNotices([]);
      }
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product-stats'] });
    },
    onError: (err) => {
      setDiscoverNotices([
        extractApiError(err, 'Live store discovery failed. Paste a direct product URL above.').message,
      ]);
    },
  });

  const { mutate: triggerTrackUrl } = trackMutation;
  const { mutate: triggerDiscover, isPending: isDiscovering } = discoverMutation;

  // Auto-track ?trackUrl=... coming from Navbar search
  useEffect(() => {
    if (trackUrlParam && trackedParamRef.current !== trackUrlParam) {
      trackedParamRef.current = trackUrlParam;
      setUrlInput(trackUrlParam);
      triggerTrackUrl(trackUrlParam);
    }
  }, [trackUrlParam, triggerTrackUrl]);

  const hasActiveFilters =
    selectedBrands.length > 0 ||
    selectedStores.length > 0 ||
    Boolean(minPrice) ||
    Boolean(maxPrice) ||
    hasPriceDropOnly;

  // Auto-discover once when opening an empty category/query with no local tracked products
  useEffect(() => {
    if (isLoading || isFetching || hasActiveFilters || isDiscovering) return;
    if (!searchData || searchData.total > 0) return;

    const key = `${categoryParam}::${queryParam.toLowerCase()}`;
    if (!queryParam && categoryParam === 'all') return;
    if (autoDiscoveredKeysRef.current.has(key)) return;

    autoDiscoveredKeysRef.current.add(key);
    triggerDiscover();
  }, [
    isLoading,
    isFetching,
    searchData,
    hasActiveFilters,
    categoryParam,
    queryParam,
    isDiscovering,
    triggerDiscover,
  ]);

  const products = searchData?.products || [];
  const totalItems = searchData?.total || 0;
  const totalPages = searchData?.totalPages || 1;

  const availableBrands = stats?.brands || [];
  const availableStores = useMemo(() => {
    const merged = new Set([...DEFAULT_STORES, ...(stats?.stores || [])]);
    return Array.from(merged);
  }, [stats]);

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || trackMutation.isPending) return;
    setTrackError('');
    triggerTrackUrl(urlInput.trim());
  };

  const handleBrandToggle = (brand: string) => {
    setCurrentPage(1);
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  const handleStoreToggle = (store: string) => {
    setCurrentPage(1);
    setSelectedStores((prev) =>
      prev.includes(store) ? prev.filter((s) => s !== store) : [...prev, store]
    );
  };

  const handleCategorySelect = (catId: string) => {
    const params = new URLSearchParams(searchParams);
    params.delete('trackUrl');
    if (catId === 'all') {
      params.delete('category');
    } else {
      params.set('category', catId);
    }
    setSearchParams(params);
  };

  const clearAllFilters = () => {
    setSelectedBrands([]);
    setMinPrice('');
    setMaxPrice('');
    setSelectedStores([]);
    setHasPriceDropOnly(false);
    setSortBy('relevance');
    setCurrentPage(1);
  };

  const currentCategoryObj = CATEGORIES.find((c) => c.id === categoryParam);
  const categoryCounts = stats?.categoryCounts || {};

  return (
    <div className="flex flex-col pb-20">
      {/* Live URL Tracker Strip */}
      <form
        onSubmit={handleTrackSubmit}
        className="mb-6 bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-sm"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-text-primary shrink-0">
            <Link2 className="w-4 h-4 text-emerald-700" />
            <span>Track Any Online Product:</span>
          </div>
          <div className="flex flex-1 gap-2">
            <input
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (trackError) setTrackError('');
              }}
              placeholder="Paste product link from Amazon, Flipkart, Croma, Reliance Digital, Myntra..."
              className="flex-1 min-w-0 bg-background border border-border rounded-xl px-4 py-2.5 text-sm text-text-primary placeholder-text-secondary focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
            />
            <button
              type="submit"
              disabled={trackMutation.isPending || !urlInput.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold transition-colors shrink-0 cursor-pointer"
            >
              {trackMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Tracking...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Track &amp; Compare</span>
                </>
              )}
            </button>
          </div>
        </div>
        {trackError && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700">
            {trackError}
          </div>
        )}
      </form>

      {/* Category Navigation Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6 no-scrollbar">
        <button
          onClick={() => handleCategorySelect('all')}
          className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${
            categoryParam === 'all'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'bg-surface border border-border text-text-secondary hover:text-text-primary hover:border-emerald-300'
          }`}
        >
          All Categories ({stats?.total || 0})
        </button>
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            onClick={() => handleCategorySelect(cat.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${
              categoryParam === cat.id
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'bg-surface border border-border text-text-secondary hover:text-text-primary hover:border-emerald-300'
            }`}
          >
            <cat.icon className="w-4 h-4" />
            <span>
              {cat.name} ({categoryCounts[cat.id] || 0})
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-col md:flex-row gap-8">
        {/* Left Sidebar Filters */}
        <aside className="w-full md:w-64 flex-shrink-0">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-text-primary flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-emerald-700" /> Filters
            </h2>
            {hasActiveFilters && (
              <button
                onClick={clearAllFilters}
                className="text-xs text-emerald-700 font-medium hover:underline cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>

          <div className="bg-surface border border-border rounded-2xl p-5 space-y-6 shadow-sm">
            {/* Price Drop Only Filter */}
            <div className="border-b border-border pb-5">
              <label className="flex items-center justify-between cursor-pointer group">
                <span className="text-sm font-semibold text-text-primary">Price Drops Only</span>
                <input
                  type="checkbox"
                  checked={hasPriceDropOnly}
                  onChange={(e) => {
                    setHasPriceDropOnly(e.target.checked);
                    setCurrentPage(1);
                  }}
                  className="w-4 h-4 rounded text-emerald-700 focus:ring-emerald-600 border-border cursor-pointer"
                />
              </label>
            </div>

            {/* Price Range */}
            <div className="border-b border-border pb-5">
              <h3 className="font-semibold text-text-primary text-sm mb-3">Price Range (₹)</h3>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  placeholder="Min"
                  value={minPrice}
                  onChange={(e) => {
                    setMinPrice(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full bg-background border border-border rounded-lg px-3 py-1.5 text-sm focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
                />
                <span className="text-text-secondary text-xs">to</span>
                <input
                  type="number"
                  placeholder="Max"
                  value={maxPrice}
                  onChange={(e) => {
                    setMaxPrice(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full bg-background border border-border rounded-lg px-3 py-1.5 text-sm focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
                />
              </div>
            </div>

            {/* Brand Filter */}
            <div className="border-b border-border pb-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-text-primary text-sm">Brands</h3>
                {selectedBrands.length > 0 && (
                  <span className="text-[11px] text-emerald-700 font-medium">
                    ({selectedBrands.length} selected)
                  </span>
                )}
              </div>
              {availableBrands.length > 0 ? (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1 no-scrollbar">
                  {availableBrands.map(({ brand, count }) => {
                    const isChecked = selectedBrands.includes(brand);
                    return (
                      <label
                        key={brand}
                        onClick={() => handleBrandToggle(brand)}
                        className="flex items-center justify-between cursor-pointer py-1 px-1.5 rounded-lg hover:bg-background transition-colors group"
                      >
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                              isChecked
                                ? 'bg-emerald-700 border-emerald-700'
                                : 'border-border group-hover:border-emerald-400 bg-background'
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                          </div>
                          <span
                            className={`text-sm ${
                              isChecked
                                ? 'font-medium text-text-primary'
                                : 'text-text-secondary group-hover:text-text-primary'
                            }`}
                          >
                            {brand}
                          </span>
                        </div>
                        <span className="text-[11px] text-text-secondary">{count}</span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-text-secondary">Brands appear as products are tracked.</p>
              )}
            </div>

            {/* Store Filter */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-text-primary text-sm">Available Stores</h3>
              </div>
              <div className="space-y-2">
                {availableStores.map((store) => {
                  const isChecked = selectedStores.includes(store);
                  return (
                    <label
                      key={store}
                      onClick={() => handleStoreToggle(store)}
                      className="flex items-center gap-2.5 cursor-pointer py-1 px-1.5 rounded-lg hover:bg-background transition-colors group"
                    >
                      <div
                        className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                          isChecked
                            ? 'bg-emerald-700 border-emerald-700'
                            : 'border-border group-hover:border-emerald-400 bg-background'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                      </div>
                      <span
                        className={`text-sm ${
                          isChecked
                            ? 'font-medium text-text-primary'
                            : 'text-text-secondary group-hover:text-text-primary'
                        }`}
                      >
                        {store}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>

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
                Showing {totalItems === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1} -{' '}
                {Math.min(currentPage * ITEMS_PER_PAGE, totalItems)} of {totalItems} items
                {currentCategoryObj && ` in ${currentCategoryObj.name}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => triggerDiscover()}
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
                    setCurrentPage(1);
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
          {isLoading || isDiscovering ? (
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
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 mb-8">
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} isWishlisted={wishlistIds.has(p.id)} />
                ))}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-border pt-6 mt-6">
                  <button
                    disabled={currentPage === 1}
                    onClick={() => {
                      setCurrentPage((p) => Math.max(1, p - 1));
                      window.scrollTo({ top: 120, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-surface border border-border rounded-xl text-sm font-medium text-text-primary hover:border-emerald-300 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Previous</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                      if (
                        page === 1 ||
                        page === totalPages ||
                        (page >= currentPage - 1 && page <= currentPage + 1)
                      ) {
                        return (
                          <button
                            key={page}
                            onClick={() => {
                              setCurrentPage(page);
                              window.scrollTo({ top: 120, behavior: 'smooth' });
                            }}
                            className={`w-10 h-10 rounded-xl text-sm font-semibold transition-all ${
                              currentPage === page
                                ? 'bg-emerald-700 text-white shadow-sm'
                                : 'bg-surface border border-border text-text-secondary hover:text-text-primary hover:border-emerald-300'
                            }`}
                          >
                            {page}
                          </button>
                        );
                      }
                      if (page === currentPage - 2 || page === currentPage + 2) {
                        return (
                          <span key={page} className="px-1 text-text-secondary">
                            ...
                          </span>
                        );
                      }
                      return null;
                    })}
                  </div>

                  <button
                    disabled={currentPage === totalPages}
                    onClick={() => {
                      setCurrentPage((p) => Math.min(totalPages, p + 1));
                      window.scrollTo({ top: 120, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-surface border border-border rounded-xl text-sm font-medium text-text-primary hover:border-emerald-300 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="bg-surface border border-border rounded-2xl p-12 text-center flex flex-col items-center">
              <SlidersHorizontal className="w-12 h-12 text-text-secondary/40 mb-4" />
              <h3 className="text-lg font-bold text-text-primary mb-2">
                No tracked products found here yet
              </h3>
              <p className="text-sm text-text-secondary max-w-md mb-6">
                {hasActiveFilters
                  ? 'Try clearing your active filters, or paste any direct product URL above to track it.'
                  : 'Paste any Amazon, Flipkart, Croma, or Reliance Digital product URL above to track live prices, or search live stores below.'}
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
                  onClick={() => triggerDiscover()}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-700 text-white font-semibold rounded-xl text-sm hover:bg-emerald-800 transition-all shadow-sm cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Search Live Stores</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
