import { PRICE_FLOOR_RATIO, PRICE_CEILING_RATIO, isTrustedStoreUrl } from '../../shared/indianStores.js';
import { isExcludedInternationalStoreUrl } from './indianStores';
import type { StoreListing } from '../types/trackedProduct';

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
  return isTrustedStoreUrl(getListingUrl(listing));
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
    return !anchor || (price >= anchor * PRICE_FLOOR_RATIO && price <= anchor * PRICE_CEILING_RATIO);
  });
}
