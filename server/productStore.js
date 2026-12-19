import { normalizeQuery } from '../shared/searchText.js';
import { isMongoConnected } from './db.js';
import * as mongo from './repositories/mongoProductRepo.js';
import * as local from './repositories/jsonFallbackRepo.js';
import {
  createError, slugify, toArray, computeNormalizedName, extractIncomingListings,
  findBestMatchIndex, normalizeAlertChannels, serializeProduct,
} from './productDomain.js';
import { normalizeStoreName } from './services/crossStoreMatcher.js';
import { isExcludedInternationalDomain } from './services/urlScraper.js';

export { serializeProduct, serializeAlert, serializeWishlistItem } from './productDomain.js';

const PRODUCTS_CACHE_TTL_MS = 20 * 1000;
let productsCache = null;
let statsCache = null;
let inFlightProductsLoad = null;
let inFlightProductsCacheKey = '';

export function invalidateProductsCache() {
  productsCache = null;
  statsCache = null;
}

function repository() {
  if (isMongoConnected()) return mongo;
  if (process.env.NODE_ENV === 'production') {
    throw createError('Database is not connected.', 503);
  }
  return local;
}

const ELECTRONICS_CATEGORY_SLUGS = new Set([
  'smartphones',
  'laptops',
  'headphones',
  'smartwatches',
  'monitors',
  'gaming',
  'cameras',
  'accessories',
  'tablets',
  'smart-tvs',
  'speakers-audio',
  'appliances',
  'pc-components',
  'networking-printers',
]);

// Serialized products are replaced after writes. Weak keys release the search
// index when the corresponding catalog snapshot expires.
const searchText = new WeakMap();


function matchesFilters(product, { tokens = [], category, brands = [], stores = [], minPrice, maxPrice, onlyDrops }) {
  if (category && category.toLowerCase() !== 'all') {
    const reqSlug = slugify(category);
    const prodSlug = slugify(product.category || '');
    if (reqSlug === 'electronics') {
      if (prodSlug !== 'electronics' && !ELECTRONICS_CATEGORY_SLUGS.has(prodSlug)) {
        return false;
      }
    } else if (prodSlug !== reqSlug && product.category.toLowerCase() !== category.toLowerCase()) {
      return false;
    }
  }

  if (brands.length > 0 && !brands.includes(product.brand.toLowerCase())) {
    return false;
  }

  if (stores.length > 0) {
    const productStores = product.listings.map((l) => l.store.toLowerCase());
    if (!stores.some((s) => productStores.includes(s))) return false;
  }

  if (minPrice !== undefined && minPrice !== null && minPrice !== '') {
    const min = Number(minPrice);
    if (Number.isFinite(min) && product.currentBestPrice < min) return false;
  }

  if (maxPrice !== undefined && maxPrice !== null && maxPrice !== '') {
    const max = Number(maxPrice);
    if (Number.isFinite(max) && product.currentBestPrice > max) return false;
  }

  const onlyDropsFlag = onlyDrops === true || onlyDrops === 'true' || onlyDrops === '1';
  if (onlyDropsFlag) {
    if (!(product.avgPrice90D > product.currentBestPrice && product.currentBestPrice > 0)) {
      return false;
    }
  }

  if (tokens.length) {
    let haystack = searchText.get(product);
    if (!haystack) {
      haystack = normalizeQuery([
        product.title, product.normalizedName, product.brand, product.category,
        ...product.listings.map((listing) => listing.store),
      ].join(' '));
      searchText.set(product, haystack);
    }
    if (!tokens.every((t) => haystack.includes(t))) return false;
  }

  return true;
}

function sortProductList(products, sort, query) {
  const q = String(query || '').trim().toLowerCase();
  const list = [...products];

  list.sort((a, b) => {
    switch (sort) {
      case 'price-asc':
        return a.currentBestPrice - b.currentBestPrice;
      case 'price-desc':
        return b.currentBestPrice - a.currentBestPrice;
      case 'drop-desc': {
        const dropA = a.avgPrice90D > 0 ? (a.avgPrice90D - a.currentBestPrice) / a.avgPrice90D : 0;
        const dropB = b.avgPrice90D > 0 ? (b.avgPrice90D - b.currentBestPrice) / b.avgPrice90D : 0;
        return dropB - dropA;
      }
      case 'popular':
        return b.trackCount - a.trackCount;
      case 'newest':
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      case 'relevance':
      default: {
        if (q) {
          const aExact = a.title.toLowerCase().startsWith(q) ? 2 : a.title.toLowerCase().includes(q) ? 1 : 0;
          const bExact = b.title.toLowerCase().startsWith(q) ? 2 : b.title.toLowerCase().includes(q) ? 1 : 0;
          if (bExact !== aExact) return bExact - aExact;
        }
        if (b.trackCount !== a.trackCount) return b.trackCount - a.trackCount;
        return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
      }
    }
  });

  return list;
}

// ─── PRODUCT QUERIES ─────────────────────────────────────────────────────────

export async function findProductByUrl(canonicalUrl) {
  const clean = String(canonicalUrl || '').trim();
  if (!clean) return null;

  return repository().findProductByUrl(clean);
}

export async function findProductByIdOrSlug(idOrSlug) {
  const clean = String(idOrSlug || '').trim();
  if (!clean) return null;

  return repository().findProductByIdOrSlug(clean);
}

export async function getAllTrackedProducts() {
  const repo = repository();
  if (repo === local) return (await repo.getAllTrackedProducts()).map(serializeProduct);

  const cacheKey = 'mongo';
  const now = Date.now();
  if (productsCache && productsCache.key === cacheKey && productsCache.expiresAt > now) {
    return productsCache.products;
  }
  if (inFlightProductsLoad && inFlightProductsCacheKey === cacheKey) {
    return inFlightProductsLoad;
  }

  inFlightProductsCacheKey = cacheKey;
  inFlightProductsLoad = (async () => {
    const list = (await repo.getAllTrackedProducts()).map(serializeProduct);
    productsCache = {
      key: cacheKey,
      products: list,
      expiresAt: Date.now() + PRODUCTS_CACHE_TTL_MS,
    };
    return list;
  })();

  try {
    return await inFlightProductsLoad;
  } finally {
    inFlightProductsLoad = null;
    inFlightProductsCacheKey = '';
  }
}

export async function searchProducts({
  query = '',
  category = '',
  brand = '',
  store = '',
  minPrice,
  maxPrice,
  onlyDrops = false,
  sort = 'relevance',
  page = 1,
  limit = 20,
} = {}) {
  const all = await getAllTrackedProducts();
  const scope = { tokens: normalizeQuery(query).split(' ').filter(Boolean), category };
  const filters = {
    brands: toArray(brand).map((b) => b.toLowerCase()),
    stores: toArray(store).map((s) => s.toLowerCase()),
    minPrice, maxPrice, onlyDrops,
  };
  const filterScope = all.filter((product) => matchesFilters(product, scope));
  const filtered = filterScope.filter((product) => matchesFilters(product, filters));
  const sorted = sortProductList(filtered, sort, query);

  const brandCounts = new Map();
  const storeCounts = new Map();
  for (const product of filterScope) {
    const brandName = String(product.brand || '').trim();
    if (brandName) brandCounts.set(brandName, (brandCounts.get(brandName) || 0) + 1);

    const productStores = new Set(
      (product.listings || [])
        .filter((listing) => !isExcludedInternationalDomain(listing.canonicalUrl || listing.url, listing.store))
        .map((listing) => normalizeStoreName(listing.store, listing.canonicalUrl || listing.url))
        .filter(Boolean)
    );
    for (const storeName of productStores) {
      storeCounts.set(storeName, (storeCounts.get(storeName) || 0) + 1);
    }
  }
  const filterOptions = {
    brands: Array.from(brandCounts, ([brandName, count]) => ({ brand: brandName, count })).sort(
      (a, b) => b.count - a.count || a.brand.localeCompare(b.brand)
    ),
    stores: Array.from(storeCounts, ([storeName, count]) => ({ store: storeName, count })).sort(
      (a, b) => b.count - a.count || a.store.localeCompare(b.store)
    ),
  };

  const safeLimit = Math.max(1, Math.min(250, Number(limit) || 20));
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.max(1, Math.min(totalPages, Number(page) || 1));
  const start = (safePage - 1) * safeLimit;

  return {
    products: sorted.slice(start, start + safeLimit),
    filterOptions,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
  };
}

export async function getTopMultiStoreSavings(limit = 4) {
  const safeLimit = Math.max(1, Math.min(20, Number(limit) || 4));
  const all = await getAllTrackedProducts();
  const savings = [];

  for (const product of all) {
    const cheapestByStore = new Map();
    for (const listing of product.listings || []) {
      const rawUrl = listing.canonicalUrl || listing.url;
      const price = Math.round(Number(listing.price));
      const checkedAt = new Date(listing.lastCheckedAt || 0).getTime();
      if (
        !rawUrl ||
        isExcludedInternationalDomain(rawUrl) ||
        String(listing.currency || 'INR').toUpperCase() !== 'INR' ||
        listing.inStock === false ||
        !Number.isFinite(price) ||
        price <= 0 ||
        !Number.isFinite(checkedAt) ||
        checkedAt < Date.now() - 30 * 24 * 60 * 60 * 1000 ||
        checkedAt > Date.now() + 5 * 60 * 1000
      ) {
        continue;
      }

      let hostname = '';
      try {
        const parsed = new URL(rawUrl);
        if (!['http:', 'https:'].includes(parsed.protocol)) continue;
        hostname = parsed.hostname.toLowerCase();
      } catch {
        continue;
      }
      if (hostname === 'google.com' || hostname.endsWith('.google.com')) continue;

      const storeName = normalizeStoreName(listing.store, rawUrl);
      if (!storeName || storeName === 'Online Store') continue;
      const previous = cheapestByStore.get(storeName);
      if (!previous || price < previous.price) {
        cheapestByStore.set(storeName, { store: storeName, price, url: rawUrl });
      }
    }

    const offers = Array.from(cheapestByStore.values()).sort((a, b) => a.price - b.price);
    if (offers.length < 2 || offers[offers.length - 1].price <= offers[0].price) continue;
    const comparedOffer = offers[offers.length - 1];
    const amount = comparedOffer.price - offers[0].price;
    savings.push({
      ...product,
      currentBestPrice: offers[0].price,
      currentBestStore: offers[0].store,
      multiStoreSavings: {
        amount,
        comparedPrice: comparedOffer.price,
        comparedStore: comparedOffer.store,
        percentage: Math.round((amount / comparedOffer.price) * 100),
      },
    });
  }

  return savings
    .sort((a, b) => b.multiStoreSavings.amount - a.multiStoreSavings.amount)
    .slice(0, safeLimit);
}

export async function getTopPriceDrops(limit = 24) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 24));
  const all = await getAllTrackedProducts();
  return all
    .filter((p) => p.avgPrice90D > p.currentBestPrice && p.currentBestPrice > 0)
    .sort((a, b) => {
      const dropA = (a.avgPrice90D - a.currentBestPrice) / a.avgPrice90D;
      const dropB = (b.avgPrice90D - b.currentBestPrice) / b.avgPrice90D;
      return dropB - dropA;
    })
    .slice(0, safeLimit);
}

export async function findBestMatchingProduct(productCandidate) {
  if (!productCandidate || (!productCandidate.title && !productCandidate.normalizedName)) {
    return null;
  }
  const all = await getAllTrackedProducts();
  const idx = findBestMatchIndex(all, productCandidate);
  return idx >= 0 ? all[idx] : null;
}

export async function mergeListingsIntoProduct(productIdOrSlug, listings, options = {}) {
  const existing = await findProductByIdOrSlug(productIdOrSlug);
  if (!existing) {
    throw createError('Product not found.', 404);
  }
  const list = Array.isArray(listings) ? listings : listings ? [listings] : [];
  if (list.length === 0 && !options.image) {
    return existing;
  }

  const listingImages = list.map((l) => String(l?.image || '').trim()).filter(Boolean);
  const candidateImage = String(options.image || (!existing.image ? listingImages[0] || '' : '')).trim();
  const extraImages = [
    ...(Array.isArray(options.images) ? options.images : []),
    ...listingImages,
  ].filter(Boolean);

  return upsertProductFromListing({
    productId: existing.id,
    title: existing.title,
    ...(candidateImage ? { image: candidateImage } : {}),
    ...(extraImages.length > 0 ? { images: extraImages } : {}),
    listings: list,
    incrementTrackCount: Boolean(options.incrementTrackCount),
  });
}

export async function upsertProductFromListing(productData) {
  if (!productData || typeof productData !== 'object') {
    throw createError('Product data object is required.', 400);
  }

  const incomingListings = extractIncomingListings(productData);
  const now = new Date();
  const primaryListing = incomingListings[0];
  const candidateSlug = slugify(productData.slug || productData.title || '');
  const candidateNormName = computeNormalizedName(
    productData.title,
    productData.brand,
    productData.normalizedName
  );
  const matchCandidate = {
    title: productData.title || '',
    brand: productData.brand || '',
    price: primaryListing?.price,
    normalizedName: candidateNormName,
  };

  const saved = await repository().upsertProductFromListing({
    productData, incomingListings, now, primaryListing, candidateSlug, candidateNormName, matchCandidate,
  });
  invalidateProductsCache();
  return saved;
}

export async function updateProductEnrichment(
  productIdOrSlug,
  { specs, mrp, bankOffers, specsUpdatedAt } = {}
) {
  const existing = await findProductByIdOrSlug(productIdOrSlug);
  if (!existing) return null;

  const mergedSpecs = {
    ...(existing.specs && typeof existing.specs === 'object' ? existing.specs : {}),
    ...(specs && typeof specs === 'object' ? specs : {}),
  };
  const nextMrp = Math.max(Number(existing.mrp || 0), Math.round(Number(mrp || 0)));
  const nextOffers =
    Array.isArray(bankOffers) && bankOffers.length > 0
      ? bankOffers
      : Array.isArray(existing.bankOffers)
        ? existing.bankOffers
        : [];
  const nextUpdatedAt = specsUpdatedAt ? new Date(specsUpdatedAt) : new Date();

  const saved = await repository().updateProductEnrichment({ existing, mergedSpecs, nextMrp, nextOffers, nextUpdatedAt });
  invalidateProductsCache();
  return saved;
}

export async function createOrUpdateAlert({ userId, userEmail, productId, targetPrice, channels }) {
  const uid = String(userId || '').trim();
  const pid = String(productId || '').trim();
  const email = String(userEmail || '').trim().toLowerCase();
  const price = Number(targetPrice);
  const resolvedChannels = normalizeAlertChannels(channels);

  if (!uid || !pid || !email || !Number.isFinite(price) || price < 0) {
    throw createError('Valid userId, userEmail, productId, and targetPrice are required.', 400);
  }

  return repository().createOrUpdateAlert({ uid, pid, email, price, resolvedChannels });
}

export async function updateAlertChannels(alertId, userId, channels) {
  const aid = String(alertId || '').trim();
  const uid = String(userId || '').trim();
  if (!aid || !uid) return null;
  const nextChannels = normalizeAlertChannels(channels);

  return repository().updateAlertChannels(aid, uid, nextChannels);
}

export async function getUserAlerts(userId) {
  const uid = String(userId || '').trim();
  if (!uid) return [];

  return repository().getUserAlerts(uid);
}

export async function deleteAlert(alertId, userId) {
  const aid = String(alertId || '').trim();
  const uid = String(userId || '').trim();
  if (!aid || !uid) return false;

  return repository().deleteAlert(aid, uid);
}

export async function getActiveAlertsForProduct(productId) {
  const pid = String(productId || '').trim();
  if (!pid) return [];

  return repository().getActiveAlertsForProduct(pid);
}

export async function markAlertTriggered(alertId, price, lastDelivery = undefined) {
  const aid = String(alertId || '').trim();
  const notifiedPrice = Number(price);
  if (!aid || !Number.isFinite(notifiedPrice)) return null;

  return repository().markAlertTriggered(aid, notifiedPrice, lastDelivery);
}

export async function toggleWishlist(userId, productId) {
  const uid = String(userId || '').trim();
  const pid = String(productId || '').trim();
  if (!uid || !pid) {
    throw createError('Valid userId and productId are required.', 400);
  }

  return repository().toggleWishlist(uid, pid);
}

export async function getUserWishlist(userId) {
  const uid = String(userId || '').trim();
  if (!uid) return [];

  return repository().getUserWishlist(uid);
}

export async function getCategoryStats() {
  const repo = repository();
  const cacheKey = 'mongo';
  const now = Date.now();
  if (repo === mongo && statsCache && statsCache.key === cacheKey && statsCache.expiresAt > now) {
    return statsCache.stats;
  }

  let sourceProducts;
  if (repo === mongo && productsCache && productsCache.key === cacheKey && productsCache.expiresAt > now) {
    sourceProducts = productsCache.products;
  } else {
    sourceProducts = await repo.getCategorySource();
  }

  const categoryCounts = {};
  const brandCounts = {};
  const storeSet = new Set();

  for (const p of sourceProducts) {
    const catKey = slugify(p.category || 'general') || 'general';
    categoryCounts[catKey] = (categoryCounts[catKey] || 0) + 1;
    if (p.brand) {
      brandCounts[p.brand] = (brandCounts[p.brand] || 0) + 1;
    }
    for (const l of p.listings || []) {
      if (l.store) storeSet.add(l.store);
    }
  }

  const brands = Object.entries(brandCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([brand, count]) => ({ brand, count }));

  const stats = {
    total: sourceProducts.length,
    categoryCounts,
    brands,
    stores: Array.from(storeSet).sort(),
  };
  if (repo === mongo) {
    statsCache = { key: cacheKey, stats, expiresAt: Date.now() + PRODUCTS_CACHE_TTL_MS };
  }
  return stats;
}
