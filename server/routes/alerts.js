import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as defaultProductStore from '../productStore.js';
import { hydrateAlertRecord, loadProductMap } from '../services/userHydrator.js';

export function createAlertsRouter({
  store = defaultProductStore,
  authMiddleware = requireAuth,
} = {}) {
  const router = express.Router();
  router.use(authMiddleware);

  // ─── GET /api/alerts ───────────────────────────────────────────────────────
  router.get('/', async (req, res) => {
    try {
      const [alerts, productMap] = await Promise.all([
        store.getUserAlerts(req.user.id),
        loadProductMap(store),
      ]);
      return res.json({
        alerts: alerts.map((alert) => hydrateAlertRecord(alert, productMap.get(alert.productId))),
      });
    } catch (err) {
      console.error('[alerts:get]', err);
      return res.status(500).json({ error: 'Failed to load price alerts.' });
    }
  });

  // ─── POST /api/alerts ──────────────────────────────────────────────────────
  router.post('/', async (req, res) => {
    try {
      const productId = String(req.body?.productId || '').trim();
      const targetPrice = Number(req.body?.targetPrice);

      if (!productId) {
        return res.status(400).json({ error: 'productId is required.' });
      }
      if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
        return res.status(400).json({ error: 'targetPrice must be greater than 0.' });
      }

      const product = await store.findProductByIdOrSlug(productId);
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const alert = await store.createOrUpdateAlert({
        userId: req.user.id,
        userEmail: req.user.email,
        productId: product.id,
        targetPrice,
      });

      const alreadyBelowTarget =
        product.currentBestPrice > 0 && product.currentBestPrice <= targetPrice;

      return res.status(201).json({
        alert: hydrateAlertRecord(alert, product),
        alreadyBelowTarget,
      });
    } catch (err) {
      if (err && typeof err.statusCode === 'number') {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('[alerts:post]', err);
      return res.status(500).json({ error: 'Failed to save price alert.' });
    }
  });

  // ─── DELETE /api/alerts/:alertId ───────────────────────────────────────────
  router.delete('/:alertId', async (req, res) => {
    try {
      const deleted = await store.deleteAlert(req.params.alertId, req.user.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Alert not found.' });
      }
      return res.json({ success: true });
    } catch (err) {
      console.error('[alerts:delete]', err);
      return res.status(500).json({ error: 'Failed to delete price alert.' });
    }
  });

  return router;
}

export default createAlertsRouter();
