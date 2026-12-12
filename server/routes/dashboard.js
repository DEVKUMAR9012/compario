import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as defaultProductStore from '../productStore.js';
import { hydrateAlertRecord, hydrateWishlistRecord } from '../services/userHydrator.js';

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
        ...alerts.map((a) => a.productId),
        ...wishlistItems.map((w) => w.productId),
      ]);

      let estimatedSavings = 0;
      for (const productId of trackedIds) {
        const p = productMap.get(productId);
        if (p && p.currentBestPrice > 0 && p.avgPrice90D > p.currentBestPrice) {
          estimatedSavings += p.avgPrice90D - p.currentBestPrice;
        }
      }

      return res.json({
        trackedCount: trackedIds.size,
        activeAlertsCount: alerts.filter((a) => a.isActive).length,
        triggeredAlertsCount: alerts.filter((a) => !a.isActive && Boolean(a.triggeredAt)).length,
        wishlistCount: wishlistItems.length,
        estimatedSavings: Math.round(estimatedSavings),
        alerts: hydratedAlerts,
        wishlist: hydratedWishlist,
        recentDrops,
      });
    } catch (err) {
      console.error('[dashboard:summary]', err);
      return res.status(500).json({ error: 'Failed to load dashboard summary.' });
    }
  });

  return router;
}

export default createDashboardRouter();
