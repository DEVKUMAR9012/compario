import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  compareFoodCarts,
  compareNearbyPlatforms,
  findRestaurantPlatforms,
  searchNearbyRestaurants,
} from '../services/foodService.js';

const defaultFoodLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many food search requests. Please wait a moment and try again.',
    code: 'RATE_LIMITED',
  },
});

export function createFoodRouter({
  searchNearby = searchNearbyRestaurants,
  findPlatforms = findRestaurantPlatforms,
  compareNearby = compareNearbyPlatforms,
  compareCarts = compareFoodCarts,
  foodLimiter = defaultFoodLimiter,
} = {}) {
  const router = express.Router();

  // GET /api/food/nearby?area=...&query=...&lat=...&lng=...&venueType=all&limit=18
  router.get('/nearby', foodLimiter, async (req, res) => {
    try {
      const area = String(req.query.area || '').trim();
      const query = String(req.query.query || '').trim();
      const lat = req.query.lat !== undefined ? String(req.query.lat).trim() : null;
      const lng = req.query.lng !== undefined ? String(req.query.lng).trim() : null;
      const venueType = String(req.query.venueType || 'all').trim().toLowerCase();
      const limit = Number(req.query.limit) || 18;

      if (!area && !query && (!lat || !lng)) {
        return res.status(400).json({
          error: 'Provide an area, dish/cuisine query, or GPS coordinates.',
          code: 'MISSING_LOCATION',
        });
      }

      const data = await searchNearby({ area, query, lat, lng, venueType, limit });
      return res.json(data);
    } catch (err) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      const message =
        err?.code === 'ECONNABORTED' || /timeout/i.test(String(err?.message || ''))
          ? 'Nearby restaurant search timed out. Please retry.'
          : err?.message || 'Failed to fetch nearby restaurants.';
      return res.status(status).json({ error: message, code: err?.code });
    }
  });

  // GET /api/food/platforms?restaurant=...&area=...&dish=...&website=...
  router.get('/platforms', foodLimiter, async (req, res) => {
    try {
      const restaurant = String(req.query.restaurant || '').trim();
      const area = String(req.query.area || '').trim();
      const dish = String(req.query.dish || '').trim();
      const address = String(req.query.address || '').trim();
      const website = String(req.query.website || '').trim();

      if (!restaurant) {
        return res.status(400).json({ error: 'restaurant query parameter is required.' });
      }

      const data = await findPlatforms({ restaurant, area, address, dish, website });
      return res.json(data);
    } catch (err) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      return res.status(status).json({
        error: err?.message || 'Failed to fetch food platforms.',
        code: err?.code,
      });
    }
  });

  // POST /api/food/compare-nearby
  router.post('/compare-nearby', foodLimiter, async (req, res) => {
    try {
      const restaurants = Array.isArray(req.body?.restaurants) ? req.body.restaurants : [];
      if (restaurants.length === 0) {
        return res.status(400).json({ error: 'At least one restaurant or hotel is required.' });
      }
      const area = String(req.body?.area || '').trim();
      const dish = String(req.body?.dish || '').trim();
      const limit = Number(req.body?.limit) || 8;
      const result = await compareNearby({ restaurants, area, dish, limit });
      return res.json(result);
    } catch (err) {
      const status = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      return res.status(status).json({
        error: err?.message || 'Failed to compare nearby platforms.',
        code: err?.code,
      });
    }
  });

  // POST /api/food/compare-carts
  router.post('/compare-carts', (req, res) => {
    try {
      const carts = Array.isArray(req.body?.carts) ? req.body.carts : [];
      if (carts.length === 0) {
        return res.status(400).json({ error: 'At least one platform cart is required.' });
      }
      const comparison = compareCarts(carts);
      return res.json(comparison);
    } catch (err) {
      return res.status(500).json({
        error: err?.message || 'Failed to compare food carts.',
      });
    }
  });

  return router;
}

export default createFoodRouter();
