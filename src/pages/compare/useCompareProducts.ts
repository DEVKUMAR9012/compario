import { useSearchParams } from 'react-router-dom';
import { useQueryClient, useQuery, useQueries, useMutation } from '@tanstack/react-query';
import { useState, useRef, useEffect, useMemo } from 'react';
import {
  fetchProducts,
  fetchProductByIdOrSlug,
  enrichProductSpecs,
  compareProductAcrossStores,
  extractApiError,
  refreshProductPrices,
  fetchLiveSearch,
  liveSearchKey,
  looksLikeShoppingUrl,
  trackProductUrl,
  trackFromSearch,
} from '../../lib/api';
import { type TrackedProduct, type LiveSearchResult } from '../../types/trackedProduct';
import { getVerifiedListings } from '../../lib/listingFilter';
import { PRIORITY_SPEC_ORDER } from './comparisonMetrics';

export function useCompareProducts() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [highlightDiffs, setHighlightDiffs] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [debouncedPickerQuery, setDebouncedPickerQuery] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [pickerError, setPickerError] = useState('');
  const [selectedStoreProductId, setSelectedStoreProductId] = useState<string>('');
  const [storeScanBanner, setStoreScanBanner] = useState<{
    type: 'success' | 'warning';
    text: string;
  } | null>(null);
  const autoScannedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedPickerQuery(pickerQuery.trim()), 300);
    return () => clearTimeout(timer);
  }, [pickerQuery]);

  const rawIdsParam = searchParams.get('ids') || '';
  const urlIds = useMemo(
    () =>
      rawIdsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4),
    [rawIdsParam]
  );

  // If no IDs supplied yet, pick up to 3 comparable real products from catalog
  const { data: catalogSeedData, isLoading: seedLoading } = useQuery({
    queryKey: ['compare-seed-catalog'],
    queryFn: () => fetchProducts({ limit: 24, sort: 'popular' }),
    enabled: urlIds.length === 0,
    staleTime: 60_000,
  });

  const activeIds = useMemo(() => {
    if (urlIds.length > 0) return urlIds;
    const pool = catalogSeedData?.products || [];
    if (pool.length === 0) return [];

    // Group by dominant category so default comparison matches like-for-like products
    const byCategory = new Map<string, TrackedProduct[]>();
    for (const p of pool) {
      const cat = p.category || 'General';
      if (!byCategory.has(cat)) byCategory.set(cat, []);
      byCategory.get(cat)!.push(p);
    }
    const bestGroup = Array.from(byCategory.values()).sort((a, b) => b.length - a.length)[0] || pool;
    return bestGroup.slice(0, 3).map((p) => p.slug || p.id);
  }, [urlIds, catalogSeedData]);

  const productQueries = useQueries({
    queries: activeIds.map((idOrSlug) => ({
      queryKey: ['product', idOrSlug],
      queryFn: () => fetchProductByIdOrSlug(idOrSlug),
      initialData: () => catalogSeedData?.products.find(p => (p.slug || p.id) === idOrSlug),
      staleTime: 30_000,
    })),
  });

  const baseProducts = useMemo(
    () =>
      productQueries
        .map((q) => q.data)
        .filter((p): p is TrackedProduct => Boolean(p)),
    [productQueries]
  );

  // Trigger one-time cached spec/MRP enrichment via React Query when comparing products with sparse specs
  const enrichQueries = useQueries({
    queries: baseProducts.map((p) => ({
      queryKey: ['product-enrich', p.id],
      queryFn: () => enrichProductSpecs(p.id),
      enabled: Boolean(
        p?.id && !p.specsUpdatedAt && Object.keys(p.specs || {}).length < 3
      ),
      staleTime: Infinity,
      retry: false,
    })),
  });

  const products = useMemo(
    () => baseProducts.map((base, idx) => {
      // Keep refreshed prices when an earlier specs request finishes later.
      const enriched = enrichQueries[idx]?.data;
      const product = enriched ? { ...base, specs: enriched.specs, mrp: enriched.mrp, bankOffers: enriched.bankOffers } : base;
      const listings = getVerifiedListings(product.listings, product.currentBestPrice)
        .sort((a, b) => Number(a.inStock === false) - Number(b.inStock === false) || a.price - b.price);
      const best = listings.find(l => l.inStock !== false);
      return { ...product, listings, currentBestPrice: best?.price ?? 0, currentBestStore: best?.store ?? '' };
    }),
    [baseProducts, enrichQueries]
  );
  const isEnrichingSpecs = enrichQueries.some((q) => q.isFetching);

  const focusedStoreProduct = useMemo(() => {
    if (selectedStoreProductId) {
      const found = products.find(
        (p) => p.id === selectedStoreProductId || p.slug === selectedStoreProductId
      );
      if (found) return found;
    }
    return products[0] || null;
  }, [products, selectedStoreProductId]);

  const focusedVerifiedListings = useMemo(() => {
    return focusedStoreProduct?.listings ?? [];
  }, [focusedStoreProduct]);

  const focusedInStockOffers = useMemo(
    () => focusedVerifiedListings.filter((l) => l.inStock !== false && l.price > 0),
    [focusedVerifiedListings]
  );
  const focusedCheapestOffer = focusedInStockOffers[0] || null;
  const focusedHighestOffer =
    focusedInStockOffers.length >= 2
      ? focusedInStockOffers[focusedInStockOffers.length - 1]
      : null;
  const focusedStoreSavings =
    focusedCheapestOffer && focusedHighestOffer
      ? Math.max(0, Math.round(focusedHighestOffer.price - focusedCheapestOffer.price))
      : 0;

  const updateProductInCache = (updated: TrackedProduct) => {
    if (!updated?.id) return;
    if (updated.slug) queryClient.setQueryData(['product', updated.slug], updated);
    queryClient.setQueryData(['product', updated.id], updated);
    for (const idOrSlug of activeIds) {
      if (idOrSlug === updated.id || idOrSlug === updated.slug) {
        queryClient.setQueryData(['product', idOrSlug], updated);
      }
    }
    queryClient.invalidateQueries({ queryKey: ['product'] });
  };

  const scanStoresMutation = useMutation({
    mutationFn: (idOrSlug: string) => compareProductAcrossStores(idOrSlug),
    onSuccess: (res) => {
      updateProductInCache(res.product);
      const count = getVerifiedListings(
        res.product.listings || [],
        res.product.currentBestPrice
      ).length;
      if (res.addedListings.length > 0) {
        setStoreScanBanner({
          type: 'success',
          text: `Found ${res.addedListings.length} additional store offer${res.addedListings.length === 1 ? '' : 's'} — ${count} verified stores listed now.`,
        });
      } else if (res.warnings?.length) {
        setStoreScanBanner({
          type: 'warning',
          text: res.warnings.map((w) => `${w.store}: ${w.reason}`).join(' • '),
        });
      } else {
        setStoreScanBanner({
          type: 'success',
          text: `Checked Indian retailers — ${count} verified store offer${count === 1 ? '' : 's'} available.`,
        });
      }
    },
    onError: (err) => {
      setStoreScanBanner({
        type: 'warning',
        text: extractApiError(err, 'Could not scan additional stores right now.').message,
      });
    },
  });

  const refreshStoresMutation = useMutation({
    mutationFn: (idOrSlug: string) => refreshProductPrices(idOrSlug),
    onSuccess: (res) => {
      updateProductInCache(res.product);
      setStoreScanBanner({
        type: res.failedCount > 0 && res.refreshedCount === 0 ? 'warning' : 'success',
        text: `Refreshed ${res.refreshedCount} live store listing${res.refreshedCount === 1 ? '' : 's'}${res.failedCount > 0 ? ` (${res.failedCount} could not refresh)` : ''}.`,
      });
    },
    onError: (err) => {
      setStoreScanBanner({
        type: 'warning',
        text: extractApiError(err, 'Could not refresh live store prices.').message,
      });
    },
  });

  const { mutate: triggerScanStores } = scanStoresMutation;

  // When arriving from "Compare VS" on a single product with <= 1 store listing, scan Indian stores automatically once
  useEffect(() => {
    if (
      urlIds.length === 1 &&
      focusedStoreProduct?.id &&
      focusedVerifiedListings.length <= 1 &&
      !autoScannedIdsRef.current.has(focusedStoreProduct.id)
    ) {
      autoScannedIdsRef.current.add(focusedStoreProduct.id);
      triggerScanStores(focusedStoreProduct.slug || focusedStoreProduct.id);
    }
  }, [
    urlIds.length,
    focusedStoreProduct?.id,
    focusedStoreProduct?.slug,
    focusedVerifiedListings.length,
    triggerScanStores,
  ]);

  // Suggest competing products in the same category when comparing a single product
  const { data: similarPeersData } = useQuery({
    queryKey: ['compare-peers', focusedStoreProduct?.category || '', focusedStoreProduct?.id || ''],
    queryFn: () =>
      fetchProducts({
        category: focusedStoreProduct!.category || undefined,
        limit: 24,
        sort: 'popular',
      }),
    enabled: Boolean(products.length === 1 && focusedStoreProduct?.category),
    staleTime: 60_000,
  });

  const similarPeers = useMemo(
    () =>
      (similarPeersData?.products || [])
        .filter(p => p.id !== focusedStoreProduct?.id && p.currentBestPrice > 0)
        .sort((a, b) => {
          const price = focusedStoreProduct?.currentBestPrice || 0;
          return Math.abs(a.currentBestPrice - price) - Math.abs(b.currentBestPrice - price);
        })
        .slice(0, 4),
    [similarPeersData, focusedStoreProduct?.id, focusedStoreProduct?.currentBestPrice]
  );

  const pickerIsLink = looksLikeShoppingUrl(pickerQuery);
  const searchEnabled = pickerOpen && !pickerIsLink && !looksLikeShoppingUrl(debouncedPickerQuery);

  // Picker search (tracked + live Serper)
  const { data: pickerTracked, isFetching: pickerTrackedLoading } = useQuery({
    queryKey: ['compare-picker-tracked', debouncedPickerQuery],
    queryFn: () =>
      fetchProducts({
        q: debouncedPickerQuery || undefined,
        limit: 8,
        sort: debouncedPickerQuery ? 'relevance' : 'popular',
      }),
    enabled: searchEnabled,
    staleTime: 30_000,
  });

  const { data: pickerLive, isFetching: pickerLiveLoading } = useQuery({
    queryKey: liveSearchKey(debouncedPickerQuery),
    queryFn: () => fetchLiveSearch(debouncedPickerQuery),
    enabled: searchEnabled && debouncedPickerQuery.length >= 2,
    retry: false,
    staleTime: 120_000,
  });

  const setIdsInUrl = (nextIds: string[]) => {
    const next = new URLSearchParams(searchParams);
    if (nextIds.length > 0) {
      next.set('ids', Array.from(new Set(nextIds)).slice(0, 4).join(','));
    } else {
      next.delete('ids');
    }
    setSearchParams(next, { replace: true });
  };

  const handleRemoveProduct = (product: TrackedProduct) => {
    const remaining = activeIds.filter(
      (id) => id !== product.id && id !== product.slug
    );
    setIdsInUrl(remaining);
  };

  const handleAddTracked = (product: TrackedProduct) => {
    const nextKey = product.slug || product.id;
    const current = products.map((p) => p.slug || p.id);
    if (!current.includes(nextKey) && !current.includes(product.id)) {
      setIdsInUrl([...current, nextKey].slice(0, 4));
    }
    setPickerOpen(false);
    setPickerQuery('');
  };

  const handleAddLink = async () => {
    if (addingId || !pickerIsLink) return;
    setPickerError('');
    setAddingId('link');
    try {
      const { product } = await trackProductUrl(pickerQuery, { autoCompare: true });
      queryClient.setQueryData(['product', product.slug || product.id], product);
      handleAddTracked(product);
    } catch (error) {
      setPickerError(extractApiError(error, 'Could not read this product link.').message);
    } finally {
      setAddingId(null);
    }
  };

  const handleAddLive = async (item: LiveSearchResult) => {
    if (addingId) return;
    setPickerError('');
    setAddingId(item.id);
    try {
      const res = await trackFromSearch({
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
        autoCompare: item.storeCount <= 1,
      });
      queryClient.setQueryData(['product', res.product.slug || res.product.id], res.product);
      handleAddTracked(res.product);
    } catch (err) {
      setPickerError(extractApiError(err, 'Failed to add product to comparison.').message);
    } finally {
      setAddingId(null);
    }
  };

  // Price & Spec Comparison Aggregates
  const validBestPrices = products
    .map((p) => p.currentBestPrice)
    .filter((price) => price > 0);
  const lowestCurrentPrice = validBestPrices.length > 0 ? Math.min(...validBestPrices) : 0;

  const validLowPrices = products
    .map((p) => (p.lowestPrice > 0 ? p.lowestPrice : p.currentBestPrice))
    .filter((price) => price > 0);
  const lowestAllTimePrice = validLowPrices.length > 0 ? Math.min(...validLowPrices) : 0;

  const specKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const p of products) {
      for (const k of Object.keys(p.specs || {})) {
        if (String(p.specs[k] || '').trim()) keys.add(k);
      }
    }
    return Array.from(keys).sort((a, b) => {
      const ia = PRIORITY_SPEC_ORDER.findIndex((k) => k.toLowerCase() === a.toLowerCase());
      const ib = PRIORITY_SPEC_ORDER.findIndex((k) => k.toLowerCase() === b.toLowerCase());
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [products]);

  const isLoading =
    (urlIds.length === 0 && seedLoading) ||
    (activeIds.length > 0 && productQueries.some((q) => q.isLoading) && products.length === 0);

  return {
    highlightDiffs, setHighlightDiffs, pickerOpen, setPickerOpen, pickerQuery,
    setPickerQuery, debouncedPickerQuery, addingId, pickerError, setPickerError,
    setSelectedStoreProductId, storeScanBanner, setStoreScanBanner, products,
    isEnrichingSpecs, focusedStoreProduct, focusedVerifiedListings, focusedCheapestOffer,
    focusedHighestOffer, focusedStoreSavings, scanStoresMutation, refreshStoresMutation,
    similarPeers, pickerTracked, pickerTrackedLoading, pickerLive, pickerLiveLoading,
    pickerIsLink, handleAddLink, handleRemoveProduct, handleAddTracked, handleAddLive, lowestCurrentPrice,
    lowestAllTimePrice, specKeys, isLoading,
  };
}
