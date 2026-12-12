import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { isMongoConnected } from './db.js';
import { PriceAlert } from './models/PriceAlert.js';
import { TrackedProduct } from './models/TrackedProduct.js';
import { WishlistItem } from './models/WishlistItem.js';
import { computeMatchScore } from './services/crossStoreMatcher.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PRODUCT_STORE_PATH =
  process.env.PRODUCT_STORE_PATH || path.join(__dirname, 'data', 'compario-store.json');

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

let writeChain = Promise.resolve();

function createError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function assertStoreAvailable() {
  if (isMongoConnected()) return 'mongo';
  if (process.env.NODE_ENV === 'production') {
    throw createError('Database is not connected.', 503);
  }
  return 'local';
}

async function readLocalStore() {
  const storePath = process.env.PRODUCT_STORE_PATH || PRODUCT_STORE_PATH;
  try {
    const raw = await fs.readFile(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      products: Array.isArray(parsed.products) ? parsed.products : [],
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      wishlist: Array.isArray(parsed.wishlist) ? parsed.wishlist : [],
    };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { products: [], alerts: [], wishlist: [] };
    }
    throw err;
  }
}

async function writeLocalStore(data) {
  const storePath = process.env.PRODUCT_STORE_PATH || PRODUCT_STORE_PATH;
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(data, null, 2), 'utf8');
}

function withLocalStoreLock(mutator) {
  const next = writeChain.then(async () => {
    const data = await readLocalStore();
    const result = await mutator(data);
    await writeLocalStore(data);
    return result;
  });
  writeChain = next.catch(() => {});
  return next;
}

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function inferStoreFromUrl(urlString) {
  try {
    const host = new URL(urlString).hostname.replace(/^www\./, '').toLowerCase();
    if (host.includes('amazon')) return 'Amazon';
    if (host.includes('flipkart')) return 'Flipkart';
    if (host.includes('croma')) return 'Croma';
    if (host.includes('reliancedigital')) return 'Reliance Digital';
    if (host.includes('myntra')) return 'Myntra';
    if (host.includes('ajio')) return 'Ajio';
    if (host.includes('tatacliq')) return 'Tata Cliq';
    if (host.includes('jiomart')) return 'JioMart';
    if (host.includes('vijaysales')) return 'Vijay Sales';
    return host || 'Online Store';
  } catch {
    return 'Online Store';
  }
}

function toArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  return String(value)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

function computeNormalizedName(title, brand, provided) {
  if (provided) return normalizeText(provided);
  const normTitle = normalizeText(title);
  const normBrand = normalizeText(brand);
  if (normBrand && !normTitle.startsWith(normBrand)) {
    return `${normBrand} ${normTitle}`.trim();
  }
  return normTitle;
}

function serializeListing(listing) {
  if (!listing) return null;
  return {
    id: listing._id || listing.id ? String(listing._id || listing.id) : undefined,
    store: listing.store || '',
    url: listing.url || '',
    canonicalUrl: listing.canonicalUrl || listing.url || '',
    price: Number(listing.price || 0),
    mrp: listing.mrp !== undefined && listing.mrp !== null ? Number(listing.mrp) : undefined,
    currency: listing.currency || 'INR',
    inStock: listing.inStock !== false,
    seller: listing.seller || '',
    shipping: listing.shipping || '',
    lastCheckedAt: listing.lastCheckedAt || null,
  };
}

function computeDropPercentage(avgPrice90D, currentBestPrice) {
  if (!avgPrice90D || !currentBestPrice || avgPrice90D <= currentBestPrice) return 0;
  return Math.round(((avgPrice90D - currentBestPrice) / avgPrice90D) * 100);
}

export function serializeProduct(doc) {
  if (!doc) return null;
  const currentBestPrice = Number(doc.currentBestPrice || 0);
  const avgPrice90D = Number(doc.avgPrice90D || 0);
  return {
    id: String(doc._id || doc.id),
    slug: doc.slug || '',
    title: doc.title || '',
    normalizedName: doc.normalizedName || '',
    brand: doc.brand || '',
    category: doc.category || 'General',
    image: doc.image || '',
    images: Array.isArray(doc.images) ? doc.images : [],
    specs: doc.specs && typeof doc.specs === 'object' && !Array.isArray(doc.specs) ? doc.specs : {},
    listings: Array.isArray(doc.listings) ? doc.listings.map(serializeListing).filter(Boolean) : [],
    lowestPrice: Number(doc.lowestPrice || 0),
    highestPrice: Number(doc.highestPrice || 0),
    avgPrice90D,
    currentBestPrice,
    currentBestStore: doc.currentBestStore || '',
    priceDropPercentage: computeDropPercentage(avgPrice90D, currentBestPrice),
    priceHistory: Array.isArray(doc.priceHistory)
      ? doc.priceHistory.map((h) => ({
          price: Number(h.price || 0),
          store: h.store || '',
          recordedAt: h.recordedAt,
        }))
      : [],
    addedBy: doc.addedBy || '',
    trackCount: Number(doc.trackCount ?? 1),
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

export function serializeAlert(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id || doc.id),
    userId: String(doc.userId),
    userEmail: doc.userEmail || '',
    productId: String(doc.productId),
    targetPrice: Number(doc.targetPrice || 0),
    isActive: Boolean(doc.isActive),
    triggeredAt: doc.triggeredAt || null,
    lastNotifiedPrice:
      doc.lastNotifiedPrice !== undefined && doc.lastNotifiedPrice !== null
        ? Number(doc.lastNotifiedPrice)
        : null,
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

export function serializeWishlistItem(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id || doc.id),
    userId: String(doc.userId),
    productId: String(doc.productId),
    createdAt: doc.createdAt || null,
  };
}

function extractIncomingListings(productData) {
  const rawList = Array.isArray(productData.listings)
    ? productData.listings
    : productData.listing
      ? [productData.listing]
      : productData.url
        ? [productData]
        : [];

  return rawList.map((item) => {
    const url = String(item.url || item.canonicalUrl || '').trim();
    if (!url) {
      throw createError('Listing URL is required.', 400);
    }
    const price = Number(item.price);
    if (!Number.isFinite(price) || price < 0) {
      throw createError('Valid non-negative listing price is required.', 400);
    }
    const canonicalUrl = String(item.canonicalUrl || url).trim();
    const mrp = item.mrp !== undefined && item.mrp !== null && item.mrp !== '' ? Number(item.mrp) : undefined;
    return {
      store: String(item.store || inferStoreFromUrl(canonicalUrl || url)).trim(),
      url,
      canonicalUrl,
      price,
      ...(Number.isFinite(mrp) && mrp >= 0 ? { mrp } : {}),
      currency: String(item.currency || 'INR').trim().toUpperCase(),
      inStock: item.inStock !== false,
      seller: String(item.seller || '').trim(),
      shipping: String(item.shipping || '').trim(),
      lastCheckedAt: item.lastCheckedAt ? new Date(item.lastCheckedAt) : new Date(),
    };
  });
}

function recalculateProductMetrics(listings, priceHistory) {
  const inStock = listings.filter((l) => l.inStock !== false && Number.isFinite(l.price));
  const bestPool = inStock.length > 0 ? inStock : listings.filter((l) => Number.isFinite(l.price));

  let currentBestPrice = 0;
  let currentBestStore = '';
  if (bestPool.length > 0) {
    const best = bestPool.reduce((min, item) => (item.price < min.price ? item : min), bestPool[0]);
    currentBestPrice = best.price;
    currentBestStore = best.store;
  }

  const allPrices = [
    ...listings.map((l) => Number(l.price)),
    ...priceHistory.map((h) => Number(h.price)),
  ].filter((p) => Number.isFinite(p) && p >= 0);

  const lowestPrice = allPrices.length > 0 ? Math.min(...allPrices) : 0;
  const highestPrice = allPrices.length > 0 ? Math.max(...allPrices) : 0;

  const cutoff = Date.now() - NINETY_DAYS_MS;
  const recentHistoryPrices = priceHistory
    .filter((h) => {
      const ts = new Date(h.recordedAt).getTime();
      return Number.isFinite(ts) && ts >= cutoff && Number.isFinite(Number(h.price));
    })
    .map((h) => Number(h.price));

  const avgPool =
    recentHistoryPrices.length > 0
      ? recentHistoryPrices
      : listings.map((l) => Number(l.price)).filter((p) => Number.isFinite(p));

  const avgPrice90D =
    avgPool.length > 0 ? Math.round(avgPool.reduce((sum, p) => sum + p, 0) / avgPool.length) : 0;

  return {
    currentBestPrice,
    currentBestStore,
    lowestPrice,
    highestPrice,
    avgPrice90D,
  };
}

function mergeProductState(existing, productData, incomingListings, now) {
  const nextTitle = String(productData.title || existing?.title || '').trim();
  if (!nextTitle) {
    throw createError('Product title is required.', 400);
  }

  const nextBrand = String(productData.brand || existing?.brand || '').trim();
  const rawCategory = String(productData.category || '').trim();
  const nextCategory =
    rawCategory && rawCategory !== 'General'
      ? rawCategory
      : existing?.category || rawCategory || 'General';

  const normalizedName = computeNormalizedName(
    nextTitle,
    nextBrand,
    productData.normalizedName || existing?.normalizedName
  );

  const imageSet = new Set(
    [
      ...(Array.isArray(existing?.images) ? existing.images : []),
      ...(existing?.image ? [existing.image] : []),
      ...(Array.isArray(productData.images) ? productData.images : []),
      ...(productData.image ? [productData.image] : []),
    ]
      .map((img) => String(img || '').trim())
      .filter(Boolean)
  );
  const images = Array.from(imageSet);
  const image = String(productData.image || existing?.image || images[0] || '').trim();

  const specs = {
    ...(existing?.specs && typeof existing.specs === 'object' ? existing.specs : {}),
    ...(productData.specs && typeof productData.specs === 'object' ? productData.specs : {}),
  };

  const listings = Array.isArray(existing?.listings) ? existing.listings.map((l) => ({ ...l })) : [];
  const priceHistory = Array.isArray(existing?.priceHistory)
    ? existing.priceHistory.map((h) => ({ ...h }))
    : [];

  let addedNewListing = false;
  for (const incoming of incomingListings) {
    const existingIdx = listings.findIndex(
      (l) =>
        (incoming.canonicalUrl && l.canonicalUrl === incoming.canonicalUrl) ||
        l.url === incoming.url
    );
    if (existingIdx >= 0) {
      listings[existingIdx] = {
        ...listings[existingIdx],
        ...incoming,
      };
    } else {
      listings.push(incoming);
      addedNewListing = true;
    }

    priceHistory.push({
      price: incoming.price,
      store: incoming.store,
      recordedAt: now,
    });
  }

  const metrics = recalculateProductMetrics(listings, priceHistory);
  const baseTrackCount = existing ? Number(existing.trackCount || 1) : Number(productData.trackCount ?? 1);
  const shouldIncrement =
    existing && (productData.incrementTrackCount === true || addedNewListing);

  return {
    title: nextTitle,
    normalizedName,
    brand: nextBrand,
    category: nextCategory,
    image,
    images,
    specs,
    listings,
    priceHistory,
    ...metrics,
    addedBy: existing?.addedBy || String(productData.addedBy || ''),
    trackCount: shouldIncrement ? baseTrackCount + 1 : baseTrackCount,
  };
}

function matchesFilters(product, { query, category, brand, store, minPrice, maxPrice, onlyDrops }) {
  if (category && category.toLowerCase() !== 'all') {
    if (product.category.toLowerCase() !== category.toLowerCase()) return false;
  }

  const brands = toArray(brand).map((b) => b.toLowerCase());
  if (brands.length > 0 && !brands.includes(product.brand.toLowerCase())) {
    return false;
  }

  const stores = toArray(store).map((s) => s.toLowerCase());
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

  if (query && query.trim()) {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const haystack = [
      product.title,
      product.normalizedName,
      product.brand,
      product.category,
      ...product.listings.map((l) => l.store),
    ]
      .join(' ')
      .toLowerCase();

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

  if (assertStoreAvailable() === 'mongo') {
    const doc = await TrackedProduct.findOne({
      $or: [{ 'listings.canonicalUrl': clean }, { 'listings.url': clean }],
    }).lean();
    return serializeProduct(doc);
  }

  const data = await readLocalStore();
  const found = data.products.find((p) =>
    Array.isArray(p.listings) &&
    p.listings.some((l) => l.canonicalUrl === clean || l.url === clean)
  );
  return serializeProduct(found || null);
}

export async function findProductByIdOrSlug(idOrSlug) {
  const clean = String(idOrSlug || '').trim();
  if (!clean) return null;

  if (assertStoreAvailable() === 'mongo') {
    const query = mongoose.Types.ObjectId.isValid(clean)
      ? { $or: [{ _id: clean }, { slug: clean }] }
      : { slug: clean };
    const doc = await TrackedProduct.findOne(query).lean();
    return serializeProduct(doc);
  }

  const data = await readLocalStore();
  const found = data.products.find((p) => p.id === clean || p.slug === clean);
  return serializeProduct(found || null);
}

export async function getAllTrackedProducts() {
  if (assertStoreAvailable() === 'mongo') {
    const docs = await TrackedProduct.find().sort({ updatedAt: -1 }).lean();
    return docs.map(serializeProduct);
  }

  const data = await readLocalStore();
  return [...data.products]
    .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime())
    .map(serializeProduct);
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
  const filtered = all.filter((p) =>
    matchesFilters(p, { query, category, brand, store, minPrice, maxPrice, onlyDrops })
  );
  const sorted = sortProductList(filtered, sort, query);

  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.max(1, Math.min(totalPages, Number(page) || 1));
  const start = (safePage - 1) * safeLimit;

  return {
    products: sorted.slice(start, start + safeLimit),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
  };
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

function findBestMatchIndex(products, candidate) {
  if (!candidate || (!candidate.title && !candidate.normalizedName)) return -1;
  let bestIdx = -1;
  let bestScore = 0;

  for (let i = 0; i < products.length; i += 1) {
    const evaluation = computeMatchScore(products[i], candidate);
    if (evaluation.matched && evaluation.score > bestScore) {
      bestScore = evaluation.score;
      bestIdx = i;
    }
  }
  return bestIdx;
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
  if (list.length === 0) {
    return existing;
  }
  return upsertProductFromListing({
    productId: existing.id,
    title: existing.title,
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

  if (assertStoreAvailable() === 'mongo') {
    let existing = null;

    if (productData.productId || productData.id) {
      const id = String(productData.productId || productData.id);
      if (mongoose.Types.ObjectId.isValid(id)) {
        existing = await TrackedProduct.findById(id).lean();
      }
    }
    if (!existing && primaryListing) {
      existing = await TrackedProduct.findOne({
        $or: [
          { 'listings.canonicalUrl': primaryListing.canonicalUrl },
          { 'listings.url': primaryListing.url },
        ],
      }).lean();
    }
    if (!existing && productData.slug) {
      existing = await TrackedProduct.findOne({ slug: slugify(productData.slug) }).lean();
    }
    if (!existing && candidateNormName) {
      existing = await TrackedProduct.findOne({ normalizedName: candidateNormName }).lean();
    }
    if (!existing && productData.title) {
      const allDocs = await TrackedProduct.find().lean();
      const matchIdx = findBestMatchIndex(allDocs, matchCandidate);
      if (matchIdx >= 0) {
        existing = allDocs[matchIdx];
      }
    }

    const merged = mergeProductState(existing, productData, incomingListings, now);

    if (existing) {
      const updated = await TrackedProduct.findByIdAndUpdate(
        existing._id,
        { $set: merged },
        { new: true }
      ).lean();
      return serializeProduct(updated);
    }

    let slug = candidateSlug || `product-${crypto.randomUUID().slice(0, 8)}`;
    const slugTaken = await TrackedProduct.exists({ slug });
    if (slugTaken) {
      slug = `${slug}-${crypto.randomUUID().slice(0, 6)}`;
    }

    const created = await TrackedProduct.create({ slug, ...merged });
    return serializeProduct(created.toObject());
  }

  return withLocalStoreLock((data) => {
    let existingIdx = -1;

    if (productData.productId || productData.id) {
      const targetId = String(productData.productId || productData.id);
      existingIdx = data.products.findIndex((p) => p.id === targetId);
    }
    if (existingIdx === -1 && primaryListing) {
      existingIdx = data.products.findIndex(
        (p) =>
          Array.isArray(p.listings) &&
          p.listings.some(
            (l) => l.canonicalUrl === primaryListing.canonicalUrl || l.url === primaryListing.url
          )
      );
    }
    if (existingIdx === -1 && productData.slug) {
      const targetSlug = slugify(productData.slug);
      existingIdx = data.products.findIndex((p) => p.slug === targetSlug);
    }
    if (existingIdx === -1 && candidateNormName) {
      existingIdx = data.products.findIndex((p) => p.normalizedName === candidateNormName);
    }
    if (existingIdx === -1 && productData.title) {
      existingIdx = findBestMatchIndex(data.products, matchCandidate);
    }

    const existing = existingIdx >= 0 ? data.products[existingIdx] : null;
    const merged = mergeProductState(existing, productData, incomingListings, now.toISOString());
    const serializedMerged = {
      ...merged,
      listings: merged.listings.map((l) => ({
        ...l,
        lastCheckedAt:
          l.lastCheckedAt instanceof Date ? l.lastCheckedAt.toISOString() : l.lastCheckedAt,
      })),
    };

    if (existing) {
      data.products[existingIdx] = {
        ...existing,
        ...serializedMerged,
        updatedAt: now.toISOString(),
      };
      return serializeProduct(data.products[existingIdx]);
    }

    let slug = candidateSlug || `product-${crypto.randomUUID().slice(0, 8)}`;
    if (data.products.some((p) => p.slug === slug)) {
      slug = `${slug}-${crypto.randomUUID().slice(0, 6)}`;
    }

    const newProduct = {
      id: crypto.randomUUID(),
      slug,
      ...serializedMerged,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    data.products.push(newProduct);
    return serializeProduct(newProduct);
  });
}

// ─── PRICE ALERTS ────────────────────────────────────────────────────────────

export async function createOrUpdateAlert({ userId, userEmail, productId, targetPrice }) {
  const uid = String(userId || '').trim();
  const pid = String(productId || '').trim();
  const email = String(userEmail || '').trim().toLowerCase();
  const price = Number(targetPrice);

  if (!uid || !pid || !email || !Number.isFinite(price) || price < 0) {
    throw createError('Valid userId, userEmail, productId, and targetPrice are required.', 400);
  }

  if (assertStoreAvailable() === 'mongo') {
    const doc = await PriceAlert.findOneAndUpdate(
      { userId: uid, productId: pid },
      {
        $set: {
          userEmail: email,
          targetPrice: price,
          isActive: true,
          triggeredAt: null,
          lastNotifiedPrice: null,
        },
      },
      { upsert: true, new: true }
    ).lean();
    return serializeAlert(doc);
  }

  return withLocalStoreLock((data) => {
    const now = new Date().toISOString();
    const idx = data.alerts.findIndex((a) => a.userId === uid && a.productId === pid);
    if (idx >= 0) {
      data.alerts[idx] = {
        ...data.alerts[idx],
        userEmail: email,
        targetPrice: price,
        isActive: true,
        triggeredAt: null,
        lastNotifiedPrice: null,
        updatedAt: now,
      };
      return serializeAlert(data.alerts[idx]);
    }

    const alert = {
      id: crypto.randomUUID(),
      userId: uid,
      userEmail: email,
      productId: pid,
      targetPrice: price,
      isActive: true,
      triggeredAt: null,
      lastNotifiedPrice: null,
      createdAt: now,
      updatedAt: now,
    };
    data.alerts.push(alert);
    return serializeAlert(alert);
  });
}

export async function getUserAlerts(userId) {
  const uid = String(userId || '').trim();
  if (!uid) return [];

  if (assertStoreAvailable() === 'mongo') {
    const docs = await PriceAlert.find({ userId: uid }).sort({ createdAt: -1 }).lean();
    return docs.map(serializeAlert);
  }

  const data = await readLocalStore();
  return data.alerts
    .filter((a) => a.userId === uid)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .map(serializeAlert);
}

export async function deleteAlert(alertId, userId) {
  const aid = String(alertId || '').trim();
  const uid = String(userId || '').trim();
  if (!aid || !uid) return false;

  if (assertStoreAvailable() === 'mongo') {
    if (!mongoose.Types.ObjectId.isValid(aid)) return false;
    const deleted = await PriceAlert.findOneAndDelete({ _id: aid, userId: uid }).lean();
    return Boolean(deleted);
  }

  return withLocalStoreLock((data) => {
    const idx = data.alerts.findIndex((a) => a.id === aid && a.userId === uid);
    if (idx === -1) return false;
    data.alerts.splice(idx, 1);
    return true;
  });
}

export async function getActiveAlertsForProduct(productId) {
  const pid = String(productId || '').trim();
  if (!pid) return [];

  if (assertStoreAvailable() === 'mongo') {
    const docs = await PriceAlert.find({ productId: pid, isActive: true }).lean();
    return docs.map(serializeAlert);
  }

  const data = await readLocalStore();
  return data.alerts.filter((a) => a.productId === pid && a.isActive).map(serializeAlert);
}

export async function markAlertTriggered(alertId, price) {
  const aid = String(alertId || '').trim();
  const notifiedPrice = Number(price);
  if (!aid || !Number.isFinite(notifiedPrice)) return null;

  if (assertStoreAvailable() === 'mongo') {
    if (!mongoose.Types.ObjectId.isValid(aid)) return null;
    const updated = await PriceAlert.findByIdAndUpdate(
      aid,
      {
        $set: {
          isActive: false,
          triggeredAt: new Date(),
          lastNotifiedPrice: notifiedPrice,
        },
      },
      { new: true }
    ).lean();
    return serializeAlert(updated);
  }

  return withLocalStoreLock((data) => {
    const idx = data.alerts.findIndex((a) => a.id === aid);
    if (idx === -1) return null;
    const now = new Date().toISOString();
    data.alerts[idx] = {
      ...data.alerts[idx],
      isActive: false,
      triggeredAt: now,
      lastNotifiedPrice: notifiedPrice,
      updatedAt: now,
    };
    return serializeAlert(data.alerts[idx]);
  });
}

// ─── WISHLIST ────────────────────────────────────────────────────────────────

export async function toggleWishlist(userId, productId) {
  const uid = String(userId || '').trim();
  const pid = String(productId || '').trim();
  if (!uid || !pid) {
    throw createError('Valid userId and productId are required.', 400);
  }

  if (assertStoreAvailable() === 'mongo') {
    const existing = await WishlistItem.findOneAndDelete({ userId: uid, productId: pid }).lean();
    if (existing) {
      return { wishlisted: false, productId: pid };
    }
    try {
      await WishlistItem.create({ userId: uid, productId: pid });
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }
    return { wishlisted: true, productId: pid };
  }

  return withLocalStoreLock((data) => {
    const idx = data.wishlist.findIndex((w) => w.userId === uid && w.productId === pid);
    if (idx >= 0) {
      data.wishlist.splice(idx, 1);
      return { wishlisted: false, productId: pid };
    }
    data.wishlist.push({
      id: crypto.randomUUID(),
      userId: uid,
      productId: pid,
      createdAt: new Date().toISOString(),
    });
    return { wishlisted: true, productId: pid };
  });
}

export async function getUserWishlist(userId) {
  const uid = String(userId || '').trim();
  if (!uid) return [];

  if (assertStoreAvailable() === 'mongo') {
    const docs = await WishlistItem.find({ userId: uid }).sort({ createdAt: -1 }).lean();
    return docs.map(serializeWishlistItem);
  }

  const data = await readLocalStore();
  return data.wishlist
    .filter((w) => w.userId === uid)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .map(serializeWishlistItem);
}

export async function getCategoryStats() {
  const all = await getAllTrackedProducts();
  const categoryCounts = {};
  const brandCounts = {};
  const storeSet = new Set();

  for (const p of all) {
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

  return {
    total: all.length,
    categoryCounts,
    brands,
    stores: Array.from(storeSet).sort(),
  };
}
