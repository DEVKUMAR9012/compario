import { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Calculator,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Bell,
  TrendingDown,
  ShieldCheck,
  ExternalLink,
  ArrowLeft,
  Package,
  RefreshCw,
  Heart,
  Link2,
  Loader2,
  GitCompareArrows,
  Plus,
} from 'lucide-react';
import BuyVerdictMeter from '../components/BuyVerdictMeter';
import DealIntelligenceSection from '../components/DealIntelligenceSection';
import LogoBadge from '../components/LogoBadge';
import PriceChart from '../components/PriceChart';
import ProductImage from '../components/ProductImage';
import MarketplaceTable from '../components/MarketplaceTable';
import PriceAlertModal from '../components/PriceAlertModal';
import SimilarProductsShelf from '../components/SimilarProductsShelf';
import { useAuth } from '../contexts/AuthContext';
import { getBrandLogo, getStoreLogo } from '../lib/logos';
import { isExcludedInternationalStoreUrl } from '../lib/indianStores';
import { getPriceHistoryReadiness } from '../lib/priceHistory';
import {
  attachStoreListing,
  compareProductAcrossStores,
  enrichProductSpecs,
  extractApiError,
  fetchAlerts,
  fetchProductByIdOrSlug,
  fetchWishlist,
  refreshProductPrices,
  toggleWishlist,
} from '../lib/api';

function formatShortObsDate(iso?: string | null) {
  if (!iso) return 'Today';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Recently';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(ts);
}

const BANK_CARD_OPTIONS = [
  { value: 'none', label: 'No card discount', bank: '', percentage: 0 },
  { value: 'hdfc-5', label: 'HDFC card · 5%', bank: 'HDFC', percentage: 5 },
  { value: 'hdfc-10', label: 'HDFC card · 10%', bank: 'HDFC', percentage: 10 },
  { value: 'sbi-5', label: 'SBI card · 5%', bank: 'SBI', percentage: 5 },
  { value: 'sbi-10', label: 'SBI card · 10%', bank: 'SBI', percentage: 10 },
  { value: 'icici-5', label: 'ICICI card · 5%', bank: 'ICICI', percentage: 5 },
  { value: 'icici-10', label: 'ICICI card · 10%', bank: 'ICICI', percentage: 10 },
] as const;

function EffectivePriceCalculator({ price }: { price: number }) {
  const [cardOption, setCardOption] = useState<(typeof BANK_CARD_OPTIONS)[number]['value']>('none');
  const [exchangeInput, setExchangeInput] = useState('');
  const selectedOffer = BANK_CARD_OPTIONS.find((option) => option.value === cardOption) || BANK_CARD_OPTIONS[0];
  const cardSavings = Math.round((price * selectedOffer.percentage) / 100);
  const exchangeValue = Math.min(
    Math.max(0, Number(exchangeInput) || 0),
    Math.max(0, price - cardSavings)
  );
  const finalPrice = Math.max(0, price - cardSavings - exchangeValue);

  return (
    <details className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 text-sm font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-emerald-700" />
          Effective Price Calculator
        </span>
        <ChevronDown className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-slate-100 px-4 pb-4 pt-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Instant bank card discount
            <select
              value={cardOption}
              onChange={(event) => setCardOption(event.target.value as typeof cardOption)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            >
              {BANK_CARD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Exchange value (optional)
            <div className="mt-1.5 flex items-center rounded-lg border border-slate-200 bg-white px-3 focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-100">
              <span className="text-sm text-slate-500">₹</span>
              <input
                type="number"
                min={0}
                max={price}
                value={exchangeInput}
                onChange={(event) => setExchangeInput(event.target.value)}
                placeholder="0"
                className="w-full bg-transparent px-2 py-2 text-sm text-slate-900 outline-none"
                aria-label="Exchange value"
              />
            </div>
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 px-3.5 py-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">Final Net Price</p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Estimated savings {`₹${(cardSavings + exchangeValue).toLocaleString('en-IN')}`} · confirm eligibility at checkout
            </p>
          </div>
          <strong className="text-xl font-bold text-emerald-700">
            ₹{finalPrice.toLocaleString('en-IN')}
          </strong>
        </div>
      </div>
    </details>
  );
}

function formatCheckedAgo(iso?: string | null) {
  if (!iso) return 'Recently';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return formatShortObsDate(iso);
}

export default function ProductDetails() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [activeImage, setActiveImage] = useState(0);
  const [isAlertModalOpen, setIsAlertModalOpen] = useState(false);
  const [showAddListing, setShowAddListing] = useState(false);
  const [listingUrl, setListingUrl] = useState('');
  const [lastRefreshedLabel, setLastRefreshedLabel] = useState('');
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const autoCompareRanRef = useRef<string>('');
  const autoEnrichRanRef = useRef<string>('');

  const {
    data: product,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['product', id],
    queryFn: () => fetchProductByIdOrSlug(id!),
    enabled: Boolean(id),
  });

  const { data: wishlist = [] } = useQuery({
    queryKey: ['wishlist'],
    queryFn: fetchWishlist,
    enabled: Boolean(user),
  });

  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: fetchAlerts,
    enabled: Boolean(user && product?.id),
  });

  const isWishlisted = Boolean(product && wishlist.some((w) => w.productId === product.id));
  const wishlistIds = new Set(wishlist.map((w) => w.productId));

  const refreshMutation = useMutation({
    mutationFn: () => refreshProductPrices(product!.id),
    onSuccess: (res) => {
      queryClient.setQueryData(['product', id], res.product);
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['price-drops'] });
      setLastRefreshedLabel(`Updated at ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`);
      setActionMessage({
        type: 'success',
        text: `Refreshed ${res.refreshedCount} store ${res.refreshedCount === 1 ? 'listing' : 'listings'}.`,
      });
    },
    onError: (err) => {
      setActionMessage({
        type: 'error',
        text: extractApiError(err, 'Could not refresh live prices right now.').message,
      });
    },
  });

  const compareMutation = useMutation({
    mutationFn: (productId: string) => compareProductAcrossStores(productId),
    onSuccess: (res) => {
      queryClient.setQueryData(['product', id], res.product);
      queryClient.invalidateQueries({ queryKey: ['products'] });
      const checkedCount = res.searchedStores.length;
      if (res.addedListings.length > 0) {
        setActionMessage({
          type: 'success',
          text: `Checked ${checkedCount} stores and added ${res.addedListings.length} matching ${res.addedListings.length === 1 ? 'offer' : 'offers'}.`,
        });
      } else {
        const searchedText = checkedCount
          ? `Checked ${res.searchedStores.join(', ')}.`
          : 'No store search completed.';
        const warningText = (res.warnings || [])
          .map((warning) => `${warning.store}: ${warning.reason}`)
          .join(' ');
        const warnText = warningText
          ? `${searchedText} ${warningText} Try again, or add a store URL below.`
          : `${searchedText} No new matching offers found. Add a store URL below if you have another listing.`;
        setActionMessage({ type: 'error', text: warnText });
      }
    },
    onError: (err) => {
      setActionMessage({
        type: 'error',
        text: extractApiError(err, 'Cross-store comparison failed.').message,
      });
    },
  });

  const attachMutation = useMutation({
    mutationFn: (url: string) => attachStoreListing(product!.id, url),
    onSuccess: (res) => {
      setListingUrl('');
      setShowAddListing(false);
      queryClient.setQueryData(['product', id], res.product);
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setActionMessage({
        type: 'success',
        text: `Added ${res.addedListing.store} listing (₹${res.addedListing.price.toLocaleString('en-IN')}).`,
      });
    },
    onError: (err) => {
      setActionMessage({
        type: 'error',
        text: extractApiError(err, 'Failed to attach store URL.').message,
      });
    },
  });

  const wishlistMutation = useMutation({
    mutationFn: () => toggleWishlist(product!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wishlist'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const autoCompareFlag = searchParams.get('autoCompare') === '1';
  const compareMutate = compareMutation.mutate;

  useEffect(() => {
    if (!autoCompareFlag || !product) return;
    if (product.listings.length !== 1) return;
    if (autoCompareRanRef.current === product.id) return;

    autoCompareRanRef.current = product.id;
    const next = new URLSearchParams(searchParams);
    next.delete('autoCompare');
    setSearchParams(next, { replace: true });
    compareMutate(product.id);
  }, [autoCompareFlag, product, searchParams, setSearchParams, compareMutate]);

  useEffect(() => {
    if (!product?.id) return;
    if (autoEnrichRanRef.current === product.id) return;
    const specCount = Object.keys(product.specs || {}).length;
    if (product.specsUpdatedAt || (specCount >= 3 && Number(product.mrp || 0) > 0)) return;

    autoEnrichRanRef.current = product.id;
    enrichProductSpecs(product.id)
      .then((enriched) => {
        if (enriched) {
          queryClient.setQueryData(['product', id], enriched);
        }
      })
      .catch(() => {
        // Non-blocking background spec/MRP enrichment
      });
  }, [product?.id, product?.specsUpdatedAt, product?.specs, product?.mrp, id, queryClient]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-text-secondary gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span>Loading live product comparison...</span>
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-primary mb-4">
          <Package className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-text-primary mb-2">Product Not Found</h1>
        <p className="text-text-secondary max-w-md mb-8">
          This product could not be located. Paste any online shopping URL on the search page to track it live.
        </p>
        <Link
          to="/search"
          className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-700 text-white font-semibold rounded-xl shadow-sm hover:bg-emerald-800 transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Browse &amp; Track Products</span>
        </Link>
      </div>
    );
  }

  const formatPrice = (price: number) => `₹${Number(price || 0).toLocaleString('en-IN')}`;
  const historyReadiness = getPriceHistoryReadiness(product.priceHistory || []);
  const userTargetPrice = alerts.find((alert) => alert.productId === product.id && alert.isActive)?.targetPrice;
  const hasRecordedAverage = historyReadiness.hasMultipleDays && product.avgPrice90D > 0;
  const averageLabel = historyReadiness.coversNinetyDays ? '90-day average' : 'tracked average';
  const priceDrop = hasRecordedAverage ? product.avgPrice90D - product.currentBestPrice : 0;
  const images = product.images?.length ? product.images : product.image ? [product.image] : [];
  const verifiedInStockByStore = new Map<string, (typeof product.listings)[number]>();
  for (const listing of product.listings) {
    if (
      listing.inStock === false ||
      Number(listing.price) <= 0 ||
      String(listing.currency || 'INR').toUpperCase() !== 'INR' ||
      isExcludedInternationalStoreUrl(listing.canonicalUrl || listing.url, listing.store)
    ) continue;
    const storeKey = listing.store.trim().toLowerCase();
    const previous = verifiedInStockByStore.get(storeKey);
    if (!previous || listing.price < previous.price) verifiedInStockByStore.set(storeKey, listing);
  }
  const verifiedInStockListings = Array.from(verifiedInStockByStore.values());
  const bestOffer =
    verifiedInStockListings.find((listing) => listing.price === product.currentBestPrice) ||
    verifiedInStockListings[0] ||
    product.listings[0];
  const specEntries = Object.entries(product.specs || {});

  const validHistoryPts = (product.priceHistory || []).filter(
    (pt) => Number(pt.price) > 0 && pt.recordedAt
  );
  const inStockListingPrices = verifiedInStockListings.map((listing) => Number(listing.price));
  const liveListingsAvg = inStockListingPrices.length
    ? Math.round(inStockListingPrices.reduce((s, p) => s + p, 0) / inStockListingPrices.length)
    : 0;
  const bestStoreKey = String(bestOffer?.store || product.currentBestStore).trim().toLowerCase();
  const competingStorePrices = verifiedInStockListings
    .filter((listing) => listing.store.trim().toLowerCase() !== bestStoreKey)
    .map((listing) => Number(listing.price));
  const competingStoreAverage = competingStorePrices.length
    ? Math.round(competingStorePrices.reduce((sum, price) => sum + price, 0) / competingStorePrices.length)
    : 0;
  const isGenuineDeal =
    product.currentBestPrice > 0 &&
    ((competingStoreAverage > product.currentBestPrice) ||
      (hasRecordedAverage && product.avgPrice90D > product.currentBestPrice));
  const lowObs = validHistoryPts.reduce<(typeof validHistoryPts)[number] | null>(
    (min, pt) => (!min || Number(pt.price) < Number(min.price) ? pt : min),
    null
  );
  const highObs = validHistoryPts.reduce<(typeof validHistoryPts)[number] | null>(
    (max, pt) => (!max || Number(pt.price) > Number(max.price) ? pt : max),
    null
  );

  const displayAvgPrice = hasRecordedAverage
    ? product.avgPrice90D
    : inStockListingPrices.length >= 2
      ? liveListingsAvg
      : product.currentBestPrice;
  const displayLowPrice =
    product.lowestPrice > 0
      ? product.lowestPrice
      : Number(lowObs?.price || 0) || product.currentBestPrice;
  const displayHighPrice =
    product.highestPrice > 0
      ? product.highestPrice
      : Math.max(
          Number(highObs?.price || 0),
          ...inStockListingPrices,
          product.currentBestPrice
        );
  const lowSavingsPct =
    displayHighPrice > displayLowPrice
      ? Math.round(((displayHighPrice - displayLowPrice) / displayHighPrice) * 100)
      : 0;
  const isAtLowest = displayLowPrice > 0 && product.currentBestPrice <= displayLowPrice;
  const bestStoreName = product.currentBestStore || bestOffer?.store || 'Online Store';
  const checkedAgoLabel = formatCheckedAgo(bestOffer?.lastCheckedAt || product.updatedAt);
  const lowObsDate = formatShortObsDate(lowObs?.recordedAt || bestOffer?.lastCheckedAt || product.createdAt);
  const highObsDate = formatShortObsDate(highObs?.recordedAt || bestOffer?.lastCheckedAt || product.updatedAt);

  const handleAttachListing = (e: React.FormEvent) => {
    e.preventDefault();
    if (!listingUrl.trim() || attachMutation.isPending) return;
    setActionMessage(null);
    attachMutation.mutate(listingUrl.trim());
  };

  return (
    <div className="flex flex-col space-y-8 pb-20">
      {/* Breadcrumb */}
      <nav className="flex items-center text-sm text-text-secondary gap-2 mb-2 flex-wrap">
        <Link to="/" className="hover:text-text-primary transition-colors">
          Home
        </Link>
        <ChevronRight className="w-4 h-4" />
        <Link to="/categories" className="hover:text-text-primary transition-colors">
          Categories
        </Link>
        <ChevronRight className="w-4 h-4" />
        <Link
          to={`/search?category=${encodeURIComponent(product.category.toLowerCase())}`}
          className="hover:text-text-primary transition-colors"
        >
          {product.category}
        </Link>
        {product.brand && (
          <>
            <ChevronRight className="w-4 h-4" />
            <span>{product.brand}</span>
          </>
        )}
        <ChevronRight className="w-4 h-4" />
        <span className="font-medium text-text-primary line-clamp-1">{product.title}</span>
      </nav>

      {compareMutation.isPending && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
          <span>Checking Flipkart, Croma &amp; other stores...</span>
        </div>
      )}

      {actionMessage && !compareMutation.isPending && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            actionMessage.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {actionMessage.text}
        </div>
      )}

      {/* Main Product Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
        {/* Left: Gallery */}
        <div className="lg:col-span-6 flex flex-col-reverse sm:flex-row gap-4 h-auto sm:h-[500px]">
          {images.length > 1 && (
            <div className="flex sm:flex-col gap-3 overflow-x-auto sm:overflow-y-auto w-full sm:w-20 no-scrollbar pb-2 sm:pb-0">
              {images.map((img, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setActiveImage(idx);
                  }}
                  className={`flex-shrink-0 w-16 sm:w-full aspect-square bg-surface border rounded-xl overflow-hidden p-2 transition-all cursor-pointer flex items-center justify-center ${
                    activeImage === idx
                      ? 'border-primary ring-1 ring-primary/50 shadow-sm'
                      : 'border-border hover:border-primary/50'
                  }`}
                >
                  <ProductImage
                    src={img}
                    alt={`Thumbnail ${idx + 1}`}
                    className="w-full h-full object-contain mix-blend-multiply"
                    iconClassName="w-5 h-5 text-text-secondary/40"
                  />
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 bg-surface border border-border rounded-2xl p-8 flex items-center justify-center relative bg-background/50">
            <ProductImage
              src={images[activeImage]}
              alt={product.title}
              fallbackLabel={product.brand || product.category}
              className="w-full h-full object-contain mix-blend-multiply max-h-[420px]"
              iconClassName="w-20 h-20 text-primary/30 mb-2 stroke-[1.5]"
              labelClassName="text-sm font-semibold text-text-secondary"
            />
          </div>
        </div>

        {/* Right: Info & Price Card */}
        <div className="lg:col-span-6 flex flex-col">
          <div className="mb-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                {product.brand && (
                  <>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary uppercase tracking-wider">
                      <LogoBadge
                        src={getBrandLogo(product.brand)}
                        alt={product.brand}
                        size="sm"
                        showFallbackIcon={false}
                      />
                      <span>{product.brand}</span>
                    </span>
                    <span className="text-xs text-border">•</span>
                  </>
                )}
                <Link
                  to={`/search?category=${encodeURIComponent(product.category.toLowerCase())}`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  {product.category}
                </Link>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  to={`/compare?ids=${encodeURIComponent(product.slug || product.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-300 hover:text-emerald-800"
                >
                  <GitCompareArrows className="h-3.5 w-3.5 text-emerald-700" />
                  Compare VS
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    user
                      ? wishlistMutation.mutate()
                      : navigate('/login', {
                          state: { notice: 'Sign in to save products to your wishlist.' },
                        })
                  }
                  disabled={wishlistMutation.isPending}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    isWishlisted
                      ? 'border-danger/30 bg-danger/10 text-danger'
                      : 'border-border bg-surface text-text-secondary hover:text-danger'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-danger' : ''}`} />
                  <span>{isWishlisted ? 'Wishlisted' : 'Wishlist'}</span>
                </button>
              </div>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-text-primary mb-3 leading-tight">
              {product.title}
            </h1>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs bg-surface border border-border px-2.5 py-1 rounded-md text-text-secondary">
                {product.listings.length}{' '}
                {product.listings.length === 1 ? 'Store Listed' : 'Stores Competing'}
              </span>
              <span className="text-xs bg-surface border border-border px-2.5 py-1 rounded-md text-text-secondary">
                Tracked {product.trackCount || 1} {product.trackCount === 1 ? 'time' : 'times'}
              </span>
              {product.addedBy === 'presentation-demo' && (
                <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                  Presentation Demo (90D Sample Wave)
                </span>
              )}
              {lastRefreshedLabel && (
                <span className="text-xs text-emerald-700 font-medium">{lastRefreshedLabel}</span>
              )}
            </div>
          </div>

          {specEntries.length > 0 && (
            <div className="mb-5">
              <div className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                Key Specifications
              </div>
              <div className="flex flex-wrap gap-2">
                {specEntries.map(([k, v]) => (
                  <span
                    key={k}
                    className="inline-flex items-center gap-1 text-xs bg-surface border border-border px-2.5 py-1 rounded-lg text-text-primary"
                  >
                    <span className="text-text-secondary">{k}:</span>
                    <span className="font-medium">{String(v)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Current Best Price Card */}
          <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm mb-6 relative overflow-hidden">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
              <LogoBadge
                src={getStoreLogo(product.currentBestStore || bestOffer?.store, bestOffer?.url)}
                alt={product.currentBestStore || bestOffer?.store || 'Store'}
                size="sm"
              />
              <span>Current Best Price ({product.currentBestStore || bestOffer?.store || 'Store'})</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <span className="text-4xl sm:text-5xl font-bold text-text-primary tracking-tight">
                {formatPrice(product.currentBestPrice)}
              </span>
              {isGenuineDeal && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Genuine Deal
                </span>
              )}
              {hasRecordedAverage && product.avgPrice90D > product.currentBestPrice && (
                <span className="text-base text-text-secondary line-through">
                  {formatPrice(product.avgPrice90D)}
                </span>
              )}
            </div>

            {priceDrop > 0 && (
              <div className="flex items-center gap-2 mb-5">
                <span className="flex items-center gap-1 text-sm font-bold text-success bg-success/10 px-2 py-1 rounded-md">
                  <TrendingDown className="w-4 h-4 stroke-[3]" />
                  {formatPrice(priceDrop)} below {averageLabel}
                  {product.priceDropPercentage > 0 && ` (${product.priceDropPercentage}% off)`}
                </span>
              </div>
            )}

            {/* Buy Now or Wait Meter */}
            <BuyVerdictMeter
              currentBestPrice={product.currentBestPrice}
              lowestPrice={product.lowestPrice}
              highestPrice={product.highestPrice}
              avgPrice90D={product.avgPrice90D}
              priceHistory={product.priceHistory}
            />

            <div className="flex flex-col sm:flex-row gap-3 mb-3">
              {bestOffer && (
                <a
                  href={bestOffer.affiliateUrl || bestOffer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 bg-emerald-700 text-white font-semibold py-3.5 px-6 rounded-xl hover:bg-emerald-800 transition-colors shadow-sm flex items-center justify-center gap-2 text-center"
                >
                  <span>
                    Buy on {bestOffer.store} ({formatPrice(bestOffer.price)})
                  </span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setIsAlertModalOpen(true)}
                className="flex-1 bg-emerald-50 text-emerald-700 font-semibold py-3.5 px-6 rounded-xl hover:bg-emerald-100 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Bell className="w-4 h-4" /> Set Price Alert
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => compareMutation.mutate(product.id)}
                disabled={compareMutation.isPending}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-border bg-background hover:border-emerald-300 text-xs font-semibold text-text-primary transition-colors disabled:opacity-60 cursor-pointer"
              >
                <GitCompareArrows
                  className={`w-4 h-4 text-emerald-700 ${
                    compareMutation.isPending ? 'animate-pulse' : ''
                  }`}
                />
                <span>
                  {compareMutation.isPending
                    ? 'Searching Other Stores...'
                    : 'Compare Across Stores'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => refreshMutation.mutate()}
                disabled={refreshMutation.isPending}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-border bg-background hover:border-emerald-300 text-xs font-semibold text-text-primary transition-colors disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 text-emerald-700 ${
                    refreshMutation.isPending ? 'animate-spin' : ''
                  }`}
                />
                <span>
                  {refreshMutation.isPending ? 'Refreshing Prices...' : 'Refresh Live Prices'}
                </span>
              </button>
            </div>
            <EffectivePriceCalculator key={product.id} price={product.currentBestPrice} />
          </div>

          <div className="flex items-center gap-6 py-4 border-t border-border mt-auto">
            <div className="flex items-center gap-2 text-sm text-text-secondary">
              <ShieldCheck className="w-5 h-5 text-success" /> Retailer listings &amp; scheduled price checks
            </div>
          </div>
        </div>
      </div>

      <PriceAlertModal
        isOpen={isAlertModalOpen}
        onClose={() => setIsAlertModalOpen(false)}
        productId={product.id}
        productName={product.title}
        currentPrice={product.currentBestPrice}
        lowestPrice={product.lowestPrice}
      />

      {/* Price Intelligence Section */}
      <section className="pt-4">
        <h2 className="text-2xl font-bold text-text-primary mb-6">Price Intelligence &amp; History</h2>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 space-y-3.5">
            <div className="grid grid-cols-2 gap-3.5">
              {/* Current Best */}
              <div className="bg-surface border border-border rounded-xl p-4 shadow-sm">
                <div className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider mb-1.5">
                  Current Best
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-2xl font-bold text-text-primary">
                    {formatPrice(product.currentBestPrice)}
                  </span>
                  {isAtLowest ? (
                    <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                      Lowest Price
                    </span>
                  ) : priceDrop > 0 ? (
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Best Deal
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 text-[11px] text-text-secondary truncate">
                  {bestStoreName} • Checked {checkedAgoLabel}
                </p>
              </div>

              {/* 90-Day / Tracked Average */}
              <div className="bg-surface border border-border rounded-xl p-4 shadow-sm">
                <div className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider mb-1.5">
                  {historyReadiness.coversNinetyDays || !historyReadiness.hasMultipleDays
                    ? '90-Day Average'
                    : 'Tracked Average'}
                </div>
                <div className="text-2xl font-bold text-text-primary">
                  {displayAvgPrice > 0 ? formatPrice(displayAvgPrice) : '—'}
                </div>
                <p className="mt-1.5 text-[11px] text-text-secondary truncate">
                  {historyReadiness.hasMultipleDays
                    ? 'Typical retail price across stores'
                    : inStockListingPrices.length >= 2
                      ? `Live avg across ${inStockListingPrices.length} stores`
                      : 'Day 1 baseline • checks every 6h'}
                </p>
              </div>

              {/* Historical Low */}
              <div className="bg-surface border border-border rounded-xl p-4 shadow-sm">
                <div className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider mb-1.5">
                  Historical Low
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-2xl font-bold text-text-primary">
                    {displayLowPrice > 0 ? formatPrice(displayLowPrice) : '—'}
                  </span>
                  {lowSavingsPct > 0 && (
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      Saved {lowSavingsPct}%
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-text-secondary truncate">
                  {lowObsDate} • {historyReadiness.hasMultipleDays ? 'Lowest recorded' : 'Initial tracking'}
                </p>
              </div>

              {/* Historical High */}
              <div className="bg-surface border border-border rounded-xl p-4 shadow-sm">
                <div className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider mb-1.5">
                  Historical High
                </div>
                <div className="text-2xl font-bold text-text-primary">
                  {displayHighPrice > 0 ? formatPrice(displayHighPrice) : '—'}
                </div>
                <p className="mt-1.5 text-[11px] text-text-secondary truncate">
                  {highObsDate} • {historyReadiness.hasMultipleDays ? 'Peak recorded' : 'Current peak'}
                </p>
              </div>
            </div>

            <BuyVerdictMeter
              variant="compact"
              currentBestPrice={product.currentBestPrice}
              lowestPrice={product.lowestPrice}
              highestPrice={product.highestPrice}
              avgPrice90D={product.avgPrice90D}
              priceHistory={product.priceHistory}
            />
          </div>

          <div className="lg:col-span-8 bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-sm">
            <PriceChart
              priceHistory={product.priceHistory}
              listings={product.listings}
              currentBestPrice={product.currentBestPrice}
              currentBestStore={bestStoreName}
              lowestPrice={product.lowestPrice}
              userTargetPrice={userTargetPrice}
              onSetPriceAlert={() => setIsAlertModalOpen(true)}
            />
          </div>
        </div>
      </section>

      {/* Deal Intelligence & Bank Savings */}
      <DealIntelligenceSection
        key={product.id}
        product={product}
        bestOffer={bestOffer}
      />

      {/* Marketplace Comparison */}
      <section className="pt-4">
        <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-text-primary mb-1">Marketplace Comparison</h2>
            <p className="text-text-secondary text-sm">
              Comparing {product.listings.length}{' '}
              {product.listings.length === 1 ? 'store listing' : 'store listings'}
            </p>
          </div>
          <button
              type="button"
              onClick={() => setShowAddListing((s) => !s)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-surface hover:border-emerald-300 text-xs font-semibold text-text-primary transition-colors self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-4 h-4 text-emerald-700" />
              <span>Add Store Link</span>
            </button>
        </div>

        <MarketplaceTable
          stores={product.listings}
          bestPrice={product.currentBestPrice}
          productTitle={product.title}
          productUrl={`${typeof window !== 'undefined' ? window.location.origin : ''}/product/${product.slug || product.id}`}
        />

        {/* Community / Manual Store Listing Attachment */}
        {showAddListing && (
          <form
            onSubmit={handleAttachListing}
            className="mt-5 bg-surface border border-border rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-text-primary shrink-0">
              <Link2 className="w-4 h-4 text-emerald-700" />
              <span>Paste another store URL:</span>
            </div>
            <div className="flex flex-1 gap-2">
              <input
                type="text"
                autoFocus
                value={listingUrl}
                onChange={(e) => setListingUrl(e.target.value)}
                placeholder="Paste Flipkart, Croma, Amazon, or Reliance Digital URL for this product..."
                className="flex-1 min-w-0 bg-background border border-border rounded-xl px-4 py-2 text-sm text-text-primary placeholder-text-secondary focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
              />
              <button
                type="submit"
                disabled={attachMutation.isPending || !listingUrl.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
              >
                {attachMutation.isPending ? 'Adding...' : 'Add & Compare'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Scroll-triggered Similar Products */}
      <SimilarProductsShelf key={product.id} product={product} wishlistIds={wishlistIds} />
    </div>
  );
}
