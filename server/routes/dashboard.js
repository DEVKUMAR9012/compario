import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as defaultProductStore from '../productStore.js';
import { hydrateAlertRecord, hydrateWishlistRecord } from '../services/userHydrator.js';
import { isExcludedInternationalDomain } from '../services/urlScraper.js';

const VERIFIED_LISTING_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function getVerifiedStoreOffers(product) {
  const byStore = new Map();
  const now = Date.now();

  for (const listing of product?.listings || []) {
    const url = String(listing.canonicalUrl || listing.url || '').trim();
    const price = Math.round(Number(listing.price));
    const checkedAt = new Date(listing.lastCheckedAt || 0).getTime();
    if (
      !url ||
      listing.inStock === false ||
      String(listing.currency || 'INR').toUpperCase() !== 'INR' ||
      !Number.isFinite(price) || price <= 0 ||
      !Number.isFinite(checkedAt) ||
      checkedAt < now - VERIFIED_LISTING_MAX_AGE_MS ||
      checkedAt > now + 5 * 60 * 1000 ||
      isExcludedInternationalDomain(url)
    ) continue;

    let hostname;
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) continue;
      hostname = parsed.hostname.toLowerCase();
    } catch {
      continue;
    }
    if (hostname === 'google.com' || hostname.endsWith('.google.com')) continue;

    const storeName = String(listing.store || '').trim();
    const store = storeName.toLowerCase();
    if (!storeName) continue;
    const previous = byStore.get(store);
    if (!previous || price < previous.price) {
      byStore.set(store, { store: storeName, price, url: listing.affiliateUrl || url });
    }
  }

  return Array.from(byStore.values()).sort((a, b) => a.price - b.price);
}

export function createDashboardRouter({
  store = defaultProductStore,
  authMiddleware = requireAuth,
} = {}) {
  const router = express.Router();
  router.use(authMiddleware);

  // ─── GET /api/dashboard/summary ────────────────────────────────────────────
  router.get('/summary', async (req, res) => {
    try {
      const [alerts, wishlistItems, allProducts, recentDrops] = await Promise.all([
        store.getUserAlerts(req.user.id),
        store.getUserWishlist(req.user.id),
        store.getAllTrackedProducts(),
        store.getTopPriceDrops(6),
      ]);

      const productMap = new Map(allProducts.map((p) => [p.id, p]));
      const hydratedAlerts = alerts.map((a) => hydrateAlertRecord(a, productMap.get(a.productId)));
      const hydratedWishlist = wishlistItems.map((w) =>
        hydrateWishlistRecord(w, productMap.get(w.productId))
      );

      const trackedIds = new Set([
        ...allProducts.filter((product) => String(product.addedBy || '') === String(req.user.id)).map((p) => p.id),
        ...alerts.map((a) => a.productId),
        ...wishlistItems.map((w) => w.productId),
      ]);

      let estimatedSavings = 0;
      for (const productId of trackedIds) {
        const p = productMap.get(productId);
        if (!p || !(p.currentBestPrice > 0)) continue;
        const priceDropSavings = Math.max(0, Number(p.avgPrice90D || 0) - p.currentBestPrice);
        const offers = getVerifiedStoreOffers(p);
        const storeSpreadSavings = offers.length >= 2
          ? offers[offers.length - 1].price - offers[0].price
          : 0;
        // Report the strongest verified saving per product to avoid double-counting one purchase.
        estimatedSavings += Math.max(priceDropSavings, storeSpreadSavings);
      }

      const topMultiStoreSavings = Array.from(trackedIds)
        .map((productId) => productMap.get(productId))
        .filter(Boolean)
        .map((product) => {
          const offers = getVerifiedStoreOffers(product);
          if (offers.length < 2 || offers[offers.length - 1].price <= offers[0].price) return null;
          const bestOffer = offers[0];
          const comparedOffer = offers[offers.length - 1];
          const amount = comparedOffer.price - bestOffer.price;
          return {
            ...product,
            currentBestPrice: bestOffer.price,
            currentBestStore: bestOffer.store,
            multiStoreSavings: {
              amount,
              comparedPrice: comparedOffer.price,
              comparedStore: comparedOffer.store,
              percentage: Math.round((amount / comparedOffer.price) * 100),
            },
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.multiStoreSavings.amount - a.multiStoreSavings.amount)
        .slice(0, 4);

      return res.json({
        trackedCount: trackedIds.size,
        activeAlertsCount: alerts.filter((a) => a.isActive).length,
        triggeredAlertsCount: alerts.filter((a) => !a.isActive && Boolean(a.triggeredAt)).length,
        wishlistCount: wishlistItems.length,
        estimatedSavings: Math.round(estimatedSavings),
        alerts: hydratedAlerts,
        wishlist: hydratedWishlist,
        recentDrops,
        topMultiStoreSavings,
      });
    } catch (err) {
      console.error('[dashboard:summary]', err);
      return res.status(500).json({ error: 'Failed to load dashboard summary.' });
    }
  });

  return router;
}

export default createDashboardRouter();
