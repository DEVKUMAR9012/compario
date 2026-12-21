import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import express from 'express';
import jwt from 'jsonwebtoken';
import { FEED_HISTORY_LIMIT, searchTopic } from '../../shared/searchText.js';
import { EVENT_LIMIT, REPEAT_MS, SIGNAL_WEIGHTS, feedEvent, recentEvents } from '../../shared/feedActivity.js';
import { clearGuestFeed, guestEvents, saveGuestEvent } from '../../src/lib/guestFeed.js';
import { buildProductFeed, indexFeedCatalog } from '../services/productFeed.js';

function product(id, title, category) {
  return {
    id, title, category, brand: title.split(' ')[0], currentBestPrice: 100,
    listings: [{ price: 100, inStock: true, store: 'Amazon', currency: 'INR', url: 'https://www.amazon.in/' }],
  };
}
const catalog = [
  product('one', 'Apple iPhone 15 128GB', 'Smartphones'),
  product('two', 'Lenovo IdeaPad laptop', 'Laptops'),
  product('three', 'Sony WH-1000XM5 headphones', 'Headphones'),
  product('four', 'Samsung Galaxy S25 128GB', 'Smartphones'),
];

test('recent exact interests lead, while unrelated numeric matches only qualify for exploration', () => {
  const unavailable = product('five', 'Apple iPhone 15 Plus 128GB', 'Smartphones');
  unavailable.listings[0].inStock = false;
  const foreign = product('six', 'Apple iPhone 15 Pro 128GB', 'Smartphones');
  foreign.listings[0].currency = 'USD';
  const products = [...catalog, unavailable, foreign, { ...catalog[0], id: 'duplicate' }];
  const feed = buildProductFeed(products, ['iphone 15', 'headphones']);
  assert.equal(feed.products[0].title, catalog[0].title);
  assert.equal(feed.products.length, 3);
  assert.equal(buildProductFeed(products, ['headphones', 'iphone 15']).products[0].id, 'three');
  const unrelated = buildProductFeed(products, ['unrelated 128gb']);
  const cold = buildProductFeed(products, []);
  assert.equal(unrelated.personalized, false);
  assert.deepEqual(unrelated.products, cold.products);
  assert.equal(cold.hasActivity, false);
  assert.equal(cold.products.length, 2);
  assert.ok(feed.products.every(p => !['five', 'six'].includes(p.id)));
  assert.deepEqual(catalog.map(p => p.id), ['one', 'two', 'three', 'four']);
});

test('cold feed rotates through departments before repeats and ranks verified deals first', () => {
  const departments = ['Smartphones', 'Home & Kitchen', 'Beauty', 'Sports', 'Books', 'Grocery', 'Fashion', 'Bikes & Scooters'];
  const products = departments.flatMap(category => Array.from({ length: 4 }, (_, i) =>
    product(category + i, category + ' item ' + i, category)));
  const deal = product('special', 'Headphones with ANC', 'Headphones');
  deal.image = 'https://images.example/headphones.jpg';
  deal.priceDropPercentage = 18;
  deal.listings.push({ price: 115, inStock: true, currency: 'INR', url: 'https://www.flipkart.com/product', store: 'Flipkart' });
  const foreign = product('foreign', 'Imported phone', 'Smartphones');
  foreign.listings[0].url = 'https://amazon.ae/item';
  foreign.priceDropPercentage = 90;
  const cold = buildProductFeed([...products, ...catalog, deal, foreign], []);
  assert.equal(cold.products[0].id, 'special');
  assert.equal(cold.products.length, 8);
  assert.equal(new Set(cold.products.map(p => p.category === 'Headphones' ? 'Smartphones' : p.category)).size, 8);
  assert.equal(cold.products.some(p => p.id === 'foreign'), false);
  assert.equal(buildProductFeed(products.slice(0, 4), []).products.length, 2);
  assert.deepEqual(buildProductFeed([], []).products, []);
});

test('a phone search keeps top matches and leaves room for other departments', () => {
  const phones = Array.from({ length: 18 }, (_, i) => product('phone' + i, 'Apple iPhone ' + i, 'Smartphones'));
  const other = ['Books', 'Sports', 'Beauty', 'Grocery', 'Fashion'].map(c => product(c, c + ' deal', c));
  const { products } = buildProductFeed([...phones, ...other], ['iphone']);
  assert.equal(products.length, 8);
  assert.ok(products.slice(0, 2).every(p => p.title.startsWith('Apple iPhone')));
  assert.ok(products.slice(0, 4).some(p => p.category !== 'Smartphones'));
  assert.ok(new Set(products.map(p => p.category)).size >= 3);
});

test('views, category, search, brand and saved items affect the same immutable index', () => {
  const index = indexFeedCatalog([...catalog, product('tablet', 'Apple iPad Air', 'Tablets')]);
  const view = { type: 'view', productId: 'one' };
  const search = { type: 'search', topic: 'laptop' };
  assert.deepEqual(SIGNAL_WEIGHTS, { search: 3, view: 2, category: 1.5, wishlist: 5, alert: 5 });
  assert.equal(buildProductFeed(index, [view]).products[0].id, 'one');
  assert.equal(buildProductFeed(index, [view]).products[1].id, 'tablet');
  assert.equal(buildProductFeed(index, [search, view]).products[0].id, 'two');
  for (const type of ['wishlist', 'alert']) {
    const saved = buildProductFeed(index, [{ type, productId: 'three' }, search, view]);
    assert.equal(saved.products[0].id, 'three');
    assert.deepEqual(saved.topics, ['laptop']);
  }
  assert.equal(buildProductFeed(index, [{ type: 'category', topic: 'Laptops' }]).products[0].id, 'two');
  assert.equal(buildProductFeed(index, []).personalized, false);
});

test('exponential time decay lets recent interest outrank a month-old wishlist event', () => {
  const now = Date.UTC(2026, 5, 20);
  const clicked = { type: 'view', productId: 'two', at: now };
  const saved = { type: 'wishlist', productId: 'three', at: now };
  assert.equal(buildProductFeed(catalog, [clicked, saved], now).products[0].id, 'three');
  const old = { ...saved, at: now - 30 * 86400000 };
  assert.equal(buildProductFeed(catalog, [clicked, old], now).products[0].id, 'two');
});

test('ranking 1,000 products reuses one index across full histories and cold visits', t => {
  const categories = ['Smartphones', 'Laptops', 'Fashion', 'Home & Kitchen', 'Beauty',
    'Sports', 'Books', 'Grocery', 'Cars & Vehicles', 'Headphones'];
  const products = Array.from({ length: 1000 }, (_, i) => {
    const category = categories[i % categories.length];
    const entry = product('id' + i, 'Brand' + i % 50 + ' ' + category + ' Edition ' + i, category);
    entry.image = 'https://images.example/' + i + '.jpg';
    entry.priceDropPercentage = i % 22;
    entry.listings.push({ price: 115, inStock: true, currency: 'INR', url: 'https://www.flipkart.com/p/' + i, store: 'Flipkart' });
    return entry;
  });
  const now = Date.UTC(2026, 5, 20);
  const events = Array.from({ length: EVENT_LIMIT }, (_, i) => ({
    at: now - i * 3600000,
    ...(i % 2 ? { type: 'view', productId: 'id' + i } : { type: 'search', topic: categories[i % categories.length] + ' ' + i }),
  }));
  const start = performance.now();
  const index = indexFeedCatalog(products);
  const indexMs = performance.now() - start;
  assert.equal(index.rows.length, 1000);
  const cold = buildProductFeed(index, [], now);
  assert.equal(new Set(cold.products.map(p => p.category)).size, 8);
  const samples = [];
  for (let i = 0; i < 55; i++) {
    const before = performance.now();
    const feed = buildProductFeed(index, events, now + i);
    const elapsed = performance.now() - before;
    if (i >= 5) samples.push(elapsed);
    assert.equal(feed.products.length, 8);
    assert.ok(feed.personalized);
  }
  assert.deepEqual(buildProductFeed(index, [], now), cold);
  // Keep CI independent of machine load. Report the steady-state budget separately
  // from building the shared snapshot, with five warm-up runs.
  samples.sort((a, b) => a - b);
  t.diagnostic(`Catalog index ${indexMs.toFixed(2)} ms, ranking median ${samples[25].toFixed(2)} ms, p95 ${samples[47].toFixed(2)} ms`);
});

test('history is bounded, deduplicates rapid interleaved views and retains a later visit', () => {
  const now = Date.now();
  const view = { type: 'view', productId: 'one', at: now };
  const events = recentEvents([view, 'shoes', { ...view, at: now - 100 },
    { ...view, at: now - REPEAT_MS - 1 }], now);
  assert.equal(events.length, 3);
  assert.equal(recentEvents(Array.from({ length: 60 }, (_, i) => 'book ' + i)).length, EVENT_LIMIT);
  assert.deepEqual(feedEvent({ ...view, email: 'hidden@example.com', url: 'https://example.com' }, now), view);
});

test('guest history uses only its own local storage key and is cleared at account boundaries', () => {
  const values = new Map();
  const storage = {
    setItem: (key, value) => values.set(key, value),
    getItem: key => values.get(key), removeItem: key => values.delete(key),
  };
  saveGuestEvent({ type: 'view', productId: 'two' }, storage);
  saveGuestEvent({ type: 'view', productId: 'two' }, storage);
  assert.equal(guestEvents(storage).length, 1);
  assert.equal(buildProductFeed(catalog, guestEvents(storage)).products[0].id, 'two');
  storage.setItem('compario_token', 'account');
  assert.deepEqual(guestEvents(storage), []);
  clearGuestFeed(storage);
  saveGuestEvent({ type: 'search', topic: 'private search' }, storage);
  assert.equal(values.size, 1);
  storage.removeItem('compario_token');
  assert.deepEqual(guestEvents(storage), []);
  saveGuestEvent({ type: 'category', topic: 'books' }, storage);
  clearGuestFeed(storage);
  assert.equal(values.size, 0);
});

test('topics normalize variants and reject pasted links, personal addresses and empty searches', () => {
  assert.equal(searchTopic('  iPhone  15 128 GB  '), 'iphone 15 128gb');
  for (const value of ['all', ' ', 'https://amazon.in/dp/ABC?tag=x', 'www.flipkart.com', 'me@example.org',
    'phone +91 98765 43210', 'Mob (987) 654-3210', 'call ９８７６５４３２１０', 'call 9876543210', '9876543210', {}]) {
    assert.equal(searchTopic(value), '');
    assert.equal(feedEvent({ type: 'category', topic: value }), null);
  }
  for (const id of ['https://shop.example/test', 'user@example.org', '9876543210', '']) {
    assert.equal(feedEvent({ type: 'view', productId: id }), null);
  }
  assert.equal(feedEvent({ type: '__proto__' }), null);
});

test('account-specific feeds persist independently, enforce ownership and support reset and isolated guest preview', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'compario-feed-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  process.env.NODE_ENV = 'test';
  process.env.AUTH_STORE_PATH = join(dir, 'auth.json');
  process.env.JWT_SECRET = 'feed-tests-only';
  const store = await import('../store.js');
  const { createProductsRouter } = await import('../routes/products.js');
  const { createWishlistRouter } = await import('../routes/wishlist.js');
  const { createAlertsRouter } = await import('../routes/alerts.js');
  const a = await store.createUser({ email: 'a@example.org' });
  const b = await store.createUser({ email: 'b@example.org' });
  let wishlisted = false;
  const products = {
    getAllTrackedProducts: async () => catalog,
    findProductByIdOrSlug: async id => catalog.find(p => p.id === id),
    toggleWishlist: async () => {
      wishlisted = !wishlisted;
      return { wishlisted };
    },
    createOrUpdateAlert: async data => ({ id: 'alert', ...data }),
  };
  const app = express().use(express.json())
    .use('/products', createProductsRouter({ store: products }))
    .use('/wishlist', createWishlistRouter({ store: products }))
    .use('/alerts', createAlertsRouter({ store: products }));
  const server = await new Promise(resolve => {
    const handle = app.listen(0, '127.0.0.1', () => resolve(handle));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/products/feed';
  async function call(user, { method = 'GET', route = '', body, account = user, status = 200 } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (user) headers.Authorization = 'Bearer ' + jwt.sign({ id: user.id }, process.env.JWT_SECRET);
    if (account) headers['x-compario-account'] = account.id;
    const res = await fetch(base + route, { headers, method, body: JSON.stringify(body) });
    assert.equal(res.status, status);
    assert.match(res.headers.get('cache-control'), /no-store/);
    if (status === 200) return res.json();
  }
  const search = (user, topic) => call(user, { method: 'POST', route: '/search', body: { topic }, status: 204 });
  await call(null, { status: 401 });
  await call(a, { account: b, status: 409 });
  await call(a, { method: 'DELETE', account: b, status: 409 });
  await call(a, { method: 'POST', route: '/search', body: { topic: 'https://example.org' }, status: 400 });
  await search(a, 'iphone 15');
  await search(b, 'headphones');
  assert.equal((await call(a)).products[0].id, 'one');
  assert.equal((await call(b)).products[0].id, 'three');
  const guest = await call(null, { method: 'POST', route: '/preview', body: { topics: ['laptop'] } });
  assert.equal(guest.products[0].id, 'two');
  await search(a, 'laptop');
  assert.equal((await call(a)).products[0].id, 'two');
  await search(a, 'IPHONE 15');
  assert.deepEqual((await call(a)).topics, ['iphone 15', 'laptop']);
  for (let i = 0; i < 10; i++) await search(a, 'search ' + i);
  assert.equal((await call(a)).topics.length, FEED_HISTORY_LIMIT);
  await call(a, { method: 'DELETE', status: 204 });
  const reset = await call(a);
  assert.equal(reset.hasActivity, false);
  assert.deepEqual(reset.topics, []);
  assert.deepEqual(reset.products.map(p => p.id), buildProductFeed(catalog, []).products.map(p => p.id));
  const view = { type: 'view', productId: 'two', at: 1 };
  const record = (body, status = 204) => call(a, { method: 'POST', route: '/event', body, status });
  await record(view);
  await record(view);
  await record({ type: 'wishlist', productId: 'two' }, 400);
  await record({ type: 'view', productId: 'unknown' }, 404);
  const owner = await store.findUserById(a.id);
  assert.equal(owner.feedEvents.length, 1);
  assert.ok(owner.feedEvents[0].at > 1);
  assert.equal(store.serializeUser(owner).feedEvents, undefined);
  assert.equal((await call(a)).products[0].id, 'two');
  async function post(path, body, status) {
    const res = await fetch(new URL(path, base), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: a.id }, process.env.JWT_SECRET) },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status);
    return res.json();
  }
  await post('/wishlist/toggle', { productId: 'unknown' }, 404);
  await post('/alerts', { productId: 'three', targetPrice: -1 }, 400);
  assert.equal((await store.findUserById(a.id)).feedEvents.length, 1);
  assert.ok((await post('/wishlist/toggle', { productId: 'one' }, 200)).wishlisted);
  assert.equal((await call(a)).products[0].id, 'one');
  assert.equal((await post('/wishlist/toggle', { productId: 'one' }, 200)).wishlisted, false);
  await post('/alerts', { productId: 'three', targetPrice: 80 }, 201);
  assert.deepEqual((await store.findUserById(a.id)).feedEvents.map(e => e.type), ['alert', 'wishlist', 'view']);
  assert.equal((await call(a)).products[0].id, 'three');
  await Promise.all(Array.from({ length: EVENT_LIMIT + 1 }, (_, i) => store.rememberSearchTopic(a.id, 'shoe ' + i)));
  assert.equal((await store.findUserById(a.id)).feedEvents.length, EVENT_LIMIT);
  await call(a, { method: 'DELETE', status: 204 });
  assert.deepEqual((await store.findUserById(a.id)).feedEvents, []);
  assert.deepEqual((await call(b)).topics, ['headphones']);
  assert.equal(store.serializeUser(await store.findUserById(b.id)).searchTopics, undefined);
  await store.updateUser(a.id, { searchTopics: ['laptop', 'headphones'] });
  assert.deepEqual((await call(a)).topics, ['laptop', 'headphones']);
  await record({ type: 'category', topic: 'smartphones' });
  const migrated = await store.findUserById(a.id);
  assert.deepEqual(migrated.searchTopics, []);
  assert.deepEqual(migrated.feedEvents.map(e => e.topic), ['smartphones', 'laptop', 'headphones']);
});
