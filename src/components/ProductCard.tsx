import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TrendingDown, Heart, Package, Store } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { toggleWishlist } from '../lib/api';
import type { TrackedProduct } from '../types/trackedProduct';

interface ProductCardProps {
  product: TrackedProduct;
  isWishlisted?: boolean;
}

export default function ProductCard({ product, isWishlisted = false }: ProductCardProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [imgError, setImgError] = useState(false);
  const [optimisticWishlist, setOptimisticWishlist] = useState<boolean | null>(null);

  const activeWishlisted = optimisticWishlist !== null ? optimisticWishlist : isWishlisted;

  const wishlistMutation = useMutation({
    mutationFn: () => toggleWishlist(product.id),
    onMutate: () => {
      setOptimisticWishlist(!activeWishlisted);
    },
    onSuccess: (data) => {
      setOptimisticWishlist(data.wishlisted);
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
  const storeCount = product.listings?.length || 0;
  const hasDrop = product.priceDropPercentage > 0 && product.avgPrice90D > product.currentBestPrice;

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
        {product.image && !imgError ? (
          <img
            src={product.image}
            alt={product.title}
            onError={() => setImgError(true)}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-text-secondary">
            <Package className="w-12 h-12 stroke-[1.5] text-primary/40 mb-1" />
            <span className="text-xs font-medium">{product.brand || product.currentBestStore || 'Compario'}</span>
          </div>
        )}
      </Link>

      {/* Content */}
      <div className="flex flex-col flex-1">
        <div className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-1">
          {product.brand || product.category}
        </div>
        <Link to={detailPath} className="block">
          <h3 className="font-medium text-text-primary leading-tight mb-2 line-clamp-2 hover:text-primary transition-colors text-sm sm:text-base">
            {product.title}
          </h3>
        </Link>

        {/* Store Badge */}
        <div className="flex items-center gap-1.5 mb-3 text-xs text-text-secondary">
          <Store className="w-3.5 h-3.5 text-primary" />
          <span className="font-medium text-text-primary">
            {product.currentBestStore || 'Online Store'}
          </span>
          <span>• {product.trackCount || 1} tracking</span>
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
            Lowest across {storeCount} {storeCount === 1 ? 'store' : 'stores'}
          </div>

          {product.avgPrice90D > 0 && (
            <div className="text-xs text-text-secondary mb-4">
              90D Avg{' '}
              <span className={hasDrop ? 'line-through' : ''}>
                {formatPrice(product.avgPrice90D)}
              </span>
            </div>
          )}

          <Link
            to={detailPath}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg font-medium text-sm text-primary bg-primary/5 hover:bg-primary hover:text-white transition-all border border-transparent hover:border-primary/20"
          >
            Compare Prices
          </Link>
        </div>
      </div>
    </div>
  );
}
