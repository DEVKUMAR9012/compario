export { isExcludedInternationalDomain, detectStore, canonicalizeUrl, buildAffiliateUrl } from './scraper/storeRegistry.js';
export { sanitizeScrapedText, parseCurrencyAmount, parsePrice } from './scraper/indianPriceParser.js';
export { resolveRedirectsSafely, scrapeProductFromUrl } from './scraper/fetchProduct.js';
export { ScrapeError, isPrivateOrLoopbackIp, validateProductUrl } from './scraper/ssrfGuard.js';
export { buildNormalizedName, classifyCategory, extractSpecsFromTitle, parseProductHtml } from './scraper/htmlExtractors.js';
