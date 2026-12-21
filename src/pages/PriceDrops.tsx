import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { TrendingDown, Sparkles, Loader2, Search } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import { useAuth } from '../contexts/AuthContext';
import { fetchPriceDrops, fetchWishlist } from '../lib/api';
import { dedupeTrackedPriceDrops } from '../lib/catalogUtils';

export default function PriceDrops() {
  const { user } = useAuth();

  const { data: liveDrops = [], isLoading } = useQuery({
    queryKey: ['price-drops'],
    queryFn: () => fetchPriceDrops(24),
  });

  const drops = dedupeTrackedPriceDrops(liveDrops, 40);

  const { data: wishlist = [] } = useQuery({
    queryKey: ['wishlist', user?.id],
    queryFn: fetchWishlist,
    enabled: Boolean(user),
  });

  const wishlistIds = new Set(wishlist.map((w) => w.productId));

  return (
    <div className="flex flex-col space-y-8 pb-20">
      {/* Header Banner */}
      <div className="bg-surface border border-border rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success/10 text-success text-xs font-semibold mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Live Tracked Drops</span>
          </div>
          <h1 className="text-3xl font-bold text-text-primary mb-2 flex items-center gap-3">
            Top Price Drops <TrendingDown className="w-8 h-8 text-success" />
          </h1>
          <p className="text-text-secondary text-sm sm:text-base">
            Products priced below their recorded daily best-price average from the last 90 days. A product appears here only after prices have been observed on multiple days.
          </p>
        </div>
        <div className="bg-background border border-border px-4 py-2.5 rounded-xl text-center flex-shrink-0">
          <div className="text-2xl font-bold text-emerald-700">{drops.length}</div>
          <div className="text-xs text-text-secondary font-medium">Active Drops Found</div>
        </div>
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="flex items-center justify-center py-20 text-text-secondary gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
          <span>Loading live price drops...</span>
        </div>
      ) : drops.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {drops.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              isWishlisted={wishlistIds.has(product.id)}
            />
          ))}
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-2xl p-12 text-center flex flex-col items-center">
          <TrendingDown className="w-12 h-12 text-text-secondary/40 mb-4" />
          <h2 className="text-lg font-bold text-text-primary mb-2">No price drops recorded yet</h2>
          <p className="text-sm text-text-secondary max-w-md mb-6">
            Track a product and let price checks build a real history. Drops appear after prices have been recorded on multiple days.
          </p>
          <Link
            to="/search"
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-700 text-white font-semibold rounded-xl text-sm hover:bg-emerald-800 transition-all shadow-sm"
          >
            <Search className="w-4 h-4" />
            <span>Track a Product URL</span>
          </Link>
        </div>
      )}
    </div>
  );
}
