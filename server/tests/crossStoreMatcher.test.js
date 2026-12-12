import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';

const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'compario-matcher-test-'));
process.env.PRODUCT_STORE_PATH = path.join(tmpDir, 'compario-store.json');
process.env.NODE_ENV = 'test';

const {
  buildSearchQuery,
  computeMatchScore,
  discoverLiveProducts,
  findCrossStoreMatches,
  MATCH_THRESHOLD,
  parseAmazonSearchHtml,
  parseCromaSearchHtml,
  parseFlipkartSearchHtml,
  parseRelianceSearchHtml,
} = await import('../services/crossStoreMatcher.js');
const productStore = await import('../productStore.js');
const { createProductsRouter } = await import('../routes/products.js');
const { parseProductHtml } = await import('../services/urlScraper.js');

const AMAZON_SEARCH_HTML = `
<html><body>
  <div data-component-type="s-search-result" data-asin="B0CHX1W1XY">
    <h2><a href="/Apple-iPhone-16/dp/B0CHX1W1XY?ref=sr_1_1"><span>Apple iPhone 16 (128 GB) - Black</span></a></h2>
    <span class="a-price"><span class="a-offscreen">₹69,999</span></span>
    <img class="s-image" src="https://m.media-amazon.com/images/I/iphone16.jpg" />
  </div>
  <div data-component-type="s-search-result" data-asin="B0COVER123">
    <h2><a href="/Spigen-Back-Cover/dp/B0COVER123"><span>Spigen Back Cover Case for iPhone 16</span></a></h2>
    <span class="a-price"><span class="a-offscreen">₹999</span></span>
    <img class="s-image" src="https://m.media-amazon.com/images/I/cover.jpg" />
  </div>
</body></html>`;

const FLIPKART_SEARCH_HTML = `
<html><body>
  <div data-id="MOBIPH16BLK">
    <a href="/apple-iphone-16-black-128-gb/p/itm999?lid=LST123&otracker=search">
      <div class="KzDlHZ">Apple iPhone 16 (Black, 128 GB)</div>
      <div class="Nx9bqj">₹68,499</div>
      <img class="DByuf4" src="https://rukminim2.flixcart.com/image/iphone16.jpg" />
    </a>
  </div>
  <div data-id="MOBIPH16256">
    <a href="/apple-iphone-16-black-256-gb/p/itm888">
      <div class="KzDlHZ">Apple iPhone 16 (Black, 256 GB)</div>
      <div class="Nx9bqj">₹79,900</div>
    </a>
  </div>
</body></html>`;

const CROMA_SEARCH_HTML = `
<html><body>
  <li class="product-item">
    <h3 class="product-title"><a href="/apple-iphone-16-128gb-black-/p/309742">Apple iPhone 16 (128GB, Black)</a></h3>
    <span class="amount">₹69,490</span>
    <img src="https://media.croma.com/image/iphone16.jpg" />
  </li>
</body></html>`;

const RELIANCE_SEARCH_HTML = `
<html><body>
  <div class="sp__product">
    <a href="/apple-iphone-16-128-gb-black/p/494423015">
      <p class="sp__name">Apple iPhone 16 128 GB, Black</p>
      <span class="sp__price">₹67,999</span>
      <img src="https://www.reliancedigital.in/medias/iphone16.jpg" />
    </a>
  </div>
</body></html>`;

test('computeMatchScore validates exact matches and blocks accessories, conflicts, and bad prices', () => {
  const source = {
    title: 'Apple iPhone 16 (128 GB) - Black',
    brand: 'Apple',
    price: 69999,
  };

  // Exact cross-store match
  const exact = computeMatchScore(source, {
    title: 'Apple iPhone 16 (Black, 128 GB)',
    brand: 'Apple',
    price: 68499,
  });
  assert.equal(exact.matched, true);
  assert.ok(exact.score >= MATCH_THRESHOLD);

  // Hyphenated vs spaced model code match
  const headphones = computeMatchScore(
    { title: 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones', brand: 'Sony', price: 24990 },
    { title: 'SONY WH 1000XM5 Bluetooth Headset (Midnight Black)', brand: 'Sony', price: 26490 }
  );
  assert.equal(headphones.matched, true);
  assert.ok(headphones.score >= MATCH_THRESHOLD);

  // Accessory / refurbished guard
  const cover = computeMatchScore(source, {
    title: 'Spigen Back Cover Case for Apple iPhone 16 (128 GB)',
    price: 69999,
  });
  assert.equal(cover.score, 0);
  assert.equal(cover.matched, false);

  const charger = computeMatchScore(source, {
    title: 'Apple 20W USB-C Charger Adapter for iPhone 16',
    price: 1900,
  });
  assert.equal(charger.score, 0);
  assert.equal(charger.matched, false);

  const refurbished = computeMatchScore(source, {
    title: 'Refurbished Apple iPhone 16 (128 GB)',
    price: 55000,
  });
  assert.equal(refurbished.score, 0);
  assert.equal(refurbished.matched, false);

  // Price sanity guard
  const tooCheap = computeMatchScore(source, {
    title: 'Apple iPhone 16 (128 GB)',
    brand: 'Apple',
    price: 19999,
  });
  assert.equal(tooCheap.score, 0);
  assert.equal(tooCheap.matched, false);

  // Storage capacity conflict (128GB vs 256GB)
  const wrongStorage = computeMatchScore(source, {
    title: 'Apple iPhone 16 (256 GB) - Black',
    brand: 'Apple',
    price: 79900,
  });
  assert.equal(wrongStorage.score, 0);
  assert.equal(wrongStorage.matched, false);

  // RAM conflict (8GB vs 16GB)
  const wrongRam = computeMatchScore(
    { title: 'Apple MacBook Air M3 8GB 256GB', brand: 'Apple', price: 104990 },
    { title: 'Apple MacBook Air M3 16GB 256GB', brand: 'Apple', price: 124990 }
  );
  assert.equal(wrongRam.score, 0);
  assert.equal(wrongRam.matched, false);

  // Model tier conflict (Pro vs non-Pro, Ultra vs non-Ultra)
  const proConflict = computeMatchScore(source, {
    title: 'Apple iPhone 16 Pro (128 GB) - Black',
    brand: 'Apple',
    price: 115000,
  });
  assert.equal(proConflict.score, 0);
  assert.equal(proConflict.matched, false);

  const ultraConflict = computeMatchScore(
    { title: 'Samsung Galaxy S24 5G 256GB', brand: 'Samsung', price: 74999 },
    { title: 'Samsung Galaxy S24 Ultra 5G 256GB', brand: 'Samsung', price: 119999 }
  );
  assert.equal(ultraConflict.score, 0);
  assert.equal(ultraConflict.matched, false);

  // Model number conflict (16 vs 15)
  const modelConflict = computeMatchScore(source, {
    title: 'Apple iPhone 15 (128 GB) - Black',
    brand: 'Apple',
    price: 58999,
  });
  assert.equal(modelConflict.score, 0);
  assert.equal(modelConflict.matched, false);
});

test('Search HTML parsers and findCrossStoreMatches handle multi-store results and partial warnings', async () => {
  const query = buildSearchQuery({
    title: 'Apple iPhone 16 (128 GB) - Black (With Bank Offer)',
    brand: 'Apple',
  });
  assert.equal(query, 'Apple iPhone 16 128GB');

  const amz = parseAmazonSearchHtml(AMAZON_SEARCH_HTML);
  assert.equal(amz.length, 2);
  assert.equal(amz[0].canonicalUrl, 'https://www.amazon.in/dp/B0CHX1W1XY');
  assert.equal(amz[0].price, 69999);

  const fk = parseFlipkartSearchHtml(FLIPKART_SEARCH_HTML);
  assert.equal(fk.length, 2);
  assert.equal(fk[0].price, 68499);
  assert.equal(fk[0].canonicalUrl, 'https://www.flipkart.com/apple-iphone-16-black-128-gb/p/itm999');

  const croma = parseCromaSearchHtml(CROMA_SEARCH_HTML);
  assert.equal(croma.length, 1);
  assert.equal(croma[0].price, 69490);

  const rel = parseRelianceSearchHtml(RELIANCE_SEARCH_HTML);
  assert.equal(rel.length, 1);
  assert.equal(rel[0].price, 67999);

  // Mock fetchImpl: Flipkart & Croma succeed, Reliance Digital returns 403 error -> non-blocking warning
  const mockFetch = async (url) => {
    const u = String(url);
    if (u.includes('flipkart.com')) {
      return new Response(FLIPKART_SEARCH_HTML, { status: 200 });
    }
    if (u.includes('croma.com')) {
      return new Response(CROMA_SEARCH_HTML, { status: 200 });
    }
    if (u.includes('reliancedigital.in')) {
      return new Response('Forbidden', { status: 403 });
    }
    return new Response('', { status: 404 });
  };

  const result = await findCrossStoreMatches(
    {
      title: 'Apple iPhone 16 (128 GB) - Black',
      brand: 'Apple',
      currentBestPrice: 69999,
      listings: [{ store: 'Amazon', url: 'https://www.amazon.in/dp/B0CHX1W1XY', price: 69999 }],
    },
    { fetchImpl: mockFetch }
  );

  assert.deepEqual(result.searchedStores, ['Flipkart', 'Croma', 'Reliance Digital']);
  assert.equal(result.matches.length, 2);
  assert.equal(result.matches.find((m) => m.store === 'Flipkart')?.price, 68499);
  assert.equal(result.matches.find((m) => m.store === 'Croma')?.price, 69490);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].store, 'Reliance Digital');
});

test('Deduplication merges cross-store listings into one TrackedProduct and endpoints work cleanly', async (t) => {
  const amazonListingHtml = `
    <html><body>
      <span id="productTitle">Apple iPhone 16 (128 GB) - Black</span>
      <a id="bylineInfo">Visit the Apple Store</a>
      <span class="a-price priceToPay"><span class="a-offscreen">₹69,999</span></span>
      <img id="landingImage" src="https://m.media-amazon.com/images/I/iphone16.jpg" />
    </body></html>`;

  const flipkartListingHtml = `
    <html><body>
      <span class="VU-ZEz">Apple iPhone 16 (Black, 128 GB)</span>
      <div class="Nx9bqj CxhGGd">₹68,499</div>
      <img class="DByuf4" src="https://rukminim2.flixcart.com/image/iphone16.jpg" />
    </body></html>`;

  const relianceListingHtml = `
    <html><body>
      <h1 class="pdp__title">Apple iPhone 16 128 GB Black</h1>
      <span class="pdp__offerPrice">₹67,500</span>
    </body></html>`;

  const iphone256Html = `
    <html><body>
      <span id="productTitle">Apple iPhone 16 (256 GB) - Black</span>
      <a id="bylineInfo">Visit the Apple Store</a>
      <span class="a-price priceToPay"><span class="a-offscreen">₹79,900</span></span>
    </body></html>`;

  const mockScraper = async (rawUrl) => {
    if (rawUrl.includes('B0IPH16256')) {
      return parseProductHtml(iphone256Html, rawUrl);
    }
    if (rawUrl.includes('flipkart.com')) {
      return parseProductHtml(flipkartListingHtml, rawUrl);
    }
    if (rawUrl.includes('reliancedigital.in')) {
      return parseProductHtml(relianceListingHtml, rawUrl);
    }
    return parseProductHtml(amazonListingHtml, rawUrl);
  };

  const mockMatcher = async () => ({
    matches: [
      {
        store: 'Croma',
        url: 'https://www.croma.com/apple-iphone-16-128gb/p/309742',
        canonicalUrl: 'https://www.croma.com/apple-iphone-16-128gb/p/309742',
        price: 69490,
        currency: 'INR',
        inStock: true,
        seller: 'Infiniti Retail',
        shipping: '',
        lastCheckedAt: new Date(),
      },
    ],
    searchedStores: ['Flipkart', 'Croma', 'Reliance Digital'],
    warnings: [],
  });

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/products', createProductsRouter({ scraper: mockScraper, matcher: mockMatcher }));

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((r) => server.close(r));
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  // 1. Track Amazon iPhone 16 128GB
  const res1 = await fetch(`${baseUrl}/api/products/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://www.amazon.in/dp/B0IPH16128' }),
  });
  assert.equal(res1.status, 200);
  const d1 = await res1.json();
  assert.equal(d1.product.currentBestPrice, 69999);
  assert.equal(d1.product.currentBestStore, 'Amazon');

  // 2. Track Flipkart iPhone 16 128GB (different wording) -> merges into SAME TrackedProduct
  const res2 = await fetch(`${baseUrl}/api/products/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://www.flipkart.com/apple-iphone-16-black-128-gb/p/itm999' }),
  });
  assert.equal(res2.status, 200);
  const d2 = await res2.json();
  assert.equal(d2.product.id, d1.product.id);
  assert.equal(d2.product.listings.length, 2);
  assert.equal(d2.product.currentBestPrice, 68499);
  assert.equal(d2.product.currentBestStore, 'Flipkart');

  // 3. Track 256GB variant -> creates SEPARATE TrackedProduct (no false merge)
  const res256 = await fetch(`${baseUrl}/api/products/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://www.amazon.in/dp/B0IPH16256' }),
  });
  assert.equal(res256.status, 200);
  const d256 = await res256.json();
  assert.notEqual(d256.product.id, d1.product.id);
  assert.equal((await productStore.getAllTrackedProducts()).length, 2);

  // 4. POST /api/products/:idOrSlug/compare -> adds Croma listing
  const compareRes = await fetch(`${baseUrl}/api/products/${d1.product.slug}/compare`, {
    method: 'POST',
  });
  assert.equal(compareRes.status, 200);
  const compareData = await compareRes.json();
  assert.equal(compareData.addedListings.length, 1);
  assert.equal(compareData.addedListings[0].store, 'Croma');
  assert.equal(compareData.product.listings.length, 3);
  assert.deepEqual(compareData.searchedStores, ['Flipkart', 'Croma', 'Reliance Digital']);

  // 5. POST /api/products/:idOrSlug/listings -> manual Reliance Digital listing attachment updates best price
  const attachRes = await fetch(`${baseUrl}/api/products/${d1.product.slug}/listings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://www.reliancedigital.in/apple-iphone-16-128-gb-black/p/494423015' }),
  });
  assert.equal(attachRes.status, 200);
  const attachData = await attachRes.json();
  assert.equal(attachData.addedListing.store, 'Reliance Digital');
  assert.equal(attachData.addedListing.price, 67500);
  assert.equal(attachData.product.listings.length, 4);
  assert.equal(attachData.product.currentBestPrice, 67500);
  assert.equal(attachData.product.currentBestStore, 'Reliance Digital');

  // 6. POST /api/products/track with autoCompare: true attaches matched stores automatically
  const autoRes = await fetch(`${baseUrl}/api/products/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: 'https://www.amazon.in/dp/B0IPH16256',
      forceRefresh: true,
      autoCompare: true,
    }),
  });
  assert.equal(autoRes.status, 200);
  const autoData = await autoRes.json();
  assert.equal(autoData.cached, false);
  assert.ok(autoData.product.listings.some((l) => l.store === 'Croma'));

  // 7. GET /api/products/stats returns real counts
  const statsRes = await fetch(`${baseUrl}/api/products/stats`);
  assert.equal(statsRes.status, 200);
  const statsData = await statsRes.json();
  assert.equal(statsData.total, 2);
  assert.equal(statsData.categoryCounts.smartphones, 2);
  assert.ok(statsData.stores.includes('Croma'));

  // 8. discoverLiveProducts filters out laptop bag accessory when discovering laptops
  const laptopHtml = `
  <html><body>
    <div data-component-type="s-search-result" data-asin="B0LAPTOP01">
      <h2><a href="/Apple-MacBook-Air-M3/dp/B0LAPTOP01"><span>Apple MacBook Air 13 M3 Laptop (8GB/256GB)</span></a></h2>
      <span class="a-price"><span class="a-offscreen">₹99,900</span></span>
    </div>
    <div data-component-type="s-search-result" data-asin="B0BAG00001">
      <h2><a href="/Laptop-Sleeve-Case/dp/B0BAG00001"><span>Waterproof Laptop Sleeve Case Cover 14 inch</span></a></h2>
      <span class="a-price"><span class="a-offscreen">₹799</span></span>
    </div>
  </body></html>`;

  const discovered = await discoverLiveProducts('', {
    category: 'laptops',
    fetchImpl: async (url) =>
      String(url).includes('amazon.in')
        ? new Response(laptopHtml, { status: 200 })
        : new Response('', { status: 404 }),
  });
  assert.equal(discovered.items.length, 1);
  assert.equal(discovered.items[0].category, 'Laptops');
  assert.equal(discovered.items[0].brand, 'Apple');
});
