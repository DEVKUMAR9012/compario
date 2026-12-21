import { productLink } from '../../shared/productLink.js';
import axios from 'axios';
import type {
  AlertChannelsConfig,
  AlertChannelsResponse,
  CatalogStats,
  CompareResponse,
  DashboardSummary,
  DiscoverResponse,
  FetchProductsParams,
  LiveSearchResponse,
  MultiStoreSavingsProduct,
  PriceAlertItem,
  SearchProductsResponse,
  SimilarProductsResponse,
  StoreListing,
  TestNotificationResponse,
  TrackFallbackPayload,
  TrackedProduct,
  WishlistEntry,
} from '../types/trackedProduct';
import type {
  CompareNearbyPlatformsResponse,
  FoodCartCompareResponse,
  FoodCartInput,
  FoodVenueType,
  NearbyRestaurant,
  NearbyRestaurantsResponse,
  RestaurantPlatformsResponse,
} from '../types/food';

const DEFAULT_PROD_API_URL = 'https://compario-gzab.onrender.com/api';

function resolveApiBaseUrl(): string {
  const configured = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;

  if (
    typeof window !== 'undefined' &&
    !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)
  ) {
    return DEFAULT_PROD_API_URL;
  }

  return 'http://localhost:5001/api';
}

export const API_BASE_URL = resolveApiBaseUrl();

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = window.localStorage.getItem('compario_token');
    if (token && !config.headers?.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export interface ApiErrorInfo {
  message: string;
  code?: string;
  store?: string;
  canonicalUrl?: string;
  status?: number;
}

export function extractApiError(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): ApiErrorInfo {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const data = err.response?.data as
      | { error?: string; code?: string; store?: string; canonicalUrl?: string }
      | undefined;

    if (!err.response) {
      const originLabel = API_BASE_URL.replace(/\/api$/i, '');
      const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(originLabel);
      return {
        message: isLocal
          ? `Cannot reach the Compario server (${originLabel}). Please make sure it is running.`
          : `Cannot reach the Compario server (${originLabel}). If the backend is waking up, please wait a few seconds and try again.`,
        code: 'NETWORK_ERROR',
      };
    }

    if (status === 401) {
      return {
        message: data?.error || 'Please sign in to continue.',
        code: data?.code || 'UNAUTHORIZED',
        status,
      };
    }

    return {
      message: data?.error || fallback,
      code: data?.code,
      store: data?.store,
      canonicalUrl: data?.canonicalUrl,
      status,
    };
  }

  if (err instanceof Error && err.message) {
    return { message: err.message };
  }

  return { message: fallback };
}

const SHOPPING_URL_RE =
  /^(?:https?:\/\/|(?:www\.|m\.)?(?:amazon\.|amzn\.|flipkart\.|fkrt\.|croma\.|reliancedigital\.|myntra\.|ajio\.|tatacliq\.|jiomart\.|vijaysales\.|nykaa\.|meesho\.|snapdeal\.))/i;

export function looksLikeShoppingUrl(input: string): boolean {
  const trimmed = input.trim();
  if (productLink(trimmed)) return true;
  if (!trimmed || /\s/.test(trimmed)) return false;
  return SHOPPING_URL_RE.test(trimmed);
}

export function normalizeShoppingUrl(input: string): string {
  const trimmed = input.trim();
  const link = productLink(trimmed);
  if (link) return link;
  return `https://${trimmed}`;
}

export async function trackProductUrl(
  url: string,
  options: {
    autoCompare?: boolean;
    forceRefresh?: boolean;
    fallbackProduct?: TrackFallbackPayload;
  } = {}
): Promise<{
  product: TrackedProduct;
  cached: boolean;
  fallbackUsed?: boolean;
  compareWarnings?: { store: string; reason: string }[];
}> {
  const res = await api.post('/products/track', {
    url: normalizeShoppingUrl(url),
    autoCompare: options.autoCompare ?? false,
    forceRefresh: options.forceRefresh ?? false,
    ...(options.fallbackProduct ? { fallbackProduct: options.fallbackProduct } : {}),
  });
  return res.data;
}

export async function trackFromSearch(payload: {
  url: string;
  fallbackProduct: TrackFallbackPayload;
  autoCompare?: boolean;
}): Promise<{
  product: TrackedProduct;
  cached: boolean;
  fallbackUsed?: boolean;
  compareWarnings?: { store: string; reason: string }[];
}> {
  const res = await api.post('/products/track-from-search', {
    url: normalizeShoppingUrl(payload.url),
    fallbackProduct: payload.fallbackProduct,
    offers: payload.fallbackProduct.offers,
    autoCompare: payload.autoCompare ?? true,
  });
  return res.data;
}

export function liveSearchKey(query: string, category = 'all') {
  return ['live-search', query.trim().toLowerCase(), category || 'all'] as const;
}

export async function fetchLiveSearch(
  query: string,
  category?: string,
  page = 1
): Promise<LiveSearchResponse & { page?: number }> {
  const res = await api.get('/products/live-search', {
    params: {
      q: query,
      ...(category && category !== 'all' ? { category } : {}),
      ...(page > 1 ? { page } : {}),
    },
  });
  return res.data;
}

export async function fetchSimilarProducts(
  idOrSlug: string,
  params: { limit?: number; page?: number; discoverPage?: number } = {}
): Promise<SimilarProductsResponse> {
  const res = await api.get(`/products/${encodeURIComponent(idOrSlug)}/similar`, { params });
  return res.data;
}

export async function fetchProducts(
  params: FetchProductsParams = {}
): Promise<SearchProductsResponse> {
  const res = await api.get('/products', { params });
  return res.data;
}

export async function fetchProductStats(): Promise<CatalogStats> {
  const res = await api.get('/products/stats');
  return res.data;
}

export async function discoverLiveProducts(params: {
  query?: string;
  category?: string;
  limit?: number;
  page?: number;
}): Promise<DiscoverResponse> {
  const res = await api.post('/products/discover', params);
  return res.data;
}

export async function fetchPriceDrops(limit = 24): Promise<TrackedProduct[]> {
  const res = await api.get('/products/drops', { params: { limit } });
  return res.data.products || [];
}

export async function fetchMultiStoreSavings(limit = 4): Promise<MultiStoreSavingsProduct[]> {
  const res = await api.get('/products/savings', { params: { limit } });
  return res.data.products || [];
}

export async function fetchProductByIdOrSlug(idOrSlug: string): Promise<TrackedProduct> {
  const res = await api.get(`/products/${encodeURIComponent(idOrSlug)}`);
  return res.data.product;
}

export async function enrichProductSpecs(
  idOrSlug: string,
  force = false
): Promise<TrackedProduct> {
  const res = await api.post(`/products/${encodeURIComponent(idOrSlug)}/enrich`, { force });
  return res.data.product;
}

export async function compareProductAcrossStores(idOrSlug: string): Promise<CompareResponse> {
  const res = await api.post(`/products/${encodeURIComponent(idOrSlug)}/compare`);
  return res.data;
}

export async function attachStoreListing(
  idOrSlug: string,
  url: string
): Promise<{ product: TrackedProduct; addedListing: StoreListing }> {
  const res = await api.post(`/products/${encodeURIComponent(idOrSlug)}/listings`, {
    url: normalizeShoppingUrl(url),
  });
  return res.data;
}

export async function refreshProductPrices(idOrSlug: string): Promise<{
  product: TrackedProduct;
  refreshedCount: number;
  failedCount: number;
}> {
  const res = await api.post(`/products/${encodeURIComponent(idOrSlug)}/refresh`);
  return res.data;
}

export async function fetchAlerts(): Promise<PriceAlertItem[]> {
  const res = await api.get('/alerts');
  return res.data.alerts || [];
}

export async function createOrUpdateAlert(
  productId: string,
  targetPrice: number,
  channels?: AlertChannelsConfig
): Promise<{ alert: PriceAlertItem; alreadyBelowTarget: boolean }> {
  const res = await api.post('/alerts', {
    productId,
    targetPrice,
    ...(channels ? { channels } : {}),
  });
  return res.data;
}

export async function updateAlertChannels(
  alertId: string,
  channels: AlertChannelsConfig
): Promise<{ alert: PriceAlertItem }> {
  const res = await api.patch(`/alerts/${encodeURIComponent(alertId)}/channels`, channels);
  return res.data;
}

export async function deleteAlert(alertId: string): Promise<void> {
  await api.delete(`/alerts/${encodeURIComponent(alertId)}`);
}

export async function fetchWishlist(): Promise<WishlistEntry[]> {
  const res = await api.get('/wishlist');
  return res.data.wishlist || [];
}

export async function toggleWishlist(
  productId: string
): Promise<{ wishlisted: boolean; productId: string }> {
  const res = await api.post('/wishlist/toggle', { productId });
  return res.data;
}

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  const res = await api.get('/dashboard/summary');
  return res.data;
}

export async function fetchAlertChannels(): Promise<AlertChannelsResponse> {
  const res = await api.get('/alerts/channels');
  return res.data;
}

export async function updateTelegramChannel(
  chatId: string,
  username = ''
): Promise<{ telegram: AlertChannelsResponse['telegram'] }> {
  const res = await api.post('/alerts/channels/telegram', { chatId, username });
  return res.data;
}

export async function updateWhatsAppChannel(
  phone: string,
  apiKey?: string
): Promise<{ whatsapp: AlertChannelsResponse['whatsapp'] }> {
  const res = await api.post('/alerts/channels/whatsapp', {
    phone,
    ...(apiKey !== undefined ? { apiKey } : {}),
  });
  return res.data;
}

export async function updateAlertPreferences(
  prefs: Partial<AlertChannelsConfig>
): Promise<{ preferences: AlertChannelsConfig }> {
  const res = await api.post('/alerts/channels/preferences', prefs);
  return res.data;
}

export async function sendTestNotification(productId?: string): Promise<TestNotificationResponse> {
  const res = await api.post('/alerts/test', productId ? { productId } : {});
  return res.data;
}

export async function fetchNearbyRestaurants(params: {
  area?: string;
  query?: string;
  lat?: number | null;
  lng?: number | null;
  venueType?: FoodVenueType;
  limit?: number;
}): Promise<NearbyRestaurantsResponse> {
  const res = await api.get('/food/nearby', {
    params: {
      ...(params.area ? { area: params.area } : {}),
      ...(params.query ? { query: params.query } : {}),
      ...(params.lat !== null && params.lat !== undefined ? { lat: params.lat } : {}),
      ...(params.lng !== null && params.lng !== undefined ? { lng: params.lng } : {}),
      ...(params.venueType ? { venueType: params.venueType } : {}),
      ...(params.limit ? { limit: params.limit } : {}),
    },
  });
  return res.data;
}

export async function compareNearbyPlatformsApi(params: {
  restaurants: Array<Pick<NearbyRestaurant, 'id' | 'name' | 'address' | 'venueKind' | 'rating' | 'distanceKm' | 'website'>>;
  area?: string;
  dish?: string;
  limit?: number;
}): Promise<CompareNearbyPlatformsResponse> {
  const res = await api.post('/food/compare-nearby', params);
  return res.data;
}

export async function fetchRestaurantPlatforms(params: {
  restaurant: string;
  address?: string;
  area?: string;
  dish?: string;
  website?: string;
}): Promise<RestaurantPlatformsResponse> {
  const res = await api.get('/food/platforms', {
    params: {
      restaurant: params.restaurant,
      ...(params.address ? { address: params.address } : {}),
      ...(params.area ? { area: params.area } : {}),
      ...(params.dish ? { dish: params.dish } : {}),
      ...(params.website ? { website: params.website } : {}),
    },
  });
  return res.data;
}

export async function compareFoodCartsApi(
  carts: FoodCartInput[]
): Promise<FoodCartCompareResponse> {
  const res = await api.post('/food/compare-carts', { carts });
  return res.data;
}
