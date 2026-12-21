import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as defaultProductStore from '../productStore.js';
import { rememberFeedEvent } from '../store.js';
import { hydrateWishlistRecord, loadProductMap } from '../services/userHydrator.js';

export function createWishlistRouter({
  store = defaultProductStore,
  authMiddleware = requireAuth,
} = {}) {
  const router = express.Router();
  router.use(authMiddleware);

  // ─── GET /api/wishlist ─────────────────────────────────────────────────────
  router.get('/', async (req, res) => {
    try {
      const [items, productMap] = await Promise.all([
        store.getUserWishlist(req.user.id),
        loadProductMap(store),
      ]);
      return res.json({
        wishlist: items.map((item) => hydrateWishlistRecord(item, productMap.get(item.productId))),
      });
    } catch (err) {
      console.error('[wishlist:get]', err);
      return res.status(500).json({ error: 'Failed to load wishlist.' });
    }
  });

  // ─── POST /api/wishlist/toggle ─────────────────────────────────────────────
  router.post('/toggle', async (req, res) => {
    try {
      const productId = String(req.body?.productId || '').trim();
      if (!productId) {
        return res.status(400).json({ error: 'productId is required.' });
      }

      const product = await store.findProductByIdOrSlug(productId);
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const result = await store.toggleWishlist(req.user.id, product.id);
      if (result.wishlisted && res.locals.account) {
        await rememberFeedEvent(req.user.id, { type: 'wishlist', productId: product.id })
          .catch(() => console.warn('[feed] Could not record wishlist activity'));
      }
      return res.json({
        wishlisted: result.wishlisted,
        productId: product.id,
      });
    } catch (err) {
      if (err && typeof err.statusCode === 'number') {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('[wishlist:toggle]', err);
      return res.status(500).json({ error: 'Failed to update wishlist.' });
    }
  });

  return router;
}

export default createWishlistRouter();
