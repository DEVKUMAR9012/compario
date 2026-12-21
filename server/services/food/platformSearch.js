import { matchFoodOutlet, searchLocality } from './outletMatch.js';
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
  { restaurant = '', area = '', address = '', dish = '', website = '' } = {},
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
  const cleanAddress = normalizeSpace(address);
  const locality = searchLocality(cleanAddress, cleanArea);
  const safeWebsite = normalizeFoodPlatformUrl(website);
  const cacheKey = JSON.stringify([cleanRestaurant.toLowerCase(), cleanArea.toLowerCase(),
    cleanAddress.toLowerCase(), cleanDish.toLowerCase(), safeWebsite]);
  const cached = getCached(platformsCache, cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const quote = value => '"' + value.replaceAll('"', '') + '"';
  const branch = locality.split(', ')[0];
  const queryParts = [quote(cleanRestaurant), branch && quote(branch), cleanDish]
    .filter(Boolean)
    .join(' ');
  const serperQuery = `${queryParts} (site:zomato.com OR site:swiggy.com OR site:magicpin.in OR site:eatsure.com OR site:eazydiner.com)`;

  const response = await axiosImpl.post(
    'https://google.serper.dev/search',
    { q: serperQuery, gl: 'in', hl: 'en', num: 10 },
    {
      headers: {
        'X-API-Key': process.env.SERPER_API_KEY,
        'Content-Type': 'application/json',
      },
      timeout: timeoutMs,
      family: 4,
    }
  );

  const organic = Array.isArray(response?.data?.organic) ? response.data.organic : [];
  const byPlatform = new Map();
  const matches = new Map();

  for (const item of organic) {
    const cleanUrl = normalizeFoodPlatformUrl(item.link || '');
    if (!cleanUrl) continue;
    const platform = detectFoodPlatform(cleanUrl);
    if (platform.key === 'direct') continue;
    const match = matchFoodOutlet({ restaurant: cleanRestaurant, address: cleanAddress, area: cleanArea },
      platform.key, cleanUrl, item.title);
    if (!match) continue;
    const outlets = matches.get(platform.name) || new Map();
    matches.set(platform.name, outlets);
    const snippetCost = parseCostForTwo(`${item.title || ''} ${item.snippet || ''}`);
    const snippetDishes = parseDishPriceMentions(item.snippet || '', cleanDish);
    const snippetRating = Number(item.rating) > 0 && Number(item.rating) <= 5 ? Number(item.rating) : null;
    const snippetRatingCount =
      typeof item.ratingCount === 'number' ? item.ratingCount : Number(item.ratingCount) || null;

    const candidate = {
      platform: platform.name,
      platformKey: platform.key,
      url: match.url,
      urlType: 'verified_listing',
      title: normalizeSpace(item.title || cleanRestaurant),
      snippet: normalizeSpace(item.snippet || ''),
      rating: snippetRating,
      ratingCount: snippetRatingCount,
      costForTwo: snippetCost,
      dishMentions: snippetDishes,
    };

    // Prefer one complete result. Never fill a missing price or rating from a different URL.
    const previous = outlets.get(match.id);
    const quality = row => Number(Boolean(row.costForTwo)) + Number(Boolean(row.rating)) +
      2 * Number(row.dishMentions.some(dish => dish.matchesQuery));
    if (!previous || quality(candidate) > quality(previous)) outlets.set(match.id, candidate);
  }

  for (const [platform, outlets] of matches) {
    if (outlets.size === 1) byPlatform.set(platform, outlets.values().next().value);
  }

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
  const fallbackUrls = buildFoodPlatformSearchUrls(cleanRestaurant, locality);
  for (const [platName, searchUrl] of Object.entries(fallbackUrls)) {
    if (!byPlatform.has(platName)) {
      byPlatform.set(platName, {
        platform: platName,
        platformKey: platName.toLowerCase(),
        url: searchUrl,
        urlType: 'search_fallback',
        title: `Search "${cleanRestaurant}" on ${platName}`,
        snippet: `Exact outlet unconfirmed. Search for ${cleanRestaurant} on ${platName} and check the address.`,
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
  const costOffers = verifiedOffers
    .filter((p) => typeof p.costForTwo === 'number' && p.costForTwo > 0)
    .sort((a, b) => a.costForTwo - b.costForTwo);
  const ratedOffers = verifiedOffers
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
    address: cleanAddress,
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
