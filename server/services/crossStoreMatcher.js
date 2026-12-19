export { MATCH_THRESHOLD, computeMatchScore, buildSearchQuery, filterListingsByAnchorPrice } from './matcher/matchScoring.js';
export { isSerperConfigured, clearSerperCache, searchSerperShopping } from './matcher/serperClient.js';
export { parseAmazonSearchHtml, parseFlipkartSearchHtml, parseCromaSearchHtml, parseRelianceSearchHtml } from './matcher/storeAdapters.js';
export { inferBrandFromTitle } from './matcher/brandAndVariant.js';
export { normalizeStoreName } from './matcher/storeNames.js';
export { searchLiveShoppingCatalog, discoverLiveProducts } from './matcher/catalogSearch.js';
export { findCrossStoreMatches } from './matcher/crossStoreSearch.js';
