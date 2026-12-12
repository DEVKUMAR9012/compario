import { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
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
import PriceChart from '../components/PriceChart';
import MarketplaceTable from '../components/MarketplaceTable';
import PriceAlertModal from '../components/PriceAlertModal';
import { useAuth } from '../contexts/AuthContext';
import { getProductById, type Product as LegacyProduct } from '../data/products';
import {
  attachStoreListing,
  compareProductAcrossStores,
  extractApiError,
  fetchProductByIdOrSlug,
  fetchWishlist,
  refreshProductPrices,
  toggleWishlist,
} from '../lib/api';
import type { TrackedProduct } from '../types/trackedProduct';

function mapLegacyProduct(legacy: LegacyProduct): TrackedProduct {
  return {
    id: legacy.id,
    slug: legacy.id,
    title: legacy.name,
    normalizedName: `${legacy.brand} ${legacy.name}`.toLowerCase(),
    brand: legacy.brand,
    category: legacy.category,
    image: legacy.image,
    images: legacy.images,
    specs: Object.fromEntries(legacy.specs.map((s, idx) => [`Highlight ${idx + 1}`, s])),
    listings: legacy.stores.map((s) => ({
      store: s.store,
      url: s.link,
      canonicalUrl: s.link,
      price: s.price,
      currency: 'INR',
      inStock: s.available,
      seller: s.seller,
      shipping: s.shipping,
      lastCheckedAt: null,
    })),
    lowestPrice: legacy.historicalLow,
    highestPrice: legacy.historicalHigh,
    avgPrice90D: legacy.avgPrice90D,
    currentBestPrice: legacy.currentPrice,
    currentBestStore: legacy.stores.find((s) => s.best)?.store || legacy.stores[0]?.store || '',
    priceDropPercentage: legacy.priceDropPercentage || 0,
    priceHistory: [],
    addedBy: '',
    trackCount: legacy.reviews,
    createdAt: null,
    updatedAt: null,
    isLegacyDemo: true,
  };
}

async function fetchProductWithLegacyFallback(idOrSlug: string): Promise<TrackedProduct> {
  try {
    return await fetchProductByIdOrSlug(idOrSlug);
  } catch (err) {
    const info = extractApiError(err);
    if (info.status === 404) {
      const legacy = getProductById(idOrSlug);
      if (legacy) return mapLegacyProduct(legacy);
    }
    throw err;
  }
}

export default function ProductDetails() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [activeImage, setActiveImage] = useState(0);
  const [imgError, setImgError] = useState(false);
  const [isAlertModalOpen, setIsAlertModalOpen] = useState(false);
  const [showAddListing, setShowAddListing] = useState(false);
  const [listingUrl, setListingUrl] = useState('');
  const [lastRefreshedLabel, setLastRefreshedLabel] = useState('');
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const autoCompareRanRef = useRef<string>('');

  const {
    data: product,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['product', id],
    queryFn: () => fetchProductWithLegacyFallback(id!),
    enabled: Boolean(id),
  });

  const { data: wishlist = [] } = useQuery({
    queryKey: ['wishlist'],
    queryFn: fetchWishlist,
    enabled: Boolean(user),
  });

  const isWishlisted = Boolean(product && wishlist.some((w) => w.productId === product.id));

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
        const warnText =
          res.warnings?.length > 0
            ? `Checked ${res.searchedStores.join(', ')}; ${res.warnings.map((w) => w.store).join(', ')} blocked automated search. Use "+ Add Store Link" below to attach any store URL manually.`
            : `Checked ${checkedCount} stores — no new matching offers found.`;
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
    if (!autoCompareFlag || !product || product.isLegacyDemo) return;
    if (product.listings.length !== 1) return;
    if (autoCompareRanRef.current === product.id) return;

    autoCompareRanRef.current = product.id;
    const next = new URLSearchParams(searchParams);
    next.delete('autoCompare');
    setSearchParams(next, { replace: true });
    compareMutate(product.id);
  }, [autoCompareFlag, product, searchParams, setSearchParams, compareMutate]);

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
  const priceDrop = product.avgPrice90D - product.currentBestPrice;
  const images = product.images?.length ? product.images : product.image ? [product.image] : [];
  const bestOffer =
    product.listings.find((l) => l.inStock && l.price === product.currentBestPrice) ||
    product.listings[0];
  const specEntries = Object.entries(product.specs || {});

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
                    setImgError(false);
                  }}
                  className={`flex-shrink-0 w-16 sm:w-full aspect-square bg-surface border rounded-xl overflow-hidden p-2 transition-all cursor-pointer ${
                    activeImage === idx
                      ? 'border-primary ring-1 ring-primary/50 shadow-sm'
                      : 'border-border hover:border-primary/50'
                  }`}
                >
                  <img
                    src={img}
                    alt={`Thumbnail ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain mix-blend-multiply"
                  />
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 bg-surface border border-border rounded-2xl p-8 flex items-center justify-center relative bg-background/50">
            {images[activeImage] && !imgError ? (
              <img
                src={images[activeImage]}
                alt={product.title}
                onError={() => setImgError(true)}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain mix-blend-multiply max-h-[420px]"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-text-secondary">
                <Package className="w-20 h-20 text-primary/30 mb-2 stroke-[1.5]" />
                <span className="text-sm font-semibold">{product.brand || product.category}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Info & Price Card */}
        <div className="lg:col-span-6 flex flex-col">
          <div className="mb-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                {product.brand && (
                  <>
                    <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
                      {product.brand}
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

              {!product.isLegacyDemo && (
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
                  <span>{isWishlisted ? 'Wishlisted' : 'Save'}</span>
                </button>
              )}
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
            <div className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
              Current Best Price ({product.currentBestStore || bestOffer?.store || 'Store'})
            </div>
            <div className="flex items-baseline gap-3 mb-2">
              <span className="text-4xl sm:text-5xl font-bold text-text-primary tracking-tight">
                {formatPrice(product.currentBestPrice)}
              </span>
              {product.avgPrice90D > product.currentBestPrice && (
                <span className="text-base text-text-secondary line-through">
                  {formatPrice(product.avgPrice90D)}
                </span>
              )}
            </div>

            {priceDrop > 0 && (
              <div className="flex items-center gap-2 mb-5">
                <span className="flex items-center gap-1 text-sm font-bold text-success bg-success/10 px-2 py-1 rounded-md">
                  <TrendingDown className="w-4 h-4 stroke-[3]" />
                  {formatPrice(priceDrop)} below 90-day average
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
              {!product.isLegacyDemo && (
                <button
                  type="button"
                  onClick={() => setIsAlertModalOpen(true)}
                  className="flex-1 bg-primary/10 text-primary font-semibold py-3.5 px-6 rounded-xl hover:bg-primary/20 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Bell className="w-4 h-4" /> Set Price Alert
                </button>
              )}
            </div>

            {!product.isLegacyDemo && (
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
            )}
          </div>

          <div className="flex items-center gap-6 py-4 border-t border-border mt-auto">
            <div className="flex items-center gap-2 text-sm text-text-secondary">
              <ShieldCheck className="w-5 h-5 text-success" /> Verified Store Links &amp; Live Price Tracking
            </div>
          </div>
        </div>
      </div>

      {!product.isLegacyDemo && (
        <PriceAlertModal
          isOpen={isAlertModalOpen}
          onClose={() => setIsAlertModalOpen(false)}
          productId={product.id}
          productName={product.title}
          currentPrice={product.currentBestPrice}
          lowestPrice={product.lowestPrice}
        />
      )}

      {/* Price Intelligence Section */}
      <section className="pt-4">
        <h2 className="text-2xl font-bold text-text-primary mb-6">Price Intelligence &amp; History</h2>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 grid grid-cols-2 gap-4 h-fit">
            <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
              <div className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                Current Best
              </div>
              <div className="text-2xl font-bold text-text-primary">
                {formatPrice(product.currentBestPrice)}
              </div>
            </div>
            <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
              <div className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                90-Day Avg
              </div>
              <div className="text-2xl font-bold text-text-primary">
                {formatPrice(product.avgPrice90D)}
              </div>
            </div>
            <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
              <div className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                Historical Low
              </div>
              <div className="text-2xl font-bold text-success">{formatPrice(product.lowestPrice)}</div>
            </div>
            <div className="bg-surface border border-border rounded-xl p-5 shadow-sm">
              <div className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                Historical High
              </div>
              <div className="text-2xl font-bold text-text-secondary">
                {formatPrice(product.highestPrice)}
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 bg-surface border border-border rounded-2xl p-6 shadow-sm">
            <PriceChart
              priceHistory={product.priceHistory}
              currentPrice={product.currentBestPrice}
              avgPrice90D={product.avgPrice90D}
            />
          </div>
        </div>
      </section>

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
          {!product.isLegacyDemo && (
            <button
              type="button"
              onClick={() => setShowAddListing((s) => !s)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-surface hover:border-emerald-300 text-xs font-semibold text-text-primary transition-colors self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-4 h-4 text-emerald-700" />
              <span>Add Store Link</span>
            </button>
          )}
        </div>

        <MarketplaceTable stores={product.listings} bestPrice={product.currentBestPrice} />

        {/* Community / Manual Store Listing Attachment */}
        {!product.isLegacyDemo && showAddListing && (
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
    </div>
  );
}
