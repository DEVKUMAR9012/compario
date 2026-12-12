export interface StoreListing {
  id?: string;
  store: string;
  url: string;
  canonicalUrl: string;
  affiliateUrl?: string;
  price: number;
  mrp?: number;
  currency: string;
  inStock: boolean;
  seller: string;
  shipping: string;
  lastCheckedAt: string | null;
}

export interface PriceHistoryPoint {
  price: number;
  store: string;
  recordedAt: string;
}

export interface TrackedProduct {
  id: string;
  slug: string;
  title: string;
  normalizedName: string;
  brand: string;
  category: string;
  image: string;
  images: string[];
  specs: Record<string, string>;
  listings: StoreListing[];
  lowestPrice: number;
  highestPrice: number;
  avgPrice90D: number;
  currentBestPrice: number;
  currentBestStore: string;
  priceDropPercentage: number;
  priceHistory: PriceHistoryPoint[];
  addedBy: string;
  trackCount: number;
  createdAt: string | null;
  updatedAt: string | null;
  isLegacyDemo?: boolean;
}

export interface ProductSummary {
  id: string;
  title: string;
  slug: string;
  image: string;
  brand: string;
  category: string;
  currentBestPrice: number;
  currentBestStore: string;
  lowestPrice: number;
  avgPrice90D: number;
  listingsCount: number;
}

export interface PriceAlertItem {
  id: string;
  userId: string;
  userEmail: string;
  productId: string;
  targetPrice: number;
  isActive: boolean;
  triggeredAt: string | null;
  lastNotifiedPrice: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  product: ProductSummary | null;
}

export interface WishlistEntry {
  id: string;
  userId: string;
  productId: string;
  createdAt: string | null;
  title: string;
  slug: string;
  image: string;
  brand: string;
  category: string;
  currentBestPrice: number;
  currentBestStore: string;
  avgPrice90D: number;
  lowestPrice: number;
  listingsCount: number;
  product: ProductSummary | null;
}

export interface DashboardSummary {
  trackedCount: number;
  activeAlertsCount: number;
  triggeredAlertsCount: number;
  wishlistCount: number;
  estimatedSavings: number;
  alerts: PriceAlertItem[];
  wishlist: WishlistEntry[];
  recentDrops: TrackedProduct[];
}

export interface FetchProductsParams {
  q?: string;
  category?: string;
  brand?: string;
  store?: string;
  minPrice?: string | number;
  maxPrice?: string | number;
  onlyDrops?: boolean;
  sort?: string;
  page?: number;
  limit?: number;
}

export interface SearchProductsResponse {
  products: TrackedProduct[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CatalogStats {
  total: number;
  categoryCounts: Record<string, number>;
  brands: { brand: string; count: number }[];
  stores: string[];
}

export interface DiscoverResponse {
  products: TrackedProduct[];
  discoveredCount: number;
  searchedStores: string[];
  warnings: { store: string; reason: string }[];
}

export interface CompareResponse {
  product: TrackedProduct;
  addedListings: StoreListing[];
  searchedStores: string[];
  warnings: { store: string; reason: string }[];
}
