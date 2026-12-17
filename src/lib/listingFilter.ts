import { isExcludedInternationalStoreUrl } from './indianStores';
import type { StoreListing } from '../types/trackedProduct';

const TRUSTED_STORE_HOSTS = [
  /(^|\.)amazon\.in$/i,
  /(^|\.)flipkart\.com$/i,
  /(^|\.)croma\.com$/i,
  /(^|\.)reliancedigital\.in$/i,
  /(^|\.)vijaysales\.com$/i,
  /(^|\.)tatacliq\.com$/i,
  /(^|\.)jiomart\.com$/i,
  /(^|\.)poorvika\.com$/i,
  /(^|\.)sangeethamobiles\.com$/i,
  /(^|\.)lotuselectronics\.com$/i,
];

function getListingUrl(listing: StoreListing) {
  return listing.canonicalUrl || listing.url;
}

export function isVerifiedListing(listing: StoreListing) {
  const price = Number(listing.price);
  const url = getListingUrl(listing);
  if (
    !Number.isFinite(price) ||
    price <= 0 ||
    String(listing.currency || 'INR').toUpperCase() !== 'INR' ||
    isExcludedInternationalStoreUrl(url, listing.store)
  ) {
    return false;
  }

  try {
    return ['http:', 'https:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

export function isTrustedStore(listing: StoreListing) {
  if (!isVerifiedListing(listing)) return false;
  try {
    const parsed = new URL(getListingUrl(listing));
    if (TRUSTED_STORE_HOSTS.some((pattern) => pattern.test(parsed.hostname))) return true;
    const host = parsed.hostname.toLowerCase();
    return (
      ((host === 'samsung.com' || host.endsWith('.samsung.com')) &&
        /^\/in(?:\/|$)/i.test(parsed.pathname)) ||
      ((host === 'apple.com' || host.endsWith('.apple.com')) &&
        /^\/in(?:\/|$)/i.test(parsed.pathname))
    );
  } catch {
    return false;
  }
}

function lowerHalfMedian(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const lowerHalf = sorted.slice(0, Math.ceil(sorted.length / 2));
  const mid = Math.floor(lowerHalf.length / 2);
  return lowerHalf.length % 2
    ? lowerHalf[mid]
    : Math.round((lowerHalf[mid - 1] + lowerHalf[mid]) / 2);
}

function uniqueInStockListings(listings: StoreListing[]) {
  const byStore = new Map<string, StoreListing>();
  for (const listing of listings) {
    if (!isVerifiedListing(listing) || listing.inStock === false) continue;
    let storeKey = String(listing.store || '').trim().toLowerCase();
    try {
      storeKey = new URL(getListingUrl(listing)).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      // isVerifiedListing already rejects invalid listing URLs.
    }
    const previous = byStore.get(storeKey);
    if (!previous || Number(listing.price) < Number(previous.price)) byStore.set(storeKey, listing);
  }
  return Array.from(byStore.values());
}

export function getRobustLiveAnchor(listings: StoreListing[]) {
  const available = uniqueInStockListings(listings);
  const trustedPrices = available
    .filter(isTrustedStore)
    .map((listing) => Math.round(Number(listing.price)))
    .filter((price) => Number.isFinite(price) && price > 0);
  if (trustedPrices.length) return lowerHalfMedian(trustedPrices);

  const allPrices = available
    .map((listing) => Math.round(Number(listing.price)))
    .filter((price) => Number.isFinite(price) && price > 0);
  return lowerHalfMedian(allPrices);
}

export function getVerifiedListings(listings: StoreListing[], fallbackAnchor?: number) {
  const candidates = (listings || []).filter(isVerifiedListing);
  const anchor =
    getRobustLiveAnchor(candidates) ||
    (Number.isFinite(Number(fallbackAnchor)) && Number(fallbackAnchor) > 0
      ? Math.round(Number(fallbackAnchor))
      : null);

  return candidates.filter((listing) => {
    const price = Number(listing.price);
    return !anchor || (price >= anchor * 0.55 && price <= anchor * 1.55);
  });
}
