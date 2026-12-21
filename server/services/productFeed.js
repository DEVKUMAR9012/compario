import { FEED_HISTORY_LIMIT, normalizeQuery } from '../../shared/searchText.js';
import { recentEvents, SIGNAL_WEIGHTS } from '../../shared/feedActivity.js';
import { isExcludedInternationalDomain, PRICE_CEILING_RATIO, PRICE_FLOOR_RATIO } from '../../shared/indianStores.js';
import { ELECTRONICS_CATEGORY_SLUGS } from '../productDomain.js';
import { filterListingsByAnchorPrice } from './matcher/matchScoring.js';
import { classifyCategory } from './urlScraper.js';

const filler = new Set(['best', 'price', 'under', 'buy', 'online', 'india', 'for', 'with', 'and', 'in', 'on', 'the']);
const HALF_LIFE = 7 * 86400000;
const FEED_SIZE = 8;
const words = text => text.match(/[\p{L}\p{N}\p{M}]+/gu) || [];
const categoryKey = text => words(text.toLowerCase()).join('-');

function department(category) {
  if (ELECTRONICS_CATEGORY_SLUGS.has(category)) return 'electronics';
  if (['cars-vehicles', 'bikes-scooters', 'cars', 'bikes'].includes(category)) return 'cars-bikes';
  return category;
}

function tie(a, b) {
  const order = b.created - a.created || (b.product.trackCount || 0) - (a.product.trackCount || 0);
  if (order || a.product.id === b.product.id) return order;
  return a.product.id < b.product.id ? -1 : 1;
}

function verifiedStoreCount(product, domains) {
  if (!Number.isFinite(product.currentBestPrice) || product.currentBestPrice <= 0) return 0;
  const offers = [];
  let low = Infinity, high = 0;
  const hosts = new Set();
  for (const offer of product.listings || []) {
    if (!offer || offer.inStock === false || offer.verified === false || offer.currency !== 'INR' ||
        !Number.isFinite(offer.price) || offer.price <= 0) continue;
    const url = offer.canonicalUrl || offer.url;
    const origin = /^https?:\/\/[a-z0-9.-]+(?=[/?#]|$)/i.exec(url)?.[0];
    if (!origin) continue;
    const key = origin + '|' + offer.store;
    if (!domains.has(key)) {
      domains.set(key, isExcludedInternationalDomain(origin, offer.store)
        ? null : new URL(origin).hostname.replace(/^www\./, ''));
    }
    const host = domains.get(key);
    if (!host) continue;
    hosts.add(host);
    offers.push(offer);
    low = Math.min(low, offer.price);
    high = Math.max(high, offer.price);
  }
  if (low !== product.currentBestPrice) return 0;
  // Every possible anchor lies between low and high. Only wide spreads need
  // the matcher's full trusted-retailer sort and outlier check.
  if (high <= low * PRICE_CEILING_RATIO && low >= high * PRICE_FLOOR_RATIO) return hosts.size;
  // Use only the eligible INR offers as evidence for the anchor.
  const { listings } = filterListingsByAnchorPrice({ currentBestPrice: low }, offers);
  if (!listings.some(offer => offer.price === low)) return 0;
  return new Set(listings.map(o => new URL(o.canonicalUrl || o.url).hostname.replace(/^www\./, ''))).size;
}

// The repository replaces its catalogue snapshot on writes. Index that snapshot
// once, without attaching any user's preferences or scores to the products.
export function indexFeedCatalog(products) {
  const rows = [];
  const byId = new Map();
  const domains = new Map();
  for (const product of products) {
    if (!product?.id || !product.title?.trim()) continue;
    const title = normalizeQuery(product.title);
    const category = categoryKey(product.category || 'General');
    const brand = normalizeQuery(product.brand);
    const row = { product, title, brand, category, group: department(category) };
    // Interest in a sold-out item can still inform alternatives.
    byId.set(product.id, row);
    const count = verifiedStoreCount(product, domains);
    if (!count) continue;
    const image = /^(?:https?:\/\/|\/)/i.test(product.image) && !/placeholder|no[-_ ]?image/i.test(product.image);
    const drop = Math.max(0, Math.min(Number(product.priceDropPercentage) || 0, 50));
    row.quality = (image ? 2 : 0) + drop / 20 + Math.min(count - 1, 3) * 0.8;
    row.tokens = [...new Set(words(title + ' ' + brand + ' ' + category))];
    row.created = Date.parse(product.createdAt) || 0;
    rows.push(row);
  }
  rows.sort((a, b) => b.quality - a.quality || tie(a, b));
  return { rows, byId };
}

function add(map, key, amount) {
  if (key) map.set(key, (map.get(key) || 0) + amount);
}

// Accumulate feature weights once. Scoring then costs one scan of each
// product's tokens, independent of how many recent events the user has.
function interestProfile(events, byId, now) {
  const terms = new Map(), numbers = new Map(), brands = new Map(), categories = new Map(), direct = new Map();
  const topics = new Set();
  for (const [index, event] of events.entries()) {
    const decay = 2 ** (-(now - event.at) / HALF_LIFE);
    // The small order adjustment also distinguishes legacy, undated searches.
    const weight = SIGNAL_WEIGHTS[event.type] * decay / (1 + 0.04 * index);
    if (event.type === 'category') {
      add(categories, categoryKey(event.topic), weight * 4);
      continue;
    }
    const viewed = byId.get(event.productId);
    if (event.type === 'search') {
      topics.add(event.topic);
      const inferred = categoryKey(classifyCategory(event.topic));
      if (inferred !== 'general') add(categories, inferred, 2 * weight);
      add(brands, event.topic, 2 * weight);
    } else if (viewed) {
      add(direct, event.productId, 6 * weight);
      add(brands, viewed.brand, 2 * weight);
      if (viewed.category !== 'general') add(categories, viewed.category, 1.5 * weight);
    } else continue;
    const tokens = new Set(words(event.topic || viewed.title).filter(term => !filler.has(term)));
    if (!tokens.size) continue;
    const share = weight * (viewed ? 2 : 6) / tokens.size;
    for (const term of tokens) {
      add(/^\d+(?:gb|tb|hz|inch)?$/.test(term) ? numbers : terms, term, share);
    }
  }
  return { terms, numbers, brands, categories, direct, topics: [...topics].slice(0, FEED_HISTORY_LIMIT) };
}

function relevance(row, profile) {
  let score = (profile.direct.get(row.product.id) || 0) + (profile.brands.get(row.brand) || 0) +
    (profile.categories.get(row.category) || 0);
  if (row.category !== row.group) score += profile.categories.get(row.group) || 0;
  let numeric = 0;
  for (const term of row.tokens) {
    score += profile.terms.get(term) || 0;
    numeric += profile.numbers.get(term) || 0;
  }
  // Capacity or a model number alone should never make a product relevant.
  return score + Math.min(score, numeric);
}

function diversify(ranked, discovery) {
  const picks = [];
  const groups = new Map(), categories = new Map(), seen = new Set();
  const available = row => !seen.has(row.title);
  const explore = () => discovery.find(r => available(r) && !groups.has(r.group)) ||
    discovery.find(r => available(r) && groups.get(r.group) < 2 && !categories.has(r.category)) ||
    discovery.find(r => available(r) && groups.get(r.group) < 2);
  const personal = cap => ranked.find(r => available(r) && (categories.get(r.category) || 0) < cap);
  // With only eight slots this bounded greedy pass avoids pairwise comparisons.
  for (let i = 0; i < FEED_SIZE; i++) {
    // Reserve two discovery slots. Prefer a second relevant category in the
    // first row, then relax the cap if the user's interests are very narrow.
    const cap = i < 4 ? 2 : 5;
    const row = i === 2 || i === 5 ? explore() || personal(cap) : personal(cap) || explore();
    if (!row) break;
    seen.add(row.title);
    add(groups, row.group, 1);
    add(categories, row.category, 1);
    picks.push(row.product);
  }
  return picks;
}

export function buildProductFeed(products, searches = [], now = Date.now()) {
  const { rows, byId } = Array.isArray(products) ? indexFeedCatalog(products) : products;
  const events = recentEvents(searches, now);
  const profile = interestProfile(events, byId, now);
  const ranked = [];
  if (events.length) {
    for (const row of rows) {
      const interest = relevance(row, profile);
      if (interest > 0.05) ranked.push({ row, score: interest + row.quality });
    }
  }
  ranked.sort((a, b) => b.score - a.score || tie(a.row, b.row));
  return {
    topics: profile.topics, hasActivity: events.length > 0, personalized: ranked.length > 0,
    products: diversify(ranked.map(item => item.row), rows),
  };
}
