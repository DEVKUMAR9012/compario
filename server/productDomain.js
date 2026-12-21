import { computeMatchScore, normalizeStoreName } from './services/crossStoreMatcher.js';
import { isExcludedInternationalDomain } from './services/urlScraper.js';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

export function createError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function slugify(value) {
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

export function toArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  return String(value)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

export function computeNormalizedName(title, brand, provided) {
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
  const url = listing.url || '';
  const canonicalUrl = listing.canonicalUrl || url;
  return {
    id: listing._id || listing.id ? String(listing._id || listing.id) : undefined,
    store: normalizeStoreName(listing.store, canonicalUrl),
    url,
    canonicalUrl,
    price: Math.round(Number(listing.price || 0)),
    mrp: listing.mrp !== undefined && listing.mrp !== null ? Math.round(Number(listing.mrp)) : undefined,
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
  const rawListings = Array.isArray(doc.listings) ? doc.listings : [];
  const filteredRawListings = rawListings.filter(
    (l) => !isExcludedInternationalDomain(l.canonicalUrl || l.url, l.store)
  );
  const rawPriceHistory = Array.isArray(doc.priceHistory) ? doc.priceHistory : [];
  const metrics = recalculateProductMetrics(rawListings, rawPriceHistory);
  const currentBestPrice = metrics.currentBestPrice;
  const avgPrice90D = metrics.avgPrice90D;
  const maxListingMrp = Math.max(
    0,
    ...filteredRawListings.map((l) => Math.round(Number(l.mrp || 0)))
  );
  const docMrp = Math.round(Number(doc.mrp || 0));
  const resolvedMrp = Math.max(docMrp, maxListingMrp);
  const mrp = currentBestPrice > 0 && resolvedMrp > currentBestPrice ? resolvedMrp : 0;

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
    mrp,
    bankOffers: Array.isArray(doc.bankOffers) ? doc.bankOffers : [],
    specsUpdatedAt: doc.specsUpdatedAt || null,
    listings: filteredRawListings.map(serializeListing).filter(Boolean),
    lowestPrice: metrics.lowestPrice,
    highestPrice: metrics.highestPrice,
    avgPrice90D,
    currentBestPrice,
    currentBestStore: metrics.currentBestStore,
    priceDropPercentage: computeDropPercentage(avgPrice90D, currentBestPrice),
    priceHistory: rawPriceHistory
      .filter((h) => !isExcludedInternationalDomain('https://google.com', h.store))
      .map((h) => ({
        price: Math.round(Number(h.price || 0)),
        store: normalizeStoreName(h.store),
        inStock: h.inStock !== false,
        recordedAt: h.recordedAt,
      })),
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
    channels: {
      email: doc.channels?.email !== false,
      whatsapp: doc.channels?.whatsapp !== false,
      telegram: doc.channels?.telegram !== false,
    },
    lastDelivery: doc.lastDelivery || {},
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

export function extractIncomingListings(productData) {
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
    if (!Number.isFinite(price) || price <= 0) {
      throw createError('A valid listing price greater than ₹0 is required.', 400);
    }
    const canonicalUrl = String(item.canonicalUrl || url).trim();
    const mrp = item.mrp !== undefined && item.mrp !== null && item.mrp !== '' ? Number(item.mrp) : undefined;
    return {
      store: normalizeStoreName(item.store || inferStoreFromUrl(canonicalUrl || url), canonicalUrl || url),
      url,
      canonicalUrl,
      price: Math.round(price),
      ...(Number.isFinite(mrp) && mrp >= 0 ? { mrp: Math.round(mrp) } : {}),
      currency: String(item.currency || 'INR').trim().toUpperCase(),
      inStock: item.inStock !== false,
      seller: String(item.seller || '').trim(),
      shipping: String(item.shipping || '').trim(),
      lastCheckedAt: item.lastCheckedAt ? new Date(item.lastCheckedAt) : new Date(),
    };
  });
}

function getDailyBestPrices(priceHistory) {
  const bestByDay = new Map();
  for (const point of priceHistory) {
    const timestamp = new Date(point.recordedAt).getTime();
    const price = Math.round(Number(point.price));
    if (
      point.inStock === false ||
      !Number.isFinite(timestamp) ||
      !Number.isFinite(price) ||
      price <= 0
    ) continue;

    const day = getIndiaCalendarDay(timestamp);
    const previous = bestByDay.get(day);
    if (!previous || price < previous.price) {
      bestByDay.set(day, { price, timestamp });
    }
  }
  return Array.from(bestByDay.values()).sort((a, b) => a.timestamp - b.timestamp);
}

function getIndiaCalendarDay(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getStoreKey(listing) {
  return normalizeStoreName(listing.store, listing.canonicalUrl || listing.url).toLowerCase();
}

function isVerifiedIndianListing(listing) {
  if (
    !listing ||
    listing.inStock === false ||
    String(listing.currency || 'INR').toUpperCase() !== 'INR' ||
    !(Number(listing.price) > 0) ||
    isExcludedInternationalDomain(listing.canonicalUrl || listing.url, listing.store)
  ) {
    return false;
  }
  try {
    const parsed = new URL(listing.canonicalUrl || listing.url);
    return ['http:', 'https:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function getOtherStoreMedianPrice(incoming, currentListings, incomingListings) {
  const incomingStore = getStoreKey(incoming);
  const freshestByStore = new Map();

  for (const listing of [...currentListings, ...incomingListings]) {
    if (!isVerifiedIndianListing(listing)) continue;
    const storeKey = getStoreKey(listing);
    if (!storeKey || storeKey === incomingStore) continue;
    const checkedAt = new Date(listing.lastCheckedAt || 0).getTime();
    const previous = freshestByStore.get(storeKey);
    if (!previous || checkedAt >= previous.checkedAt) {
      freshestByStore.set(storeKey, { price: Math.round(Number(listing.price)), checkedAt });
    }
  }

  const prices = Array.from(freshestByStore.values(), ({ price }) => price).sort((a, b) => a - b);
  if (prices.length === 0) return null;
  const middle = Math.floor(prices.length / 2);
  return prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2;
}

function isExtremePriceOutlier(incoming, currentListings, incomingListings) {
  const median = getOtherStoreMedianPrice(incoming, currentListings, incomingListings);
  return median !== null && Number(incoming.price) < median * 0.15;
}

function recalculateProductMetrics(listings, priceHistory) {
  const indianListings = listings.filter(
    (listing) =>
      String(listing.currency || 'INR').toUpperCase() === 'INR' &&
      !isExcludedInternationalDomain(listing.canonicalUrl || listing.url, listing.store)
  );
  const inStock = indianListings.filter((l) => l.inStock !== false && Number.isFinite(l.price));
  const bestPool = inStock.length > 0 ? inStock : indianListings.filter((l) => Number.isFinite(l.price));

  let currentBestPrice = 0;
  let currentBestStore = '';
  if (bestPool.length > 0) {
    const best = bestPool.reduce((min, item) => (item.price < min.price ? item : min), bestPool[0]);
    currentBestPrice = best.price;
    currentBestStore = normalizeStoreName(best.store, best.canonicalUrl || best.url);
  }

  const excludedStoreNames = new Set(
    listings
      .filter((listing) => isExcludedInternationalDomain(listing.canonicalUrl || listing.url, listing.store))
      .map((listing) => normalizeStoreName(listing.store, listing.canonicalUrl || listing.url).toLowerCase())
  );
  const dailyBestPrices = getDailyBestPrices(
    priceHistory.filter((point) => {
      const normStore = normalizeStoreName(point.store).toLowerCase();
      return !excludedStoreNames.has(normStore) && !isExcludedInternationalDomain('https://google.com', point.store);
    })
  );
  const hasTrackedRange = dailyBestPrices.length >= 2;
  const lowestPrice = hasTrackedRange
    ? Math.min(...dailyBestPrices.map((point) => point.price))
    : 0;
  const highestPrice = hasTrackedRange
    ? Math.max(...dailyBestPrices.map((point) => point.price))
    : 0;

  const cutoff = Date.now() - NINETY_DAYS_MS;
  const recentDailyPrices = dailyBestPrices
    .filter((point) => point.timestamp >= cutoff)
    .map((point) => point.price);
  const avgPrice90D =
    recentDailyPrices.length >= 2
      ? Math.round(recentDailyPrices.reduce((sum, price) => sum + price, 0) / recentDailyPrices.length)
      : 0;

  return {
    currentBestPrice,
    currentBestStore,
    lowestPrice,
    highestPrice,
    avgPrice90D,
    priceDropPercentage: computeDropPercentage(avgPrice90D, currentBestPrice),
  };
}

export function mergeProductState(existing, productData, incomingListings, now) {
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

  const incomingMrp = Math.max(
    Number(productData.mrp || 0),
    ...incomingListings.map((l) => Number(l.mrp || 0))
  );
  const nextMrp = Math.max(Number(existing?.mrp || 0), incomingMrp);
  const nextBankOffers =
    Array.isArray(productData.bankOffers) && productData.bankOffers.length > 0
      ? productData.bankOffers
      : Array.isArray(existing?.bankOffers)
        ? existing.bankOffers
        : [];

  const listings = Array.isArray(existing?.listings) ? existing.listings.map((l) => ({ ...l })) : [];
  const priceHistory = Array.isArray(existing?.priceHistory)
    ? existing.priceHistory.map((h) => ({ ...h }))
    : [];

  let addedNewListing = false;
  let acceptedListingCount = 0;
  const currentIndiaDay = getIndiaCalendarDay(now);
  for (const incoming of incomingListings) {
    if (isExtremePriceOutlier(incoming, listings, incomingListings)) {
      console.warn(
        `[productStore] Rejected implausible ${incoming.store} price for ${nextTitle}: ₹${incoming.price}`
      );
      continue;
    }

    const existingIdx = listings.findIndex(
      (l) =>
        (incoming.canonicalUrl && l.canonicalUrl === incoming.canonicalUrl) ||
        l.url === incoming.url
    );
    const previousListing = existingIdx >= 0 ? listings[existingIdx] : null;
    const storeKey = getStoreKey(incoming);
    const priorHistory = priceHistory
      .filter((point) => normalizeStoreName(point.store).toLowerCase() === storeKey)
      .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
    const latestPoint = priorHistory[0];
    const previousPrice = previousListing
      ? Number(previousListing.price)
      : latestPoint
        ? Number(latestPoint.price)
        : null;
    const previousInStock = previousListing
      ? previousListing.inStock !== false
      : latestPoint
        ? latestPoint.inStock !== false
        : null;
    const priceOrStockChanged =
      previousPrice === null ||
      previousPrice !== incoming.price ||
      previousInStock !== (incoming.inStock !== false);
    const hasPointToday = priorHistory.some(
      (point) => getIndiaCalendarDay(point.recordedAt) === currentIndiaDay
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

    acceptedListingCount += 1;
    if (!hasPointToday || priceOrStockChanged) {
      priceHistory.push({
        price: incoming.price,
        store: incoming.store,
        inStock: incoming.inStock !== false,
        recordedAt: now,
      });
    }
  }

  if (incomingListings.length > 0 && acceptedListingCount === 0) {
    throw createError('Price update rejected because it is implausibly low versus other stores.', 422);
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
    ...(nextMrp > 0 ? { mrp: Math.round(nextMrp) } : {}),
    ...(nextBankOffers.length > 0 ? { bankOffers: nextBankOffers } : {}),
    listings,
    priceHistory,
    ...metrics,
    addedBy: existing?.addedBy || String(productData.addedBy || ''),
    trackCount: shouldIncrement ? baseTrackCount + 1 : baseTrackCount,
  };
}

export function findBestMatchIndex(products, candidate) {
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

export function normalizeAlertChannels(input) {
  if (!input || typeof input !== 'object') {
    return { email: true, whatsapp: true, telegram: true };
  }
  return {
    email: input.email !== false,
    whatsapp: input.whatsapp !== false,
    telegram: input.telegram !== false,
  };
}

export const ELECTRONICS_CATEGORY_SLUGS = new Set([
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
