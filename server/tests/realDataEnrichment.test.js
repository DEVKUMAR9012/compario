import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';

const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'compario-realdata-test-'));
process.env.AUTH_STORE_PATH = path.join(tmpDir, 'auth-store.json');
process.env.PRODUCT_STORE_PATH = path.join(tmpDir, 'compario-store.json');
process.env.JWT_SECRET = 'test_jwt_secret_123';
process.env.NODE_ENV = 'test';
delete process.env.EMAIL_USER;
delete process.env.EMAIL_PASS;
delete process.env.TELEGRAM_BOT_TOKEN;

const authStore = await import('../store.js');
const productStore = await import('../productStore.js');
const { createApp } = await import('../index.js');
const { createAlertsRouter } = await import('../routes/alerts.js');
const { createProductsRouter } = await import('../routes/products.js');
const {
  clearSerperCache,
  searchLiveShoppingCatalog,
} = await import('../services/crossStoreMatcher.js');
const { checkAlertsForProduct } = await import('../services/priceMonitor.js');
const {
  normalizeWhatsAppPhone,
  sendPriceDropWhatsApp,
} = await import('../services/whatsapp.js');
const {
  clearSpecEnrichCache,
  enrichProductWithRealData,
  parseSpecsFromSearchPayload,
} = await import('../services/specEnricher.js');
const { sendPriceDropTelegram } = await import('../services/telegram.js');
const {
  classifyCategory,
  extractSpecsFromTitle,
  isExcludedInternationalDomain,
  parseProductHtml,
} = await import('../services/urlScraper.js');

test('excludes international stores even behind Google Shopping links and extracts bank offers/specs', () => {
  assert.equal(classifyCategory('Nike Air Max Sneakers Men Shoes', 'https://www.myntra.com/p/1'), 'Fashion');
  assert.equal(classifyCategory('Philips Digital Air Fryer 4.1L', 'https://www.amazon.in/dp/B01'), 'Home & Kitchen');
  assert.equal(classifyCategory('Minimalist Niacinamide 10% Face Serum', 'https://www.nykaa.com/p/1'), 'Beauty');
  assert.equal(classifyCategory('Yonex Astrox Badminton Racket', 'https://www.decathlon.in/p/1'), 'Sports');
  assert.equal(classifyCategory('Atomic Habits Paperback Book', 'https://www.amazon.in/dp/B02'), 'Books');
  assert.equal(classifyCategory('Nescafe Gold Instant Coffee 200g', 'https://www.bigbasket.com/p/1'), 'Grocery');
  assert.equal(classifyCategory('Apple iPad Air M2 11 inch WiFi Tablet', 'https://www.amazon.in/dp/B03'), 'Tablets');
  assert.equal(classifyCategory('Sony Bravia 55 inch 4K Ultra HD Smart TV', 'https://www.flipkart.com/p/4'), 'Smart TVs');
  assert.equal(classifyCategory('Marshall Emberton II Portable Bluetooth Speaker', 'https://www.amazon.in/dp/B05'), 'Speakers & Audio');
  assert.equal(classifyCategory('AMD Ryzen 7 7800X3D Desktop Processor', 'https://www.mdcomputers.in/p/6'), 'PC Components');
  assert.equal(classifyCategory('TP-Link Archer AX55 Wi-Fi 6 Router', 'https://www.amazon.in/dp/B07'), 'Networking & Printers');
  assert.equal(classifyCategory('LG 1.5 Ton 5 Star Dual Inverter Split AC', 'https://www.croma.com/p/8'), 'Appliances');

  assert.equal(
    isExcludedInternationalDomain('https://www.google.com/search?gl=in&udm=28', 'Desertcart.ae'),
    true
  );
  assert.equal(
    isExcludedInternationalDomain('https://www.google.com/search?gl=in&udm=28', 'Flipkart'),
    false
  );

  const titleSpecs = extractSpecsFromTitle('OnePlus 13R 5G (12GB RAM, 256GB, Snapdragon 8 Gen 3, 120Hz)');
  assert.equal(titleSpecs.RAM, '12 GB');
  assert.equal(titleSpecs.Storage, '256 GB');
  assert.equal(titleSpecs.Processor, 'Snapdragon 8 Gen 3');
  assert.equal(titleSpecs['Refresh Rate'], '120Hz');
  assert.match(titleSpecs.Connectivity, /5G/);

  const html = `
    <html><body>
      <span id="productTitle">Samsung Galaxy S24 FE 5G (8GB RAM, 128GB)</span>
      <span class="priceToPay"><span class="a-offscreen">₹34,999</span></span>
      <span class="a-text-price"><span class="a-offscreen">₹59,999</span></span>
      <div id="itembox-InstantBankDiscount">Flat ₹3,000 Instant Discount on HDFC Credit Card</div>
    </body></html>`;
  const parsed = parseProductHtml(html, 'https://www.amazon.in/dp/B0S24FETEST');
  assert.equal(parsed.mrp, 59999);
  assert.equal(parsed.bankOffers.length, 1);
  assert.equal(parsed.bankOffers[0].bank, 'HDFC');
  assert.equal(parsed.bankOffers[0].discountValue, 3000);
});

test('specEnricher parses real Serper search results, caches them, and persists via POST /enrich', async (t) => {
  clearSpecEnrichCache();
  let serperCalls = 0;

  const mockSerperPayload = {
    organic: [
      {
        title: 'Samsung Galaxy S24 FE - Full specs',
        snippet:
          'Features 6.7″ AMOLED display, Exynos 2400e chipset, 4700 mAh battery, 50MP + 12MP camera, 8 GB RAM, 128 GB storage. Launched at ₹59,999 in India.',
        rating: 4.5,
        ratingCount: 12450,
      },
    ],
  };

  const parsed = parseSpecsFromSearchPayload(mockSerperPayload, { currentBestPrice: 34999 });
  assert.equal(parsed.specs.Processor, 'Exynos 2400e');
  assert.equal(parsed.specs.Battery, '4700 mAh');
  assert.equal(parsed.specs.RAM, '8 GB');
  assert.equal(parsed.specs.Storage, '128 GB');
  assert.equal(parsed.mrp, 59999);
  assert.match(parsed.specs.Rating, /4\.5\/5/);

  const savedProduct = await productStore.upsertProductFromListing({
    title: 'Samsung Galaxy S24 FE 5G',
    brand: 'Samsung',
    category: 'Smartphones',
    listing: {
      store: 'Flipkart',
      url: 'https://www.flipkart.com/s24-fe-test/p/itm999',
      price: 34999,
    },
  });

  const mockFetch = async () => {
    serperCalls += 1;
    return {
      ok: true,
      json: async () => mockSerperPayload,
    };
  };

  const enriched = await enrichProductWithRealData(savedProduct, {
    fetchImpl: mockFetch,
    store: productStore,
  });
  assert.equal(serperCalls, 1);
  assert.equal(enriched.mrp, 59999);
  assert.equal(enriched.specs.Processor, 'Exynos 2400e');

  // Second call uses cache / specsUpdatedAt and spends 0 external calls
  const cachedAgain = await enrichProductWithRealData(enriched, {
    fetchImpl: mockFetch,
    store: productStore,
  });
  assert.equal(serperCalls, 1);
  assert.equal(cachedAgain.specs.Battery, '4700 mAh');

  const app = express();
  app.use(express.json());
  app.use(
    '/api/products',
    createProductsRouter({
      store: productStore,
      enricher: async (p) => enrichProductWithRealData(p, { fetchImpl: mockFetch, store: productStore }),
    })
  );
  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(async () => {
    await new Promise((r) => server.close(r));
  });

  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/products/${savedProduct.slug}/enrich`, {
    method: 'POST',
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.product.mrp, 59999);
});

test('alerts channel routes support Telegram Chat ID linking and test notifications', async (t) => {
  const user = await authStore.createUser({
    email: 'alert-channel-user@example.com',
    name: 'Channel User',
  });
  const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET);

  await productStore.upsertProductFromListing({
    title: 'Sony WH-1000XM5 Headphones',
    brand: 'Sony',
    category: 'Headphones',
    listing: {
      store: 'Amazon',
      url: 'https://www.amazon.in/dp/B0XM5TEST1',
      price: 24990,
    },
  });

  const sentEmails = [];
  const sentTelegrams = [];

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    '/api/alerts',
    createAlertsRouter({
      store: productStore,
      authStore,
      sendEmailImpl: async (payload) => {
        sentEmails.push(payload);
        return { sent: true, simulated: false };
      },
      sendTelegramImpl: async (payload) => {
        sentTelegrams.push(payload);
        return { sent: true, simulated: false };
      },
    })
  );

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((r) => server.close(r));
  });

  const headers = {
    'Content-Type': 'application/json',
    Cookie: `compario_token=${token}`,
  };

  const invalidRes = await fetch(`${baseUrl}/api/alerts/channels/telegram`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ chatId: 'not-a-number' }),
  });
  assert.equal(invalidRes.status, 400);

  const linkRes = await fetch(`${baseUrl}/api/alerts/channels/telegram`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ chatId: '987654321' }),
  });
  assert.equal(linkRes.status, 200);
  const linkData = await linkRes.json();
  assert.equal(linkData.telegram.chatId, '987654321');

  const channelsRes = await fetch(`${baseUrl}/api/alerts/channels`, { headers });
  assert.equal(channelsRes.status, 200);
  const channelsData = await channelsRes.json();
  assert.equal(channelsData.telegram.chatId, '987654321');
  assert.equal(channelsData.email.address, 'alert-channel-user@example.com');

  const testRes = await fetch(`${baseUrl}/api/alerts/test`, {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });
  assert.equal(testRes.status, 200);
  const testData = await testRes.json();
  assert.equal(testData.success, true);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentTelegrams.length, 1);
  assert.equal(sentTelegrams[0].chatId, '987654321');

  // Verify real telegram sender formats properly and simulates cleanly without token
  const simResult = await sendPriceDropTelegram({
    chatId: '987654321',
    productTitle: 'Sony WH-1000XM5',
    productUrl: 'https://www.amazon.in/dp/B0XM5TEST1',
    targetPrice: 25000,
    currentPrice: 24990,
    store: 'Amazon',
  });
  assert.equal(simResult.simulated, true);
  assert.match(simResult.text, /PRICE DROP ALERT/);
});

test('similar products pagination, graceful live-search timeout handling, and Vercel CORS', async (t) => {
  await productStore.upsertProductFromListing({
    title: 'Dell XPS 13 Laptop (16GB RAM, 512GB)',
    brand: 'Dell',
    category: 'Laptops',
    listing: { store: 'Amazon', url: 'https://www.amazon.in/dp/B0XPS13TEST', price: 114990 },
  });
  const hpLaptop = await productStore.upsertProductFromListing({
    title: 'HP Pavilion 15 Laptop (16GB RAM, 512GB)',
    brand: 'HP',
    category: 'Laptops',
    listing: { store: 'Flipkart', url: 'https://www.flipkart.com/hp-pavilion-test/p/itm1', price: 58990 },
  });
  await productStore.upsertProductFromListing({
    title: 'ASUS Vivobook 16 Laptop (16GB RAM, 512GB)',
    brand: 'ASUS',
    category: 'Laptops',
    listing: { store: 'Croma', url: 'https://www.croma.com/asus-vivobook-test/p/1', price: 54990 },
  });

  const prevSerper = process.env.SERPER_API_KEY;
  process.env.SERPER_API_KEY = 'unit-test-timeout-key';
  clearSerperCache();

  const app = createApp();
  const prodRouter = createProductsRouter({
    store: productStore,
    liveSearcher: (q, opts) =>
      searchLiveShoppingCatalog(q, {
        ...opts,
        fetchImpl: async () => {
          const err = new DOMException('Timed out', 'AbortError');
          throw err;
        },
      }),
    discoverer: async (_q, { page = 1 } = {}) => ({
      items: [
        {
          title: `Lenovo IdeaPad Slim 5 Page ${page}`,
          brand: 'Lenovo',
          category: 'Laptops',
          image: '',
          images: [],
          listing: {
            store: 'Amazon',
            url: `https://www.amazon.in/dp/B0LENOVOP${page}`,
            canonicalUrl: `https://www.amazon.in/dp/B0LENOVOP${page}`,
            price: 61990,
            currency: 'INR',
            inStock: true,
          },
        },
      ],
      searchedStores: ['Google Shopping (Serper)'],
      warnings: [],
    }),
  });

  const testApp = express();
  testApp.use(express.json());
  testApp.use('/api/products', prodRouter);

  const corsSrv = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const prodSrv = await new Promise((resolve) => {
    const s = http.createServer(testApp);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });

  t.after(async () => {
    clearSerperCache();
    if (prevSerper === undefined) delete process.env.SERPER_API_KEY;
    else process.env.SERPER_API_KEY = prevSerper;
    await new Promise((r) => corsSrv.close(r));
    await new Promise((r) => prodSrv.close(r));
  });

  // 1. CORS allows https://compario-nine.vercel.app
  const corsRes = await fetch(`http://127.0.0.1:${corsSrv.address().port}/api/health`, {
    headers: { Origin: 'https://compario-nine.vercel.app' },
  });
  assert.equal(corsRes.status, 200);
  assert.equal(corsRes.headers.get('access-control-allow-origin'), 'https://compario-nine.vercel.app');

  // 2. Live search timeout gracefully returns 200 + warning instead of 500
  const prodBase = `http://127.0.0.1:${prodSrv.address().port}`;
  const liveTimeoutRes = await fetch(`${prodBase}/api/products/live-search?q=laptop`);
  assert.equal(liveTimeoutRes.status, 200);
  const liveBody = await liveTimeoutRes.json();
  assert.deepEqual(liveBody.results, []);
  assert.match(liveBody.warning, /timed out/i);

  // 3. Similar products endpoint supports pagination & forced discoverPage
  const sim1 = await fetch(`${prodBase}/api/products/${hpLaptop.slug}/similar?limit=1&page=1`);
  assert.equal(sim1.status, 200);
  const sim1Data = await sim1.json();
  assert.equal(sim1Data.products.length, 1);
  assert.equal(sim1Data.hasMoreLocal, true);

  const simDiscover = await fetch(
    `${prodBase}/api/products/${hpLaptop.slug}/similar?limit=8&page=1&discoverPage=2`
  );
  assert.equal(simDiscover.status, 200);
  const simDiscoverData = await simDiscover.json();
  assert.ok(simDiscoverData.products.some((p) => p.title.includes('Lenovo IdeaPad Slim 5 Page 2')));
});

test('multi-channel alerts deliver across Email, WhatsApp, and Telegram with per-alert toggles', async (t) => {
  assert.equal(normalizeWhatsAppPhone('9876543210'), '919876543210');
  assert.equal(normalizeWhatsAppPhone('+91 98765 43210'), '919876543210');
  assert.equal(normalizeWhatsAppPhone('123'), '');

  const user = await authStore.createUser({
    email: 'multichannel@example.com',
    name: 'Multi Channel User',
  });
  const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET);

  const phone = await productStore.upsertProductFromListing({
    title: 'OnePlus 13R 5G (12GB RAM, 256GB)',
    brand: 'OnePlus',
    category: 'Smartphones',
    listing: {
      store: 'Amazon',
      url: 'https://www.amazon.in/dp/B013RMULTI1',
      price: 39999,
    },
  });

  const sentEmails = [];
  const sentWhatsApps = [];
  const sentTelegrams = [];

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    '/api/alerts',
    createAlertsRouter({
      store: productStore,
      authStore,
      sendEmailImpl: async (payload) => {
        sentEmails.push(payload);
        return { sent: true, simulated: false };
      },
      sendWhatsAppImpl: async (payload) => {
        sentWhatsApps.push(payload);
        return { sent: true, simulated: false, provider: 'callmebot' };
      },
      sendTelegramImpl: async (payload) => {
        sentTelegrams.push(payload);
        return { sent: true, simulated: false };
      },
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

  const headers = {
    'Content-Type': 'application/json',
    Cookie: `compario_token=${token}`,
  };

  // Save WhatsApp phone + personal CallMeBot API key & Telegram chat ID
  const waRes = await fetch(`${baseUrl}/api/alerts/channels/whatsapp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ phone: '+91 98765-43210', apiKey: 'demo-cmb-key' }),
  });
  assert.equal(waRes.status, 200);
  const waData = await waRes.json();
  assert.equal(waData.whatsapp.phone, '919876543210');
  assert.equal(waData.whatsapp.connected, true);
  assert.equal(waData.whatsapp.provider, 'callmebot');

  await fetch(`${baseUrl}/api/alerts/channels/telegram`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ chatId: '555666777' }),
  });

  // Test notification fires across all 3 channels
  const testRes = await fetch(`${baseUrl}/api/alerts/test`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ productId: phone.id }),
  });
  assert.equal(testRes.status, 200);
  const testData = await testRes.json();
  assert.equal(testData.email.sent, true);
  assert.equal(testData.whatsapp.sent, true);
  assert.equal(testData.telegram.sent, true);

  // Create alert with WhatsApp + Telegram enabled and Email disabled, then toggle per-alert channels
  const createRes = await fetch(`${baseUrl}/api/alerts`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      productId: phone.id,
      targetPrice: 37999,
      channels: { email: false, whatsapp: true, telegram: true },
    }),
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.deepEqual(created.alert.channels, { email: false, whatsapp: true, telegram: true });

  const patchRes = await fetch(`${baseUrl}/api/alerts/${created.alert.id}/channels`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ email: true, whatsapp: true, telegram: false }),
  });
  assert.equal(patchRes.status, 200);
  const patched = await patchRes.json();
  assert.deepEqual(patched.alert.channels, { email: true, whatsapp: true, telegram: false });

  // Simulate price drop -> checkAlertsForProduct triggers Email + WhatsApp ONLY (Telegram toggled off)
  const droppedPhone = { ...phone, currentBestPrice: 36999 };
  const result = await checkAlertsForProduct(droppedPhone, {
    store: productStore,
    authStore,
    sendEmailImpl: async (payload) => {
      sentEmails.push(payload);
      return { sent: true, simulated: false };
    },
    sendWhatsAppImpl: async (payload) => {
      sentWhatsApps.push(payload);
      return { sent: true, simulated: false, provider: 'callmebot' };
    },
    sendTelegramImpl: async (payload) => {
      sentTelegrams.push(payload);
      return { sent: true, simulated: false };
    },
  });
  assert.equal(result.triggeredCount, 1);
  assert.equal(sentEmails.length, 2);
  assert.equal(sentWhatsApps.length, 2);
  assert.equal(sentTelegrams.length, 1); // remained 1 because Telegram was disabled on the alert

  // Graceful simulation check when WhatsApp keys are absent
  const simWa = await sendPriceDropWhatsApp({
    phone: '9876543210',
    productTitle: 'OnePlus 13R 5G',
    productUrl: 'https://www.amazon.in/dp/B013RMULTI1',
    targetPrice: 37999,
    currentPrice: 36999,
    store: 'Amazon',
  });
  assert.equal(simWa.simulated, true);
  assert.match(simWa.waMeUrl, /^https:\/\/wa\.me\/919876543210\?text=/);
});
