import { normalizeQuery } from '../../shared/searchText.js';
import type { CatalogStats, TrackedProduct } from '../types/trackedProduct';
import { ELECTRONICS_CATEGORY_IDS } from '../data/categories';
import { getDailyBestPriceHistory } from './priceHistory';

function normalizeTitleKey(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function slugifyCategory(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getCatalogStats(stats?: CatalogStats): CatalogStats {
  return stats || { total: 0, categoryCounts: {}, brands: [], stores: [] };
}

export interface FilterProductsOptions {
  liveProducts: TrackedProduct[];
  q?: string;
  category?: string;
  brands?: string[];
  stores?: string[];
  minPrice?: string | number;
  maxPrice?: string | number;
  onlyDrops?: boolean;
  sort?: 'relevance' | 'price-asc' | 'price-desc' | 'drop-desc' | 'popular';
  page?: number;
  limit?: number;
}

export function filterAndPaginateProducts({
  liveProducts,
  q = '',
  category = 'all',
  brands = [],
  stores = [],
  minPrice,
  maxPrice,
  onlyDrops = false,
  sort = 'relevance',
  page = 1,
  limit = 20,
}: FilterProductsOptions): {
  products: TrackedProduct[];
  total: number;
  page: number;
  totalPages: number;
  liveCount: number;
} {
  const tokens = normalizeQuery(q).split(/\s+/).filter(Boolean);
  const categoryKey = category && category !== 'all' ? category.trim().toLowerCase() : '';
  const categorySlug = categoryKey ? slugifyCategory(categoryKey) : '';
  const brandSet = new Set(brands.map((brand) => brand.toLowerCase()));
  const storeSet = new Set(stores.map((store) => store.toLowerCase()));
  const min = minPrice !== undefined && minPrice !== '' ? Number(minPrice) : null;
  const max = maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : null;

  const seenProductIds = new Set<string>();
  const filtered = liveProducts.filter((product) => {
    if (!product.id || seenProductIds.has(product.id)) return false;
    seenProductIds.add(product.id);
    if (categorySlug === 'electronics') {
      const prodSlug = slugifyCategory(product.category);
      if (prodSlug !== 'electronics' && !ELECTRONICS_CATEGORY_IDS.has(prodSlug)) {
        return false;
      }
    } else if (
      categorySlug &&
      slugifyCategory(product.category) !== categorySlug &&
      product.category.toLowerCase() !== categoryKey
    ) {
      return false;
    }
    if (brandSet.size > 0 && !brandSet.has(product.brand.toLowerCase())) return false;
    if (storeSet.size > 0 && !product.listings.some((listing) => storeSet.has(listing.store.toLowerCase()))) {
      return false;
    }
    if (min !== null && Number.isFinite(min) && product.currentBestPrice < min) return false;
    if (max !== null && Number.isFinite(max) && product.currentBestPrice > max) return false;
    if (onlyDrops) {
      const hasMultipleDays = getDailyBestPriceHistory(product.priceHistory || []).length >= 2;
      if (
        !hasMultipleDays ||
        !(product.priceDropPercentage > 0 && product.avgPrice90D > product.currentBestPrice)
      ) {
        return false;
      }
    }
    if (tokens.length > 0) {
      const haystack = normalizeQuery([
        product.title,
        product.brand,
        product.category,
        ...Object.values(product.specs || {}),
        ...product.listings.map((listing) => listing.store),
      ].join(' '));
      if (!tokens.every((token) => haystack.includes(token))) return false;
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    switch (sort) {
      case 'price-asc':
        return a.currentBestPrice - b.currentBestPrice;
      case 'price-desc':
        return b.currentBestPrice - a.currentBestPrice;
      case 'drop-desc':
        return (b.priceDropPercentage || 0) - (a.priceDropPercentage || 0);
      case 'popular':
        return (b.trackCount || 0) - (a.trackCount || 0);
      case 'relevance':
      default: {
        if (tokens.length > 0) {
          const joined = tokens.join(' ');
          const aMatch = a.title.toLowerCase().includes(joined) ? 1 : 0;
          const bMatch = b.title.toLowerCase().includes(joined) ? 1 : 0;
          if (aMatch !== bMatch) return bMatch - aMatch;
        }
        return (b.trackCount || 0) - (a.trackCount || 0);
      }
    }
  });

  const safeLimit = Math.max(1, Math.floor(limit));
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.max(1, Math.min(totalPages, Math.floor(page)));
  const start = (safePage - 1) * safeLimit;

  return {
    products: sorted.slice(start, start + safeLimit),
    total,
    page: safePage,
    totalPages,
    liveCount: liveProducts.length,
  };
}

export function prioritizeRecentProducts(products: TrackedProduct[], limit = 12): TrackedProduct[] {
  const unique: TrackedProduct[] = [];
  const seenTitles = new Set<string>();
  for (const product of products) {
    const key = normalizeTitleKey(product.title);
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    unique.push(product);
  }

  const categories = new Set<string>();
  const diverse: TrackedProduct[] = [];
  const remaining: TrackedProduct[] = [];
  for (const product of unique) {
    const category = product.category.toLowerCase();
    if (!categories.has(category)) {
      categories.add(category);
      diverse.push(product);
    } else {
      remaining.push(product);
    }
  }

  return [...diverse, ...remaining].slice(0, Math.max(0, limit));
}

export function dedupeTrackedPriceDrops(
  products: TrackedProduct[],
  limit = 40
): TrackedProduct[] {
  const seenTitles = new Set<string>();
  const unique = products.filter((product) => {
    const key = normalizeTitleKey(product.title);
    const hasMultipleDays = getDailyBestPriceHistory(product.priceHistory || []).length >= 2;
    if (
      seenTitles.has(key) ||
      !hasMultipleDays ||
      !(product.priceDropPercentage > 0 && product.avgPrice90D > product.currentBestPrice)
    ) {
      return false;
    }
    seenTitles.add(key);
    return true;
  });
  return unique.slice(0, Math.max(0, limit));
}
