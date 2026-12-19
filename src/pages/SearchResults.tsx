import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SlidersHorizontal,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  ExternalLink,
  Star,
  GitCompareArrows,
} from 'lucide-react';
import LogoBadge from '../components/LogoBadge';
import ProductCard from '../components/ProductCard';
import ProductImage from '../components/ProductImage';
import { getStoreLogo } from '../lib/logos';
import {
  CATEGORIES,
  ELECTRONICS_CATEGORIES,
  ELECTRONICS_CATEGORY,
  ELECTRONICS_CATEGORY_IDS,
  MOBILITY_CATEGORIES,
  OTHER_CATEGORIES,
} from '../data/categories';
import { useAuth } from '../contexts/AuthContext';
import {
  filterAndPaginateProducts,
  getCatalogStats,
} from '../lib/catalogUtils';
import {
  discoverLiveProducts,
  extractApiError,
  fetchLiveSearch,
  fetchProducts,
  fetchProductStats,
  fetchWishlist,
  trackFromSearch,
  trackProductUrl,
} from '../lib/api';
import type { LiveSearchResult } from '../types/trackedProduct';

const CATEGORY_LIVE_QUERIES: Record<string, string> = {
  electronics: 'iPhone 15 Samsung Galaxy MacBook Sony headphones LG Smart TV',
  smartphones: 'iPhone 15 Samsung Galaxy S24 OnePlus 5G',
  laptops: 'MacBook Air HP Pavilion ASUS Vivobook laptop',
  fashion: 'Nike Adidas Puma sneakers running shoes Levi jeans',
  'home-kitchen': 'Philips air fryer LG washing machine Dyson vacuum Prestige induction',
  beauty: 'Minimalist niacinamide sunscreen Philips trimmer Dyson Airwrap perfume',
  sports: 'Yonex badminton racket dumbbells Decathlon cycle Optimum Nutrition whey',
  books: 'Atomic Habits Psychology of Money Indian Polity bestseller books',
  grocery: 'Nescafe coffee almonds Tata Tea peanut butter',
  'cars-vehicles': 'Maruti Swift Hyundai Creta Tata Punch Nexon car price India',
  'bikes-scooters': 'Royal Enfield Hunter 350 Yamaha R15 Honda Activa price India',
  'musical-instruments': 'Yamaha Casio acoustic electric guitar digital piano India',
  headphones: 'Sony Bose JBL wireless headphones',
  smartwatches: 'Apple Watch Samsung Galaxy Watch smartwatch',
  monitors: 'LG Dell BenQ 27 inch monitor',
  gaming: 'PlayStation 5 Nintendo Switch gaming',
  cameras: 'Sony Canon Fujifilm mirrorless camera',
  accessories: 'Anker power bank Samsung T7 SSD fast charger',
  tablets: 'Apple iPad Air Samsung Galaxy Tab Xiaomi Pad Kindle India',
  'smart-tvs': 'Sony Bravia LG OLED Samsung 4K Smart TV India',
  'speakers-audio': 'JBL Bose Marshall Bluetooth speaker soundbar India',
  appliances: 'LG Split AC Samsung refrigerator IFB washing machine Dyson purifier',
  'pc-components': 'AMD Ryzen Intel Core RTX GPU motherboard NVMe SSD',
  'networking-printers': 'TP-Link WiFi 6 router Epson EcoTank HP LaserJet printer',
};

const ITEMS_PER_PAGE = 20;
export default function SearchResults() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const queryParam = searchParams.get('q') || '';
  const categoryParam = searchParams.get('category') || 'all';
  const trackUrlParam = searchParams.get('trackUrl') || '';

  const [liveTrackError, setLiveTrackError] = useState('');
  const [trackingLiveId, setTrackingLiveId] = useState<string | null>(null);
  const [discoverNotices, setDiscoverNotices] = useState<string[]>([]);

  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [selectedStores, setSelectedStores] = useState<string[]>([]);
  const [hasPriceDropOnly, setHasPriceDropOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'relevance' | 'price-asc' | 'price-desc' | 'drop-desc' | 'popular'>(
    'relevance'
  );
  const [visibleCount, setVisibleCount] = useState(16);
  const [discoverPage, setDiscoverPage] = useState(1);
  const [autoForceLoadsUsed, setAutoForceLoadsUsed] = useState(0);
  const [hasMoreRemoteSimilar, setHasMoreRemoteSimilar] = useState(true);
  const [livePage, setLivePage] = useState(1);
  const [extraLiveResults, setExtraLiveResults] = useState<LiveSearchResult[]>([]);

  const autoDiscoveredKeysRef = useRef<Set<string>>(new Set());
  const trackedParamRef = useRef<string>('');
  const categoryScrollerRef = useRef<HTMLDivElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const forceCooldownRef = useRef<number>(0);
  const [canScrollCategoriesLeft, setCanScrollCategoriesLeft] = useState(false);
  const [canScrollCategoriesRight, setCanScrollCategoriesRight] = useState(false);

  const { data: stats } = useQuery({
    queryKey: ['product-stats'],
    queryFn: fetchProductStats,
    staleTime: 30_000,
  });

  // Reset filters when query/category changes
  useEffect(() => {
    setVisibleCount(16);
    setDiscoverPage(1);
    setAutoForceLoadsUsed(0);
    setHasMoreRemoteSimilar(true);
    setLivePage(1);
    setExtraLiveResults([]);
    setSelectedBrands([]);
    setMinPrice('');
    setMaxPrice('');
    setSelectedStores([]);
    setHasPriceDropOnly(false);
    setDiscoverNotices([]);
    setLiveTrackError('');
  }, [queryParam, categoryParam]);

  useEffect(() => {
    const scroller = categoryScrollerRef.current;
    if (!scroller) return;

    const updateScrollButtons = () => {
      setCanScrollCategoriesLeft(scroller.scrollLeft > 2);
      setCanScrollCategoriesRight(scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 2);
    };

    updateScrollButtons();
    scroller.addEventListener('scroll', updateScrollButtons, { passive: true });
    const observer = new ResizeObserver(updateScrollButtons);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener('scroll', updateScrollButtons);
      observer.disconnect();
    };
  }, [categoryParam, stats]);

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
        page: 1,
        limit: 250,
      }),
  });

  const trackMutation = useMutation({
    mutationFn: (url: string) => trackProductUrl(url, { autoCompare: false }),
    onSuccess: (res) => {
      setLiveTrackError('');
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['products-recent-home'] });
      queryClient.invalidateQueries({ queryKey: ['product-stats'] });
      navigate(`/product/${res.product.slug || res.product.id}?autoCompare=1`);
    },
    onError: (err) => {
      setLiveTrackError(
        extractApiError(err, 'Could not extract product details from that URL.').message
      );
    },
  });

  const discoverMutation = useMutation({
    mutationFn: (pageToLoad?: number) =>
      discoverLiveProducts({
        query: queryParam || undefined,
        category: categoryParam !== 'all' ? categoryParam : undefined,
        limit: 16,
        page: pageToLoad ?? discoverPage,
      }),
    onSuccess: (res, pageToLoad) => {
      const usedPage = pageToLoad ?? discoverPage;
      setDiscoverPage(usedPage + 1);
      if (res.products.length === 0) {
        setHasMoreRemoteSimilar(false);
      } else {
        setVisibleCount((prev) => prev + res.products.length);
      }
      if (res.warnings?.length > 0) {
        const failedStores = res.warnings.map((w) => w.store).join(', ');
        setDiscoverNotices([
          `Live store search warnings (${failedStores}). You can paste a direct product URL into the search bar above for instant tracking.`,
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

  const loadMoreLivePageMutation = useMutation({
    mutationFn: (nextPage: number) =>
      fetchLiveSearch(
        effectiveLiveQuery,
        categoryParam !== 'all' ? categoryParam : undefined,
        nextPage
      ),
    onSuccess: (res, nextPage) => {
      setLivePage(nextPage);
      if (res.results?.length) {
        setExtraLiveResults((prev) => {
          const existingIds = new Set(prev.map((i) => i.id));
          return [...prev, ...res.results.filter((i) => !existingIds.has(i.id))];
        });
      }
    },
  });

  const { mutate: triggerTrackUrl } = trackMutation;
  const { mutate: triggerDiscover, isPending: isDiscovering } = discoverMutation;

  // Auto-track ?trackUrl=... coming from Navbar search
  useEffect(() => {
    if (trackUrlParam && trackedParamRef.current !== trackUrlParam) {
      trackedParamRef.current = trackUrlParam;
      triggerTrackUrl(trackUrlParam);
    }
  }, [trackUrlParam, triggerTrackUrl]);

  const hasActiveFilters =
    selectedBrands.length > 0 ||
    selectedStores.length > 0 ||
    Boolean(minPrice) ||
    Boolean(maxPrice) ||
    hasPriceDropOnly;

  const trimmedQuery = queryParam.trim();
  const shouldAutoSearchCategory =
    !trimmedQuery &&
    categoryParam !== 'all' &&
    Boolean(searchData) &&
    (searchData?.total || 0) === 0;
  const effectiveLiveQuery =
    trimmedQuery ||
    (shouldAutoSearchCategory ? CATEGORY_LIVE_QUERIES[categoryParam.toLowerCase()] || categoryParam : '');

  const {
    data: liveSearchData,
    isLoading: isLiveLoading,
    isFetching: isLiveFetching,
    isError: isLiveError,
    error: liveError,
    refetch: refetchLiveSearch,
  } = useQuery({
    queryKey: ['live-search', effectiveLiveQuery, categoryParam],
    queryFn: () =>
      fetchLiveSearch(effectiveLiveQuery, categoryParam !== 'all' ? categoryParam : undefined),
    enabled: Boolean(effectiveLiveQuery),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const liveTrackMutation = useMutation({
    mutationFn: (item: LiveSearchResult) =>
      trackFromSearch({
        url: item.url,
        fallbackProduct: {
          title: item.title,
          price: item.price,
          store: item.store,
          image: item.image,
          brand: item.brand,
          shipping: item.shipping,
          seller: item.seller,
          offers: item.offers,
        },
        autoCompare: true,
      }),
    onMutate: (item) => {
      setTrackingLiveId(item.id);
      setLiveTrackError('');
    },
    onSuccess: (res) => {
      setTrackingLiveId(null);
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['products-recent-home'] });
      queryClient.invalidateQueries({ queryKey: ['product-stats'] });
      const needsMoreStores = (res.product.listings?.length || 0) <= 1;
      navigate(
        `/product/${res.product.slug || res.product.id}${needsMoreStores ? '?autoCompare=1' : ''}`
      );
    },
    onError: (err) => {
      setTrackingLiveId(null);
      setLiveTrackError(
        extractApiError(err, 'Could not track this live listing. Please try another deal.').message
      );
    },
  });

  const filteredLiveResults = useMemo(() => {
    const mergedLive = [...(liveSearchData?.results || []), ...extraLiveResults];
    const seenLive = new Set<string>();
    const raw = mergedLive.filter((item) => {
      if (seenLive.has(item.id)) return false;
      seenLive.add(item.id);
      return true;
    });
    const minNum = minPrice ? Number(minPrice) : null;
    const maxNum = maxPrice ? Number(maxPrice) : null;

    const filtered = raw.filter((item) => {
      if (selectedBrands.length > 0) {
        const brandLower = item.brand.toLowerCase();
        const titleLower = item.title.toLowerCase();
        if (
          !selectedBrands.some(
            (b) => brandLower === b.toLowerCase() || titleLower.includes(b.toLowerCase())
          )
        ) {
          return false;
        }
      }
      if (selectedStores.length > 0) {
        const offerStores = new Set(
          [item.store, ...item.offers.map((o) => o.store)].map((s) => s.toLowerCase())
        );
        if (!selectedStores.some((s) => offerStores.has(s.toLowerCase()))) {
          return false;
        }
      }
      if (minNum !== null && Number.isFinite(minNum) && item.price < minNum) {
        return false;
      }
      if (maxNum !== null && Number.isFinite(maxNum) && item.price > maxNum) {
        return false;
      }
      return true;
    });

    if (sortBy === 'price-asc') {
      return [...filtered].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return [...filtered].sort((a, b) => b.price - a.price);
    }
    return filtered;
  }, [
    liveSearchData?.results,
    extraLiveResults,
    selectedBrands,
    selectedStores,
    minPrice,
    maxPrice,
    sortBy,
  ]);

  // Auto-discover once only when browsing a category pill without a keyword search
  useEffect(() => {
    if (trimmedQuery) return;
    if (isLoading || isFetching || hasActiveFilters || isDiscovering) return;
    if (!searchData || searchData.total > 0) return;

    const key = `${categoryParam}::browse`;
    if (categoryParam === 'all') return;
    if (autoDiscoveredKeysRef.current.has(key)) return;

    autoDiscoveredKeysRef.current.add(key);
    triggerDiscover(1);
  }, [
    trimmedQuery,
    isLoading,
    isFetching,
    searchData,
    hasActiveFilters,
    categoryParam,
    isDiscovering,
    triggerDiscover,
  ]);

  const mergedResult = useMemo(
    () =>
      filterAndPaginateProducts({
        liveProducts: searchData?.products || [],
        q: queryParam,
        category: categoryParam,
        brands: selectedBrands,
        stores: selectedStores,
        minPrice,
        maxPrice,
        onlyDrops: hasPriceDropOnly,
        sort: sortBy,
        page: 1,
        limit: Math.max(ITEMS_PER_PAGE, visibleCount),
      }),
    [
      searchData?.products,
      queryParam,
      categoryParam,
      selectedBrands,
      selectedStores,
      minPrice,
      maxPrice,
      hasPriceDropOnly,
      sortBy,
      visibleCount,
    ]
  );

  const products = mergedResult.products;
  const totalItems = mergedResult.total;
  const hasMoreLocal = products.length < totalItems;

  // Infinite scroll & force-load-more similar products when reaching bottom sentinel
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting) return;
        if (isLoading || isDiscovering || hasActiveFilters) return;

        if (hasMoreLocal) {
          setVisibleCount((prev) => prev + ITEMS_PER_PAGE);
          return;
        }

        const now = Date.now();
        if (
          hasMoreRemoteSimilar &&
          autoForceLoadsUsed < 3 &&
          now - forceCooldownRef.current > 2500
        ) {
          forceCooldownRef.current = now;
          setAutoForceLoadsUsed((prev) => prev + 1);
          triggerDiscover(discoverPage);
        }
      },
      { rootMargin: '220px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    hasMoreLocal,
    hasMoreRemoteSimilar,
    autoForceLoadsUsed,
    discoverPage,
    isLoading,
    isDiscovering,
    hasActiveFilters,
    triggerDiscover,
  ]);

  const catalogStats = useMemo(() => getCatalogStats(stats), [stats]);
  const availableBrands = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { brand, count } of searchData?.filterOptions?.brands || []) {
      counts.set(brand, count);
    }
    const liveCounts = new Map<string, number>();
    for (const result of liveSearchData?.results || []) {
      const brand = result.brand?.trim();
      if (brand) liveCounts.set(brand, (liveCounts.get(brand) || 0) + 1);
    }
    for (const [brand, count] of liveCounts) counts.set(brand, Math.max(counts.get(brand) || 0, count));
    return Array.from(counts.entries())
      .map(([brand, count]) => ({ brand, count }))
      .sort((a, b) => b.count - a.count || a.brand.localeCompare(b.brand));
  }, [searchData?.filterOptions?.brands, liveSearchData?.results]);
  const availableStores = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { store, count } of searchData?.filterOptions?.stores || []) {
      counts.set(store, count);
    }
    const liveCounts = new Map<string, number>();
    for (const result of liveSearchData?.results || []) {
      const resultStores = new Set<string>();
      if (result.store) resultStores.add(result.store);
      for (const offer of result.offers || []) {
        if (offer.store) resultStores.add(offer.store);
      }
      for (const store of resultStores) liveCounts.set(store, (liveCounts.get(store) || 0) + 1);
    }
    for (const [store, count] of liveCounts) counts.set(store, Math.max(counts.get(store) || 0, count));
    return Array.from(counts, ([store, count]) => ({ store, count })).sort((a, b) =>
      a.store.localeCompare(b.store)
    );
  }, [searchData?.filterOptions?.stores, liveSearchData?.results]);

  const handleBrandToggle = (brand: string) => {
    setVisibleCount(ITEMS_PER_PAGE);
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  const handleStoreToggle = (store: string) => {
    setVisibleCount(ITEMS_PER_PAGE);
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
    setVisibleCount(ITEMS_PER_PAGE);
  };

  const currentCategoryObj =
    categoryParam === 'electronics'
      ? ELECTRONICS_CATEGORY
      : CATEGORIES.find((c) => c.id === categoryParam);
  const categoryCounts = catalogStats.categoryCounts;
  const electronicsCount = ELECTRONICS_CATEGORIES.reduce(
    (sum, cat) => sum + (categoryCounts[cat.id] || 0),
    0
  );
  const isElectronicsScope =
    categoryParam === 'electronics' || ELECTRONICS_CATEGORY_IDS.has(categoryParam);
  const scrollCategories = (direction: -1 | 1) => {
    categoryScrollerRef.current?.scrollBy({ left: direction * 240, behavior: 'smooth' });
  };

  return (
    <div className="flex flex-col pb-20">
      {/* Category Navigation Pills */}
      <div className="relative mb-6 space-y-2.5">
        <div className="relative">
          <div ref={categoryScrollerRef} className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            <button
              onClick={() => handleCategorySelect('all')}
              className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${categoryParam === 'all'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'bg-surface border border-border text-text-secondary hover:text-text-primary hover:border-emerald-300'
                }`}
            >
              All Categories ({catalogStats.total})
            </button>
            <button
              onClick={() => handleCategorySelect('electronics')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${isElectronicsScope
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'bg-surface border border-border text-text-secondary hover:text-text-primary hover:border-emerald-300'
                }`}
            >
              <ELECTRONICS_CATEGORY.icon className="w-4 h-4" />
              <span>
                Electronics ({electronicsCount})
              </span>
            </button>
            {[...OTHER_CATEGORIES, ...MOBILITY_CATEGORIES].map((cat) => (
              <button
                key={cat.id}
                onClick={() => handleCategorySelect(cat.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all cursor-pointer ${categoryParam === cat.id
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
          {canScrollCategoriesLeft && (
            <button
              type="button"
              aria-label="Scroll categories left"
              onClick={() => scrollCategories(-1)}
              className="absolute left-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-white/95 text-slate-700 shadow-sm transition-colors hover:text-emerald-700"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
          {canScrollCategoriesRight && (
            <button
              type="button"
              aria-label="Scroll categories right"
              onClick={() => scrollCategories(1)}
              className="absolute right-0 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-white/95 text-slate-700 shadow-sm transition-colors hover:text-emerald-700"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>

        {isElectronicsScope && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-2.5">
            <button
              type="button"
              onClick={() => handleCategorySelect('electronics')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                categoryParam === 'electronics'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'bg-white border border-emerald-200 text-emerald-900 hover:bg-emerald-100'
              }`}
            >
              All Electronics ({electronicsCount})
            </button>
            {ELECTRONICS_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategorySelect(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  categoryParam === cat.id
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-700 hover:border-emerald-300 hover:text-emerald-800'
                }`}
              >
                <cat.icon className="h-3.5 w-3.5" />
                <span>
                  {cat.name} ({categoryCounts[cat.id] || 0})
                </span>
              </button>
            ))}
          </div>
        )}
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
                    setVisibleCount(ITEMS_PER_PAGE);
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
                    setVisibleCount(ITEMS_PER_PAGE);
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
                    setVisibleCount(ITEMS_PER_PAGE);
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
                            className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isChecked
                              ? 'bg-emerald-700 border-emerald-700'
                              : 'border-border group-hover:border-emerald-400 bg-background'
                              }`}
                          >
                            {isChecked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                          </div>
                          <span
                            className={`text-sm ${isChecked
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
                {availableStores.map(({ store, count }) => {
                  const isChecked = selectedStores.includes(store);
                  return (
                    <label
                      key={store}
                      onClick={() => handleStoreToggle(store)}
                      className="flex items-center gap-2.5 cursor-pointer py-1 px-1.5 rounded-lg hover:bg-background transition-colors group"
                    >
                      <div
                        className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${isChecked
                          ? 'bg-emerald-700 border-emerald-700'
                          : 'border-border group-hover:border-emerald-400 bg-background'
                          }`}
                      >
                        {isChecked && <Check className="w-3 h-3 text-white stroke-[3]" />}
                      </div>
                      <span
                        className={`text-sm ${isChecked
                          ? 'font-medium text-text-primary'
                          : 'text-text-secondary group-hover:text-text-primary'
                          }`}
                      >
                        {store}
                      </span>
                      <span className="ml-auto text-[11px] text-text-secondary">{count}</span>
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
          )}
        </div>
      </div>
    </div>
  );
}
