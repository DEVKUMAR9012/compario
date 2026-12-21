import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TrendingDown, Heart } from 'lucide-react';
import LogoBadge from './LogoBadge';
import ProductImage from './ProductImage';
import { getBrandLogo, getStoreLogo } from '../lib/logos';
import { useAuth } from '../contexts/AuthContext';
import { toggleWishlist } from '../lib/api';
import { getPriceHistoryReadiness } from '../lib/priceHistory';
import { isExcludedInternationalStoreUrl } from '../lib/indianStores';
import type { TrackedProduct } from '../types/trackedProduct';

interface ProductCardProps {
  product: TrackedProduct;
  isWishlisted?: boolean;
}

export default function ProductCard({ product, isWishlisted = false }: ProductCardProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [optimisticWishlist, setOptimisticWishlist] = useState<boolean | null>(null);

  const activeWishlisted = optimisticWishlist !== null ? optimisticWishlist : isWishlisted;

  const wishlistMutation = useMutation({
    mutationFn: () => toggleWishlist(product.id),
    onMutate: () => {
      setOptimisticWishlist(!activeWishlisted);
    },
    onSuccess: (data) => {
      setOptimisticWishlist(data.wishlisted);
      if (data.wishlisted) queryClient.invalidateQueries({ queryKey: ['products', 'feed', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['wishlist'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: () => {
      setOptimisticWishlist(null);
    },
  });

  const handleToggleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate('/login');
      return;
    }
    if (!wishlistMutation.isPending) {
      wishlistMutation.mutate();
    }
  };

  const formatPrice = (price: number) => `₹${Number(price || 0).toLocaleString('en-IN')}`;
  const detailPath = `/product/${product.slug || product.id}`;
  const storeCount = new Set(
    (product.listings || [])
      .filter((listing) => !isExcludedInternationalStoreUrl(listing.canonicalUrl || listing.url))
      .map((listing) => listing.store)
  ).size;
  const bestStoreLogo = getStoreLogo(product.currentBestStore, product.listings?.[0]?.url);
  const brandLogo = getBrandLogo(product.brand);
  const historyReadiness = getPriceHistoryReadiness(product.priceHistory || []);
  const hasAverage = historyReadiness.hasMultipleDays && product.avgPrice90D > 0;
  const hasDrop =
    hasAverage &&
    product.priceDropPercentage > 0 &&
    product.avgPrice90D > product.currentBestPrice;
  const averageLabel = historyReadiness.coversNinetyDays ? '90D Avg' : 'Tracked Avg';

  return (
    <div className="group relative bg-surface border border-border rounded-xl p-4 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-primary/5 hover:border-primary/20 flex flex-col h-full">
      {/* Wishlist Button */}
      <button
        type="button"
        onClick={handleToggleWishlist}
        className={`absolute top-3 right-3 p-2 rounded-full transition-colors z-10 cursor-pointer ${
          activeWishlisted
            ? 'text-danger bg-danger/10'
            : 'text-text-secondary hover:text-danger hover:bg-danger/5'
        }`}
        title={activeWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
      >
        <Heart className={`w-4 h-4 ${activeWishlisted ? 'fill-danger' : ''}`} />
      </button>

      {/* Image */}
      <Link
        to={detailPath}
        className="block relative aspect-[4/3] w-full mb-4 rounded-lg overflow-hidden flex items-center justify-center p-4 bg-background/50"
      >
        <ProductImage
          src={product.image}
          alt={product.title}
          fallbackLabel={product.brand || product.currentBestStore || 'Compario'}
          className="w-full h-full rounded-lg object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-105"
          iconClassName="w-12 h-12 stroke-[1.5] text-primary/40 mb-1"
          labelClassName="text-xs font-medium text-text-secondary"
        />
      </Link>

      {/* Content */}
      <div className="flex flex-col flex-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary uppercase tracking-wider mb-1">
          {brandLogo && <LogoBadge src={brandLogo} alt={product.brand} size="sm" showFallbackIcon={false} />}
          <span>{product.brand || product.category}</span>
        </div>
        <Link to={detailPath} className="block">
          <h3 className="font-medium text-text-primary leading-tight mb-2 line-clamp-2 hover:text-primary transition-colors text-sm sm:text-base">
            {product.title}
          </h3>
        </Link>

        {/* Store Badge */}
        <div className="flex min-w-0 items-center gap-1.5 mb-3 text-xs text-text-secondary whitespace-nowrap">
          <LogoBadge src={bestStoreLogo} alt={product.currentBestStore || 'Online Store'} size="sm" />
          <span className="min-w-0 truncate font-medium text-text-primary">
            {product.currentBestStore || 'Online Store'}
          </span>
          <span className="shrink-0">· {product.trackCount || 1} tracking</span>
        </div>

        <div className="mt-auto">
          {/* Price Area */}
          <div className="flex items-end gap-2 mb-1">
            <span className="text-xl font-bold text-text-primary">
              {formatPrice(product.currentBestPrice)}
            </span>
            {hasDrop && (
              <span className="flex items-center gap-0.5 text-xs font-bold text-success bg-success/10 px-1.5 py-0.5 rounded mb-1">
                <TrendingDown className="w-3 h-3 stroke-[3]" />
                {product.priceDropPercentage}%
              </span>
            )}
          </div>

          <div className="text-xs text-text-secondary mb-1">
            {storeCount > 1
              ? `Best across ${storeCount} stores`
              : storeCount === 1
                ? '1 store tracked'
                : 'No Indian stores tracked'}
          </div>

          {hasAverage && (
            <div className="text-xs text-text-secondary mb-4">
              {averageLabel}{' '}
              <span className={hasDrop ? 'line-through' : ''}>
                {formatPrice(product.avgPrice90D)}
              </span>
            </div>
          )}

          <Link
            to={detailPath}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg font-medium text-sm text-emerald-700 bg-emerald-50 hover:bg-emerald-700 hover:text-white transition-all border border-transparent hover:border-emerald-700/20"
          >
            Compare Prices
          </Link>
        </div>
      </div>
    </div>
  );
}
