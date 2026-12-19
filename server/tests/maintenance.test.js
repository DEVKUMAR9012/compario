import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeAndGroupCatalogOffers } from '../services/matcher/catalogGrouping.js';
import { runPriceCheckCycle } from '../services/priceMonitor.js';
import { withSearchCache } from '../services/matcher/httpSearchCache.js';
import { clearSerperCache, searchSerperShopping } from '../services/crossStoreMatcher.js';
import { productLink } from '../../shared/productLink.js';
import { validateProductUrl } from '../services/urlScraper.js';
import * as mongo from '../repositories/mongoProductRepo.js';
import * as json from '../repositories/jsonFallbackRepo.js';

test('MongoDB and JSON repositories implement the same operations', () => {
  assert.deepEqual(Object.keys(mongo), Object.keys(json));
});

test('pasted share messages keep product IDs and remain subject to URL validation', () => {
  assert.equal(productLink('See this product https://flipkart.com/p/a?pid=ABC&amp;x=1.'), 'https://flipkart.com/p/a?pid=ABC&x=1');
  assert.equal(productLink('amzn.in/d/abc'), 'https://amzn.in/d/abc');
  assert.equal(productLink('Sony 55 inch TV'), '');
  assert.throws(() => validateProductUrl(productLink('shared https://localhost/admin')), { code: 'SSRF_BLOCKED' });
});

test('catalog results prefer the exact variant, ignore unavailable prices and keep same-site IDs distinct', () => {
  const title = 'Apple iPhone 15 128GB';
  const query = { query: title };
  const offers = [
    { title: 'Apple iPhone 15 256GB', store: 'Amazon', price: 74000, url: 'https://www.amazon.in/dp/B000000001' },
    { title, store: 'Amazon.in', price: 66990, url: 'https://www.amazon.in/dp/B000000002' },
    { title, store: 'Flipkart', price: 65500, url: 'https://www.flipkart.com/p/mobile?pid=123' },
    { title, store: 'Amazon', price: 50000, url: 'https://www.amazon.in/dp/B000000003', inStock: false },
    { title, store: 'Croma', price: 100, url: 'https://www.croma.com/p/1234', currency: 'USD' },
  ];
  const results = dedupeAndGroupCatalogOffers(offers, query);
  assert.equal(results.length, 2);
  assert.notEqual(results[0].id, results[1].id);
  assert.equal(results[0].title, title);
  assert.deepEqual(results[0].offers.map(o => o.price), [65500, 66990]);
  assert.equal(results[0].price, 65500);
  assert.equal(results[0].store, 'Flipkart');
  const inflated = { ...offers[2], price: 119000 };
  for (const pair of [[offers[1], inflated], [inflated, offers[1]]]) {
    assert.equal(dedupeAndGroupCatalogOffers(pair, query).length, 2);
  }
});

test('HTTP fallback is scoped to query, page and category and expires', async () => {
  let time = 100;
  let calls = 0;
  const search = withSearchCache(async () => {
    if (++calls === 1) return { results: [{ id: 'a' }] };
    throw new Error('unavailable');
  }, () => time);
  const options = { category: 'phones', page: 1, limit: 10 };
  await search('Apple', options);
  assert.equal((await search('apple', options)).cached, true);
  assert.equal(calls, 1);
  time += 61_000;
  assert.equal((await search('Apple', options)).stale, true);
  await assert.rejects(search('Apple', { ...options, page: 2 }));
  time += 1_800_000;
  await assert.rejects(search('Apple', options));
});

test('Serper coalesces concurrent requests and retains observation timestamps', async (t) => {
  const previous = process.env.SERPER_API_KEY;
  process.env.SERPER_API_KEY = 'test-only';
  t.after(() => {
    clearSerperCache();
    if (previous === undefined) delete process.env.SERPER_API_KEY;
    else process.env.SERPER_API_KEY = previous;
  });
  let requests = 0;
  const fetchImpl = async () => {
    requests++;
    return Response.json({ shopping: [{ title: 'Test Phone', link: 'https://amazon.in/dp/B000000001', price: 100 }] });
  };
  const run = () => searchSerperShopping('test phone', { fetchImpl });
  const [first, shared] = await Promise.all([run(), run()]);
  assert.equal(shared.cached, true);
  const saved = first[0].lastCheckedAt.getTime();
  first[0].lastCheckedAt.setTime(0);
  assert.equal((await run())[0].lastCheckedAt.getTime(), saved);
  assert.equal(requests, 1);
});

test('blocked monitor refresh uses one search per product, respects cap and rejects mismatches', async () => {
  const title = 'Apple iPhone 15 128GB';
  const listings = ['B000000001', 'B000000002', 'B000000003'].map(id => ({
    store: 'Amazon', url: 'https://amazon.in/dp/' + id, price: 60000, lastCheckedAt: '2025-01-01',
  }));
  const merged = [];
  const store = {
    getAllTrackedProducts: async () => ['a', 'b'].map(id => ({ id, title, listings, currentBestPrice: 60000 })),
    mergeListingsIntoProduct: async (_id, entries) => { merged.push(...entries); return null; },
  };
  let calls = 0;
  const options = {
    store, force: true, concurrency: 1,
    scrapeImpl: async () => { throw Object.assign(new Error('CAPTCHA'), { code: 'SCRAPE_BLOCKED' }); },
    serperSearch: async () => {
      calls++;
      return listings.map((listing, index) => ({
        ...listing, title: index === 1 ? 'Apple iPhone 15 256GB' : title,
        price: index === 2 ? 190000 : 58000, lastCheckedAt: new Date(),
      }));
    },
  };
  await runPriceCheckCycle({ ...options, maxSerperLookups: 0 });
  assert.equal(calls, 0);
  const result = await runPriceCheckCycle({ ...options, maxSerperLookups: 1 });
  assert.equal(calls, 1);
  assert.equal(result.listingsUpdated, 1);
  assert.equal(result.errors.length, 5);
  assert.equal(merged[0].url, listings[0].url);
  assert.equal(merged[0].price, 58000);
});
