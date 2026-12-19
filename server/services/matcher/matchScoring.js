import { PRICE_FLOOR_RATIO, PRICE_CEILING_RATIO, isTrustedStoreUrl } from '../../../shared/indianStores.js';
import { cleanText, tokenizeProduct, explicitVariantTokens, inferBrandFromTitle, STOPWORDS_AND_NOISE } from './brandAndVariant.js';
import { isExcludedInternationalDomain } from '../urlScraper.js';

export const MATCH_THRESHOLD = 0.62;

const ACCESSORY_PATTERNS = [
  { label: 'back cover', re: /\bback\s+covers?\b/i },
  { label: 'screen guard', re: /\bscreen\s+guards?\b/i },
  { label: 'case', re: /\bcases?\b/i },
  { label: 'cover', re: /\bcovers?\b/i },
  { label: 'tempered', re: /\btempered\b/i },
  { label: 'protector', re: /\bprotectors?\b/i },
  { label: 'charger', re: /\bchargers?\b/i },
  { label: 'cable', re: /\bcables?\b/i },
  { label: 'adapter', re: /\badapters?\b/i },
  { label: 'pouch', re: /\bpouch(?:es)?\b/i },
  { label: 'skin', re: /\bskins?\b/i },
  { label: 'strap', re: /\bstraps?\b/i },
  { label: 'band', re: /\bbands?\b/i },
  { label: 'stand', re: /\bstands?\b/i },
  { label: 'sleeve', re: /\bsleeves?\b/i },
  { label: 'replacement', re: /\breplacement\b/i },
  { label: 'refurbished', re: /\brefurbished\b/i },
  { label: 'renewed', re: /\brenewed\b/i },
  { label: 'bundle', re: /\bbundles?\b/i },
  { label: 'combo', re: /\bcombos?\b/i },
  { label: 'multi-pack', re: /\bpack\s+of\s+\d+\b/i },
];

export function extractPriceValue(item) {
  if (!item || typeof item !== 'object') return null;
  const raw = item.price ?? item.currentBestPrice ?? item.listing?.price;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

function setsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const val of a) {
    if (!b.has(val)) return false;
  }
  return true;
}

function diceSimilarity(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let overlap = 0;
  for (const item of setA) {
    if (setB.has(item)) overlap += 1;
  }
  return (2 * overlap) / (setA.size + setB.size);
}

function hasModelNumberConflict(srcModel, candModel) {
  const srcDigits = Array.from(srcModel).filter((t) => !/^\d+(?:\.\d+)?(?:gb|tb)$/.test(t));
  const candDigits = Array.from(candModel).filter((t) => !/^\d+(?:\.\d+)?(?:gb|tb)$/.test(t));
  if (srcDigits.length === 0) return false;
  if (candDigits.length === 0) return true;
  // Every source alphanumeric model identifier should appear in candidate (and vice versa if pure digits)
  const srcHasMatch = srcDigits.some((t) => candModel.has(t));
  return !srcHasMatch;
}

/**
 * Compute similarity score between a tracked source product and a candidate listing/product.
 */
export function computeMatchScore(source, candidate, { skipPriceSanity = false } = {}) {
  const reasons = [];
  const srcTitle = cleanText(source?.title || source?.normalizedName || '');
  const candTitle = cleanText(candidate?.title || candidate?.normalizedName || '');

  if (!srcTitle || !candTitle) {
    return { score: 0, matched: false, reasons: ['Missing title for comparison'] };
  }

  // 1. Accessory & Noise Guard
  for (const { label, re } of ACCESSORY_PATTERNS) {
    if (re.test(candTitle) && !re.test(srcTitle)) {
      return {
        score: 0,
        matched: false,
        reasons: [`Rejected by accessory/noise guard ("${label}" in candidate)`],
      };
    }
  }

  // 2. Price Sanity Guard
  const srcPrice = extractPriceValue(source);
  const candPrice = extractPriceValue(candidate);
  if (!skipPriceSanity && srcPrice !== null && candPrice !== null) {
    if (candPrice < 0.45 * srcPrice || candPrice > 1.85 * srcPrice) {
      return {
        score: 0,
        matched: false,
        reasons: [
          `Rejected by price sanity guard (candidate ₹${candPrice} vs source ₹${srcPrice})`,
        ],
      };
    }
  }

  const srcTokens = tokenizeProduct(srcTitle, source?.brand);
  const candTokens = tokenizeProduct(candTitle, candidate?.brand);
  const srcVariants = explicitVariantTokens(srcTitle);
  const candVariants = explicitVariantTokens(candTitle);

  for (const [label, sourceValues, candidateValues] of [
    ['capacity', srcVariants.capacities, candVariants.capacities],
    ['display size', srcVariants.sizes, candVariants.sizes],
  ]) {
    if (sourceValues.size > 0 && !setsEqual(sourceValues, candidateValues)) {
      return {
        score: 0,
        matched: false,
        reasons: [
          `Conflicting ${label} variant (${[...sourceValues].join('/')} vs ${[...candidateValues].join('/') || 'not specified'})`,
        ],
      };
    }
  }

  // 3. Variant Conflict Guard (Storage, RAM, Tier, Brand, Model Number)
  if (srcTokens.storage.size > 0 && candTokens.storage.size > 0) {
    if (!setsEqual(srcTokens.storage, candTokens.storage)) {
      return {
        score: 0,
        matched: false,
        reasons: [
          `Conflicting storage variant (${[...srcTokens.storage].join('/')} vs ${[...candTokens.storage].join('/')})`,
        ],
      };
    }
  }

  if (srcTokens.ram.size > 0 && candTokens.ram.size > 0) {
    if (!setsEqual(srcTokens.ram, candTokens.ram)) {
      return {
        score: 0,
        matched: false,
        reasons: [
          `Conflicting RAM variant (${[...srcTokens.ram].join('/')} vs ${[...candTokens.ram].join('/')})`,
        ],
      };
    }
  }

  if (!setsEqual(srcTokens.tiers, candTokens.tiers)) {
    return {
      score: 0,
      matched: false,
      reasons: [
        `Conflicting model tier (${[...srcTokens.tiers].join('/') || 'standard'} vs ${[...candTokens.tiers].join('/') || 'standard'})`,
      ],
    };
  }

  const srcBrand = cleanText(source?.brand || inferBrandFromTitle(srcTitle)).toLowerCase();
  const candBrand = cleanText(candidate?.brand || inferBrandFromTitle(candTitle)).toLowerCase();
  if (srcBrand && candBrand && srcBrand !== candBrand) {
    return {
      score: 0,
      matched: false,
      reasons: [`Conflicting brand (${source.brand} vs ${candidate.brand})`],
    };
  }

  if (hasModelNumberConflict(srcTokens.model, candTokens.model)) {
    return {
      score: 0,
      matched: false,
      reasons: ['Conflicting model number identifier'],
    };
  }

  // 4. Weighted Similarity Score
  const coreSim = diceSimilarity(srcTokens.core, candTokens.core);
  const hasModelTokens = srcTokens.model.size > 0 || candTokens.model.size > 0;
  const modelSim = hasModelTokens ? diceSimilarity(srcTokens.model, candTokens.model) : coreSim;

  let brandScore = 0.5;
  if (srcBrand && candBrand && srcBrand === candBrand) {
    brandScore = 1.0;
  } else if (srcBrand && candTokens.core.has(srcBrand.split(/\s+/)[0])) {
    brandScore = 1.0;
  } else if (!srcBrand && !candBrand) {
    brandScore = 0.75;
  }

  const score = Math.min(1, modelSim * 0.45 + coreSim * 0.4 + brandScore * 0.15);
  const rounded = Math.round(score * 1000) / 1000;
  const matched = rounded >= MATCH_THRESHOLD;

  reasons.push(
    `core=${coreSim.toFixed(2)}`,
    `model=${modelSim.toFixed(2)}`,
    `brand=${brandScore.toFixed(2)}`
  );

  return { score: rounded, matched, reasons };
}

// ─── SEARCH QUERY & HTML PARSERS ─────────────────────────────────────────────
export function buildSearchQuery(product) {
  const brand = cleanText(product?.brand);
  const rawTitle = cleanText(product?.title || product?.normalizedName || '')
    .replace(/\(([^)]*)\)/g, ' $1 ')
    .replace(/\[[^\]]*\]/g, ' ');

  const tokens = rawTitle
    .replace(/\b(\d+)\s*(gb|tb)\b/gi, '$1$2')
    .split(/[\s,|/–-]+/)
    .map((t) => t.trim())
    .filter((t) => t && !STOPWORDS_AND_NOISE.has(t.toLowerCase()));

  const result = [];
  if (brand) {
    for (const part of brand.split(/\s+/)) {
      if (part && !result.some((w) => w.toLowerCase() === part.toLowerCase())) {
        result.push(part);
      }
    }
  }
  for (const t of tokens) {
    if (result.length >= 7) break;
    if (!result.some((w) => w.toLowerCase() === t.toLowerCase())) {
      result.push(t);
    }
  }
  return result.slice(0, 7).join(' ').trim();
}



function isTrustedIndianRetailer(listing) {
  const url = listing?.canonicalUrl || listing?.url || '';
  if (isExcludedInternationalDomain(url, listing?.store)) return false;
  if (String(listing?.currency || 'INR').toUpperCase() !== 'INR') return false;
  return isTrustedStoreUrl(url);
}

function median(values) {
  if (!values.length) return null;
  const middle = Math.floor(values.length / 2);
  return values.length % 2
    ? values[middle]
    : Math.round((values[middle - 1] + values[middle]) / 2);
}

function getTrustedAnchorPrice(source, candidates = []) {
  const sourceListings = Array.isArray(source?.listings) ? source.listings : [];
  const trustedPrices = [...sourceListings, ...candidates]
    .filter((listing) => listing?.inStock !== false && isTrustedIndianRetailer(listing))
    .map(extractPriceValue)
    .filter((price) => price !== null)
    .sort((a, b) => a - b);

  if (trustedPrices.length > 0) {
    // The lower half keeps a high-priced variant or scraper glitch from pulling the anchor up.
    return median(trustedPrices.slice(0, Math.ceil(trustedPrices.length / 2)));
  }

  return extractPriceValue(source);
}

export function filterListingsByAnchorPrice(source, candidates = []) {
  const anchorPrice = getTrustedAnchorPrice(source, candidates);
  if (!(anchorPrice > 0)) {
    return { listings: candidates, filteredOutCount: 0, anchorPrice: null };
  }

  const minimum = anchorPrice * PRICE_FLOOR_RATIO;
  const maximum = anchorPrice * PRICE_CEILING_RATIO;
  const listings = [];
  let filteredOutCount = 0;
  for (const listing of candidates) {
    const price = extractPriceValue(listing);
    if (price === null || price < minimum || price > maximum) {
      filteredOutCount += 1;
    } else {
      listings.push(listing);
    }
  }

  return { listings, filteredOutCount, anchorPrice };
}
