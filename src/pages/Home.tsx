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
  ArrowUpRight,
  ScanSearch,
  X,
} from 'lucide-react';
import { useFeedHistory, useProductFeed } from '../lib/productFeed';
import { LastSearchOffers } from '../components/LastSearchOffers';
import ShoppingArt from '../components/ShoppingArt';
import ProductCard from '../components/ProductCard';
import {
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
  { label: 'Automatic checks', icon: Clock3 },
  { label: 'Price alerts', icon: BellRing },
  { label: 'Price history', icon: ChartNoAxesCombined },
  { label: 'Price drops', icon: TrendingUp },
];

export default function Home() {
  const [searchTerm, setSearchTerm] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [showElectronics, setShowElectronics] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { data: feed } = useProductFeed();
  const history = useFeedHistory();

  const { data: stats } = useQuery({
    queryKey: ['product-stats'],
    queryFn: fetchProductStats,
    staleTime: 30_000,
  });

  const { data: recentData, isError: recentFailed, refetch: retryRecent } = useQuery({
    queryKey: ['products-recent-home'],
    queryFn: () => fetchProducts({ limit: 40, sort: 'newest' }),
    staleTime: 30_000,
  });

  const { data: wishlist = [] } = useQuery({
    queryKey: ['wishlist', user?.id],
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
  const picks = feed?.products || [];
  const pickedIds = new Set(picks.map(item => item.id));
  const recentProducts = prioritizeRecentProducts(
    (recentData?.products || []).filter(item => !pickedIds.has(item.id)), 12
  );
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
    <div className="-mx-4 -mt-8 min-h-screen bg-white px-4 pb-12 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div className="mx-auto max-w-[1160px]">
        <section className="relative isolate -mx-4 grid items-center bg-[linear-gradient(110deg,#f4fbf8,#e1f8ee)] px-4 py-8 sm:mx-0 sm:mt-6 sm:rounded-[2rem] sm:p-8 md:grid-cols-[55%_45%] lg:px-14 lg:py-10">
          <div className="home-intro relative z-10 min-w-0">
            <div className="mb-4 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.14em] text-emerald-800 sm:text-xs">
              <ScanSearch className="h-4 w-4" /> Price comparison for India
            </div>
            <h1 className="text-[clamp(1.5rem,7.6vw,3rem)] font-bold leading-[1.06] tracking-[-.055em] text-[#0b132b] md:text-[clamp(2.5rem,5vw,4.25rem)]">
              Compare prices.<br /><span className="text-emerald-700">Buy smarter.</span>
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-600 sm:text-base lg:text-lg">
              Search across Indian stores, check price history and get alerts when prices drop.
            </p>

            <form
              onSubmit={handleSearch}
              className="mt-6 flex w-full items-center rounded-2xl border border-emerald-900/10 bg-white p-1.5 shadow-[0_8px_28px_-10px_#064e3b40] transition-shadow focus-within:ring-2 focus-within:ring-emerald-600 sm:p-2"
            >
              <input
                aria-label="Search products or paste a product link"
                type="search"
                disabled={tracking}
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  if (trackError) setTrackError('');
                }}
                placeholder="Search or paste link"
                className="min-w-0 flex-1 bg-transparent px-2 py-2.5 text-base text-slate-900 outline-none placeholder:text-slate-500 sm:px-5"
              />
              <button
                type="submit"
                aria-label={tracking ? 'Fetching price' : isUrlDetected ? 'Track and compare' : 'Search prices'}
                disabled={tracking}
                className="flex shrink-0 items-center gap-2 rounded-xl bg-emerald-700 px-3 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 disabled:opacity-70 sm:px-5 cursor-pointer"
              >
                {tracking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="hidden lg:inline">Fetching live price...</span>
                    <span className="hidden min-[500px]:inline lg:hidden">Tracking…</span>
                  </>
                ) : isUrlDetected ? (
                  <>
                    <Link2 className="h-4 w-4" />
                    <span className="hidden lg:inline">Track &amp; Compare</span>
                    <span className="hidden min-[500px]:inline lg:hidden">Track</span>
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" />
                    <span className="hidden lg:inline">Search Prices</span>
                    <span className="hidden min-[500px]:inline lg:hidden">Search</span>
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
                <span className="min-w-0 break-words">{trackError}</span>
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

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 sm:text-sm">
              <span className="hidden min-[400px]:inline text-slate-500">Explore</span>
              {['Smartphones', 'Laptops', 'Headphones'].map(name => (
                <Link key={name} to={'/search?category=' + name.toLowerCase()} className="font-medium hover:text-emerald-700 hover:underline">{name}</Link>
              ))}
            </div>
          </div>
          <div className="absolute right-0 top-12 w-[30%] max-w-[150px] sm:right-4 md:static md:w-full md:max-w-none">
            <ShoppingArt />
          </div>
        </section>

        <div id="features" className="grid grid-cols-2 gap-x-2 gap-y-4 border-b border-slate-200 py-6 md:grid-cols-4 md:py-7">
          {capabilities.map(({ label, icon: Icon }) => (
            <div key={label} className="flex items-center justify-center gap-2 text-xs font-medium text-slate-700 sm:text-sm md:border-r md:border-slate-200 md:last:border-r-0">
              <Icon className="h-4 w-4 shrink-0 text-emerald-700 sm:h-5 sm:w-5" />{label}
            </div>
          ))}
        </div>

        {feed && (picks.length > 0 || feed.hasActivity) && (
          <section className="mt-8" aria-labelledby="for-you-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="for-you-heading" className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
                  {feed.personalized ? 'For you' : 'Explore Across Categories'}
                </h2>
                <p className="text-xs text-slate-600">
                  {feed.personalized
                    ? 'Picked from your recent activity'
                    : 'Discover in-stock products from Indian stores'}
                  {!user && feed.hasActivity && ' · Activity saved on this browser'}
                </p>
              </div>
              {feed.hasActivity && <button type="button" disabled={history.isPending}
                onClick={() => history.mutate(null)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold text-slate-600 hover:bg-emerald-50 hover:text-emerald-700">
                <RotateCcw size={14} /> {history.isPending ? 'Updating…' : 'Reset Feed'}
              </button>}
            </div>
            {history.isError && <p role="alert" className="mt-2 text-sm text-rose-700">Couldn’t update your feed. Please try again.</p>}
            {feed.topics.length > 0 && <div className="mt-4 flex flex-wrap gap-2">
              {feed.topics.slice(0, 4).map(topic => (
                <Link key={topic} to={'/search?q=' + encodeURIComponent(topic)}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800 hover:border-emerald-400">
                  <Search size={14} className="shrink-0" /><span className="truncate">{topic}</span>
                </Link>
              ))}
            </div>}
            {!feed.personalized && feed.topics[0] && <LastSearchOffers topic={feed.topics[0]} />}
            {picks.length > 0 && (
              <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {picks.map(product => (
                  <ProductCard key={`${user?.id || 'guest'}:${product.id}`} product={product} isWishlisted={wishlistIds.has(product.id)} />
                ))}
              </div>
            )}
          </section>
        )}

        <section id="categories" className="pt-8">
          <div className="mb-5 flex items-center justify-between gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">Shop by category</h2>
            <Link to="/categories" className="flex shrink-0 items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline">
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="home-categories grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[ELECTRONICS_CATEGORY, ...OTHER_CATEGORIES].map((category) => {
              const electronics = category.id === 'electronics';
              const count = electronics ? electronicsCount : categoryCounts[category.id];
              const Arrow = electronics ? (showElectronics ? ChevronUp : ChevronDown) : ArrowUpRight;
              const className = 'group relative rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-emerald-400 hover:shadow-md focus-visible:ring-2 focus-visible:ring-emerald-600 motion-safe:transition-all motion-safe:hover:-translate-y-1 sm:p-5';
              const content = (
                <>
                  <span className="mb-4 flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-700 group-hover:text-white">
                    <category.icon className="size-5" strokeWidth={1.8} />
                  </span>
                  <Arrow className="absolute right-3 top-4 size-4 text-slate-400 group-hover:text-emerald-700" />
                  <span className="block text-sm font-semibold text-slate-900">{category.name}</span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {electronics ? `${ELECTRONICS_CATEGORIES.length} categories` : count > 0 ? `${count} tracked` : 'Explore stores'}
                  </span>
                </>
              );
              return electronics ? (
                <button type="button" key={category.id} aria-expanded={showElectronics} className={className + ' aria-expanded:border-emerald-600 aria-expanded:bg-emerald-50'}
                  onClick={() => {
                    if (!showElectronics) history.mutate({ type: 'category', topic: category.id });
                    setShowElectronics(open => !open);
                  }}>
                  {content}
                </button>
              ) : (
                <Link key={category.id} to={'/search?category=' + category.id} className={className}>{content}</Link>
              );
            })}

          {showElectronics && (
            <div className="col-span-full row-start-2 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5">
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
          </div>
        </section>

        {(!picks.length || recentProducts.length > 0 || recentFailed) && (
          <section className="mt-10">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-950">Recently Tracked Products</h2>
                <p className="text-xs text-slate-600">
                  Live store listings and prices saved by product tracking
                </p>
              </div>
              <Link
                to="/search"
                className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline"
              >
                <span>View all</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            {recentFailed && !recentData ? (
              <button type="button" className="rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700" onClick={() => void retryRecent()}>
                Couldn’t load tracked products. Try again
              </button>
            ) : recentProducts.length > 0 ? (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {recentProducts.map((product) => (
                  <ProductCard
                    key={`${user?.id || 'guest'}:${product.id}`}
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
        )}
      </div>
    </div>
  );
}
