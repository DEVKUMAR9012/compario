import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { rememberFeedEvent, rememberSearchTopic, updateUser } from '../store.js';
import { buildProductFeed, indexFeedCatalog } from '../services/productFeed.js';
import { feedEvent } from '../../shared/feedActivity.js';
import { searchTopic } from '../../shared/searchText.js';

export function createFeedRouter(store, withAffiliateUrls) {
  const router = express.Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  const indexes = new WeakMap();
  async function catalogIndex() {
    const catalog = await store.getAllTrackedProducts();
    if (!indexes.has(catalog)) indexes.set(catalog, indexFeedCatalog(catalog));
    return indexes.get(catalog);
  }

  async function sendFeed(res, events) {
    const feed = buildProductFeed(await catalogIndex(), events);
    res.json({ ...feed, products: feed.products.map(withAffiliateUrls) });
  }

  // Stateless guest preview. Never merge with, or write to, an account.
  router.post('/preview', (req, res) =>
    sendFeed(res, req.body?.events ?? req.body?.topics));

  router.use(requireAuth, (req, res, next) => {
    // Refuse stale requests from a tab whose account has since changed.
    if (req.get('x-compario-account') !== req.user.id) {
      return res.status(409).json({ error: 'Account changed. Reload to refresh your feed.' });
    }
    next();
  });
  router.get('/', (_req, res) => {
    const { feedEvents, searchTopics } = res.locals.account;
    return sendFeed(res, feedEvents.length ? feedEvents : searchTopics);
  });
  router.post('/search', async (req, res) => {
    const topic = searchTopic(req.body?.topic);
    if (!topic) return res.status(400).json({ error: 'Enter a product search.' });
    await rememberSearchTopic(req.user.id, topic);
    res.sendStatus(204);
  });
  router.post('/event', async (req, res) => {
    const event = feedEvent(req.body);
    // High-intent signals come only from successful wishlist / alert writes.
    if (!event || !['category', 'view', 'search'].includes(event.type)) {
      return res.status(400).json({ error: 'Invalid activity.' });
    }
    if (event.type === 'view' && !(await catalogIndex()).byId.has(event.productId)) {
      return res.status(404).json({ error: 'Unknown product.' });
    }
    await rememberFeedEvent(req.user.id, event);
    res.sendStatus(204);
  });
  router.delete('/', async (req, res) => {
    await updateUser(req.user.id, { searchTopics: [], feedEvents: [] });
    res.sendStatus(204);
  });
  return router;
}
