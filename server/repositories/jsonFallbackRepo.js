import crypto from 'node:crypto';
import { serializeProduct, serializeAlert, serializeWishlistItem, mergeProductState, slugify, findBestMatchIndex } from '../productDomain.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PRODUCT_STORE_PATH =
  process.env.PRODUCT_STORE_PATH || path.join(__dirname, '..', 'data', 'compario-store.json');
let writeChain = Promise.resolve();

async function readLocalStore() {
  const storePath = process.env.PRODUCT_STORE_PATH || PRODUCT_STORE_PATH;
  try {
    const raw = await fs.readFile(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      products: Array.isArray(parsed.products) ? parsed.products : [],
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      wishlist: Array.isArray(parsed.wishlist) ? parsed.wishlist : [],
    };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { products: [], alerts: [], wishlist: [] };
    }
    throw err;
  }
}

async function writeLocalStore(data) {
  const storePath = process.env.PRODUCT_STORE_PATH || PRODUCT_STORE_PATH;
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  const tmp = storePath + '.' + crypto.randomUUID() + '.tmp';
  try {
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, storePath);
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

function withLocalStoreLock(mutator) {
  const next = writeChain.then(async () => {
    const data = await readLocalStore();
    const result = await mutator(data);
    await writeLocalStore(data);
    return result;
  });
  writeChain = next.catch(() => {});
  return next;
}

export async function getAllTrackedProducts() {
  const { products } = await readLocalStore();
  return products.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
}

export const getCategorySource = getAllTrackedProducts;

export async function findProductByUrl(clean) {
  const data = await readLocalStore();
  const found = data.products.find((p) =>
    Array.isArray(p.listings) &&
    p.listings.some((l) => l.canonicalUrl === clean || l.url === clean)
  );
  return serializeProduct(found || null);
}

export async function findProductByIdOrSlug(clean) {
  const data = await readLocalStore();
  const found = data.products.find((p) => p.id === clean || p.slug === clean);
  return serializeProduct(found || null);
}

export async function upsertProductFromListing({ productData, incomingListings, now, primaryListing, candidateSlug, candidateNormName, matchCandidate }) {
  const savedLocal = await withLocalStoreLock((data) => {
    let existingIdx = -1;

    if (productData.productId || productData.id) {
      const targetId = String(productData.productId || productData.id);
      existingIdx = data.products.findIndex((p) => p.id === targetId);
    }
    if (existingIdx === -1 && primaryListing) {
      existingIdx = data.products.findIndex(
        (p) =>
          Array.isArray(p.listings) &&
          p.listings.some(
            (l) => l.canonicalUrl === primaryListing.canonicalUrl || l.url === primaryListing.url
          )
      );
    }
    if (existingIdx === -1 && productData.slug) {
      const targetSlug = slugify(productData.slug);
      existingIdx = data.products.findIndex((p) => p.slug === targetSlug);
    }
    if (existingIdx === -1 && candidateNormName) {
      existingIdx = data.products.findIndex((p) => p.normalizedName === candidateNormName);
    }
    if (existingIdx === -1 && productData.title) {
      existingIdx = findBestMatchIndex(data.products, matchCandidate);
    }

    const existing = existingIdx >= 0 ? data.products[existingIdx] : null;
    const merged = mergeProductState(existing, productData, incomingListings, now.toISOString());
    const serializedMerged = {
      ...merged,
      listings: merged.listings.map((l) => ({
        ...l,
        lastCheckedAt:
          l.lastCheckedAt instanceof Date ? l.lastCheckedAt.toISOString() : l.lastCheckedAt,
      })),
    };

    if (existing) {
      data.products[existingIdx] = {
        ...existing,
        ...serializedMerged,
        updatedAt: now.toISOString(),
      };
      return serializeProduct(data.products[existingIdx]);
    }

    let slug = candidateSlug || `product-${crypto.randomUUID().slice(0, 8)}`;
    if (data.products.some((p) => p.slug === slug)) {
      slug = `${slug}-${crypto.randomUUID().slice(0, 6)}`;
    }

    const newProduct = {
      id: crypto.randomUUID(),
      slug,
      ...serializedMerged,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    data.products.push(newProduct);
    return serializeProduct(newProduct);
  });
  return savedLocal;
}

export async function updateProductEnrichment({ existing, mergedSpecs, nextMrp, nextOffers, nextUpdatedAt }) {
  const updatedLocal = await withLocalStoreLock((data) => {
    const idx = data.products.findIndex((p) => p.id === existing.id);
    if (idx === -1) return existing;
    data.products[idx] = {
      ...data.products[idx],
      specs: mergedSpecs,
      ...(nextMrp > 0 ? { mrp: nextMrp } : {}),
      ...(nextOffers.length > 0 ? { bankOffers: nextOffers } : {}),
      specsUpdatedAt: nextUpdatedAt.toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return serializeProduct(data.products[idx]);
  });
  return updatedLocal;
}

export async function createOrUpdateAlert({ uid, pid, email, price, resolvedChannels }) {
  return withLocalStoreLock((data) => {
    const now = new Date().toISOString();
    const idx = data.alerts.findIndex((a) => a.userId === uid && a.productId === pid);
    if (idx >= 0) {
      data.alerts[idx] = {
        ...data.alerts[idx],
        userEmail: email,
        targetPrice: price,
        isActive: true,
        triggeredAt: null,
        lastNotifiedPrice: null,
        channels: resolvedChannels,
        updatedAt: now,
      };
      return serializeAlert(data.alerts[idx]);
    }

    const alert = {
      id: crypto.randomUUID(),
      userId: uid,
      userEmail: email,
      productId: pid,
      targetPrice: price,
      isActive: true,
      triggeredAt: null,
      lastNotifiedPrice: null,
      channels: resolvedChannels,
      lastDelivery: {},
      createdAt: now,
      updatedAt: now,
    };
    data.alerts.push(alert);
    return serializeAlert(alert);
  });
}

export async function updateAlertChannels(aid, uid, nextChannels) {
  return withLocalStoreLock((data) => {
    const idx = data.alerts.findIndex((a) => a.id === aid && a.userId === uid);
    if (idx === -1) return null;
    data.alerts[idx] = {
      ...data.alerts[idx],
      channels: nextChannels,
      updatedAt: new Date().toISOString(),
    };
    return serializeAlert(data.alerts[idx]);
  });
}

export async function getUserAlerts(uid) {
  const data = await readLocalStore();
  return data.alerts
    .filter((a) => a.userId === uid)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .map(serializeAlert);
}

export async function deleteAlert(aid, uid) {
  return withLocalStoreLock((data) => {
    const idx = data.alerts.findIndex((a) => a.id === aid && a.userId === uid);
    if (idx === -1) return false;
    data.alerts.splice(idx, 1);
    return true;
  });
}

export async function getActiveAlertsForProduct(pid) {
  const data = await readLocalStore();
  return data.alerts.filter((a) => a.productId === pid && a.isActive).map(serializeAlert);
}

export async function markAlertTriggered(aid, notifiedPrice, lastDelivery) {
  return withLocalStoreLock((data) => {
    const idx = data.alerts.findIndex((a) => a.id === aid);
    if (idx === -1) return null;
    const now = new Date().toISOString();
    data.alerts[idx] = {
      ...data.alerts[idx],
      isActive: false,
      triggeredAt: now,
      lastNotifiedPrice: notifiedPrice,
      ...(lastDelivery && typeof lastDelivery === 'object' ? { lastDelivery } : {}),
      updatedAt: now,
    };
    return serializeAlert(data.alerts[idx]);
  });
}

export async function toggleWishlist(uid, pid) {
  return withLocalStoreLock((data) => {
    const idx = data.wishlist.findIndex((w) => w.userId === uid && w.productId === pid);
    if (idx >= 0) {
      data.wishlist.splice(idx, 1);
      return { wishlisted: false, productId: pid };
    }
    data.wishlist.push({
      id: crypto.randomUUID(),
      userId: uid,
      productId: pid,
      createdAt: new Date().toISOString(),
    });
    return { wishlisted: true, productId: pid };
  });
}

export async function getUserWishlist(uid) {
  const data = await readLocalStore();
  return data.wishlist
    .filter((w) => w.userId === uid)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .map(serializeWishlistItem);
}
