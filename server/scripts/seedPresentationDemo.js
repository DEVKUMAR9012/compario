import '../loadEnv.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDB, isMongoConnected } from '../db.js';
import { TrackedProduct } from '../models/TrackedProduct.js';
import { serializeProduct } from '../productStore.js';
import { isSerperConfigured, searchLiveShoppingCatalog } from '../services/crossStoreMatcher.js';

export const DEMO_SLUG = 'compario-presentation-demo-wh1000xm5';
export const DEMO_MARKER = 'presentation-demo';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_STORE_PATH =
  process.env.PRODUCT_STORE_PATH || path.join(__dirname, '..', 'data', 'compario-store.json');

const PRICE_WAVE_OFFSETS = [
  { daysAgo: 95, price: 31990, store: 'Croma' },
  { daysAgo: 89, price: 30990, store: 'Amazon' },
  { daysAgo: 82, price: 29990, store: 'Flipkart' },
  { daysAgo: 76, price: 30490, store: 'Reliance Digital' },
  { daysAgo: 68, price: 28990, store: 'Amazon' },
  { daysAgo: 61, price: 29490, store: 'Croma' },
  { daysAgo: 55, price: 26490, store: 'Flipkart' },
  { daysAgo: 50, price: 24490, store: 'Amazon' },
  { daysAgo: 46, price: 23490, store: 'Flipkart' },
  { daysAgo: 42, price: 24990, store: 'Amazon' },
  { daysAgo: 36, price: 28990, store: 'Croma' },
  { daysAgo: 30, price: 29490, store: 'Amazon' },
  { daysAgo: 24, price: 28490, store: 'Flipkart' },
  { daysAgo: 19, price: 26990, store: 'Reliance Digital' },
  { daysAgo: 14, price: 25490, store: 'Amazon' },
  { daysAgo: 10, price: 27490, store: 'Croma' },
  { daysAgo: 6, price: 26490, store: 'Flipkart' },
  { daysAgo: 4, price: 25990, store: 'Amazon' },
  { daysAgo: 3, price: 26990, store: 'Croma' },
  { daysAgo: 1, price: 25490, store: 'Flipkart' },
  { daysAgo: 0, price: 24990, store: 'Amazon' },
];

async function resolveDemoImageUrl() {
  if (!isSerperConfigured()) {
    return '';
  }

  const apiKey = (process.env.SERPER_API_KEY || '').trim();
  if (apiKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://google.serper.dev/images', {
        method: 'POST',
        headers: {
          'X-API-Key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          q: 'Sony WH-1000XM5 Wireless Headphones Black product',
          gl: 'in',
          num: 5,
        }),
        signal: controller.signal,
      });
      if (response.ok) {
        const data = await response.json();
        const images = Array.isArray(data?.images) ? data.images : [];
        const preferred =
          images.find((item) => item?.imageUrl && /^https:\/\//i.test(item.imageUrl)) ||
          images.find((item) => item?.thumbnailUrl && /^https:\/\//i.test(item.thumbnailUrl));
        const resolved = preferred?.imageUrl || preferred?.thumbnailUrl;
        if (resolved) return resolved;
      }
    } catch {
      // Fall back cleanly to live shopping catalog lookup
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    const live = await searchLiveShoppingCatalog('Sony WH-1000XM5 Wireless Headphones Black', {
      limit: 5,
      timeoutMs: 8000,
    });
    const hit = (live.results || []).find((r) => r.image && /^https?:\/\//i.test(r.image));
    if (hit?.image) return hit.image;
  } catch {
    // Fall back cleanly if offline
  }

  return '';
}

function buildDemoPayload(imageUrl, nowMs = Date.now()) {
  const dayMs = 24 * 60 * 60 * 1000;
  const createdAt = new Date(nowMs - 95 * dayMs);
  const now = new Date(nowMs);

  const DEMO_STORES = ['Amazon', 'Flipkart', 'Croma', 'Reliance Digital'];
  const BASE_OFFSETS = {
    Amazon: 500,
    Flipkart: 650,
    Croma: 1400,
    'Reliance Digital': 1900,
  };

  const priceHistory = [];
  PRICE_WAVE_OFFSETS.forEach(({ daysAgo, price, store }, idx) => {
    const recordedAt = new Date(nowMs - daysAgo * dayMs);
    if (daysAgo === 0) {
      priceHistory.push(
        { price: 24990, store: 'Amazon', inStock: true, recordedAt },
        { price: 25499, store: 'Flipkart', inStock: true, recordedAt },
        { price: 26990, store: 'Croma', inStock: true, recordedAt },
        { price: 27490, store: 'Reliance Digital', inStock: true, recordedAt }
      );
      return;
    }

    for (const candidateStore of DEMO_STORES) {
      const storePrice =
        candidateStore === store
          ? price
          : price + BASE_OFFSETS[candidateStore] + ((idx % 3) - 1) * 150;
      priceHistory.push({
        price: Math.max(price, Math.round(storePrice / 10) * 10),
        store: candidateStore,
        inStock: true,
        recordedAt,
      });
    }
  });

  const dailyPrices = PRICE_WAVE_OFFSETS.map((pt) => pt.price);
  const lowestPrice = Math.min(...dailyPrices);
  const highestPrice = Math.max(...dailyPrices);
  const avgPrice90D = Math.round(
    PRICE_WAVE_OFFSETS.filter((pt) => pt.daysAgo <= 90).reduce((sum, pt) => sum + pt.price, 0) /
      PRICE_WAVE_OFFSETS.filter((pt) => pt.daysAgo <= 90).length
  );

  const listings = [
    {
      store: 'Amazon',
      url: 'https://www.amazon.in/dp/B0DEMOXM51',
      canonicalUrl: 'https://www.amazon.in/dp/B0DEMOXM51',
      price: 24990,
      mrp: 34990,
      currency: 'INR',
      inStock: true,
      seller: 'Appario Retail Private Ltd',
      shipping: 'Free delivery',
      lastCheckedAt: now,
    },
    {
      store: 'Flipkart',
      url: 'https://www.flipkart.com/sony-wh-1000xm5-demo/p/itmdemoxm5',
      canonicalUrl: 'https://www.flipkart.com/sony-wh-1000xm5-demo/p/itmdemoxm5',
      price: 25499,
      mrp: 34990,
      currency: 'INR',
      inStock: true,
      seller: 'SVPeripherals',
      shipping: 'Free delivery',
      lastCheckedAt: now,
    },
    {
      store: 'Croma',
      url: 'https://www.croma.com/sony-wh-1000xm5-demo/p/990001',
      canonicalUrl: 'https://www.croma.com/sony-wh-1000xm5-demo/p/990001',
      price: 26990,
      mrp: 34990,
      currency: 'INR',
      inStock: true,
      seller: 'Infiniti Retail',
      shipping: 'Standard delivery',
      lastCheckedAt: now,
    },
    {
      store: 'Reliance Digital',
      url: 'https://www.reliancedigital.in/sony-wh-1000xm5-demo/p/990001',
      canonicalUrl: 'https://www.reliancedigital.in/sony-wh-1000xm5-demo/p/990001',
      price: 27490,
      mrp: 34990,
      currency: 'INR',
      inStock: true,
      seller: 'Reliance Retail',
      shipping: 'Free delivery',
      lastCheckedAt: now,
    },
  ];

  return {
    slug: DEMO_SLUG,
    title: 'Sony WH-1000XM5 Wireless ANC Headphones (Demo)',
    normalizedName: 'compario presentation demo sony wh1000xm5',
    brand: 'Sony',
    category: 'Headphones',
    image: imageUrl || '',
    images: imageUrl ? [imageUrl] : [],
    specs: {
      'Driver Unit': '30mm Neodymium',
      Battery: '30 Hours (ANC On)',
      Connectivity: 'Bluetooth 5.2, Multipoint, ANC',
      'Quick Charge': '3 min = 3 hours playback',
      Weight: '250 g',
      Rating: '4.7/5 (4,820 reviews)',
    },
    mrp: 34990,
    bankOffers: [
      {
        bank: 'HDFC',
        title: 'Flat ₹2,500 Instant Discount on HDFC Credit Card',
        discountText: '-₹2,500',
        discountValue: 2500,
        maxDiscount: 2500,
      },
    ],
    specsUpdatedAt: now,
    listings,
    lowestPrice,
    highestPrice,
    avgPrice90D,
    currentBestPrice: 24990,
    currentBestStore: 'Amazon',
    priceHistory,
    addedBy: DEMO_MARKER,
    trackCount: 14,
    createdAt,
  };
}

async function seedDemoMongo(payload) {
  const existing = await TrackedProduct.findOne({ slug: DEMO_SLUG }).lean();
  const nextImage = payload.image || existing?.image || '';
  const finalPayload = {
    ...payload,
    image: nextImage,
    images: nextImage ? [nextImage] : [],
  };
  const doc = await TrackedProduct.findOneAndUpdate(
    { slug: DEMO_SLUG },
    { $set: finalPayload },
    { upsert: true, returnDocument: 'after' }
  ).lean();
  return serializeProduct(doc);
}

async function removeDemoMongo() {
  const deleted = await TrackedProduct.findOneAndDelete({ slug: DEMO_SLUG }).lean();
  return Boolean(deleted);
}

async function seedDemoLocal(payload) {
  let store = { products: [], alerts: [], wishlist: [] };
  try {
    const raw = await fs.readFile(LOCAL_STORE_PATH, 'utf8');
    store = JSON.parse(raw);
    if (!Array.isArray(store.products)) store.products = [];
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }

  const nowIso = new Date().toISOString();
  const idx = store.products.findIndex((p) => p.slug === DEMO_SLUG);
  const nextRecord = {
    id: idx >= 0 ? store.products[idx].id : 'demo-presentation-wh1000xm5',
    ...payload,
    createdAt: payload.createdAt.toISOString(),
    updatedAt: nowIso,
    priceHistory: payload.priceHistory.map((pt) => ({
      ...pt,
      recordedAt: pt.recordedAt.toISOString(),
    })),
    listings: payload.listings.map((l) => ({
      ...l,
      lastCheckedAt: l.lastCheckedAt.toISOString(),
    })),
  };

  if (idx >= 0) store.products[idx] = nextRecord;
  else store.products.unshift(nextRecord);

  await fs.mkdir(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  await fs.writeFile(LOCAL_STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  return serializeProduct(nextRecord);
}

async function removeDemoLocal() {
  try {
    const raw = await fs.readFile(LOCAL_STORE_PATH, 'utf8');
    const store = JSON.parse(raw);
    const before = store.products?.length || 0;
    store.products = (store.products || []).filter((p) => p.slug !== DEMO_SLUG);
    await fs.writeFile(LOCAL_STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
    return store.products.length < before;
  } catch {
    return false;
  }
}

async function main() {
  const isClean = process.argv.includes('--clean') || process.argv.includes('--remove');
  await connectDB();
  const useMongo = isMongoConnected();

  if (isClean) {
    const removed = useMongo ? await removeDemoMongo() : await removeDemoLocal();
    console.log(removed ? `🧹 Removed presentation demo product (${DEMO_SLUG}).` : 'ℹ️  No presentation demo product present.');
    if (useMongo) await mongoose.disconnect();
    return;
  }

  const imageUrl = await resolveDemoImageUrl();
  const payload = buildDemoPayload(imageUrl);
  const saved = useMongo ? await seedDemoMongo(payload) : await seedDemoLocal(payload);

  console.log(`🎬 Presentation Demo Product ready (${useMongo ? 'MongoDB' : 'Local Store'}):`);
  console.log(`   Title: ${saved.title}`);
  console.log(`   Slug:  ${saved.slug}`);
  console.log(`   URL:   http://localhost:5173/product/${saved.slug}`);
  console.log(
    `   Stats: Best ₹${saved.currentBestPrice.toLocaleString('en-IN')} | 90D Avg ₹${saved.avgPrice90D.toLocaleString('en-IN')} | Low ₹${saved.lowestPrice.toLocaleString('en-IN')} | High ₹${saved.highestPrice.toLocaleString('en-IN')} (${saved.priceHistory.length} daily wave points, ${saved.listings.length} stores)`
  );

  if (useMongo) {
    await mongoose.disconnect();
  }
}

main().catch(async (err) => {
  console.error('❌ Demo seed failed:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
