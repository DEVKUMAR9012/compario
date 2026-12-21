import { createFeedRouter } from './feed.js';
import { withSearchCache } from '../services/matcher/httpSearchCache.js';
import { productLink } from '../../shared/productLink.js';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { optionalAuth } from '../middleware/auth.js';
import * as defaultProductStore from '../productStore.js';
import {
  computeMatchScore,
  discoverLiveProducts,
  filterListingsByAnchorPrice,
  findCrossStoreMatches,
  inferBrandFromTitle,
  normalizeStoreName,
  searchLiveShoppingCatalog,
} from '../services/crossStoreMatcher.js';
import { checkAlertsForProduct } from '../services/priceMonitor.js';
import { enrichProductWithRealData } from '../services/specEnricher.js';
import {
  buildAffiliateUrl,
  buildNormalizedName,
  canonicalizeUrl,
  classifyCategory,
  detectStore,
  extractSpecsFromTitle,
  parsePrice,
  parseProductHtml,
  resolveRedirectsSafely,
  ScrapeError,
  scrapeProductFromUrl,
  validateProductUrl,
} from '../services/urlScraper.js';

const CACHE_TTL_MS = 15 * 60 * 1000;
const SHORTENER_HOSTS = new Set(['amzn.in', 'amzn.to', 'dl.flipkart.com', 'fkrt.it']);

const defaultLiveSearchLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many live search requests. Please wait a moment and try again.',
    code: 'RATE_LIMITED',
  },
});

function withAffiliateUrls(product) {
  if (!product) return null;
  return {
    ...product,
    listings: Array.isArray(product.listings)
      ? product.listings.map((listing) => ({
          ...listing,
          affiliateUrl: buildAffiliateUrl(listing.url || listing.canonicalUrl, listing.store),
        }))
      : [],
  };
}

function isFreshCache(product, canonicalUrl) {
  if (!product || !Array.isArray(product.listings)) return false;
  const matchingListing =
    product.listings.find((l) => l.canonicalUrl === canonicalUrl || l.url === canonicalUrl) ||
    product.listings[0];
  if (!matchingListing?.lastCheckedAt) return false;
  const age = Date.now() - new Date(matchingListing.lastCheckedAt).getTime();
  return Number.isFinite(age) && age >= 0 && age < CACHE_TTL_MS;
}

function isShortenerUrl(urlString) {
  try {
    const host = new URL(urlString).hostname.replace(/^www\./, '').toLowerCase();
    return SHORTENER_HOSTS.has(host);
  } catch {
    return false;
  }
}

function sendError(res, err, fallbackMessage) {
  if (err instanceof ScrapeError) {
    return res.status(err.statusCode || 422).json({
      error: err.message,
      code: err.code,
      ...(err.store ? { store: err.store } : {}),
      ...(err.canonicalUrl ? { canonicalUrl: err.canonicalUrl } : {}),
    });
  }
  if (err && typeof err.statusCode === 'number') {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error('[products]', err);
  return res.status(500).json({ error: fallbackMessage });
}

function buildFallbackProductData(body, canonicalUrl) {
  const fb =
    body?.fallbackProduct && typeof body.fallbackProduct === 'object' ? body.fallbackProduct : body;
  const title = String(fb?.title || '').replace(/\s+/g, ' ').trim();
  const price = parsePrice(fb?.price);
  if (!title || price === null || price <= 0) {
    return null;
  }

  const brand = String(fb?.brand || '').trim() || inferBrandFromTitle(title);
  const category = classifyCategory(title, canonicalUrl, String(fb?.category || ''));
  const store = normalizeStoreName(fb?.store, canonicalUrl) || detectStore(canonicalUrl);
  const rawImage = String(fb?.image || '').trim();
  const image = /^https?:\/\//i.test(rawImage) ? rawImage : '';
  const shipping = String(fb?.shipping || '').trim();

  return {
    title,
    normalizedName: buildNormalizedName(title, brand),
    brand,
    category,
    image,
    images: image ? [image] : [],
    listing: {
      store,
      url: canonicalUrl,
      canonicalUrl,
      price,
      currency: 'INR',
      inStock: true,
      seller: String(fb?.seller || store).trim(),
      shipping,
      lastCheckedAt: new Date(),
    },
  };
}

function sanitizeIncomingOffers(baseProduct, rawOffers, excludeUrl = '') {
  if (!Array.isArray(rawOffers) || rawOffers.length === 0) {
    return { listings: [], filteredOutCount: 0, anchorPrice: null };
  }
  const existingUrls = new Set(
    [
      excludeUrl,
      ...(Array.isArray(baseProduct?.listings)
        ? baseProduct.listings.flatMap((l) => [l.canonicalUrl, l.url].filter(Boolean))
        : []),
    ].filter(Boolean)
  );

  const sanitized = [];
  let filteredOutCount = 0;
  for (const offer of rawOffers) {
    const rawOfferUrl = offer?.url || offer?.canonicalUrl;
    const price = parsePrice(offer?.price);
    if (!rawOfferUrl || price === null || price <= 0) continue;

    let canonical;
    try {
      validateProductUrl(rawOfferUrl);
      canonical = canonicalizeUrl(rawOfferUrl);
    } catch {
      continue;
    }

    if (existingUrls.has(canonical)) continue;
    const offerTitle = String(offer?.title || baseProduct?.title || '').trim();
    if (offerTitle && baseProduct?.title) {
      const score = computeMatchScore(baseProduct, {
        title: offerTitle,
        brand: offer?.brand || baseProduct.brand,
        price,
      }, { skipPriceSanity: true });
      if (!score.matched) {
        filteredOutCount += 1;
        continue;
      }
    }

    existingUrls.add(canonical);
    const store = normalizeStoreName(offer?.store, canonical) || detectStore(canonical);
    const rawImage = String(offer?.image || '').trim();
    sanitized.push({
      store,
      url: canonical,
      canonicalUrl: canonical,
      price,
      currency: 'INR',
      inStock: true,
      seller: String(offer?.seller || store).trim(),
      shipping: String(offer?.shipping || '').trim(),
      ...( /^https?:\/\//i.test(rawImage) ? { image: rawImage } : {} ),
      lastCheckedAt: new Date(),
    });
  }
  const priceFiltered = filterListingsByAnchorPrice(baseProduct, sanitized);
  return {
    listings: priceFiltered.listings,
    filteredOutCount: filteredOutCount + priceFiltered.filteredOutCount,
    anchorPrice: priceFiltered.anchorPrice,
  };
}

export function createProductsRouter({
  scraper = scrapeProductFromUrl,
  resolver = resolveRedirectsSafely,
  store = defaultProductStore,
  matcher = findCrossStoreMatches,
  discoverer = discoverLiveProducts,
  liveSearcher = searchLiveShoppingCatalog,
  enricher = enrichProductWithRealData,
  liveSearchLimiter = defaultLiveSearchLimiter,
  onProductUpdated = checkAlertsForProduct,
} = {}) {
  const router = express.Router();
  const searchHttp = withSearchCache(liveSearcher);
  router.use('/feed', createFeedRouter(store, withAffiliateUrls));

  async function handleTrackRequest(req, res, { defaultAutoCompare = false } = {}) {
    try {
      const rawUrl = productLink(req.body?.url) || req.body?.url;
      const forceRefresh = Boolean(req.body?.forceRefresh);
      const autoCompare =
        req.body?.autoCompare !== undefined ? Boolean(req.body.autoCompare) : defaultAutoCompare;
      const userId = req.user?.id || '';
      const rawOffers = req.body?.offers || req.body?.fallbackProduct?.offers;

      validateProductUrl(rawUrl);
      const initialCanonical = canonicalizeUrl(rawUrl);
      const fallbackData = buildFallbackProductData(req.body, initialCanonical);

      if (!forceRefresh && !isShortenerUrl(initialCanonical)) {
        const cachedProduct = await store.findProductByUrl(initialCanonical);
        if (isFreshCache(cachedProduct, initialCanonical)) {
          let nextProduct = cachedProduct;
          const extraFromCache = sanitizeIncomingOffers(nextProduct, rawOffers, initialCanonical);
          if (extraFromCache.listings.length > 0) {
            nextProduct = await store.mergeListingsIntoProduct(nextProduct.id, extraFromCache.listings, {
              incrementTrackCount: false,
            });
          }
          return res.json({
            product: withAffiliateUrls(nextProduct),
            cached: true,
            metadata: {
              filteredOutCount: extraFromCache.filteredOutCount,
              anchorPrice: extraFromCache.anchorPrice,
            },
          });
        }
      }

      let scraped;
      let fallbackUsed = false;
      try {
        if (scraper === scrapeProductFromUrl && isShortenerUrl(initialCanonical)) {
          const resolved = await resolver(rawUrl);
          if (!forceRefresh) {
            const cachedResolved = await store.findProductByUrl(resolved.canonicalUrl);
            if (isFreshCache(cachedResolved, resolved.canonicalUrl)) {
              return res.json({
                product: withAffiliateUrls(cachedResolved),
                cached: true,
              });
            }
          }
          scraped = parseProductHtml(resolved.html, resolved.finalUrl, resolved.status);
        } else {
          scraped = await scraper(rawUrl);
          const resolvedCanonical = scraped?.listing?.canonicalUrl;
          if (!forceRefresh && resolvedCanonical && resolvedCanonical !== initialCanonical) {
            const cachedResolved = await store.findProductByUrl(resolvedCanonical);
            if (isFreshCache(cachedResolved, resolvedCanonical)) {
              return res.json({
                product: withAffiliateUrls(cachedResolved),
                cached: true,
              });
            }
          }
        }
      } catch (scrapeErr) {
        if (
          scrapeErr instanceof ScrapeError &&
          (scrapeErr.code === 'SSRF_BLOCKED' || scrapeErr.code === 'INVALID_URL')
        ) {
          throw scrapeErr;
        }
        if (!fallbackData) {
          throw scrapeErr;
        }
        scraped = fallbackData;
        fallbackUsed = true;
      }

      if (fallbackData?.image && !scraped?.image) {
        scraped = {
          ...scraped,
          image: fallbackData.image,
          images: Array.isArray(scraped.images) && scraped.images.length > 0 ? scraped.images : [fallbackData.image],
        };
      }

      let saved = await store.upsertProductFromListing({
        ...scraped,
        addedBy: userId,
        incrementTrackCount: true,
      });

      const primaryUrl = saved.listings?.[0]?.canonicalUrl || initialCanonical;
      const incomingOffers = sanitizeIncomingOffers(saved, rawOffers, primaryUrl);
      if (incomingOffers.listings.length > 0) {
        saved = await store.mergeListingsIntoProduct(saved.id, incomingOffers.listings, {
          incrementTrackCount: false,
        });
      }

      let compareWarnings;
      let compareMetadata = {
        filteredOutCount: incomingOffers.filteredOutCount,
        anchorPrice: incomingOffers.anchorPrice,
      };
      if (autoCompare) {
        try {
          const {
            matches = [],
            warnings = [],
            enrichedImage = '',
            metadata = {},
          } = await matcher(saved, { timeoutMs: 4500 });
          compareMetadata = {
            ...metadata,
            filteredOutCount: incomingOffers.filteredOutCount + Number(metadata.filteredOutCount || 0),
          };
          if (matches.length > 0 || (!saved.image && enrichedImage)) {
            saved = await store.mergeListingsIntoProduct(saved.id, matches, {
              image: !saved.image ? enrichedImage : '',
              incrementTrackCount: false,
            });
          }
          if (warnings.length > 0) compareWarnings = warnings;
        } catch (compareErr) {
          compareWarnings = [{ store: 'All', reason: compareErr?.message || 'Auto-compare failed' }];
        }
      }

      if (onProductUpdated) {
        await onProductUpdated(saved).catch((err) => {
          console.error('[products:track] alert check failed:', err);
        });
      }

      return res.json({
        product: withAffiliateUrls(saved),
        cached: false,
        ...(fallbackUsed ? { fallbackUsed: true } : {}),
        ...(compareWarnings ? { compareWarnings } : {}),
        metadata: compareMetadata,
      });
    } catch (err) {
      return sendError(res, err, 'Failed to track product URL.');
    }
  }

  // ─── POST /api/products/track & /track-from-search ─────────────────────────
  router.post('/track', optionalAuth, (req, res) =>
    handleTrackRequest(req, res, { defaultAutoCompare: false })
  );

  router.post('/track-from-search', optionalAuth, (req, res) =>
    handleTrackRequest(req, res, { defaultAutoCompare: true })
  );

  // ─── GET /api/products ─────────────────────────────────────────────────────
  router.get('/', async (req, res) => {
    try {
      const result = await store.searchProducts({
        query: req.query.q,
        category: req.query.category,
        brand: req.query.brand,
        store: req.query.store,
        minPrice: req.query.minPrice,
        maxPrice: req.query.maxPrice,
        onlyDrops: req.query.onlyDrops,
        sort: req.query.sort,
        page: req.query.page,
        limit: req.query.limit,
      });

      return res.json({
        ...result,
        products: result.products.map(withAffiliateUrls),
      });
    } catch (err) {
      return sendError(res, err, 'Failed to search tracked products.');
    }
  });

  // ─── GET /api/products/stats ───────────────────────────────────────────────
  router.get('/stats', async (_req, res) => {
    try {
      const stats = await store.getCategoryStats();
      return res.json(stats);
    } catch (err) {
      return sendError(res, err, 'Failed to fetch catalog statistics.');
    }
  });

  // ─── POST /api/products/discover ───────────────────────────────────────────
  router.post('/discover', async (req, res) => {
    try {
      const query = String(req.body?.query || '').trim();
      const category = String(req.body?.category || '').trim();
      const limit = Number(req.body?.limit) || 12;
      const page = Math.max(1, Math.floor(Number(req.body?.page) || 1));

      const { items = [], searchedStores = [], warnings = [] } = await discoverer(query, {
        category,
        limit,
        page,
      });

      const savedById = new Map();
      for (const item of items) {
        try {
          const saved = await store.upsertProductFromListing({
            ...item,
            incrementTrackCount: false,
          });
          savedById.set(saved.id, saved);
        } catch {
          // Skip invalid candidate without failing the rest
        }
      }

      const products = Array.from(savedById.values()).map(withAffiliateUrls);
      return res.json({
        products,
        discoveredCount: products.length,
        page,
        searchedStores,
        warnings,
      });
    } catch (err) {
      return sendError(res, err, 'Failed to discover live store products.');
    }
  });

  // ─── GET /api/products/live-search ─────────────────────────────────────────
  router.get('/live-search', liveSearchLimiter, async (req, res) => {
    try {
      const query = String(req.query.q || '').trim();
      if (!query) {
        return res.status(400).json({
          error: 'Please enter a product name to search live stores.',
          code: 'INVALID_QUERY',
        });
      }
      const limit = Number(req.query.limit) || 20;
      const category = String(req.query.category || '').trim();
      const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
      const result = await searchHttp(query, { limit, category, page });
      return res.json(result);
    } catch (err) {
      return sendError(res, err, 'Failed to search live Indian stores.');
    }
  });

  // ─── GET /api/products/drops ───────────────────────────────────────────────
  router.get('/drops', async (req, res) => {
    try {
      const drops = await store.getTopPriceDrops(req.query.limit);
      return res.json({
        products: drops.map(withAffiliateUrls),
      });
    } catch (err) {
      return sendError(res, err, 'Failed to fetch price drops.');
    }
  });

  router.get('/savings', async (req, res) => {
    try {
      const products = await store.getTopMultiStoreSavings(req.query.limit);
      return res.json({ products });
    } catch (err) {
      return sendError(res, err, 'Failed to fetch multi-store savings.');
    }
  });

  // ─── GET /api/products/:idOrSlug ───────────────────────────────────────────
  router.get('/:idOrSlug', async (req, res) => {
    try {
      const product = await store.findProductByIdOrSlug(req.params.idOrSlug);
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      const existingSpecs = product.specs && typeof product.specs === 'object' ? product.specs : {};
      const titleFallback = extractSpecsFromTitle(product.title, product.category);
      const mergedSpecs = { ...titleFallback, ...existingSpecs };
      return res.json({
        product: withAffiliateUrls({
          ...product,
          specs: mergedSpecs,
        }),
      });
    } catch (err) {
      return sendError(res, err, 'Failed to load product details.');
    }
  });

  // ─── GET /api/products/:idOrSlug/similar ───────────────────────────────────
  router.get('/:idOrSlug/similar', async (req, res) => {
    try {
      const existing = await store.findProductByIdOrSlug(req.params.idOrSlug);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const limit = Math.max(1, Math.min(24, Number(req.query.limit) || 8));
      const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
      const discoverPage = Math.max(1, Math.floor(Number(req.query.discoverPage) || 0));

      if (discoverPage > 0) {
        const searchHint =
          existing.brand && existing.category && existing.category !== 'General'
            ? `${existing.brand} ${existing.category}`
            : existing.category && existing.category !== 'General'
              ? existing.category
              : existing.title;
        try {
          const { items = [] } = await discoverer(searchHint, {
            category: existing.category,
            limit: 12,
            page: discoverPage,
          });
          for (const item of items) {
            try {
              await store.upsertProductFromListing({ ...item, incrementTrackCount: false });
            } catch {
              // Skip invalid discovered candidate
            }
          }
        } catch {
          // Serve existing catalog candidates gracefully even if discovery fails
        }
      }

      const all = await store.getAllTrackedProducts();
      const targetCat = String(existing.category || '').toLowerCase();
      const targetBrand = String(existing.brand || '').toLowerCase();
      const targetPrice = Number(existing.currentBestPrice || 0);

      const candidates = all
        .filter((p) => p.id !== existing.id)
        .filter((p) => !targetCat || targetCat === 'general' || String(p.category || '').toLowerCase() === targetCat)
        .sort((a, b) => {
          const aBrand = targetBrand && String(a.brand || '').toLowerCase() === targetBrand ? 1 : 0;
          const bBrand = targetBrand && String(b.brand || '').toLowerCase() === targetBrand ? 1 : 0;
          if (bBrand !== aBrand) return bBrand - aBrand;
          if (targetPrice > 0) {
            const diffA = Math.abs(Number(a.currentBestPrice || 0) - targetPrice);
            const diffB = Math.abs(Number(b.currentBestPrice || 0) - targetPrice);
            return diffA - diffB;
          }
          return (b.trackCount || 0) - (a.trackCount || 0);
        });

      const total = candidates.length;
      const start = (page - 1) * limit;
      const slice = candidates.slice(start, start + limit).map(withAffiliateUrls);

      return res.json({
        products: slice,
        total,
        page,
        limit,
        hasMoreLocal: start + slice.length < total,
      });
    } catch (err) {
      return sendError(res, err, 'Failed to load similar products.');
    }
  });

  // ─── POST /api/products/:idOrSlug/enrich ───────────────────────────────────
  router.post('/:idOrSlug/enrich', async (req, res) => {
    try {
      const existing = await store.findProductByIdOrSlug(req.params.idOrSlug);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      const enriched = await enricher(existing, {
        store,
        force: Boolean(req.body?.force),
      });
      return res.json({
        product: withAffiliateUrls(enriched || existing),
      });
    } catch (err) {
      return sendError(res, err, 'Failed to enrich product specifications.');
    }
  });

  // ─── POST /api/products/:idOrSlug/refresh ──────────────────────────────────
  router.post('/:idOrSlug/refresh', async (req, res) => {
    try {
      const existing = await store.findProductByIdOrSlug(req.params.idOrSlug);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const listings = Array.isArray(existing.listings) ? existing.listings : [];
      if (listings.length === 0) {
        return res.status(422).json({
          error: 'Product has no store listings to refresh.',
          code: 'NO_LISTINGS',
        });
      }

      const settled = await Promise.allSettled(
        listings.map((listing) => scraper(listing.canonicalUrl || listing.url))
      );

      const refreshedListings = [];
      const errors = [];

      settled.forEach((outcome, index) => {
        const listing = listings[index];
        if (outcome.status === 'fulfilled' && outcome.value?.listing) {
          refreshedListings.push(outcome.value.listing);
        } else {
          const reason = outcome.status === 'rejected' ? outcome.reason : new Error('Scrape failed');
          errors.push({
            store: listing.store,
            url: listing.canonicalUrl || listing.url,
            error: reason?.message || 'Refresh failed.',
            code: reason?.code || 'REFRESH_FAILED',
          });
        }
      });

      if (refreshedListings.length === 0) {
        return res.status(422).json({
          error: errors[0]?.error || 'Failed to refresh product prices.',
          code: errors[0]?.code || 'REFRESH_FAILED',
          errors,
        });
      }

      const updated = await store.upsertProductFromListing({
        productId: existing.id,
        title: existing.title,
        listings: refreshedListings,
        incrementTrackCount: false,
      });

      if (onProductUpdated) {
        await onProductUpdated(updated).catch((err) => {
          console.error('[products:refresh] alert check failed:', err);
        });
      }

      return res.json({
        product: withAffiliateUrls(updated),
        refreshedCount: refreshedListings.length,
        failedCount: errors.length,
        errors,
      });
    } catch (err) {
      return sendError(res, err, 'Failed to refresh product prices.');
    }
  });

  // ─── POST /api/products/:idOrSlug/compare ──────────────────────────────────
  router.post('/:idOrSlug/compare', async (req, res) => {
    try {
      const existing = await store.findProductByIdOrSlug(req.params.idOrSlug);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const {
        matches = [],
        searchedStores = [],
        warnings = [],
        enrichedImage = '',
        metadata = {},
      } = await matcher(existing);
      const existingUrls = new Set(
        (existing.listings || []).flatMap((l) => [l.canonicalUrl, l.url].filter(Boolean))
      );

      let updatedProduct = existing;
      if (matches.length > 0 || (!existing.image && enrichedImage)) {
        updatedProduct = await store.mergeListingsIntoProduct(existing.id, matches, {
          image: !existing.image ? enrichedImage : '',
          incrementTrackCount: false,
        });
        if (onProductUpdated) {
          await onProductUpdated(updatedProduct).catch((err) => {
            console.error('[products:compare] alert check failed:', err);
          });
        }
      }

      const addedListings = matches
        .filter((m) => !existingUrls.has(m.canonicalUrl || m.url))
        .map((m) => ({
          ...m,
          affiliateUrl: buildAffiliateUrl(m.url || m.canonicalUrl, m.store),
        }));

      return res.json({
        product: withAffiliateUrls(updatedProduct),
        addedListings,
        searchedStores,
        warnings,
        metadata: {
          ...metadata,
          filteredOutCount: Number(metadata.filteredOutCount ?? 0),
        },
      });
    } catch (err) {
      return sendError(res, err, 'Failed to compare prices across stores.');
    }
  });

  // ─── POST /api/products/:idOrSlug/listings ─────────────────────────────────
  router.post('/:idOrSlug/listings', async (req, res) => {
    try {
      const existing = await store.findProductByIdOrSlug(req.params.idOrSlug);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const rawUrl = productLink(req.body?.url) || req.body?.url;
      validateProductUrl(rawUrl);

      const scraped = await scraper(rawUrl);
      const updated = await store.mergeListingsIntoProduct(existing.id, [scraped.listing], {
        incrementTrackCount: true,
      });

      if (onProductUpdated) {
        await onProductUpdated(updated).catch((err) => {
          console.error('[products:listings] alert check failed:', err);
        });
      }

      const targetUrl = scraped.listing.canonicalUrl || scraped.listing.url;
      const withAffiliate = withAffiliateUrls(updated);
      const addedListing =
        withAffiliate.listings.find(
          (l) => l.canonicalUrl === targetUrl || l.url === targetUrl
        ) || {
          ...scraped.listing,
          affiliateUrl: buildAffiliateUrl(targetUrl, scraped.listing.store),
        };

      return res.json({
        product: withAffiliate,
        addedListing,
      });
    } catch (err) {
      return sendError(res, err, 'Failed to attach store listing.');
    }
  });

  return router;
}

export default createProductsRouter();
