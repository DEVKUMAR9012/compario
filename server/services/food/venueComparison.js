import axios from 'axios';
import { isSerperConfigured } from '../crossStoreMatcher.js';
import { normalizeSpace } from './foodParsers.js';
import { findRestaurantPlatforms } from './platformSearch.js';

const CARD_PLATFORMS = ['Swiggy', 'Zomato', 'Magicpin'];

function buildVenueCardComparison(platforms = [], dishQuery = '') {
  const byName = new Map(platforms.map((p) => [p.platform, p]));
  const dishPrices = {};
  const costPrices = {};
  let dishCount = 0;
  let costCount = 0;
  let matchedDishTitle = '';

  for (const plat of CARD_PLATFORMS) {
    const offer = byName.get(plat);
    if (offer?.urlType !== 'verified_listing') continue;
    const pickedDish =
      (dishQuery && offer.dishMentions?.find((d) => d.matchesQuery)) ||
      offer.dishMentions?.[0] ||
      null;
    if (pickedDish && pickedDish.price > 0) {
      dishPrices[plat] = { price: pickedDish.price, label: pickedDish.dish };
      dishCount += 1;
      if (!matchedDishTitle) matchedDishTitle = pickedDish.dish;
    }
    if (typeof offer.costForTwo === 'number' && offer.costForTwo > 0) {
      costPrices[plat] = offer.costForTwo;
      costCount += 1;
    }
  }

  const useDishBasis = dishCount >= 2 || (dishCount === 1 && costCount === 0);
  const basis = useDishBasis ? 'dish' : costCount >= 1 ? 'cost_for_two' : 'link_only';
  const basisLabel = useDishBasis
    ? matchedDishTitle || dishQuery || 'Indexed dish'
    : basis === 'cost_for_two'
      ? 'for two'
      : 'Live rate';

  const priceEntries = [];
  const prices = {};

  for (const plat of CARD_PLATFORMS) {
    const offer = byName.get(plat) || null;
    const amount = useDishBasis
      ? dishPrices[plat]?.price ?? null
      : basis === 'cost_for_two'
        ? costPrices[plat] ?? null
        : null;
    if (typeof amount === 'number' && amount > 0) {
      priceEntries.push({ platform: plat, price: amount });
    }
    prices[plat] = {
      platform: plat,
      price: amount,
      label: useDishBasis
        ? dishPrices[plat]?.label || ''
        : amount
          ? 'for two'
          : '',
      rating: offer?.rating ?? null,
      ratingCount: offer?.ratingCount ?? null,
      url: offer?.url || '',
      urlType: offer?.urlType || 'search_fallback',
    };
  }

  const sortedAmounts = [...priceEntries].sort((a, b) => a.price - b.price);
  const cheapest = sortedAmounts[0] || null;
  const highest = sortedAmounts.length >= 2 ? sortedAmounts[sortedAmounts.length - 1] : null;
  const savingsAmount =
    cheapest && highest ? Math.max(0, highest.price - cheapest.price) : 0;

  return {
    basis,
    basisLabel,
    prices,
    cheapestPlatform: cheapest?.platform || null,
    cheapestPrice: cheapest?.price ?? null,
    highestPrice: highest?.price ?? null,
    savingsAmount,
    featuredDish: matchedDishTitle || '',
  };
}

export async function compareNearbyPlatforms(
  { restaurants = [], area = '', dish = '', limit = 8 } = {},
  { axiosImpl = axios, timeoutMs = 10000 } = {}
) {
  if (!isSerperConfigured()) {
    const err = new Error('SERPER_API_KEY is required for live multi-platform comparison.');
    err.statusCode = 503;
    err.code = 'SERPER_UNCONFIGURED';
    throw err;
  }

  const targets = (Array.isArray(restaurants) ? restaurants : [])
    .filter((r) => r && normalizeSpace(r.name))
    .slice(0, Math.max(1, Math.min(8, Number(limit) || 8)));

  if (targets.length === 0) {
    return {
      venues: [],
      overallPlatforms: [],
      recommendedPlatform: null,
      checkedCount: 0,
    };
  }

  const venues = [];
  const platformAgg = new Map();

  for (let i = 0; i < targets.length; i += 4) {
    const chunk = targets.slice(i, i + 4);
    const settled = await Promise.allSettled(
      chunk.map(async (item) => {
        const res = await findRestaurantPlatforms(
          {
            restaurant: item.name,
            address: item.address || '',
            area: area || '',
            dish,
            website: item.website || '',
          },
          { axiosImpl, timeoutMs }
        );
        return { item, res };
      })
    );

    for (const outcome of settled) {
      if (outcome.status !== 'fulfilled') continue;
      const { item, res } = outcome.value;
      const byPlat = Object.fromEntries(res.platforms.map((p) => [p.platform, p]));
      const cheapestPlat = res.verdict?.cheapestByCost?.platform || null;
      const cardComparison = buildVenueCardComparison(res.platforms, dish);

      venues.push({
        id: item.id || item.name,
        name: item.name,
        venueKind: item.venueKind || 'Restaurant',
        address: item.address || '',
        rating: item.rating ?? null,
        distanceKm: item.distanceKm ?? null,
        verdict: res.verdict,
        cardComparison,
        byPlatform: byPlat,
        platforms: res.platforms,
      });

      for (const p of res.platforms) {
        if (p.platformKey === 'direct' || p.urlType !== 'verified_listing') continue;
        const curr = platformAgg.get(p.platform) || {
          platform: p.platform,
          verifiedCount: 0,
          ratingSum: 0,
          ratingN: 0,
          costSum: 0,
          costN: 0,
          cheapestWins: 0,
          dishSnippetCount: 0,
        };
        if (p.urlType === 'verified_listing') curr.verifiedCount += 1;
        if (typeof p.rating === 'number' && p.rating > 0) {
          curr.ratingSum += p.rating;
          curr.ratingN += 1;
        }
        if (typeof p.costForTwo === 'number' && p.costForTwo > 0) {
          curr.costSum += p.costForTwo;
          curr.costN += 1;
        }
        if (cheapestPlat === p.platform && res.verdict?.cheapestByCost?.savingsVsHighest > 0) {
          curr.cheapestWins += 1;
        }
        curr.dishSnippetCount += p.dishMentions?.length || 0;
        platformAgg.set(p.platform, curr);
      }
    }
  }

  const overallPlatforms = Array.from(platformAgg.values())
    .map((entry) => ({
      platform: entry.platform,
      verifiedCount: entry.verifiedCount,
      totalChecked: venues.length,
      avgRating: entry.ratingN > 0 ? Math.round((entry.ratingSum / entry.ratingN) * 10) / 10 : null,
      avgCostForTwo: entry.costN > 0 ? Math.round(entry.costSum / entry.costN) : null,
      cheapestWins: entry.cheapestWins,
      dishSnippetCount: entry.dishSnippetCount,
    }))
    .sort(
      (a, b) =>
        b.cheapestWins - a.cheapestWins ||
        b.verifiedCount - a.verifiedCount ||
        (a.avgCostForTwo || 99999) - (b.avgCostForTwo || 99999) ||
        (b.avgRating || 0) - (a.avgRating || 0)
    );

  const top = overallPlatforms[0] || null;
  const recommendedPlatform = top
    ? {
        platform: top.platform,
        reason:
          top.cheapestWins > 0
            ? `Cheapest cost-for-two on ${top.cheapestWins} nearby venue${top.cheapestWins === 1 ? '' : 's'} with ${top.verifiedCount}/${top.totalChecked} verified listings.`
            : `Most indexed nearby listings (${top.verifiedCount}/${top.totalChecked})${top.avgRating ? ` · avg ${top.avgRating}★` : ''}.`,
      }
    : null;

  return {
    venues,
    overallPlatforms,
    recommendedPlatform,
    checkedCount: venues.length,
  };
}
