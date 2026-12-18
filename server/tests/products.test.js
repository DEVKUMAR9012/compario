import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';

const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'compario-products-api-test-'));
process.env.PRODUCT_STORE_PATH = path.join(tmpDir, 'compario-store.json');
process.env.JWT_SECRET = 'test_jwt_secret_123';
process.env.NODE_ENV = 'test';

const {
  buildAffiliateUrl,
  canonicalizeUrl,
  detectStore,
  parsePrice,
  parseProductHtml,
  resolveRedirectsSafely,
  ScrapeError,
  validateProductUrl,
} = await import('../services/urlScraper.js');
const { createProductsRouter } = await import('../routes/products.js');
const productStore = await import('../productStore.js');

const AMAZON_HTML = `
<!doctype html>
<html>
  <head><title>Apple iPhone 16 (128 GB) - Black : Amazon.in</title></head>
  <body>
    <span id="productTitle">Apple iPhone 16 (128 GB) - Black</span>
    <a id="bylineInfo">Visit the Apple Store</a>
    <div id="corePriceDisplay_desktop_feature_div">
      <span class="a-price priceToPay"><span class="a-offscreen">₹69,999</span></span>
      <span class="a-price a-text-price"><span class="a-offscreen">₹79,900</span></span>
    </div>
    <img id="landingImage" data-old-hires="https://m.media-amazon.com/images/I/iphone16.jpg" src="https://m.media-amazon.com/images/I/small.jpg" />
    <div id="availability"><span>In stock</span></div>
    <a id="sellerProfileTriggerId">Appario Retail Private Ltd</a>
    <table id="productDetails_techSpec_section_1">
      <tr><th>Brand</th><td>Apple</td></tr>
      <tr><th>Memory Storage Capacity</th><td>128 GB</td></tr>
      <tr><th>Operating System</th><td>iOS 18</td></tr>
    </table>
  </body>
</html>`;

const FLIPKART_HTML = `
<!doctype html>
<html>
  <head><title>SAMSUNG Galaxy S24 5G (Onyx Black, 128 GB) - Flipkart.com</title></head>
  <body>
    <span class="VU-ZEz">Samsung Galaxy S24 5G (Onyx Black, 128 GB)</span>
    <div class="Nx9bqj CxhGGd">Rs. 48,999.00</div>
    <div class="yRaY8j A6+E6v">₹54,999</div>
    <img class="DByuf4" src="https://rukminim2.flixcart.com/image/s24.jpg" />
    <div id="sellerName"><span>RetailNet</span></div>
    <table class="_0ZhAN9">
      <tr><td>In The Box</td><td>Handset, USB-C Cable</td></tr>
      <tr><td>Internal Storage</td><td>128 GB</td></tr>
    </table>
  </body>
</html>`;

const JSONLD_GRAPH_HTML = `
<!doctype html>
<html>
  <head>
    <title>Sony WH-1000XM5 Wireless Headphones | Croma</title>
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebSite", "name": "Croma" },
          {
            "@type": ["Product"],
            "name": "Sony WH-1000XM5 Wireless Noise Cancelling Headphones",
            "brand": { "@type": "Brand", "name": "Sony" },
            "image": [
              "https://media.croma.com/image/wh1000xm5-1.jpg",
              { "@type": "ImageObject", "url": "https://media.croma.com/image/wh1000xm5-2.jpg" }
            ],
            "additionalProperty": [
              { "name": "Driver Size", "value": "30mm" },
              { "name": "Battery Life", "value": "30 Hours" }
            ],
            "offers": {
              "@type": "AggregateOffer",
              "lowPrice": "24990",
              "highPrice": "29990",
              "priceCurrency": "INR",
              "availability": "https://schema.org/InStock",
              "seller": { "@type": "Organization", "name": "Infiniti Retail" }
            }
          }
        ]
      }
    </script>
  </head>
  <body><h1>Sony WH-1000XM5</h1></body>
</html>`;

const CAPTCHA_HTML = `
<!doctype html>
<html>
  <head><title>Robot Check</title></head>
  <body>
    <p>Sorry, we just need to make sure you're not a robot. Type the characters you see in this image:</p>
  </body>
</html>`;

test('SSRF protection blocks localhost, private IPs, non-HTTP protocols, and unsafe redirects', async () => {
  const blockedUrls = [
    'http://localhost:5001/api/health',
    'http://127.0.0.1/admin',
    'http://10.0.0.12/internal',
    'http://172.16.4.1/secret',
    'http://192.168.1.10/router',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]:8080/test',
    'ftp://amazon.in/dp/B0CHX1W1XY',
    'file:///etc/passwd',
  ];

  for (const url of blockedUrls) {
    assert.throws(() => validateProductUrl(url), (err) => err instanceof ScrapeError);
  }

  // Redirect into loopback must be blocked
  const mockFetchRedirectToPrivate = async () => ({
    status: 302,
    headers: new Headers({ location: 'http://127.0.0.1:5001/api/auth/me' }),
  });
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];

  await assert.rejects(
    () =>
      resolveRedirectsSafely('https://amzn.in/d/test123', {
        fetchImpl: mockFetchRedirectToPrivate,
        dnsLookup: publicDns,
      }),
    (err) => err instanceof ScrapeError && err.code === 'SSRF_BLOCKED'
  );
});

test('URL canonicalization, store detection, Indian currency parsing, and affiliate links', () => {
  assert.equal(
    canonicalizeUrl(
      'https://www.amazon.in/Apple-iPhone-16/dp/B0CHX1W1XY/ref=sr_1_1?utm_source=google&tag=old&qid=123&sr=8-1&keywords=iphone'
    ),
    'https://www.amazon.in/dp/B0CHX1W1XY'
  );
  assert.equal(
    canonicalizeUrl('https://www.amazon.in/gp/product/b0test9999?ref_=nav_ya_signin'),
    'https://www.amazon.in/dp/B0TEST9999'
  );
  assert.equal(
    canonicalizeUrl(
      'https://www.flipkart.com/samsung-s24/p/itm123?pid=MOBXYZ&lid=LST123&marketplace=FLIPKART&otracker=search&fm=organic&iid=99&utm_medium=cpc'
    ),
    'https://www.flipkart.com/samsung-s24/p/itm123?pid=MOBXYZ'
  );

  assert.equal(detectStore('https://www.amazon.in/dp/B0CHX1W1XY'), 'Amazon');
  assert.equal(detectStore('https://www.flipkart.com/item'), 'Flipkart');
  assert.equal(detectStore('https://www.reliancedigital.in/item'), 'Reliance Digital');
  assert.equal(detectStore('https://www.tatacliq.com/item'), 'Tata Cliq');
  assert.equal(detectStore('https://shop.boat-lifestyle.com/products/rockerz'), 'boAt');

  assert.equal(parsePrice('₹1,29,900'), 129900);
  assert.equal(parsePrice('Rs. 49,999.00'), 49999);
  assert.equal(parsePrice('INR 1299'), 1299);

  delete process.env.AMAZON_AFFILIATE_TAG;
  assert.equal(
    buildAffiliateUrl('https://www.amazon.in/dp/B0CHX1W1XY', 'Amazon'),
    'https://www.amazon.in/dp/B0CHX1W1XY'
  );
  process.env.AMAZON_AFFILIATE_TAG = 'compario-21';
  assert.equal(
    buildAffiliateUrl('https://www.amazon.in/dp/B0CHX1W1XY', 'Amazon'),
    'https://www.amazon.in/dp/B0CHX1W1XY?tag=compario-21'
  );
  delete process.env.AMAZON_AFFILIATE_TAG;
});

test('parseProductHtml extracts Amazon, Flipkart, JSON-LD @graph, and catches CAPTCHA/missing price', () => {
  const amz = parseProductHtml(AMAZON_HTML, 'https://www.amazon.in/Apple-iPhone-16/dp/B0CHX1W1XY');
  assert.equal(amz.title, 'Apple iPhone 16 (128 GB) - Black');
  assert.equal(amz.brand, 'Apple');
  assert.equal(amz.category, 'Smartphones');
  assert.equal(amz.listing.store, 'Amazon');
  assert.equal(amz.listing.price, 69999);
  assert.equal(amz.listing.mrp, 79900);
  assert.equal(amz.listing.inStock, true);
  assert.equal(amz.specs['Memory Storage Capacity'], '128 GB');
  assert.equal(amz.image, 'https://m.media-amazon.com/images/I/iphone16.jpg');

  const fk = parseProductHtml(FLIPKART_HTML, 'https://www.flipkart.com/samsung-galaxy-s24/p/itm123');
  assert.equal(fk.title, 'Samsung Galaxy S24 5G (Onyx Black, 128 GB)');
  assert.equal(fk.category, 'Smartphones');
  assert.equal(fk.listing.store, 'Flipkart');
  assert.equal(fk.listing.price, 48999);
  assert.equal(fk.listing.mrp, 54999);
  assert.equal(fk.listing.seller, 'RetailNet');
  assert.equal(fk.specs['Internal Storage'], '128 GB');

  const ld = parseProductHtml(JSONLD_GRAPH_HTML, 'https://www.croma.com/sony-wh-1000xm5/p/257350');
  assert.equal(ld.title, 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones');
  assert.equal(ld.brand, 'Sony');
  assert.equal(ld.category, 'Headphones');
  assert.equal(ld.listing.store, 'Croma');
  assert.equal(ld.listing.price, 24990);
  assert.equal(ld.listing.mrp, 29990);
  assert.equal(ld.listing.seller, 'Infiniti Retail');
  assert.equal(ld.images.length, 2);
  assert.equal(ld.specs['Battery Life'], '30 Hours');

  assert.throws(
    () => parseProductHtml(CAPTCHA_HTML, 'https://www.amazon.in/dp/B0CHX1W1XY'),
    (err) => err instanceof ScrapeError && err.code === 'SCRAPE_BLOCKED'
  );

  assert.throws(
    () => parseProductHtml('<html><body><h1>No Price Here</h1></body></html>', 'https://example.com/p/1'),
    (err) => err instanceof ScrapeError && err.code === 'PRICE_NOT_FOUND'
  );
});

test('/api/products endpoints handle track, caching, search, drops, detail, and refresh', async (t) => {
  let scrapeCount = 0;
  let currentAmazonPrice = 69999;

  const mockScraper = async (rawUrl) => {
    scrapeCount += 1;
    if (rawUrl.includes('captcha-test')) {
      throw new ScrapeError('Amazon blocked automated access.', 'SCRAPE_BLOCKED', 422, {
        store: 'Amazon',
        canonicalUrl: canonicalizeUrl(rawUrl),
      });
    }
    if (rawUrl.includes('flipkart.com')) {
      return parseProductHtml(FLIPKART_HTML, rawUrl);
    }
    const html = AMAZON_HTML.replace('₹69,999', `₹${currentAmazonPrice.toLocaleString('en-IN')}`);
    return parseProductHtml(html, rawUrl);
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/products', createProductsRouter({ scraper: mockScraper }));

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((r) => server.close(r));
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  // 1. SSRF URL rejected with 400
  const ssrfRes = await fetch(`${baseUrl}/api/products/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'http://127.0.0.1:5001/api/auth/me' }),
  });
  assert.equal(ssrfRes.status, 400);
  const ssrfData = await ssrfRes.json();
  assert.equal(ssrfData.code, 'SSRF_BLOCKED');

  // 2. Anti-bot returns structured 422
  const botRes = await fetch(`${baseUrl}/api/products/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://www.amazon.in/dp/B0CAPTCHA1?captcha-test=1' }),
  });
  assert.equal(botRes.status, 422);
  const botData = await botRes.json();
  assert.equal(botData.code, 'SCRAPE_BLOCKED');
  assert.equal(botData.store, 'Amazon');

  // 3. Track Amazon product with optional JWT cookie
  const userToken = jwt.sign({ id: 'user-42' }, process.env.JWT_SECRET);
  const trackRes = await fetch(`${baseUrl}/api/products/track`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `compario_token=${userToken}`,
    },
    body: JSON.stringify({ url: 'https://www.amazon.in/Apple-iPhone-16/dp/B0CHX1W1XY?utm_source=x' }),
  });
  assert.equal(trackRes.status, 200);
  const trackData = await trackRes.json();
  assert.equal(trackData.cached, false);
  assert.equal(trackData.product.currentBestPrice, 69999);
  assert.equal(trackData.product.addedBy, 'user-42');
  const countAfterFirst = scrapeCount;

  // 4. Repeat request within 15 min serves cache without re-scraping
  const cachedRes = await fetch(`${baseUrl}/api/products/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://www.amazon.in/dp/B0CHX1W1XY' }),
  });
  assert.equal(cachedRes.status, 200);
  const cachedData = await cachedRes.json();
  assert.equal(cachedData.cached, true);
  assert.equal(scrapeCount, countAfterFirst);

  // 5. Track Flipkart product
  const fkRes = await fetch(`${baseUrl}/api/products/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: 'https://www.flipkart.com/samsung-galaxy-s24/p/itm123' }),
  });
  assert.equal(fkRes.status, 200);

  // 6. Refresh Amazon product on same day -> price updates cleanly while 90D stats require >= 2 distinct days
  currentAmazonPrice = 61999;
  const refreshRes = await fetch(`${baseUrl}/api/products/${trackData.product.slug}/refresh`, {
    method: 'POST',
  });
  assert.equal(refreshRes.status, 200);
  const refreshedData = await refreshRes.json();
  assert.equal(refreshedData.refreshedCount, 1);
  assert.equal(refreshedData.product.currentBestPrice, 61999);
  assert.equal(refreshedData.product.avgPrice90D, 0);
  assert.equal(refreshedData.product.lowestPrice, 0);
  assert.equal(refreshedData.product.highestPrice, 0);

  const sameDayDropsRes = await fetch(`${baseUrl}/api/products/drops?limit=5`);
  assert.equal(sameDayDropsRes.status, 200);
  const sameDayDropsData = await sameDayDropsRes.json();
  assert.equal(sameDayDropsData.products.length, 0);

  // Backdate initial 69,999 observation by 3 days so >= 2 distinct days exist
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const productStoreSnapshot = JSON.parse(await fs.readFile(process.env.PRODUCT_STORE_PATH, 'utf8'));
  const iphoneRecord = productStoreSnapshot.products.find((p) => p.id === trackData.product.id);
  iphoneRecord.priceHistory[0].recordedAt = threeDaysAgo;
  await fs.writeFile(
    process.env.PRODUCT_STORE_PATH,
    JSON.stringify(productStoreSnapshot, null, 2),
    'utf8'
  );

  // 7. Search + Pagination
  const searchRes = await fetch(`${baseUrl}/api/products?q=iphone&store=Amazon&page=1&limit=10`);
  assert.equal(searchRes.status, 200);
  const searchData = await searchRes.json();
  assert.equal(searchData.total, 1);
  assert.equal(searchData.products[0].listings[0].affiliateUrl, 'https://www.amazon.in/dp/B0CHX1W1XY');

  // 8. Multi-day price drops & 90D stats reflect the drop (69999 -> 61999, avg 65999)
  const dropsRes = await fetch(`${baseUrl}/api/products/drops?limit=5`);
  assert.equal(dropsRes.status, 200);
  const dropsData = await dropsRes.json();
  assert.equal(dropsData.products.length, 1);
  assert.equal(dropsData.products[0].id, trackData.product.id);
  assert.equal(dropsData.products[0].avgPrice90D, 65999);
  assert.equal(dropsData.products[0].lowestPrice, 61999);
  assert.equal(dropsData.products[0].highestPrice, 69999);

  // 9. Get by slug & 404
  const detailRes = await fetch(`${baseUrl}/api/products/${trackData.product.slug}`);
  assert.equal(detailRes.status, 200);
  const detailData = await detailRes.json();
  assert.equal(detailData.product.avgPrice90D, 65999);
  const missingRes = await fetch(`${baseUrl}/api/products/does-not-exist-slug`);
  assert.equal(missingRes.status, 404);
});

test('search facets are scoped and multi-store savings ignore excluded imports', async () => {
  const phone = await productStore.upsertProductFromListing({
    title: 'FacetScope Apple iPhone 16 128GB',
    brand: 'Apple',
    category: 'Smartphones',
    listings: [
      {
        store: 'Amazon',
        url: 'https://www.amazon.in/dp/B0FACETSCP1',
        price: 50000,
      },
      {
        store: 'Desertcart',
        url: 'https://www.desertcart.in/products/facet-phone',
        price: 40000,
      },
    ],
  });
  await productStore.mergeListingsIntoProduct(phone.id, [
    {
      store: 'Croma',
      url: 'https://www.croma.com/facet-phone/p/1001',
      price: 52000.94,
    },
  ]);
  await productStore.upsertProductFromListing({
    title: 'FacetScope Nikon Mirrorless Camera',
    brand: 'Nikon',
    category: 'Cameras',
    listing: {
      store: 'boat-lifestyle.com',
      url: 'https://www.boat-lifestyle.com/products/facet-camera',
      price: 30000,
    },
  });

  await productStore.upsertProductFromListing({
    title: 'FacetScope Clean Code Book',
    brand: 'Pearson',
    category: 'Books',
    listing: {
      store: 'Amazon',
      url: 'https://www.amazon.in/dp/B0FACETBOOK1',
      price: 799,
    },
  });

  const electronicsGrouped = await productStore.searchProducts({
    query: 'FacetScope',
    category: 'electronics',
    limit: 20,
  });
  assert.deepEqual(
    electronicsGrouped.products.map((p) => p.category).sort(),
    ['Cameras', 'Smartphones']
  );

  const scoped = await productStore.searchProducts({
    query: 'FacetScope',
    category: 'Smartphones',
    limit: 20,
  });
  assert.deepEqual(scoped.filterOptions.brands, [{ brand: 'Apple', count: 1 }]);
  assert.deepEqual(
    scoped.filterOptions.stores.map(({ store }) => store).sort(),
    ['Amazon', 'Croma']
  );
  assert.equal(scoped.products[0].currentBestPrice, 50000);

  const savings = await productStore.getTopMultiStoreSavings(10);
  const phoneSavings = savings.find((product) => product.id === phone.id);
  assert.ok(phoneSavings);
  assert.equal(phoneSavings.multiStoreSavings.amount, 2001);
  assert.equal(phoneSavings.multiStoreSavings.comparedStore, 'Croma');
});

test('price history records daily snapshots only on change and rejects implausible drops', async () => {
  const product = await productStore.upsertProductFromListing({
    title: 'HistoryQuality Pixel 10 Smartphone',
    brand: 'Google',
    category: 'Smartphones',
    listing: {
      store: 'Amazon',
      url: 'https://www.amazon.in/dp/B0HISTORYQ1',
      price: 50000,
    },
  });
  assert.equal(product.priceHistory.length, 1);

  let updated = await productStore.mergeListingsIntoProduct(product.id, {
    store: 'Amazon',
    url: 'https://www.amazon.in/dp/B0HISTORYQ1',
    price: 50000,
  });
  assert.equal(updated.priceHistory.length, 1, 'unchanged same-day prices do not add history points');

  updated = await productStore.mergeListingsIntoProduct(product.id, {
    store: 'Amazon',
    url: 'https://www.amazon.in/dp/B0HISTORYQ1',
    price: 51000,
  });
  assert.equal(updated.priceHistory.length, 2, 'a price change adds a history point');

  updated = await productStore.mergeListingsIntoProduct(product.id, {
    store: 'Amazon',
    url: 'https://www.amazon.in/dp/B0HISTORYQ1',
    price: 51000,
    inStock: false,
  });
  assert.equal(updated.priceHistory.length, 3, 'a stock status change adds a history point');
  assert.equal(updated.priceHistory.at(-1).inStock, false);

  updated = await productStore.mergeListingsIntoProduct(product.id, {
    store: 'Amazon',
    url: 'https://www.amazon.in/dp/B0HISTORYQ1',
    price: 51000,
    inStock: true,
  });
  await productStore.mergeListingsIntoProduct(product.id, {
    store: 'Croma',
    url: 'https://www.croma.com/history-quality/p/1002',
    price: 52000,
  });

  await assert.rejects(
    productStore.mergeListingsIntoProduct(product.id, {
      store: 'Flipkart',
      url: 'https://www.flipkart.com/history-quality/p/itm1003',
      price: 5000,
    }),
    (error) => error.statusCode === 422
  );
  await assert.rejects(
    productStore.mergeListingsIntoProduct(product.id, {
      store: 'Flipkart',
      url: 'https://www.flipkart.com/history-quality/p/itm1003',
      price: 0,
    }),
    (error) => error.statusCode === 400
  );

  const storeSnapshot = JSON.parse(await fs.readFile(process.env.PRODUCT_STORE_PATH, 'utf8'));
  const historyRecord = storeSnapshot.products.find((item) => item.id === product.id);
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  historyRecord.priceHistory
    .filter((point) => point.store === 'Amazon')
    .forEach((point) => {
      point.recordedAt = twoDaysAgo;
    });
  await fs.writeFile(process.env.PRODUCT_STORE_PATH, JSON.stringify(storeSnapshot, null, 2), 'utf8');

  updated = await productStore.mergeListingsIntoProduct(product.id, {
    store: 'Amazon',
    url: 'https://www.amazon.in/dp/B0HISTORYQ1',
    price: 51000,
    inStock: true,
  });
  assert.equal(updated.priceHistory.length, historyRecord.priceHistory.length + 1);
});
