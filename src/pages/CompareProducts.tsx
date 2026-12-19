import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  ExternalLink,
  GitCompareArrows,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import LogoBadge from '../components/LogoBadge';
import MarketplaceTable from '../components/MarketplaceTable';
import ProductImage from '../components/ProductImage';
import { getStoreLogo } from '../lib/logos';
import { getVerifiedListings } from '../lib/listingFilter';
import { getPriceHistoryReadiness } from '../lib/priceHistory';
import {
  compareProductAcrossStores,
  enrichProductSpecs,
  extractApiError,
  fetchLiveSearch,
  fetchProductByIdOrSlug,
  fetchProducts,
  refreshProductPrices,
  trackFromSearch,
} from '../lib/api';
import type { LiveSearchResult, TrackedProduct } from '../types/trackedProduct';

function formatInr(amount: number) {
  return `₹${Math.round(Number(amount || 0)).toLocaleString('en-IN')}`;
}

function formatMonthYear(iso?: string | null) {
  if (!iso) return 'Today';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Recently';
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(ts);
}

const PRIORITY_SPEC_ORDER = [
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

function parseNumericMetric(specKey: string, value: string): number | null {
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

export default function CompareProducts() {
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
    () => baseProducts.map((p, idx) => enrichQueries[idx]?.data || p),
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
    if (!focusedStoreProduct) return [];
    return getVerifiedListings(
      focusedStoreProduct.listings || [],
      focusedStoreProduct.currentBestPrice
    ).sort(
      (a, b) => Number(a.inStock === false) - Number(b.inStock === false) || a.price - b.price
    );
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
        limit: 8,
        sort: 'popular',
      }),
    enabled: Boolean(products.length === 1 && focusedStoreProduct?.category),
    staleTime: 60_000,
  });

  const similarPeers = useMemo(
    () =>
      (similarPeersData?.products || [])
        .filter((p) => p.id !== focusedStoreProduct?.id)
        .slice(0, 4),
    [similarPeersData, focusedStoreProduct?.id]
  );

  // Picker search (tracked + live Serper)
  const { data: pickerTracked, isFetching: pickerTrackedLoading } = useQuery({
    queryKey: ['compare-picker-tracked', debouncedPickerQuery],
    queryFn: () =>
      fetchProducts({
        q: debouncedPickerQuery || undefined,
        limit: 8,
        sort: debouncedPickerQuery ? 'relevance' : 'popular',
      }),
    enabled: pickerOpen,
    staleTime: 30_000,
  });

  const { data: pickerLive, isFetching: pickerLiveLoading } = useQuery({
    queryKey: ['compare-picker-live', debouncedPickerQuery],
    queryFn: () => fetchLiveSearch(debouncedPickerQuery),
    enabled: pickerOpen && debouncedPickerQuery.length >= 2,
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

  return (
    <div className="flex flex-col space-y-8 pb-20">
      {/* Breadcrumb */}
      <nav className="flex items-center text-sm text-text-secondary gap-2 flex-wrap">
        <Link to="/" className="hover:text-text-primary transition-colors">
          Home
        </Link>
        <ChevronRight className="w-4 h-4" />
        <span className="text-text-secondary">Compare</span>
        <ChevronRight className="w-4 h-4" />
        <span className="font-medium text-text-primary">Side-by-Side</span>
      </nav>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-text-primary mb-1.5">
            Compare Products Side-by-Side
          </h1>
          <p className="text-text-secondary">
            Compare prices, deals, and specifications across online stores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 self-start sm:self-auto">
          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-text-primary cursor-pointer select-none">
            <button
              type="button"
              role="switch"
              aria-checked={highlightDiffs}
              onClick={() => setHighlightDiffs((v) => !v)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                highlightDiffs ? 'bg-emerald-700' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  highlightDiffs ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
            <span>Highlight Differences</span>
          </label>

          {products.length < 4 && (
            <button
              type="button"
              onClick={() => {
                setPickerError('');
                setPickerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          )}
        </div>
      </div>

      {isEnrichingSpecs && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
          <span>Fetching verified specifications &amp; MRP details...</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-24 text-text-secondary gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
          <span>Loading product comparison...</span>
        </div>
      ) : products.length === 0 ? (
        <div className="bg-surface border border-border rounded-2xl p-12 text-center">
          <GitCompareArrows className="w-12 h-12 text-emerald-700/40 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-text-primary mb-1">No products selected</h2>
          <p className="text-sm text-text-secondary mb-6">
            Add 2 or 3 tracked or live Indian store products to compare prices, averages, and specs side-by-side.
          </p>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product to Compare</span>
          </button>
        </div>
      ) : (
        <>
          {/* Product Cards Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {products.map((p) => {
              const bestListing =
                p.listings.find((l) => l.inStock && l.price === p.currentBestPrice) ||
                p.listings[0];
              const dealUrl = bestListing?.affiliateUrl || bestListing?.url || '';
              const bestStore = p.currentBestStore || bestListing?.store || 'Store';
              const isOverallCheapest =
                products.length > 1 &&
                lowestCurrentPrice > 0 &&
                p.currentBestPrice === lowestCurrentPrice;

              return (
                <div
                  key={p.id}
                  className={`relative bg-surface border rounded-2xl p-5 shadow-sm flex flex-col ${
                    isOverallCheapest ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-border'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleRemoveProduct(p)}
                    aria-label={`Remove ${p.title}`}
                    className="absolute top-3.5 right-3.5 p-1 text-text-secondary hover:text-text-primary hover:bg-background rounded-lg transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>

                  <div className="flex items-start gap-4 mb-4 pr-6">
                    <Link
                      to={`/product/${p.slug || p.id}`}
                      className="h-20 w-20 rounded-xl border border-border bg-background/50 p-2 flex items-center justify-center shrink-0"
                    >
                      <ProductImage
                        src={p.image}
                        alt={p.title}
                        className="h-full w-full object-contain mix-blend-multiply"
                        iconClassName="w-8 h-8 text-text-secondary/30"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mb-1 truncate">
                        {p.brand ? `${p.brand} • ` : ''}
                        {p.category}
                      </div>
                      <Link
                        to={`/product/${p.slug || p.id}`}
                        className="text-base font-bold text-text-primary hover:text-emerald-700 transition-colors line-clamp-2 leading-snug"
                      >
                        {p.title}
                      </Link>
                      <div className="mt-2 text-2xl font-bold text-text-primary">
                        {formatInr(p.currentBestPrice)}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {isOverallCheapest && (
                          <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            Best Deal
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-text-secondary">
                          <LogoBadge
                            src={getStoreLogo(bestStore, bestListing?.url)}
                            alt={bestStore}
                            size="sm"
                            showFallbackIcon={false}
                          />
                          <span>
                            {bestStore} • {formatInr(p.currentBestPrice)}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {dealUrl ? (
                    <a
                      href={dealUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-auto w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
                    >
                      <span>View Deal</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <Link
                      to={`/product/${p.slug || p.id}`}
                      className="mt-auto w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
                    >
                      <span>View Details</span>
                    </Link>
                  )}
                </div>
              );
            })}
          </div>

          {/* All-Store Price Comparison for Same Product */}
          {focusedStoreProduct && (
            <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800 mb-2">
                    <Store className="w-3.5 h-3.5" />
                    <span>All Store Price Comparison</span>
                  </div>
                  <h2 className="text-xl font-bold text-text-primary">
                    {focusedStoreProduct.title} Across All Stores ({focusedVerifiedListings.length})
                  </h2>
                  <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
                    {focusedCheapestOffer && focusedHighestOffer && focusedStoreSavings > 0
                      ? `Lowest on ${focusedCheapestOffer.store} (${formatInr(focusedCheapestOffer.price)}) vs ${focusedHighestOffer.store} (${formatInr(focusedHighestOffer.price)}) — Save ${formatInr(focusedStoreSavings)}`
                      : focusedCheapestOffer
                        ? `Best verified price: ${formatInr(focusedCheapestOffer.price)} on ${focusedCheapestOffer.store}`
                        : 'Scan Indian retailers below to compare prices across stores'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setStoreScanBanner(null);
                      scanStoresMutation.mutate(
                        focusedStoreProduct.slug || focusedStoreProduct.id
                      );
                    }}
                    disabled={scanStoresMutation.isPending}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {scanStoresMutation.isPending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {scanStoresMutation.isPending ? 'Scanning Stores...' : 'Scan All Stores Live'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setStoreScanBanner(null);
                      refreshStoresMutation.mutate(
                        focusedStoreProduct.slug || focusedStoreProduct.id
                      );
                    }}
                    disabled={refreshStoresMutation.isPending}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${refreshStoresMutation.isPending ? 'animate-spin' : ''}`}
                    />
                    <span>Refresh Prices</span>
                  </button>
                </div>
              </div>

              {products.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-medium text-text-secondary">
                    Showing stores for:
                  </span>
                  {products.map((prod) => {
                    const count = getVerifiedListings(
                      prod.listings || [],
                      prod.currentBestPrice
                    ).length;
                    const active = prod.id === focusedStoreProduct.id;
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => {
                          setStoreScanBanner(null);
                          setSelectedStoreProductId(prod.id);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-background text-text-secondary border-border hover:border-emerald-300 hover:text-text-primary'
                        }`}
                      >
                        {prod.brand ? `${prod.brand} ` : ''}
                        {prod.title.slice(0, 28)}
                        {prod.title.length > 28 ? '…' : ''} ({count})
                      </button>
                    );
                  })}
                </div>
              )}

              {storeScanBanner && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
                    storeScanBanner.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {storeScanBanner.text}
                </div>
              )}

              <MarketplaceTable
                stores={focusedStoreProduct.listings || []}
                bestPrice={focusedStoreProduct.currentBestPrice}
                productTitle={focusedStoreProduct.title}
                productUrl={
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/product/${focusedStoreProduct.slug || focusedStoreProduct.id}`
                    : undefined
                }
              />
            </section>
          )}

          {/* Quick Add Competing Models when only 1 product is selected via Compare VS */}
          {products.length === 1 && similarPeers.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-950">
                    Want to Compare Against Another {focusedStoreProduct?.category}?
                  </h3>
                  <p className="text-xs text-slate-500">
                    Add any competing model below for side-by-side spec &amp; store comparison
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPickerError('');
                    setPickerOpen(true);
                  }}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  Search all products →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {similarPeers.map((peer) => (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => handleAddTracked(peer)}
                    className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-left hover:border-emerald-400 hover:bg-emerald-50/30 transition-colors cursor-pointer"
                  >
                    <div className="h-11 w-11 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                      <ProductImage
                        src={peer.image}
                        alt={peer.title}
                        className="h-full w-full object-contain mix-blend-multiply"
                        iconClassName="w-5 h-5 text-slate-300"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 line-clamp-1">{peer.title}</p>
                      <p className="text-xs font-bold text-emerald-700 mt-0.5">
                        {formatInr(peer.currentBestPrice)} · + VS
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Comparison Matrix */}
          <div className="bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <tbody>
                  {/* PRICE & DEAL INTELLIGENCE */}
                  <tr className="bg-background/80 border-b border-border">
                    <td
                      colSpan={products.length + 1}
                      className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-text-secondary"
                    >
                      Price &amp; Deal Intelligence
                    </td>
                  </tr>

                  <tr className="border-b border-border">
                    <td className="px-5 py-3.5 font-semibold text-text-primary w-48">
                      Best Store Price
                    </td>
                    {products.map((p) => {
                      const isBest =
                        products.length > 1 &&
                        lowestCurrentPrice > 0 &&
                        p.currentBestPrice === lowestCurrentPrice;
                      return (
                        <td key={p.id} className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-text-primary">
                              {p.currentBestStore || 'Store'} • {formatInr(p.currentBestPrice)}
                            </span>
                            {isBest && (
                              <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                                Best Price
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  <tr className="border-b border-border">
                    <td className="px-5 py-3.5 font-semibold text-text-primary align-top">
                      All Store Prices
                    </td>
                    {products.map((p) => {
                      const storeOffers = getVerifiedListings(
                        p.listings || [],
                        p.currentBestPrice
                      ).sort(
                        (a, b) =>
                          Number(a.inStock === false) - Number(b.inStock === false) ||
                          a.price - b.price
                      );
                      const cheapestInStock =
                        storeOffers.find((l) => l.inStock !== false)?.price ?? 0;
                      return (
                        <td key={p.id} className="px-5 py-3.5 align-top">
                          {storeOffers.length === 0 ? (
                            <span className="text-xs text-text-secondary">—</span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {storeOffers.map((offer, i) => {
                                const isCheapest =
                                  offer.inStock !== false && offer.price === cheapestInStock;
                                return (
                                  <a
                                    key={offer.id || offer.url || `${offer.store}-${i}`}
                                    href={offer.affiliateUrl || offer.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs transition-colors ${
                                      isCheapest
                                        ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-800'
                                        : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300'
                                    }`}
                                  >
                                    <span>{offer.store}:</span>
                                    <span className="font-bold">{formatInr(offer.price)}</span>
                                  </a>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  <tr className="border-b border-border">
                    <td className="px-5 py-3.5 font-semibold text-text-primary">Listed MRP</td>
                    {products.map((p) => {
                      const hasMrp = Number(p.mrp || 0) > p.currentBestPrice;
                      const pctOff = hasMrp
                        ? Math.round(((Number(p.mrp) - p.currentBestPrice) / Number(p.mrp)) * 100)
                        : 0;
                      return (
                        <td key={p.id} className="px-5 py-3.5 text-text-secondary">
                          {hasMrp ? (
                            <span>
                              <span className="line-through mr-2">{formatInr(Number(p.mrp))}</span>
                              <span className="text-emerald-700 font-semibold text-xs">
                                ({pctOff}% off)
                              </span>
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  <tr className="border-b border-border">
                    <td className="px-5 py-3.5 font-semibold text-text-primary">All-Time Low</td>
                    {products.map((p) => {
                      const readiness = getPriceHistoryReadiness(p.priceHistory || []);
                      const lowVal =
                        readiness.hasMultipleDays && p.lowestPrice > 0
                          ? p.lowestPrice
                          : p.currentBestPrice;
                      const lowPoint = (p.priceHistory || []).find(
                        (pt) => Number(pt.price) === Number(lowVal)
                      );
                      const isLowest =
                        products.length > 1 &&
                        lowestAllTimePrice > 0 &&
                        lowVal === lowestAllTimePrice;
                      return (
                        <td key={p.id} className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-text-primary font-medium">
                              {formatInr(lowVal)}{' '}
                              <span className="text-text-secondary text-xs">
                                ({formatMonthYear(lowPoint?.recordedAt || p.createdAt)})
                              </span>
                            </span>
                            {isLowest && (
                              <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                                Lowest
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  <tr className="border-b border-border">
                    <td className="px-5 py-3.5 font-semibold text-text-primary">90-Day Average</td>
                    {products.map((p) => {
                      const readiness = getPriceHistoryReadiness(p.priceHistory || []);
                      const storePrices = (p.listings || [])
                        .filter((l) => l.inStock && l.price > 0)
                        .map((l) => l.price);
                      const liveAvg =
                        storePrices.length >= 2
                          ? Math.round(storePrices.reduce((s, v) => s + v, 0) / storePrices.length)
                          : 0;
                      return (
                        <td key={p.id} className="px-5 py-3.5 text-text-primary">
                          {readiness.hasMultipleDays && p.avgPrice90D > 0 ? (
                            formatInr(p.avgPrice90D)
                          ) : liveAvg > 0 ? (
                            <span>
                              {formatInr(liveAvg)}{' '}
                              <span className="text-[11px] text-text-secondary">(Store avg)</span>
                            </span>
                          ) : (
                            <span className="text-xs text-text-secondary">Day 1 baseline</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  <tr className="border-b border-border">
                    <td className="px-5 py-3.5 font-semibold text-text-primary">Deal Verdict</td>
                    {products.map((p) => {
                      const readiness = getPriceHistoryReadiness(p.priceHistory || []);
                      if (!readiness.hasMultipleDays || !(p.avgPrice90D > 0)) {
                        return (
                          <td key={p.id} className="px-5 py-3.5">
                            <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                              Monitoring Active
                            </span>
                          </td>
                        );
                      }
                      const diff = Math.round(p.avgPrice90D - p.currentBestPrice);
                      const isBestTime =
                        (p.lowestPrice > 0 && p.currentBestPrice <= p.lowestPrice * 1.03) ||
                        p.currentBestPrice <= p.avgPrice90D * 0.9;
                      const isWait = !isBestTime && p.currentBestPrice > p.avgPrice90D * 1.1;
                      return (
                        <td key={p.id} className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                isBestTime
                                  ? 'bg-emerald-700 text-white'
                                  : isWait
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-slate-200 text-slate-800'
                              }`}
                            >
                              {isBestTime
                                ? 'Best Time to Buy'
                                : isWait
                                  ? 'Wait for Drop'
                                  : 'Fair Price'}
                            </span>
                            {diff > 0 && (
                              <span className="text-xs text-text-secondary">
                                {formatInr(diff)} below average
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* SPECIFICATIONS */}
                  <tr className="bg-background/80 border-b border-border">
                    <td
                      colSpan={products.length + 1}
                      className="px-5 py-3 text-xs font-bold uppercase tracking-wider text-text-secondary"
                    >
                      Specifications
                    </td>
                  </tr>

                  {specKeys.length === 0 ? (
                    <tr>
                      <td
                        colSpan={products.length + 1}
                        className="px-5 py-8 text-center text-sm text-text-secondary"
                      >
                        No specification breakdown recorded for these items yet.
                      </td>
                    </tr>
                  ) : (
                    specKeys.map((specKey) => {
                      const values = products.map((p) => String(p.specs?.[specKey] || '').trim());
                      const nonEmpty = values.filter(Boolean);
                      const differs = new Set(nonEmpty.map((v) => v.toLowerCase())).size > 1;

                      // Determine objective numeric Winner (higher value strictly better for RAM, Storage, Battery, Hz, Rating)
                      const numericScores = values.map((v) => parseNumericMetric(specKey, v));
                      const validNums = numericScores.filter((n): n is number => n !== null);
                      const maxNum = validNums.length >= 2 ? Math.max(...validNums) : null;
                      const minNum = validNums.length >= 2 ? Math.min(...validNums) : null;
                      const hasWinner =
                        maxNum !== null &&
                        minNum !== null &&
                        maxNum > minNum &&
                        numericScores.filter((n) => n === maxNum).length === 1;

                      return (
                        <tr
                          key={specKey}
                          className={`border-b border-border last:border-b-0 transition-colors ${
                            highlightDiffs && differs ? 'bg-emerald-50/30' : ''
                          }`}
                        >
                          <td className="px-5 py-3.5 font-semibold text-text-primary">
                            {specKey}
                          </td>
                          {products.map((p, idx) => {
                            const val = values[idx];
                            const isWinner = hasWinner && numericScores[idx] === maxNum;
                            return (
                              <td key={p.id} className="px-5 py-3.5 text-text-primary">
                                {val ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span>{val}</span>
                                    {isWinner && (
                                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                        Winner
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-text-secondary">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Add Product Picker Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-start justify-center bg-slate-950/35 backdrop-blur-sm px-4 pt-[10vh]"
          onClick={() => setPickerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-base font-bold text-slate-900">
                Add Product to Side-by-Side Comparison
              </h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-3">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Search tracked products or Indian online stores..."
                className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
              />
              {(pickerTrackedLoading || pickerLiveLoading) && (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
              )}
            </div>

            {pickerError && (
              <div className="mx-5 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {pickerError}
              </div>
            )}

            <div className="max-h-[360px] overflow-y-auto p-3 space-y-2">
              {(pickerTracked?.products || [])
                .filter((p) => !products.some((sel) => sel.id === p.id))
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleAddTracked(p)}
                    className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                        <ProductImage
                          src={p.image}
                          alt={p.title}
                          className="h-full w-full object-contain mix-blend-multiply"
                          iconClassName="w-4 h-4 text-slate-300"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 line-clamp-1">
                          {p.title}
                        </div>
                        <div className="text-xs text-slate-500">
                          {p.currentBestStore} • {p.category}
                        </div>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-emerald-700 shrink-0">
                      {formatInr(p.currentBestPrice)}
                    </span>
                  </button>
                ))}

              {debouncedPickerQuery.length >= 2 && (pickerLive?.results || []).length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="px-3 pb-1.5 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    <Sparkles className="w-3 h-3" />
                    <span>Live Indian Store Offers</span>
                  </div>
                  {pickerLive!.results.slice(0, 6).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={Boolean(addingId)}
                      onClick={() => handleAddLive(item)}
                      className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-emerald-50/50 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                          <ProductImage
                            src={item.image}
                            alt={item.title}
                            className="h-full w-full object-contain mix-blend-multiply"
                            iconClassName="w-4 h-4 text-slate-300"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 line-clamp-1">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500">
                            {item.store} • Track &amp; Compare
                          </div>
                        </div>
                      </div>
                      <span className="text-sm font-bold text-slate-900 shrink-0 flex items-center gap-1.5">
                        {addingId === item.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        {formatInr(item.price)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
