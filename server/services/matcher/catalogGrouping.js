import { createHash } from 'node:crypto';
import { PRICE_CEILING_RATIO } from '../../../shared/indianStores.js';
import {
  normalizeForTokens,
  inferBrandFromTitle,
  STOPWORDS_AND_NOISE,
  cleanText,
  tokenizeProduct,
  isVehicleOrAutoQuery,
} from './brandAndVariant.js';
import { isExcludedInternationalDomain, buildNormalizedName, classifyCategory, buildAffiliateUrl } from '../urlScraper.js';
import { normalizeStoreName } from './storeNames.js';
import { computeMatchScore } from './matchScoring.js';

function queryTokenOverlapScore(queryTokens, title = '') {
  if (!queryTokens.length) return 1;
  const hay = new Set(normalizeForTokens(title).split(' '));
  let hits = 0;
  for (const tok of queryTokens) {
    if (hay.has(tok)) hits += 1;
  }
  return hits / queryTokens.length;
}

export function dedupeAndGroupCatalogOffers(items, { query = '', category = '', limit = 16 } = {}) {
  const dedupedByStoreKey = new Map();
  for (const item of items) {
    if (!item?.title || !item.url || item.inStock === false ||
        (item.currency && String(item.currency).toUpperCase() !== 'INR') ||
        !Number.isFinite(Number(item.price)) || !(Math.round(item.price) > 0)) continue;
    if (isExcludedInternationalDomain(item.canonicalUrl || item.url, item.store)) continue;
    const brand = inferBrandFromTitle(item.title);
    const normTitle = buildNormalizedName(item.title, brand);
    const store = normalizeStoreName(item.store, item.canonicalUrl || item.url);
    const storeLower = store.toLowerCase();
    const key = `${storeLower}::${normTitle || item.canonicalUrl || item.url}`;

    const existing = dedupedByStoreKey.get(key);
    if (!existing || item.price < existing.price || (!existing.image && item.image)) {
      const nextBest =
        !existing || item.price < existing.price ? item : existing;
      dedupedByStoreKey.set(key, {
        ...nextBest,
        _brand: brand,
        store,
        price: Math.round(nextBest.price),
        image: nextBest.image || existing?.image || item.image || '',
        rating: nextBest.rating ?? existing?.rating ?? null,
        ratingCount: nextBest.ratingCount ?? existing?.ratingCount ?? null,
      });
    }
  }

  const groups = [];
  // Bound work for ubiquitous tokens like "phone", even across large imports.
  const bucketLimit = 48;
  // O(N) inverted token bucket index so grouping checks only groups sharing meaningful tokens
  const tokenBuckets = new Map();
  const queryTokens = normalizeForTokens(query)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS_AND_NOISE.has(t));

  for (const offer of dedupedByStoreKey.values()) {
    const offerBrand = offer._brand ?? inferBrandFromTitle(offer.title);
    const offerCat = classifyCategory(offer.title, offer.canonicalUrl || offer.url, query || category);

    const catLower = cleanText(category).toLowerCase();
    if (
      catLower &&
      catLower !== 'all' &&
      catLower !== 'accessories' &&
      catLower !== 'general' &&
      offerCat.toLowerCase() === 'accessories'
    ) {
      continue;
    }

    const offerTokens = tokenizeProduct(offer.title, offerBrand);
    const indexKeys = Array.from(offerTokens.core).filter((t) => t.length >= 2);
    const candidateIdxSet = new Set();
    for (const tok of indexKeys) {
      const bucket = tokenBuckets.get(tok);
      if (!bucket) continue;
      for (let i = bucket.length - 1; i >= Math.max(0, bucket.length - bucketLimit); i--) {
        candidateIdxSet.add(bucket[i]);
      }
    }

    let matchingGroup = null;
    let bestScore = 0;
    for (const gIdx of candidateIdxSet) {
      const group = groups[gIdx];
      if (!group || group._storeKeys.has(offer.store.toLowerCase())) continue;
      // Compare against the cheaper price in either arrival order. Avoid
      // widening the group incrementally through a chain of similar offers.
      if (Math.max(group._highest, offer.price) > Math.min(group.price, offer.price) * PRICE_CEILING_RATIO) continue;
      const evaluation = computeMatchScore(
        { title: group.title, brand: group.brand, price: group.price },
        { title: offer.title, brand: offerBrand, price: offer.price }
      );
      if (evaluation.matched && evaluation.score > bestScore) {
        bestScore = evaluation.score;
        matchingGroup = group;
        if (bestScore === 1) break;
      }
    }

    const offerEntry = {
      store: offer.store,
      title: offer.title,
      price: offer.price,
      url: offer.url,
      affiliateUrl: offer.affiliateUrl || buildAffiliateUrl(offer.url, offer.store),
      image: offer.image || '',
      rating: offer.rating ?? null,
      ratingCount: offer.ratingCount ?? null,
      shipping: offer.shipping || '',
      seller: offer.seller || '',
    };

    if (matchingGroup) {
      matchingGroup._storeKeys.add(offer.store.toLowerCase());
      matchingGroup.offers.push(offerEntry);
      matchingGroup._highest = Math.max(matchingGroup._highest, offer.price);
      const cheapest = offerEntry.price < matchingGroup.price ? offerEntry : matchingGroup;
      matchingGroup.price = cheapest.price;
      matchingGroup.store = cheapest.store;
      matchingGroup.url = cheapest.url;
      matchingGroup.affiliateUrl = cheapest.affiliateUrl;
      matchingGroup.shipping = cheapest.shipping || matchingGroup.shipping;
      if (!matchingGroup.image && offerEntry.image) matchingGroup.image = offerEntry.image;
      if (matchingGroup.rating === null && offerEntry.rating !== null) {
        matchingGroup.rating = offerEntry.rating;
        matchingGroup.ratingCount = offerEntry.ratingCount;
      }
      matchingGroup.storeCount = matchingGroup.offers.length;
    } else {
      const idSource = offer.canonicalUrl || offer.url || offer.title;
      const newGroupIdx = groups.length;
      groups.push({
        id: createHash('sha256').update(idSource).digest('base64url').slice(0, 24),
        title: offer.title,
        brand: offerBrand,
        category: offerCat,
        store: offer.store,
        price: offer.price,
        url: offer.url,
        affiliateUrl: offerEntry.affiliateUrl,
        image: offer.image || '',
        rating: offer.rating ?? null,
        ratingCount: offer.ratingCount ?? null,
        shipping: offer.shipping || '',
        seller: offer.seller || '',
        storeCount: 1,
        offers: [offerEntry],
        _storeKeys: new Set([offer.store.toLowerCase()]),
        _highest: offer.price,
        _relevance: queryTokenOverlapScore(queryTokens, offer.title),
      });
      for (const tok of indexKeys) {
        let bucket = tokenBuckets.get(tok);
        if (!bucket) {
          bucket = [];
          tokenBuckets.set(tok, bucket);
        }
        bucket.push(newGroupIdx);
      }
    }
  }

  // Rank groups with strong query overlap & multi-store offers first (while keeping stability on equal rank)
  const queryIsVehicle = isVehicleOrAutoQuery(query);
  const VEHICLE_MINIATURE_OR_PART_RE =
    /\b(?:scale model|diecast|1:\d+|miniature|collectible|keychain|toy|self motor|cover|guard|sticker|decal|spare)\b/i;
  const queryWantsAccessory = VEHICLE_MINIATURE_OR_PART_RE.test(query);

  if (queryTokens.length > 0) {
    groups.sort((a, b) => {
      if (queryIsVehicle && !queryWantsAccessory) {
        const aMini = VEHICLE_MINIATURE_OR_PART_RE.test(a.title) ? 1 : 0;
        const bMini = VEHICLE_MINIATURE_OR_PART_RE.test(b.title) ? 1 : 0;
        if (aMini !== bMini) return aMini - bMini;
      }
      return (
        (b._relevance >= 0.5 ? 1 : 0) - (a._relevance >= 0.5 ? 1 : 0) ||
        b._relevance - a._relevance ||
        b.storeCount - a.storeCount
      );
    });
  }

  return groups
    .slice(0, Math.max(1, Math.min(30, Number(limit) || 15)))
    .map(({ _storeKeys: _s, _relevance: _r, _highest: _h, ...clean }) => ({
      ...clean,
      offers: clean.offers.sort((a, b) => a.price - b.price),
    }));
}
