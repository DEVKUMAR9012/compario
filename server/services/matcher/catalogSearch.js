import { cleanText, isVehicleOrAutoQuery, inferBrandFromTitle } from './brandAndVariant.js';
import {
  isSerperConfigured,
  fetchSerperWebOffers,
  fetchSerperShoppingCached,
  LIVE_SHOPPING_TIMEOUT_MS,
  describeSerperFailure,
  SEARCH_TIMEOUT_MS,
} from './serperClient.js';
import { dedupeAndGroupCatalogOffers } from './catalogGrouping.js';
import { DEFAULT_ADAPTERS, runStoreAdapters } from './storeAdapters.js';
import { isExcludedInternationalDomain, classifyCategory, buildNormalizedName } from '../urlScraper.js';
import { normalizeStoreName } from './storeNames.js';

const CATEGORY_SEARCH_DEFAULTS = {
  smartphones: '5g smartphone',
  laptops: 'laptop',
  headphones: 'wireless headphones',
  smartwatches: 'smartwatch',
  monitors: 'computer monitor',
  gaming: 'gaming console',
  cameras: 'mirrorless camera',
  accessories: 'usb c fast charger ssd',
  tablets: 'iPad Air Samsung Galaxy Tab Xiaomi Pad Kindle India',
  'smart-tvs': 'Sony Bravia LG OLED Samsung 4K Smart TV India',
  'speakers-audio': 'JBL Bose Marshall Bluetooth speaker soundbar India',
  appliances: 'LG Split AC Samsung refrigerator IFB washing machine Dyson air purifier',
  'pc-components': 'AMD Ryzen Intel Core processor RTX GPU motherboard NVMe SSD',
  'networking-printers': 'TP-Link WiFi 6 router Epson EcoTank HP LaserJet printer',
  fashion: 'Nike Adidas Puma sneakers running shoes Levi jeans',
  'home-kitchen': 'Philips air fryer Prestige induction microwave mixer grinder',
  beauty: 'Minimalist niacinamide sunscreen Philips trimmer Dyson Airwrap Nykaa',
  sports: 'Yonex badminton racket dumbbells Decathlon cycle Optimum Nutrition whey',
  books: 'Atomic Habits Psychology of Money bestseller paperback books India',
  grocery: 'Nescafe coffee almonds Tata Tea peanut butter',
  'cars-vehicles': 'Maruti Swift Hyundai Creta Tata Punch Nexon SUV car price India',
  'bikes-scooters': 'Royal Enfield Hunter 350 Yamaha R15 Honda Activa Bajaj Pulsar price India',
  'musical-instruments': 'Yamaha Casio acoustic electric guitar digital piano Bajaao Amazon',
};

const CATEGORY_DISPLAY_NAMES = {
  smartphones: 'Smartphones',
  laptops: 'Laptops',
  headphones: 'Headphones',
  smartwatches: 'Smartwatches',
  monitors: 'Monitors',
  gaming: 'Gaming',
  cameras: 'Cameras',
  accessories: 'Accessories',
  tablets: 'Tablets',
  'smart-tvs': 'Smart TVs',
  'speakers-audio': 'Speakers & Audio',
  appliances: 'Appliances',
  'pc-components': 'PC Components',
  'networking-printers': 'Networking & Printers',
  fashion: 'Fashion',
  'home-kitchen': 'Home & Kitchen',
  beauty: 'Beauty',
  sports: 'Sports',
  books: 'Books',
  grocery: 'Grocery',
  'cars-vehicles': 'Cars & Vehicles',
  'bikes-scooters': 'Bikes & Scooters',
  'musical-instruments': 'Musical Instruments',
};

/**
 * Search live Indian shopping catalog via Serper.dev + fast Web fallback for vehicles/random items.
 */
export async function searchLiveShoppingCatalog(query, options = {}) {
  const cleanQuery = cleanText(query);
  const page = Math.max(1, Math.floor(Number(options.page) || 1));
  if (!cleanQuery) {
    return {
      query: '',
      page,
      results: [],
      cached: false,
      source: 'serper',
    };
  }

  if (!isSerperConfigured()) {
    return {
      query: cleanQuery,
      page,
      results: [],
      cached: false,
      source: 'serper',
      warning: 'SERPER_API_KEY is not configured.',
    };
  }

  const limit = options.limit ?? 20;
  const queryIsVehicle = isVehicleOrAutoQuery(cleanQuery);

  try {
    // For Cars, Bikes & Scooters: fire Web Search & Shopping in parallel so Auto portals return fast (~2s)
    // Cap Shopping wait at 4.5s so slow Shopping lookups never drag Web Auto results.
    if (queryIsVehicle) {
      const [webSettled, shopSettled] = await Promise.allSettled([
        fetchSerperWebOffers(cleanQuery, { ...options, page }),
        fetchSerperShoppingCached(cleanQuery, {
          ...options,
          timeoutMs: Math.min(Number(options.timeoutMs) || 4_500, 4_500),
          page,
        }),
      ]);

      const webItems = webSettled.status === 'fulfilled' ? webSettled.value.items : [];
      const shopItems = shopSettled.status === 'fulfilled' ? shopSettled.value.items : [];
      if (webItems.length === 0 && shopItems.length === 0) {
        if (webSettled.status === 'rejected') throw webSettled.reason;
        if (shopSettled.status === 'rejected') throw shopSettled.reason;
      }

      const combined = [...webItems, ...shopItems];
      const results = dedupeAndGroupCatalogOffers(combined, {
        query: cleanQuery,
        category: options.category,
        limit,
      });

      return {
        query: cleanQuery,
        page,
        results,
        cached:
          (webSettled.status === 'fulfilled' && webSettled.value.cached) ||
          (shopSettled.status === 'fulfilled' && shopSettled.value.cached),
        source: webItems.length > 0 && shopItems.length > 0 ? 'serper-hybrid' : webItems.length > 0 ? 'serper-web' : 'serper',
      };
    }

    let shopItems = [];
    let shopCached = false;
    let shopError = null;
    try {
      const shopRes = await fetchSerperShoppingCached(cleanQuery, {
        ...options,
        timeoutMs: Math.min(Number(options.timeoutMs) || LIVE_SHOPPING_TIMEOUT_MS, LIVE_SHOPPING_TIMEOUT_MS),
        page,
      });
      shopItems = shopRes.items;
      shopCached = shopRes.cached;
    } catch (err) {
      shopError = err;
    }

    const groupedShop =
      shopItems.length > 0
        ? dedupeAndGroupCatalogOffers(shopItems, {
            query: cleanQuery,
            category: options.category,
            limit,
          })
        : [];

    if (groupedShop.length > 0) {
      return {
        query: cleanQuery,
        page,
        results: groupedShop,
        cached: shopCached,
        source: 'serper',
      };
    }

    // Universal fallback: if Shopping returned 0 items or failed/timed out, check fast Serper Web Index
    const webRes = await fetchSerperWebOffers(cleanQuery, { ...options, page });
    if (webRes.items.length > 0) {
      const webResults = dedupeAndGroupCatalogOffers(webRes.items, {
        query: cleanQuery,
        category: options.category,
        limit,
      });
      return {
        query: cleanQuery,
        page,
        results: webResults,
        cached: webRes.cached,
        source: 'serper-web',
      };
    }

    if (shopError) throw shopError;

    return {
      query: cleanQuery,
      page,
      results: [],
      cached: shopCached || webRes.cached,
      source: 'serper',
    };
  } catch (err) {
    const reason =
      err?.name === 'AbortError' || err?.name === 'TimeoutError'
        ? 'Live Indian store search timed out — showing tracked products instead.'
        : describeSerperFailure(err);
    console.warn('[crossStoreMatcher:liveSearch]', reason);
    return {
      query: cleanQuery,
      page,
      results: [],
      cached: false,
      source: 'serper',
      warning: reason,
    };
  }
}

export async function discoverLiveProducts(
  rawQuery = '',
  {
    category = '',
    fetchImpl = globalThis.fetch,
    timeoutMs = SEARCH_TIMEOUT_MS,
    adapters = DEFAULT_ADAPTERS,
    limit = 16,
    page = 1,
  } = {}
) {
  const catLower = cleanText(category).toLowerCase();
  const safePage = Math.max(1, Math.min(10, Math.floor(Number(page) || 1)));
  const effectiveQuery =
    cleanText(rawQuery) || CATEGORY_SEARCH_DEFAULTS[catLower] || (catLower && catLower !== 'all' ? catLower : 'popular electronics');

  let candidates = [];
  let searchedStores = [];
  let warnings = [];

  if (isSerperConfigured()) {
    try {
      const serperRes = await fetchSerperShoppingCached(effectiveQuery, {
        fetchImpl,
        timeoutMs,
        num: Math.max(20, Number(limit) || 16),
        page: safePage,
      });
      if (serperRes.items.length > 0) {
        candidates = serperRes.items;
        searchedStores = Array.from(new Set(serperRes.items.map((i) => i.store).filter(Boolean)));
      }
    } catch (err) {
      warnings.push({
        store: 'Google Shopping (Serper)',
        reason: describeSerperFailure(err),
      });
    }
  }

  if (candidates.length === 0) {
    const adapterRes = await runStoreAdapters(
      effectiveQuery,
      adapters,
      { fetchImpl, timeoutMs }
    );
    candidates = adapterRes.candidates;
    searchedStores = adapterRes.searchedStores;
    warnings = [...warnings, ...adapterRes.warnings];
  }

  const safeLimit = Math.max(1, Math.min(40, Number(limit) || 16));
  const discovered = [];
  const seenUrls = new Set();

  for (const cand of candidates) {
    if (discovered.length >= safeLimit) break;
    if (!cand?.title || !(cand.price > 0) || !cand.canonicalUrl) continue;
    if (isExcludedInternationalDomain(cand.canonicalUrl, cand.store)) continue;
    if (seenUrls.has(cand.canonicalUrl)) continue;
    seenUrls.add(cand.canonicalUrl);

    const brand = inferBrandFromTitle(cand.title);
    const detectedCat = classifyCategory(cand.title, cand.canonicalUrl, effectiveQuery);

    // Filter out mismatched accessories when discovering for a specific non-accessory category
    if (
      catLower &&
      catLower !== 'all' &&
      catLower !== 'accessories' &&
      catLower !== 'general' &&
      detectedCat.toLowerCase() === 'accessories'
    ) {
      continue;
    }

    const finalCategory =
      detectedCat === 'General' && catLower && catLower !== 'all'
        ? CATEGORY_DISPLAY_NAMES[catLower] || category.charAt(0).toUpperCase() + category.slice(1)
        : detectedCat;

    discovered.push({
      title: cand.title,
      normalizedName: buildNormalizedName(cand.title, brand),
      brand,
      category: finalCategory,
      image: cand.image || '',
      images: cand.image ? [cand.image] : [],
      listing: {
        store: normalizeStoreName(cand.store, cand.canonicalUrl),
        url: cand.canonicalUrl,
        canonicalUrl: cand.canonicalUrl,
        price: cand.price,
        currency: cand.currency || 'INR',
        inStock: cand.inStock !== false,
        seller: cand.seller || '',
        shipping: cand.shipping || '',
        lastCheckedAt: cand.lastCheckedAt || new Date(),
      },
    });
  }

  return {
    items: discovered,
    searchedStores,
    warnings,
  };
}
