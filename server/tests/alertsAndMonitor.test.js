import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';

const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'compario-alerts-monitor-test-'));
process.env.AUTH_STORE_PATH = path.join(tmpDir, 'auth-store.json');
process.env.PRODUCT_STORE_PATH = path.join(tmpDir, 'compario-store.json');
process.env.JWT_SECRET = 'test_jwt_secret_123';
process.env.NODE_ENV = 'test';
delete process.env.EMAIL_USER;
delete process.env.EMAIL_PASS;

const authStore = await import('../store.js');
const productStore = await import('../productStore.js');
const { createApp } = await import('../index.js');
const { createAlertsRouter } = await import('../routes/alerts.js');
const { getAuthCookieOptions } = await import('../routes/auth.js');
const { createDashboardRouter } = await import('../routes/dashboard.js');
const { createProductsRouter } = await import('../routes/products.js');
const { createWishlistRouter } = await import('../routes/wishlist.js');
const { sendPriceDropAlertEmail } = await import('../services/mailer.js');
const {
  checkAlertsForProduct,
  runPriceCheckCycle,
  startPriceMonitorScheduler,
} = await import('../services/priceMonitor.js');
const { parseProductHtml } = await import('../services/urlScraper.js');

const SAMPLE_HTML = `
<html><body>
  <span id="productTitle">Apple iPhone 16 (128 GB) - Black</span>
  <a id="bylineInfo">Visit the Apple Store</a>
  <span class="a-price priceToPay"><span class="a-offscreen">₹70,000</span></span>
  <img id="landingImage" src="https://m.media-amazon.com/images/I/iphone16.jpg" />
</body></html>`;

test('Unauthenticated requests to alerts, wishlist, and dashboard return 401', async (t) => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((r) => server.close(r));
  });

  const checks = [
    ['GET', '/api/alerts'],
    ['POST', '/api/alerts'],
    ['DELETE', '/api/alerts/alert-1'],
    ['GET', '/api/wishlist'],
    ['POST', '/api/wishlist/toggle'],
    ['GET', '/api/dashboard/summary'],
  ];

  for (const [method, endpoint] of checks) {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(method === 'POST' ? { body: JSON.stringify({}) } : {}),
    });
    assert.equal(res.status, 401, `${method} ${endpoint} must return 401`);
  }

  assert.equal(startPriceMonitorScheduler(), null);

  // Security headers via Helmet and cross-origin cookie flags in production
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
  const health = await healthRes.json();
  for (const key of ['status', 'dbConnected', 'uptime', 'lastPriceCheckAt', 'serperConfigured']) {
    assert.equal(Object.hasOwn(health, key), true, `health response includes ${key}`);
  }

  const previousCronSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'test-cron-secret';
  try {
    const unauthorizedCron = await fetch(`${baseUrl}/api/cron/price-check`, { method: 'POST' });
    assert.equal(unauthorizedCron.status, 401);
    const authorizedCron = await fetch(`${baseUrl}/api/cron/price-check`, {
      method: 'POST',
      headers: { 'x-cron-secret': process.env.CRON_SECRET },
    });
    assert.equal(authorizedCron.status, 200);
    assert.equal((await authorizedCron.json()).status, 'ok');
  } finally {
    if (previousCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousCronSecret;
  }

  const prevEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'test';
    const devCookie = getAuthCookieOptions();
    assert.equal(devCookie.secure, false);
    assert.equal(devCookie.sameSite, 'lax');

    process.env.NODE_ENV = 'production';
    const prodCookie = getAuthCookieOptions();
    assert.equal(prodCookie.httpOnly, true);
    assert.equal(prodCookie.secure, true);
    assert.equal(prodCookie.sameSite, 'none');
    assert.equal(prodCookie.path, '/');

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST' });
    assert.equal(logoutRes.status, 200);
    const setCookie = logoutRes.headers.get('set-cookie') || '';
    assert.match(setCookie, /compario_token=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /Secure/i);
    assert.match(setCookie, /SameSite=None/i);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});

test('Authenticated alerts, wishlist, dashboard summary, mailer, and price monitor work end-to-end', async (t) => {
  const user1 = await authStore.createUser({
    email: 'buyer1@example.com',
    name: 'Buyer One',
    isVerified: true,
  });
  const user2 = await authStore.createUser({
    email: 'buyer2@example.com',
    name: 'Buyer Two',
    isVerified: true,
  });

  const token1 = jwt.sign({ id: user1.id }, process.env.JWT_SECRET);
  const token2 = jwt.sign({ id: user2.id }, process.env.JWT_SECRET);

  // Seed two products: first has historical drop (80000 -> 70000)
  const staleDate = new Date(Date.now() - 8 * 60 * 60 * 1000).toISOString();
  await productStore.upsertProductFromListing({
    title: 'Apple iPhone 16 (128 GB) - Black',
    brand: 'Apple',
    category: 'Smartphones',
    image: 'https://m.media-amazon.com/images/I/iphone16.jpg',
    listing: {
      store: 'Amazon',
      url: 'https://www.amazon.in/dp/B0IPHONE16',
      canonicalUrl: 'https://www.amazon.in/dp/B0IPHONE16',
      price: 80000,
      lastCheckedAt: staleDate,
    },
  });
  const product1 = await productStore.upsertProductFromListing({
    title: 'Apple iPhone 16 (128 GB) - Black',
    brand: 'Apple',
    listing: {
      store: 'Amazon',
      url: 'https://www.amazon.in/dp/B0IPHONE16',
      canonicalUrl: 'https://www.amazon.in/dp/B0IPHONE16',
      price: 70000,
      lastCheckedAt: staleDate,
    },
  });

  // Same-day observations collapse to 1 day -> 90D metrics remain 0 until >= 2 distinct days exist
  assert.equal(product1.avgPrice90D, 0);
  assert.equal(product1.lowestPrice, 0);
  assert.equal(product1.highestPrice, 0);

  const product2 = await productStore.upsertProductFromListing({
    title: 'Sony WH-1000XM5 Headphones',
    brand: 'Sony',
    category: 'Headphones',
    listing: {
      store: 'Croma',
      url: 'https://www.croma.com/sony-wh-1000xm5/p/12345',
      canonicalUrl: 'https://www.croma.com/sony-wh-1000xm5/p/12345',
      price: 26990,
      lastCheckedAt: staleDate,
    },
  });

  const sentEmails = [];
  const mockSendEmail = async (payload) => {
    sentEmails.push(payload);
    return { sent: true, simulated: false };
  };

  let scrapedAmazonPrice = 64000;
  const mockScraper = async (rawUrl) => {
    if (rawUrl.includes('croma.com')) {
      throw new Error('Croma timeout');
    }
    const html = SAMPLE_HTML.replace('₹70,000', `₹${scrapedAmazonPrice.toLocaleString('en-IN')}`);
    return parseProductHtml(html, rawUrl);
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/alerts', createAlertsRouter());
  app.use('/api/wishlist', createWishlistRouter());
  app.use('/api/dashboard', createDashboardRouter());
  app.use(
    '/api/products',
    createProductsRouter({
      scraper: mockScraper,
      onProductUpdated: (p) => checkAlertsForProduct(p, { sendEmailImpl: mockSendEmail }),
    })
  );

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((r) => server.close(r));
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  // 1. Simulated mailer when SMTP is unconfigured
  const sim = await sendPriceDropAlertEmail({
    to: 'buyer1@example.com',
    productTitle: product1.title,
    productUrl: 'https://www.amazon.in/dp/B0IPHONE16',
    comparionUrl: 'http://localhost:5173/product/apple-iphone-16-128-gb-black',
    targetPrice: 66000,
    currentPrice: 64000,
    store: 'Amazon',
  });
  assert.deepEqual(sim, { sent: false, simulated: true });

  // 2. Create alert (targetPrice below currentBestPrice -> alreadyBelowTarget: false)
  const createAlertRes = await fetch(`${baseUrl}/api/alerts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `compario_token=${token1}`,
    },
    body: JSON.stringify({ productId: product1.id, targetPrice: 65000 }),
  });
  assert.equal(createAlertRes.status, 201);
  const createdAlertData = await createAlertRes.json();
  assert.equal(createdAlertData.alreadyBelowTarget, false);
  assert.equal(createdAlertData.alert.product.title, product1.title);

  // Create alert already below target
  const belowAlertRes = await fetch(`${baseUrl}/api/alerts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token1}`,
    },
    body: JSON.stringify({ productId: product2.id, targetPrice: 30000 }),
  });
  assert.equal(belowAlertRes.status, 201);
  const belowAlertData = await belowAlertRes.json();
  assert.equal(belowAlertData.alreadyBelowTarget, true);

  // 3. List alerts & verify ownership on DELETE
  const listAlertsRes = await fetch(`${baseUrl}/api/alerts`, {
    headers: { Cookie: `compario_token=${token1}` },
  });
  assert.equal(listAlertsRes.status, 200);
  const listedAlerts = await listAlertsRes.json();
  assert.equal(listedAlerts.alerts.length, 2);

  // Another user cannot delete user1's alert
  const forbiddenDelete = await fetch(`${baseUrl}/api/alerts/${belowAlertData.alert.id}`, {
    method: 'DELETE',
    headers: { Cookie: `compario_token=${token2}` },
  });
  assert.equal(forbiddenDelete.status, 404);

  // Owner deletes alert2
  const okDelete = await fetch(`${baseUrl}/api/alerts/${belowAlertData.alert.id}`, {
    method: 'DELETE',
    headers: { Cookie: `compario_token=${token1}` },
  });
  assert.equal(okDelete.status, 200);

  // 4. Toggle wishlist & read hydrated GET /api/wishlist
  const toggleOn = await fetch(`${baseUrl}/api/wishlist/toggle`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `compario_token=${token1}`,
    },
    body: JSON.stringify({ productId: product1.id }),
  });
  assert.equal(toggleOn.status, 200);
  assert.deepEqual(await toggleOn.json(), { wishlisted: true, productId: product1.id });

  const wishlistRes = await fetch(`${baseUrl}/api/wishlist`, {
    headers: { Cookie: `compario_token=${token1}` },
  });
  assert.equal(wishlistRes.status, 200);
  const wishlistData = await wishlistRes.json();
  assert.equal(wishlistData.wishlist.length, 1);
  assert.equal(wishlistData.wishlist[0].title, product1.title);
  assert.equal(wishlistData.wishlist[0].currentBestPrice, 70000);
  assert.equal(wishlistData.wishlist[0].listingsCount, 1);

  // 5a. Same-day dashboard summary keeps avgPrice90D/estimatedSavings at 0 until >= 2 distinct days exist
  const dashSameDay = await fetch(`${baseUrl}/api/dashboard/summary`, {
    headers: { Cookie: `compario_token=${token1}` },
  });
  assert.equal(dashSameDay.status, 200);
  const dashSameDayData = await dashSameDay.json();
  assert.equal(dashSameDayData.estimatedSavings, 0);
  assert.equal(dashSameDayData.recentDrops.length, 0);

  // Backdate product1's initial 80,000 history entry by 2 days to simulate multi-day tracking
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const storeSnapshot = JSON.parse(await fs.readFile(process.env.PRODUCT_STORE_PATH, 'utf8'));
  const p1Record = storeSnapshot.products.find((p) => p.id === product1.id);
  p1Record.priceHistory[0].recordedAt = twoDaysAgo;
  await fs.writeFile(process.env.PRODUCT_STORE_PATH, JSON.stringify(storeSnapshot, null, 2), 'utf8');

  // 5b. Multi-day dashboard summary reflects 75,000 avg - 70,000 current = 5,000 savings
  const dashBefore = await fetch(`${baseUrl}/api/dashboard/summary`, {
    headers: { Cookie: `compario_token=${token1}` },
  });
  assert.equal(dashBefore.status, 200);
  const dashBeforeData = await dashBefore.json();
  assert.equal(dashBeforeData.trackedCount, 1);
  assert.equal(dashBeforeData.activeAlertsCount, 1);
  assert.equal(dashBeforeData.triggeredAlertsCount, 0);
  assert.equal(dashBeforeData.wishlistCount, 1);
  assert.equal(dashBeforeData.estimatedSavings, 5000); // 75000 avg - 70000 current
  assert.equal(dashBeforeData.recentDrops.length, 1);

  // 6. Background cycle drops price to 64000 <= 65000 -> triggers email & handles Croma error gracefully
  const cycle1 = await runPriceCheckCycle({
    scrapeImpl: mockScraper,
    sendEmailImpl: mockSendEmail,
    concurrency: 2,
  });
  assert.equal(cycle1.productsScanned, 2);
  assert.equal(cycle1.listingsUpdated, 1);
  assert.equal(cycle1.alertsTriggered, 1);
  assert.equal(cycle1.errors.length, 1); // Croma failed gracefully
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'buyer1@example.com');
  assert.equal(sentEmails[0].currentPrice, 64000);
  assert.equal(sentEmails[0].targetPrice, 65000);

  // Re-running cycle with force: true must NOT send duplicate email
  const cycle2 = await runPriceCheckCycle({
    scrapeImpl: mockScraper,
    sendEmailImpl: mockSendEmail,
    force: true,
  });
  assert.equal(cycle2.alertsTriggered, 0);
  assert.equal(sentEmails.length, 1);

  // 7. Re-create alert & test manual POST /api/products/:idOrSlug/refresh triggers alert immediately
  await fetch(`${baseUrl}/api/alerts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `compario_token=${token1}`,
    },
    body: JSON.stringify({ productId: product1.id, targetPrice: 63000 }),
  });

  scrapedAmazonPrice = 61500;
  const refreshRes = await fetch(`${baseUrl}/api/products/${product1.slug}/refresh`, {
    method: 'POST',
  });
  assert.equal(refreshRes.status, 200);
  assert.equal(sentEmails.length, 2);
  assert.equal(sentEmails[1].currentPrice, 61500);

  // 8. Dashboard summary after trigger
  const dashAfter = await fetch(`${baseUrl}/api/dashboard/summary`, {
    headers: { Cookie: `compario_token=${token1}` },
  });
  const dashAfterData = await dashAfter.json();
  assert.equal(dashAfterData.activeAlertsCount, 0);
  assert.equal(dashAfterData.triggeredAlertsCount, 1);
});
