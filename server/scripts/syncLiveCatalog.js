import '../loadEnv.js';
import mongoose from 'mongoose';
import { connectDB, isMongoConnected } from '../db.js';
import * as productStore from '../productStore.js';
import {
  findCrossStoreMatches,
  isSerperConfigured,
  searchLiveShoppingCatalog,
} from '../services/crossStoreMatcher.js';
import {
  buildNormalizedName,
  classifyCategory,
} from '../services/urlScraper.js';

const CATEGORY_DISCOVERY_QUERIES = [
  { id: 'smartphones', label: 'Smartphones', query: 'iPhone 15 Samsung Galaxy S24 OnePlus 12 5G' },
  { id: 'laptops', label: 'Laptops', query: 'MacBook Air HP Pavilion ASUS Vivobook Lenovo IdeaPad' },
  { id: 'tablets', label: 'Tablets', query: 'Apple iPad Air Samsung Galaxy Tab Xiaomi Pad Kindle India' },
  { id: 'smart-tvs', label: 'Smart TVs', query: 'Sony Bravia LG OLED Samsung Crystal 4K Smart TV India' },
  { id: 'headphones', label: 'Headphones', query: 'Sony WH-1000XM5 Bose JBL Sennheiser wireless headphones' },
  { id: 'speakers-audio', label: 'Speakers & Audio', query: 'JBL Charge Marshall Emberton Bose soundbar Alexa Echo India' },
  { id: 'smartwatches', label: 'Smartwatches', query: 'Apple Watch Samsung Galaxy Watch Garmin Amazfit smartwatch' },
  { id: 'monitors', label: 'Monitors', query: 'LG UltraGear Dell BenQ Samsung 27 inch monitor' },
  { id: 'gaming', label: 'Gaming', query: 'Sony PlayStation 5 PS5 Nintendo Switch Xbox ROG Ally controller' },
  { id: 'cameras', label: 'Cameras', query: 'Sony Alpha Canon EOS Fujifilm GoPro DJI drone mirrorless camera' },
  { id: 'pc-components', label: 'PC Components', query: 'AMD Ryzen 7 Intel Core i7 RTX 4060 MSI motherboard Crucial NVMe SSD' },
  { id: 'networking-printers', label: 'Networking & Printers', query: 'TP-Link Archer WiFi 6 router Epson EcoTank HP LaserJet printer' },
  { id: 'appliances', label: 'Appliances', query: 'LG Split AC Samsung double door refrigerator IFB washing machine Dyson air purifier' },
  { id: 'accessories', label: 'Accessories', query: 'Anker power bank Samsung T7 SSD SanDisk fast charger Logitech mouse' },
  { id: 'fashion', label: 'Fashion', query: 'Nike Adidas Puma sneakers running shoes Levi jeans' },
  { id: 'home-kitchen', label: 'Home & Kitchen', query: 'Philips air fryer Prestige induction microwave mixer grinder' },
  { id: 'beauty', label: 'Beauty', query: 'Minimalist niacinamide sunscreen Philips trimmer Dyson Airwrap perfume' },
  { id: 'sports', label: 'Sports', query: 'Yonex badminton racket dumbbells Decathlon cycle Optimum Nutrition whey' },
  { id: 'books', label: 'Books', query: 'Atomic Habits Psychology of Money bestseller paperback books India' },
  { id: 'grocery', label: 'Grocery', query: 'Nescafe coffee almonds Tata Tea peanut butter' },
];

async function reclassifyExistingProducts(products) {
  const { TrackedProduct } = await import('../models/TrackedProduct.js');
  let updated = 0;

  for (const product of products) {
    if (product.addedBy === 'presentation-demo') continue;
    const currentCat = String(product.category || 'General').trim();
    if (currentCat !== 'General' && currentCat !== 'Home & Kitchen' && currentCat !== 'Gaming') {
      continue;
    }

    const detected = classifyCategory(
      product.title,
      product.listings?.[0]?.url || '',
      ''
    );

    if (detected && detected !== 'General' && detected !== currentCat) {
      await TrackedProduct.updateOne(
        { _id: product.id },
        { $set: { category: detected } }
      );
      updated += 1;
    }
  }

  return updated;
}

async function enrichExistingProducts(products, maxToEnrich = 15) {
  const candidates = products
    .filter((p) => (p.listings?.length || 0) < 2 && p.addedBy !== 'presentation-demo')
    .slice(0, maxToEnrich);
  let enrichedProducts = 0;
  let addedListings = 0;
  let serperCalls = 0;

  for (const product of candidates) {
    try {
      serperCalls += 1;
      const { matches = [], enrichedImage = '' } = await findCrossStoreMatches(product, {
        timeoutMs: 8000,
      });
      if (matches.length > 0 || (!product.image && enrichedImage)) {
        await productStore.mergeListingsIntoProduct(product.id, matches, {
          image: !product.image ? enrichedImage : '',
          incrementTrackCount: false,
        });
        enrichedProducts += 1;
        addedListings += matches.length;
      }
    } catch (err) {
      console.warn(`⚠️  Skipped enriching "${product.title}": ${err?.message || err}`);
    }
  }

  return { checked: candidates.length, enrichedProducts, addedListings, serperCalls };
}

async function syncMissingCategories(minPerCategory = 6) {
  const stats = await productStore.getCategoryStats();
  const counts = stats.categoryCounts || {};
  let syncedCategories = 0;
  let upsertedProducts = 0;
  let serperCalls = 0;

  for (const cat of CATEGORY_DISCOVERY_QUERIES) {
    const existingCount = counts[cat.id] || 0;
    if (existingCount >= minPerCategory) {
      console.log(`✓ ${cat.label}: already has ${existingCount} tracked products`);
      continue;
    }

    try {
      serperCalls += 1;
      const live = await searchLiveShoppingCatalog(cat.query, {
        category: cat.id,
        limit: 12,
        timeoutMs: 15000,
      });

      let catAdded = 0;
      for (const item of live.results || []) {
        const rawOffers = Array.isArray(item.offers) && item.offers.length > 0 ? item.offers : [item];
        const listings = rawOffers
          .filter((o) => o?.url && Number(o.price) > 0)
          .map((o) => ({
            store: o.store || item.store,
            url: o.url,
            canonicalUrl: o.url,
            price: Number(o.price),
            currency: 'INR',
            inStock: true,
            seller: o.seller || o.store || '',
            shipping: o.shipping || item.shipping || '',
            image: o.image || item.image || '',
            lastCheckedAt: new Date(),
          }));

        if (listings.length === 0) continue;

        await productStore.upsertProductFromListing({
          title: item.title,
          normalizedName: buildNormalizedName(item.title, item.brand),
          brand: item.brand || '',
          category: cat.label,
          image: item.image || '',
          images: item.image ? [item.image] : [],
          listings,
          trackCount: 1,
          incrementTrackCount: false,
        });
        catAdded += 1;
        upsertedProducts += 1;
      }

      syncedCategories += 1;
      console.log(`✅ ${cat.label}: synced ${catAdded} live multi-store products via Serper`);
    } catch (err) {
      console.warn(`⚠️  Failed syncing category ${cat.label}: ${err?.message || err}`);
    }
  }

  return { syncedCategories, upsertedProducts, serperCalls };
}

async function main() {
  if (!isSerperConfigured()) {
    console.error('❌ SERPER_API_KEY is not configured in server/.env');
    process.exit(1);
  }

  await connectDB();
  if (!isMongoConnected()) {
    console.error('❌ MongoDB did not connect; aborting sync.');
    process.exit(1);
  }

  const skipEnrich = process.argv.includes('--skip-enrich');
  const before = await productStore.getAllTrackedProducts();
  console.log(`📦 Existing tracked products in MongoDB: ${before.length}`);

  const reclassified = await reclassifyExistingProducts(before);
  console.log(`🏷️  Reclassified existing items: ${reclassified}`);

  if (!skipEnrich) {
    const enrichSummary = await enrichExistingProducts(before, 15);
    console.log('🔎 Enrichment summary:', enrichSummary);
  }

  const catSummary = await syncMissingCategories(8);
  console.log('🛒 Category sync summary:', catSummary);

  const finalStats = await productStore.getCategoryStats();
  console.log('📊 Final MongoDB category stats:', finalStats.categoryCounts, 'Total:', finalStats.total);

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Sync failed:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
