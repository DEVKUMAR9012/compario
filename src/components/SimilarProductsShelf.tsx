import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight, Loader2, RefreshCw } from 'lucide-react';
import ProductCard from './ProductCard';
import { fetchSimilarProducts } from '../lib/api';
import type { TrackedProduct } from '../types/trackedProduct';

interface SimilarProductsShelfProps {
  product: TrackedProduct;
  wishlistIds: Set<string>;
}

export default function SimilarProductsShelf({
  product,
  wishlistIds,
}: SimilarProductsShelfProps) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const autoForceCooldownRef = useRef<number>(0);

  const [extraProducts, setExtraProducts] = useState<TrackedProduct[]>([]);
  const [localPage, setLocalPage] = useState(1);
  const [discoverPage, setDiscoverPage] = useState(1);
  const [hasMoreLocalState, setHasMoreLocalState] = useState<boolean | null>(null);
  const [hasMoreDiscover, setHasMoreDiscover] = useState(true);
  const [autoLoadsUsed, setAutoLoadsUsed] = useState(0);

  const { data: initialData, isLoading } = useQuery({
    queryKey: ['similar-products', product.id],
    queryFn: () => fetchSimilarProducts(product.id, { limit: 4, page: 1 }),
    staleTime: 60_000,
  });

  const loadMoreMutation = useMutation({
    mutationFn: ({ nextPage, forceDiscover }: { nextPage: number; forceDiscover: boolean }) =>
      fetchSimilarProducts(product.id, {
        limit: 4,
        page: nextPage,
        ...(forceDiscover ? { discoverPage } : {}),
      }),
    onSuccess: (res, vars) => {
      setLocalPage(vars.nextPage);
      setHasMoreLocalState(res.hasMoreLocal);
      if (vars.forceDiscover) {
        setDiscoverPage((p) => p + 1);
        if (res.products.length === 0) {
          setHasMoreDiscover(false);
        }
      }
      if (res.products.length > 0) {
        setExtraProducts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.products.filter((p) => !seen.has(p.id))];
        });
      }
    },
  });

  const items = useMemo(() => {
    const merged = [...(initialData?.products || []), ...extraProducts];
    const seen = new Set<string>([product.id]);
    return merged.filter((item) => {
      if (!item?.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [initialData?.products, extraProducts, product.id]);

  const hasMoreLocal =
    hasMoreLocalState !== null ? hasMoreLocalState : Boolean(initialData?.hasMoreLocal);

  const { mutate: triggerLoadMore, isPending: isLoadingMore } = loadMoreMutation;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting || isLoading || isLoadingMore) return;

        if (hasMoreLocal) {
          triggerLoadMore({ nextPage: localPage + 1, forceDiscover: false });
          return;
        }

        const now = Date.now();
        if (
          hasMoreDiscover &&
          autoLoadsUsed < 2 &&
          now - autoForceCooldownRef.current > 2500
        ) {
          autoForceCooldownRef.current = now;
          setAutoLoadsUsed((c) => c + 1);
          triggerLoadMore({ nextPage: localPage + 1, forceDiscover: true });
        }
      },
      { rootMargin: '180px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [
    hasMoreLocal,
    hasMoreDiscover,
    localPage,
    autoLoadsUsed,
    isLoading,
    isLoadingMore,
    triggerLoadMore,
  ]);

  const categorySlug = (product.category || 'general').toLowerCase();

  return (
    <section className="pt-6 border-t border-border">
      <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-text-primary mb-1">
            Similar {product.category || 'Products'}
          </h2>
          <p className="text-sm text-text-secondary">
            Scroll to discover comparable alternatives and live prices across Indian stores
          </p>
        </div>
        <Link
          to={`/search?category=${encodeURIComponent(categorySlug)}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline self-start sm:self-auto"
        >
          <span>Browse All {product.category}</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-text-secondary gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
          <span>Loading similar {product.category.toLowerCase()}...</span>
        </div>
      ) : items.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-6">
          {items.map((item) => (
            <ProductCard
              key={item.id}
              product={item}
              isWishlisted={wishlistIds.has(item.id)}
            />
          ))}
        </div>
      ) : null}

      <div
        ref={sentinelRef}
        className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-border bg-surface/70 px-5 py-5 text-center"
      >
        {isLoadingMore ? (
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
            <span>Loading more similar {product.category.toLowerCase()}...</span>
          </div>
        ) : (
          <>
            <p className="text-xs text-text-secondary">
              {items.length > 0
                ? `Showing ${items.length} similar ${product.category.toLowerCase()}`
                : 'Discover similar products in this category'}
            </p>
            <button
              type="button"
              onClick={() =>
                triggerLoadMore({
                  nextPage: hasMoreLocal ? localPage + 1 : localPage,
                  forceDiscover: !hasMoreLocal,
                })
              }
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                {hasMoreLocal
                  ? 'Load More Similar Products'
                  : `Fetch More Similar ${product.category || 'Products'}`}
              </span>
            </button>
          </>
        )}
      </div>
    </section>
  );
}
