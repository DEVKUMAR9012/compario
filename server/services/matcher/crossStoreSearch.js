import { SEARCH_TIMEOUT_MS, isSerperConfigured, fetchSerperShoppingCached, fetchSerperWebOffers, describeSerperFailure } from './serperClient.js';
import { DEFAULT_ADAPTERS, runStoreAdapters } from './storeAdapters.js';
import { buildSearchQuery, computeMatchScore, extractPriceValue, filterListingsByAnchorPrice } from './matchScoring.js';
import { isExcludedInternationalDomain, canonicalizeUrl, buildAffiliateUrl } from '../urlScraper.js';
import { normalizeStoreName } from './storeNames.js';
import { isVehicleOrAutoQuery, cleanText } from './brandAndVariant.js';

export async function findCrossStoreMatches(product, options = {}) {
  const {
    includeExistingStores = false,
    fetchImpl = globalThis.fetch,
    timeoutMs = SEARCH_TIMEOUT_MS,
    adapters = DEFAULT_ADAPTERS,
  } = options;

  const query = buildSearchQuery(product);
  if (!query) {
    return {
      matches: [],
      searchedStores: [],
      warnings: [{ store: 'All', reason: 'Empty search query' }],
      enrichedImage: '',
      metadata: { filteredOutCount: 0, anchorPrice: null },
    };
  }

  const existingStores = new Set(
    (Array.isArray(product?.listings) ? product.listings : [])
      .filter((listing) => !isExcludedInternationalDomain(listing.canonicalUrl || listing.url))
      .map((listing) => normalizeStoreName(listing.store, listing.canonicalUrl || listing.url).toLowerCase())
      .filter(Boolean)
  );

  let candidates = [];
  let searchedStores = [];
  let warnings = [];

  if (isSerperConfigured() && !options.adaptersOnly) {
    try {
      const wantWebVehicles = isVehicleOrAutoQuery(query);
      const [shopRes, webRes] = wantWebVehicles
        ? await Promise.allSettled([
            fetchSerperShoppingCached(query, { fetchImpl, timeoutMs }),
            fetchSerperWebOffers(query, { fetchImpl, timeoutMs }),
          ])
        : [
            await fetchSerperShoppingCached(query, { fetchImpl, timeoutMs })
              .then((value) => ({ status: 'fulfilled', value }))
              .catch((reason) => ({ status: 'rejected', reason })),
            { status: 'fulfilled', value: { items: [] } },
          ];

      if (shopRes.status === 'rejected' && (!wantWebVehicles || webRes.status === 'rejected')) {
        throw shopRes.reason;
      }

      const shopItems = shopRes.status === 'fulfilled' ? shopRes.value.items : [];
      const webItems = webRes.status === 'fulfilled' ? webRes.value.items : [];
      const mergedItems = wantWebVehicles ? [...webItems, ...shopItems] : shopItems;

      if (mergedItems.length > 0) {
        candidates = mergedItems;
        searchedStores = Array.from(
          new Set(['Google Shopping (Serper)', ...mergedItems.map((item) => item.store).filter(Boolean)])
        );
      }
    } catch (err) {
      warnings.push({
        store: 'Google Shopping (Serper)',
        reason: describeSerperFailure(err),
      });
    }
  }

  if (candidates.length === 0) {
    const selectedAdapters = includeExistingStores
      ? adapters
      : adapters.filter((a) => !existingStores.has(a.store.toLowerCase()));

    const fallback = await runStoreAdapters(
      query,
      selectedAdapters,
      { fetchImpl, timeoutMs }
    );
    candidates = fallback.candidates;
    searchedStores = fallback.searchedStores;
    warnings = [...warnings, ...fallback.warnings];
  }

  const modelMatchedCandidates = [];
  let filteredOutCount = 0;
  for (const cand of candidates) {
    let canonical;
    try {
      canonical = canonicalizeUrl(cand.canonicalUrl || cand.url);
    } catch {
      continue;
    }
    if (isExcludedInternationalDomain(canonical, cand.store)) {
      filteredOutCount += 1;
      continue;
    }
    const normalizedStore = normalizeStoreName(cand.store, canonical);
    const storeKey = normalizedStore.toLowerCase();
    if (!includeExistingStores && existingStores.has(storeKey)) continue;

    const evaluation = computeMatchScore(product, cand, { skipPriceSanity: true });
    if (!evaluation.matched || extractPriceValue(cand) === null) {
      filteredOutCount += 1;
      continue;
    }

    modelMatchedCandidates.push({
      ...cand,
      store: normalizedStore,
      url: canonical,
      canonicalUrl: canonical,
      matchScore: evaluation.score,
    });
  }

  const priceFiltered = filterListingsByAnchorPrice(product, modelMatchedCandidates);
  filteredOutCount += priceFiltered.filteredOutCount;

  // Keep the highest-scoring in-band candidate per store.
  const bestByStore = new Map();
  for (const candidate of priceFiltered.listings) {
    const storeKey = candidate.store.toLowerCase();
    const previous = bestByStore.get(storeKey);
    if (
      !previous ||
      candidate.matchScore > previous.matchScore ||
      (candidate.matchScore === previous.matchScore &&
        (candidate.price < previous.price || (candidate.price === previous.price && !previous.image && candidate.image)))
    ) {
      bestByStore.set(storeKey, {
        store: candidate.store,
        url: candidate.url,
        canonicalUrl: candidate.canonicalUrl,
        affiliateUrl: buildAffiliateUrl(candidate.canonicalUrl, candidate.store),
        price: Math.round(Number(candidate.price)),
        currency: candidate.currency || 'INR',
        inStock: candidate.inStock !== false,
        seller: candidate.seller || '',
        shipping: candidate.shipping || '',
        image: candidate.image || previous?.image || '',
        lastCheckedAt: candidate.lastCheckedAt || new Date(),
        matchScore: Math.max(candidate.matchScore, previous?.matchScore || 0),
      });
    }
  }

  const rankedMatches = Array.from(bestByStore.values()).sort((a, b) => b.matchScore - a.matchScore);
  const topImage = rankedMatches.map((m) => cleanText(m.image)).find(Boolean) || '';
  const enrichedImage = !cleanText(product?.image) ? topImage : '';
  if (enrichedImage && product && typeof product === 'object') {
    product.image = enrichedImage;
  }

  const matches = rankedMatches.map(({ matchScore: _score, ...listing }) => listing);

  return {
    matches,
    searchedStores,
    warnings,
    filteredOutCount,
    metadata: {
      filteredOutCount,
      anchorPrice: priceFiltered.anchorPrice,
    },
    ...(enrichedImage ? { enrichedImage } : {}),
  };
}
