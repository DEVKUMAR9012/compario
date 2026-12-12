import * as defaultProductStore from '../productStore.js';
import * as defaultAuthStore from '../store.js';
import { sendPriceDropAlertEmail } from './mailer.js';
import { isTelegramConfigured, sendPriceDropTelegram } from './telegram.js';
import { buildAffiliateUrl, scrapeProductFromUrl } from './urlScraper.js';

let monitorTimer = null;
let isCycleRunning = false;
let lastPriceCheckAt = null;

export function getLastPriceCheckAt() {
  return lastPriceCheckAt;
}

function getClientBaseUrl() {
  return (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/$/, '');
}

function pickBestListing(product) {
  const listings = Array.isArray(product?.listings) ? product.listings : [];
  if (listings.length === 0) return null;

  const matchingStore = listings.find(
    (l) =>
      l.store &&
      product.currentBestStore &&
      l.store.toLowerCase() === product.currentBestStore.toLowerCase() &&
      Number(l.price) === Number(product.currentBestPrice)
  );
  if (matchingStore) return matchingStore;

  const inStock = listings.filter((l) => l.inStock !== false);
  const pool = inStock.length > 0 ? inStock : listings;
  return pool.reduce((min, item) => (Number(item.price) < Number(min.price) ? item : min), pool[0]);
}

export async function checkAlertsForProduct(
  product,
  {
    sendEmailImpl = sendPriceDropAlertEmail,
    sendTelegramImpl = sendPriceDropTelegram,
    store = defaultProductStore,
    authStore = defaultAuthStore,
  } = {}
) {
  if (!product?.id || !(Number(product.currentBestPrice) > 0)) {
    return { checkedCount: 0, triggeredCount: 0, triggeredAlerts: [] };
  }

  const activeAlerts = await store.getActiveAlertsForProduct(product.id);
  if (activeAlerts.length === 0) {
    return { checkedCount: 0, triggeredCount: 0, triggeredAlerts: [] };
  }

  const bestListing = pickBestListing(product);
  const rawListingUrl = bestListing?.url || bestListing?.canonicalUrl || '';
  const storeName = product.currentBestStore || bestListing?.store || 'Online Store';
  const productUrl = rawListingUrl ? buildAffiliateUrl(rawListingUrl, storeName) : '';
  const comparionUrl = `${getClientBaseUrl()}/product/${product.slug || product.id}`;

  const triggeredAlerts = [];

  for (const alert of activeAlerts) {
    const currentPrice = Number(product.currentBestPrice);
    if (
      currentPrice > 0 &&
      currentPrice <= Number(alert.targetPrice) &&
      alert.lastNotifiedPrice !== currentPrice
    ) {
      try {
        await sendEmailImpl({
          to: alert.userEmail,
          productTitle: product.title,
          productUrl,
          comparionUrl,
          targetPrice: alert.targetPrice,
          currentPrice,
          store: storeName,
          image: product.image || '',
        });

        if (isTelegramConfigured() && authStore?.findUserById) {
          const alertUser = await authStore.findUserById(alert.userId).catch(() => null);
          if (alertUser?.telegramChatId) {
            await sendTelegramImpl({
              chatId: alertUser.telegramChatId,
              productTitle: product.title,
              productUrl,
              comparionUrl,
              targetPrice: alert.targetPrice,
              currentPrice,
              avgPrice90D: Number(product.avgPrice90D || 0),
              store: storeName,
            }).catch((tgErr) => {
              console.error(`[priceMonitor] Telegram notify failed for ${alert.userId}:`, tgErr);
            });
          }
        }

        const updatedAlert = await store.markAlertTriggered(alert.id, currentPrice);
        if (updatedAlert) {
          triggeredAlerts.push(updatedAlert);
        }
      } catch (err) {
        console.error(`[priceMonitor] Failed to notify ${alert.userEmail} for ${product.id}:`, err);
      }
    }
  }

  return {
    checkedCount: activeAlerts.length,
    triggeredCount: triggeredAlerts.length,
    triggeredAlerts,
  };
}

export async function runPriceCheckCycle({
  scrapeImpl = scrapeProductFromUrl,
  sendEmailImpl = sendPriceDropAlertEmail,
  store = defaultProductStore,
  concurrency = 3,
  force = false,
  staleHours = 6,
} = {}) {
  if (isCycleRunning) {
    return { skipped: true, productsScanned: 0, listingsUpdated: 0, alertsTriggered: 0, errors: [] };
  }

  isCycleRunning = true;
  lastPriceCheckAt = new Date().toISOString();
  try {
    const allProducts = await store.getAllTrackedProducts();
    const cutoff = Date.now() - staleHours * 60 * 60 * 1000;

    const workItems = [];
    for (const product of allProducts) {
      const listings = Array.isArray(product.listings) ? product.listings : [];
      const staleListings = force
        ? listings
        : listings.filter((l) => {
            if (!l.lastCheckedAt) return true;
            const ts = new Date(l.lastCheckedAt).getTime();
            return !Number.isFinite(ts) || ts < cutoff;
          });
      if (staleListings.length > 0) {
        workItems.push({ product, staleListings });
      }
    }

    let cursor = 0;
    let productsScanned = 0;
    let listingsUpdated = 0;
    let alertsTriggered = 0;
    const errors = [];

    const workerCount = Math.min(Math.max(1, Number(concurrency) || 3), Math.max(1, workItems.length));

    async function worker() {
      while (cursor < workItems.length) {
        const index = cursor;
        cursor += 1;
        const { product, staleListings } = workItems[index];
        productsScanned += 1;

        const refreshedListings = [];
        for (const listing of staleListings) {
          const targetUrl = listing.canonicalUrl || listing.url;
          try {
            const scraped = await scrapeImpl(targetUrl);
            if (scraped?.listing) {
              refreshedListings.push(scraped.listing);
              listingsUpdated += 1;
            }
          } catch (err) {
            errors.push({
              productId: product.id,
              store: listing.store,
              url: targetUrl,
              error: err?.message || 'Scrape failed',
            });
          }
        }

        if (refreshedListings.length > 0) {
          try {
            const updatedProduct = await store.mergeListingsIntoProduct(
              product.id,
              refreshedListings,
              { incrementTrackCount: false }
            );
            const alertRes = await checkAlertsForProduct(updatedProduct, { sendEmailImpl, store });
            alertsTriggered += alertRes.triggeredCount;
          } catch (err) {
            errors.push({
              productId: product.id,
              store: 'store-merge',
              url: '',
              error: err?.message || 'Failed to update product or evaluate alerts',
            });
          }
        }
      }
    }

    if (workItems.length > 0) {
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }

    return {
      productsScanned,
      listingsUpdated,
      alertsTriggered,
      errors,
    };
  } finally {
    isCycleRunning = false;
  }
}

export function startPriceMonitorScheduler() {
  if (process.env.DISABLE_PRICE_MONITOR === 'true' || process.env.NODE_ENV === 'test') {
    return null;
  }

  stopPriceMonitorScheduler();

  const intervalMinutes = Math.max(1, Number(process.env.PRICE_CHECK_INTERVAL_MINUTES) || 360);
  const intervalMs = intervalMinutes * 60 * 1000;

  monitorTimer = setInterval(() => {
    runPriceCheckCycle().catch((err) => {
      console.error('[priceMonitor] Scheduled cycle error:', err);
    });
  }, intervalMs);

  monitorTimer.unref?.();
  console.log(`⏱️  Price Monitor scheduled every ${intervalMinutes} min`);
  return monitorTimer;
}

export function stopPriceMonitorScheduler() {
  if (monitorTimer) {
    clearInterval(monitorTimer);
    monitorTimer = null;
  }
}
