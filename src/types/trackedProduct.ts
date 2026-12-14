export interface BankOffer {
  bank: string;
  title: string;
  discountText?: string;
  discountValue?: number;
  maxDiscount?: number;
}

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
  inStock?: boolean;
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
  mrp?: number;
  bankOffers?: BankOffer[];
  specsUpdatedAt?: string | null;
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
  multiStoreSavings?: {
    amount: number;
    comparedPrice: number;
    comparedStore: string;
    percentage: number;
  };
  createdAt: string | null;
  updatedAt: string | null;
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

export interface AlertChannelsConfig {
  email: boolean;
  whatsapp: boolean;
  telegram: boolean;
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
  channels?: AlertChannelsConfig;
  lastDelivery?: Partial<Record<'email' | 'whatsapp' | 'telegram', string>>;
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
  topMultiStoreSavings?: MultiStoreSavingsProduct[];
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
  filterOptions?: {
    brands: { brand: string; count: number }[];
    stores: { store: string; count: number }[];
  };
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface MultiStoreSavingsProduct extends TrackedProduct {
  multiStoreSavings: {
    amount: number;
    comparedPrice: number;
    comparedStore: string;
    percentage: number;
  };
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
  page?: number;
  searchedStores: string[];
  warnings: { store: string; reason: string }[];
}

export interface SimilarProductsResponse {
  products: TrackedProduct[];
  total: number;
  page: number;
  limit: number;
  hasMoreLocal: boolean;
}

export interface CompareResponse {
  product: TrackedProduct;
  addedListings: StoreListing[];
  searchedStores: string[];
  warnings: { store: string; reason: string }[];
}

export interface LiveSearchOffer {
  store: string;
  title: string;
  price: number;
  url: string;
  affiliateUrl?: string;
  image: string;
  rating: number | null;
  ratingCount: number | null;
  shipping: string;
  seller?: string;
}

export interface LiveSearchResult {
  id: string;
  title: string;
  brand: string;
  category: string;
  store: string;
  price: number;
  url: string;
  affiliateUrl?: string;
  image: string;
  rating: number | null;
  ratingCount: number | null;
  shipping: string;
  seller?: string;
  storeCount: number;
  offers: LiveSearchOffer[];
}

export interface LiveSearchResponse {
  query: string;
  results: LiveSearchResult[];
  cached: boolean;
  source: 'serper';
  warning?: string;
}

export interface TrackFallbackPayload {
  title: string;
  price: number;
  store: string;
  image?: string;
  brand?: string;
  shipping?: string;
  seller?: string;
  offers?: LiveSearchOffer[];
}

export interface AlertChannelsResponse {
  email: {
    address: string;
    configured: boolean;
    enabled: boolean;
  };
  whatsapp: {
    phone: string;
    hasApiKey: boolean;
    serverProvider: string | null;
    provider: string | null;
    connected: boolean;
    enabled: boolean;
  };
  telegram: {
    chatId: string;
    username: string;
    botUsername: string;
    botConfigured: boolean;
    connected: boolean;
    enabled: boolean;
  };
}

export interface TestNotificationResponse {
  success: boolean;
  productTitle: string;
  email: { sent: boolean; simulated?: boolean };
  telegram: { sent: boolean; simulated?: boolean; error?: string };
  whatsapp: {
    sent: boolean;
    simulated?: boolean;
    provider?: string;
    waMeUrl?: string;
    error?: string;
  };
}
