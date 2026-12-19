import axios from 'axios';
import {
  normalizeSpace,
  normalizeFoodPlatformUrl,
  detectFoodPlatform,
  parseCostForTwo,
  parseDishPriceMentions,
  buildFoodPlatformSearchUrls,
} from './foodParsers.js';
import { isSerperConfigured } from '../crossStoreMatcher.js';
import { getCached, platformsCache, setCached } from './foodCache.js';

export async function findRestaurantPlatforms(
  { restaurant = '', area = '', dish = '', website = '' } = {},
  { axiosImpl = axios, timeoutMs = 10000 } = {}
) {
  const cleanRestaurant = normalizeSpace(restaurant);
  if (!cleanRestaurant) {
    const err = new Error('Restaurant name is required.');
    err.statusCode = 400;
    throw err;
  }
  if (!isSerperConfigured()) {
    const err = new Error('SERPER_API_KEY is required for live food platform lookup.');
    err.statusCode = 503;
    err.code = 'SERPER_UNCONFIGURED';
    throw err;
  }

  const cleanArea = normalizeSpace(area);
  const cleanDish = normalizeSpace(dish);
  const cacheKey = `${cleanRestaurant.toLowerCase()}::${cleanArea.toLowerCase()}::${cleanDish.toLowerCase()}`;
  const cached = getCached(platformsCache, cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const queryParts = [cleanRestaurant, cleanArea, cleanDish]
    .filter(Boolean)
    .join(' ');
  const serperQuery = `${queryParts} site:zomato.com OR site:swiggy.com OR site:magicpin.in OR site:eatsure.com OR site:eazydiner.com`;

  const response = await axiosImpl.post(
    'https://google.serper.dev/search',
    { q: serperQuery, gl: 'in', hl: 'en', num: 10 },
    {
      headers: {
        'X-API-Key': process.env.SERPER_API_KEY,
        'Content-Type': 'application/json',
      },
      timeout: timeoutMs,
    }
  );

  const organic = Array.isArray(response?.data?.organic) ? response.data.organic : [];
  const byPlatform = new Map();

  for (const item of organic) {
    const cleanUrl = normalizeFoodPlatformUrl(item.link || '');
    const platform = detectFoodPlatform(cleanUrl || item.displayedLink || '', item.displayedLink || '');
    const snippetCost = parseCostForTwo(`${item.title || ''} ${item.snippet || ''}`);
    const snippetDishes = parseDishPriceMentions(item.snippet || '', cleanDish);
    const snippetRating = typeof item.rating === 'number' ? item.rating : Number(item.rating) || null;
    const snippetRatingCount =
      typeof item.ratingCount === 'number' ? item.ratingCount : Number(item.ratingCount) || null;

    if (!cleanUrl) {
      const existing = byPlatform.get(platform.name);
      if (existing) {
        if (existing.costForTwo === null && snippetCost !== null) {
          existing.costForTwo = snippetCost;
        }
        if (existing.rating === null && snippetRating !== null) {
          existing.rating = snippetRating;
          existing.ratingCount = existing.ratingCount ?? snippetRatingCount;
        }
        if ((!existing.dishMentions || existing.dishMentions.length === 0) && snippetDishes.length > 0) {
          existing.dishMentions = snippetDishes;
        }
        continue;
      }
      // Keep snippet/rating metadata if a Google wrapper held Swiggy/Zomato rating, with search fallback URL
      const fallbacks = buildFoodPlatformSearchUrls(cleanRestaurant, cleanArea, cleanDish);
      const fallbackUrl = fallbacks[platform.name];
      if (!fallbackUrl) continue;
      byPlatform.set(platform.name, {
        platform: platform.name,
        platformKey: platform.key,
        url: fallbackUrl,
        urlType: 'search_fallback',
        title: normalizeSpace(item.title || cleanRestaurant),
        snippet: normalizeSpace(item.snippet || ''),
        rating: snippetRating,
        ratingCount: snippetRatingCount,
        costForTwo: snippetCost,
        dishMentions: snippetDishes,
      });
      continue;
    }

    const candidate = {
      platform: platform.name,
      platformKey: platform.key,
      url: cleanUrl,
      urlType: 'verified_listing',
      title: normalizeSpace(item.title || cleanRestaurant),
      snippet: normalizeSpace(item.snippet || ''),
      rating: snippetRating,
      ratingCount: snippetRatingCount,
      costForTwo: snippetCost,
      dishMentions: snippetDishes,
    };

    const existing = byPlatform.get(platform.name);
    if (!existing) {
      byPlatform.set(platform.name, candidate);
    } else {
      // Upgrade search_fallback with verified direct link or richer rating/cost metadata
      const score = (x) =>
        (x.urlType === 'verified_listing' ? 10 : 0) +
        (x.rating ? 4 : 0) +
        (x.costForTwo ? 3 : 0) +
        (x.dishMentions?.length ? 2 : 0);
      if (score(candidate) > score(existing)) {
        byPlatform.set(platform.name, {
          ...candidate,
          costForTwo: candidate.costForTwo ?? existing.costForTwo,
          rating: candidate.rating ?? existing.rating,
          ratingCount: candidate.ratingCount ?? existing.ratingCount,
          dishMentions: candidate.dishMentions.length > 0 ? candidate.dishMentions : existing.dishMentions,
        });
      } else {
        byPlatform.set(platform.name, {
          ...existing,
          costForTwo: existing.costForTwo ?? candidate.costForTwo,
          rating: existing.rating ?? candidate.rating,
          ratingCount: existing.ratingCount ?? candidate.ratingCount,
          dishMentions: existing.dishMentions?.length > 0 ? existing.dishMentions : candidate.dishMentions,
        });
      }
    }
  }

  const safeWebsite = normalizeFoodPlatformUrl(website);
  if (safeWebsite && !byPlatform.has('Restaurant Direct')) {
    const directPlat = detectFoodPlatform(safeWebsite);
    if (directPlat.key === 'direct') {
      byPlatform.set('Restaurant Direct', {
        platform: 'Restaurant Direct',
        platformKey: 'direct',
        url: safeWebsite,
        urlType: 'verified_listing',
        title: `${cleanRestaurant} Official Ordering / Site`,
        snippet: 'Direct restaurant website (zero aggregator commission possible).',
        rating: null,
        ratingCount: null,
        costForTwo: null,
        dishMentions: [],
      });
    }
  }

  // Ensure all primary Indian food delivery platforms are accessible even if unindexed in top 10
  const fallbackUrls = buildFoodPlatformSearchUrls(cleanRestaurant, cleanArea, cleanDish);
  for (const [platName, searchUrl] of Object.entries(fallbackUrls)) {
    if (!byPlatform.has(platName)) {
      byPlatform.set(platName, {
        platform: platName,
        platformKey: platName.toLowerCase(),
        url: searchUrl,
        urlType: 'search_fallback',
        title: `Search "${cleanRestaurant}" on ${platName}`,
        snippet: `Open ${platName} to inspect live dish menu, coupons & delivery fee for your exact location.`,
        rating: null,
        ratingCount: null,
        costForTwo: null,
        dishMentions: [],
      });
    }
  }

  const order = ['Zomato', 'Swiggy', 'Magicpin', 'EatSure', 'EazyDiner', 'ONDC / Mystore', 'Restaurant Direct'];
  const platforms = Array.from(byPlatform.values()).sort((a, b) => {
    if (a.urlType !== b.urlType) return a.urlType === 'verified_listing' ? -1 : 1;
    const ai = order.indexOf(a.platform);
    const bi = order.indexOf(b.platform);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  const verifiedOffers = platforms.filter((p) => p.urlType === 'verified_listing');
  const costOffers = platforms
    .filter((p) => typeof p.costForTwo === 'number' && p.costForTwo > 0)
    .sort((a, b) => a.costForTwo - b.costForTwo);
  const ratedOffers = platforms
    .filter((p) => typeof p.rating === 'number' && p.rating > 0)
    .sort((a, b) => b.rating - a.rating || (b.ratingCount || 0) - (a.ratingCount || 0));

  const cheapestByCost =
    costOffers.length >= 2
      ? {
          platform: costOffers[0].platform,
          costForTwo: costOffers[0].costForTwo,
          highestCostForTwo: costOffers[costOffers.length - 1].costForTwo,
          savingsVsHighest: Math.max(
            0,
            costOffers[costOffers.length - 1].costForTwo - costOffers[0].costForTwo
          ),
        }
      : costOffers.length === 1
        ? {
            platform: costOffers[0].platform,
            costForTwo: costOffers[0].costForTwo,
            highestCostForTwo: costOffers[0].costForTwo,
            savingsVsHighest: 0,
          }
        : null;

  const bestRated = ratedOffers[0]
    ? {
        platform: ratedOffers[0].platform,
        rating: ratedOffers[0].rating,
        ratingCount: ratedOffers[0].ratingCount,
      }
    : null;
  const hasDirectSite = platforms.some((p) => p.platformKey === 'direct');
  const snippetDishCount = platforms.reduce((acc, p) => acc + (p.dishMentions?.length || 0), 0);

  let summaryLine = `Compare ${cleanRestaurant} across Zomato, Swiggy, Magicpin & EatSure.`;
  if (cheapestByCost && cheapestByCost.savingsVsHighest > 0) {
    summaryLine = `${cheapestByCost.platform} lists lower cost-for-two (₹${cheapestByCost.costForTwo} vs ₹${cheapestByCost.highestCostForTwo} — ~₹${cheapestByCost.savingsVsHighest} cheaper).`;
  } else if (bestRated) {
    summaryLine = `${bestRated.platform} holds the highest indexed rating (${bestRated.rating}★)${hasDirectSite ? ' · Direct venue site also available.' : '.'}`;
  }

  const out = {
    restaurant: cleanRestaurant,
    area: cleanArea,
    dish: cleanDish,
    platforms,
    verdict: {
      verifiedCount: verifiedOffers.length,
      cheapestByCost,
      bestRated,
      hasDirectSite,
      snippetDishCount,
      summaryLine,
    },
    cached: false,
    source: 'serper-search',
  };
  setCached(platformsCache, cacheKey, out);
  return out;
}
