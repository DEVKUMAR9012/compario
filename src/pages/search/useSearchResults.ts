import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQueryClient, useQuery, useMutation } from '@tanstack/react-query';
import { useFeedHistory } from '../../lib/productFeed';
import { useAuth } from '../../contexts/AuthContext';
import { useState, useRef, useEffect, useMemo } from 'react';
import { type LiveSearchResult } from '../../types/trackedProduct';
import {
  fetchProductStats,
  fetchWishlist,
  fetchProducts,
  extractApiError,
  discoverLiveProducts,
  fetchLiveSearch,
  liveSearchKey,
  trackFromSearch,
} from '../../lib/api';
import { CATEGORY_LIVE_QUERIES, ITEMS_PER_PAGE } from './searchConfig';
import { filterAndPaginateProducts, getCatalogStats } from '../../lib/catalogUtils';
import { ELECTRONICS_CATEGORY, CATEGORIES, ELECTRONICS_CATEGORIES, ELECTRONICS_CATEGORY_IDS } from '../../data/categories';

export function useSearchResults() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, loading: restoring } = useAuth();

  const queryParam = searchParams.get('q') || '';
  const categoryParam = searchParams.get('category') || 'all';

  const { mutate: recordTopic } = useFeedHistory();
  const recorded = useRef({ query: '', category: 'all' });
  useEffect(() => {
    if (restoring) return;
    const query = queryParam.trim();
    if (categoryParam !== 'all' && recorded.current.category !== categoryParam) {
      recordTopic({ type: 'category', topic: categoryParam });
    }
    if (query && recorded.current.query !== query) recordTopic(query);
    recorded.current = { query, category: categoryParam };
  }, [restoring, queryParam, categoryParam, recordTopic]);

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
    queryKey: ['wishlist', user?.id],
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
    staleTime: 20_000,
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

  const { mutate: triggerDiscover, isPending: isDiscovering } = discoverMutation;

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
    queryKey: liveSearchKey(effectiveLiveQuery, categoryParam),
    queryFn: () =>
      fetchLiveSearch(effectiveLiveQuery, categoryParam !== 'all' ? categoryParam : undefined),
    enabled: Boolean(effectiveLiveQuery),
    staleTime: 10 * 60 * 1000,
    retry: false,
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

  return {
    queryParam, categoryParam, liveTrackError, trackingLiveId, discoverNotices,
    selectedBrands, minPrice, setMinPrice, maxPrice, setMaxPrice, selectedStores,
    hasPriceDropOnly, setHasPriceDropOnly, sortBy, setSortBy, setVisibleCount,
    discoverPage, livePage, categoryScrollerRef, loadMoreSentinelRef,
    canScrollCategoriesLeft, canScrollCategoriesRight, wishlistIds, isLoading,
    loadMoreLivePageMutation, triggerDiscover, isDiscovering, hasActiveFilters,
    trimmedQuery, effectiveLiveQuery, liveSearchData, isLiveLoading, isLiveFetching,
    isLiveError, liveError, refetchLiveSearch, liveTrackMutation, filteredLiveResults,
    products, totalItems, hasMoreLocal, catalogStats, availableBrands, availableStores,
    handleBrandToggle, handleStoreToggle, handleCategorySelect, clearAllFilters,
    currentCategoryObj, categoryCounts, electronicsCount, isElectronicsScope,
    scrollCategories,
  };
}
