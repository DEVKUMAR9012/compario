import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Clock3,
  BellRing,
  ChartNoAxesCombined,
  TrendingUp,
  Loader2,
  Link2,
  RotateCcw,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Layers,
  X,
} from 'lucide-react';
import ProductCard from '../components/ProductCard';
import {
  CATEGORIES,
  ELECTRONICS_CATEGORIES,
  ELECTRONICS_CATEGORY,
  OTHER_CATEGORIES,
} from '../data/categories';
import { useAuth } from '../contexts/AuthContext';
import { getCatalogStats, prioritizeRecentProducts } from '../lib/catalogUtils';
import {
  extractApiError,
  fetchProducts,
  fetchProductStats,
  fetchWishlist,
  looksLikeShoppingUrl,
  trackProductUrl,
} from '../lib/api';

const capabilities = [
  { label: 'Scheduled Price Checks', icon: Clock3 },
  { label: 'Price Alerts', icon: BellRing },
  { label: 'Recorded Price History', icon: ChartNoAxesCombined },
  { label: 'Price Drop Tracking', icon: TrendingUp },
];

export default function Home() {
  const [searchTerm, setSearchTerm] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [showElectronics, setShowElectronics] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const { data: stats } = useQuery({
    queryKey: ['product-stats'],
    queryFn: fetchProductStats,
    staleTime: 30_000,
  });

  const { data: recentData } = useQuery({
    queryKey: ['products-recent-home'],
    queryFn: () => fetchProducts({ limit: 40, sort: 'newest' }),
    staleTime: 30_000,
  });

  const { data: wishlist = [] } = useQuery({
    queryKey: ['wishlist'],
    queryFn: fetchWishlist,
    enabled: Boolean(user),
  });

  const wishlistIds = new Set(wishlist.map((w) => w.productId));
  const catalogStats = getCatalogStats(stats);
  const categoryCounts = catalogStats.categoryCounts;
  const electronicsCount = ELECTRONICS_CATEGORIES.reduce(
    (sum, cat) => sum + (categoryCounts[cat.id] || 0),
    0
  );
  const recentProducts = prioritizeRecentProducts(recentData?.products || [], 12);
  const isUrlDetected = looksLikeShoppingUrl(searchTerm);

  const submitUrlTrack = async (rawUrl: string) => {
    setTrackError('');
    setTracking(true);
    try {
      const res = await trackProductUrl(rawUrl, { autoCompare: false });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['products-recent-home'] });
      queryClient.invalidateQueries({ queryKey: ['product-stats'] });
      navigate(`/product/${res.product.slug || res.product.id}?autoCompare=1`);
    } catch (err) {
      const info = extractApiError(
        err,
        'Could not extract price from this URL. Try another product link or search by name.'
      );
      setTrackError(info.message);
    } finally {
      setTracking(false);
    }
  };

  const handleSearch = async (event: React.FormEvent) => {
    event.preventDefault();
    const raw = searchTerm.trim();
    setTrackError('');

    if (!raw) {
      navigate('/search');
      return;
    }

    if (looksLikeShoppingUrl(raw)) {
      await submitUrlTrack(raw);
      return;
    }

    navigate(`/search?q=${encodeURIComponent(raw)}`);
  };

  return (
    <div className="-mx-4 -mt-8 min-h-[calc(100vh-5rem)] bg-[#f7fbfa] px-4 pb-12 pt-1 sm:-mx-6 sm:px-6 sm:pt-2 lg:-mx-8 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <section className="mx-auto flex max-w-3xl flex-col items-center px-3 pb-7 pt-5 text-center sm:pb-8 sm:pt-7">
          <h1 className="max-w-3xl text-4xl font-bold leading-[1.08] text-slate-950 sm:text-5xl">
            Know the price.<br />Make the smarter choice.
          </h1>

          <form
            onSubmit={handleSearch}
            className="mt-5 flex w-full items-center rounded-full border border-slate-200 bg-white p-1.5 shadow-[0_10px_24px_rgba(15,23,42,0.10)] sm:mt-6"
          >
            <input
              type="text"
              value={searchTerm}
              onChange={(event) => {
                setSearchTerm(event.target.value);
                if (trackError) setTrackError('');
              }}
              placeholder="Search anything (phones, bikes, cars, shoes) or paste any product URL..."
              className="min-w-0 flex-1 bg-transparent px-4 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-500 sm:px-5"
            />
            <button
              type="submit"
              disabled={tracking}
              className="flex shrink-0 items-center gap-2 rounded-full bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 disabled:opacity-70 sm:px-5 cursor-pointer"
            >
              {tracking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="hidden sm:inline">Fetching live price...</span>
                  <span className="sm:hidden">Tracking...</span>
                </>
              ) : isUrlDetected ? (
                <>
                  <Link2 className="h-4 w-4" />
                  <span className="hidden sm:inline">Track &amp; Compare</span>
                  <span className="sm:hidden">Track</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span className="hidden sm:inline">Search Prices</span>
                  <span className="sm:hidden">Search</span>
                </>
              )}
            </button>
          </form>

          {isUrlDetected && !trackError && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-medium text-emerald-800">
              <Link2 className="h-3.5 w-3.5 text-emerald-700" />
              <span>
                {tracking
                  ? 'Fetching live price...'
                  : 'Product URL detected — will fetch live price'}
              </span>
            </div>
          )}

          {trackError && (
            <div
              role="alert"
              className="mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-left text-xs font-medium text-red-700"
            >
              <span>{trackError}</span>
              <button
                type="button"
                onClick={() => submitUrlTrack(searchTerm.trim())}
                disabled={tracking || !isUrlDetected}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            </div>
          )}

          <div id="features" className="mt-4 flex flex-wrap justify-center gap-2">
            {capabilities.map(({ label, icon: Icon }) => (
              <div
                key={label}
                className="flex items-center gap-2 rounded-full border border-emerald-100 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm"
              >
                <Icon className="h-3.5 w-3.5 text-emerald-700" />
                {label}
              </div>
            ))}
          </div>
        </section>

        <section id="categories" className="mx-auto max-w-5xl">
          <div className="mb-4 flex flex-col items-center text-center">
            <h2 className="text-2xl font-bold text-slate-950">Explore Categories</h2>
            <p className="mt-1 text-xs text-slate-500">
              Click Electronics to browse all {ELECTRONICS_CATEGORIES.length} tech categories or pick any category below
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setShowElectronics((prev) => !prev)}
              aria-expanded={showElectronics}
              className={`group flex min-h-28 flex-col justify-between rounded-xl border p-5 text-left transition-all duration-200 cursor-pointer ${
                showElectronics
                  ? 'border-emerald-500 bg-emerald-50/60 shadow-md ring-2 ring-emerald-500/20'
                  : 'border-emerald-200 bg-white shadow-sm hover:-translate-y-0.5 hover:border-emerald-400 hover:shadow-md'
              }`}
            >
              <div className="mb-4 flex items-start justify-between gap-2">
                <ELECTRONICS_CATEGORY.icon
                  className="h-7 w-7 text-emerald-700 transition-transform duration-200 group-hover:scale-105"
                  strokeWidth={1.8}
                />
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <span>{ELECTRONICS_CATEGORIES.length} items</span>
                  {showElectronics ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </span>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-950">Electronics</p>
                <p className="mt-1 text-xs font-medium text-slate-600">
                  {electronicsCount > 0
                    ? `${electronicsCount} product${electronicsCount === 1 ? '' : 's'} tracked`
                    : 'Phones, laptops, TVs & more'}
                </p>
              </div>
            </button>

            {OTHER_CATEGORIES.map((category) => {
              const count = categoryCounts[category.id] || 0;
              const isActive = count > 0;
              return (
                <Link
                  key={category.id}
                  to={`/search?category=${category.id}`}
                  className={`group min-h-28 rounded-xl border p-5 transition-all duration-200 ${
                    isActive
                      ? 'border-slate-200 bg-white shadow-sm hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md'
                      : 'border-slate-200/80 bg-white/80 opacity-85 hover:border-emerald-200 hover:opacity-100 hover:shadow-sm'
                  }`}
                >
                  <category.icon
                    className={`mb-4 h-7 w-7 transition-transform duration-200 ${
                      isActive
                        ? 'text-emerald-700 group-hover:scale-105'
                        : 'text-emerald-700/70 group-hover:text-emerald-700'
                    }`}
                    strokeWidth={1.8}
                  />
                  <p className={`text-sm font-semibold ${isActive ? 'text-slate-900' : 'text-slate-700'}`}>
                    {category.name}
                  </p>
                  <p className={`mt-1 text-xs ${isActive ? 'font-medium text-slate-600' : 'text-slate-500'}`}>
                    {isActive ? `${count} product${count === 1 ? '' : 's'} tracked` : 'Browse live stores'}
                  </p>
                </Link>
              );
            })}

            <Link
              to="/categories"
              className="group min-h-28 rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
            >
              <Layers
                className="mb-4 h-7 w-7 text-emerald-700 transition-transform duration-200 group-hover:scale-105"
                strokeWidth={1.8}
              />
              <p className="text-sm font-semibold text-slate-900">All Categories</p>
              <p className="mt-1 text-xs font-medium text-slate-600">
                {catalogStats.total > 0
                  ? `${catalogStats.total} products total`
                  : `View all ${CATEGORIES.length} categories`}
              </p>
            </Link>
          </div>

          {showElectronics && (
            <div className="mt-4 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <ELECTRONICS_CATEGORY.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-950 sm:text-base">
                      All Electronics ({ELECTRONICS_CATEGORIES.length} Categories)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Pick a tech subcategory or explore all electronics together
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    to="/search?category=electronics"
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                  >
                    <span>Browse All Electronics</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setShowElectronics(false)}
                    aria-label="Close electronics categories"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {ELECTRONICS_CATEGORIES.map((category) => {
                  const count = categoryCounts[category.id] || 0;
                  const isActive = count > 0;
                  return (
                    <Link
                      key={category.id}
                      to={`/search?category=${category.id}`}
                      className={`group rounded-xl border p-3.5 transition-all duration-200 ${
                        isActive
                          ? 'border-slate-200 bg-white shadow-sm hover:border-emerald-300 hover:shadow-md'
                          : 'border-slate-200/80 bg-slate-50/60 hover:border-emerald-200 hover:bg-white'
                      }`}
                    >
                      <category.icon
                        className={`mb-2.5 h-5 w-5 transition-transform duration-200 ${
                          isActive
                            ? 'text-emerald-700 group-hover:scale-105'
                            : 'text-emerald-700/70 group-hover:text-emerald-700'
                        }`}
                        strokeWidth={1.8}
                      />
                      <p className="text-xs font-semibold text-slate-900 sm:text-sm">
                        {category.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {isActive
                          ? `${count} product${count === 1 ? '' : 's'} tracked`
                          : 'Browse live stores'}
                      </p>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <section className="mx-auto mt-12 max-w-5xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-950">Recently Tracked Products</h2>
                <p className="text-xs text-slate-600">
                  Live store listings and prices saved by product tracking
                </p>
              </div>
              <Link
                to="/search"
                className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline"
              >
                <span>View all</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            {recentProducts.length > 0 ? (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {recentProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    isWishlisted={wishlistIds.has(product.id)}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center">
                <p className="font-semibold text-slate-900">
                  {recentData ? 'No products have been tracked yet.' : 'Loading tracked products…'}
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  Search live store results or paste a product URL to start a real price history.
                </p>
                <Link
                  to="/search"
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Search live products <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}
          </section>
      </div>
    </div>
  );
}
