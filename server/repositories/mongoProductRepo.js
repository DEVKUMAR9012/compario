import crypto from 'node:crypto';
import { serializeProduct, serializeAlert, serializeWishlistItem, mergeProductState, slugify, findBestMatchIndex } from '../productDomain.js';
import mongoose from 'mongoose';
import { PriceAlert } from '../models/PriceAlert.js';
import { TrackedProduct } from '../models/TrackedProduct.js';
import { WishlistItem } from '../models/WishlistItem.js';

export async function getAllTrackedProducts() {
  return TrackedProduct.find().sort({ updatedAt: -1 }).lean();
}

export async function getCategorySource() {
  return TrackedProduct.find({}, 'category brand listings.store').lean();
}

export async function findProductByUrl(clean) {
  const doc = await TrackedProduct.findOne({
    $or: [{ 'listings.canonicalUrl': clean }, { 'listings.url': clean }],
  }).lean();
  return serializeProduct(doc);
}

export async function findProductByIdOrSlug(clean) {
  const query = mongoose.Types.ObjectId.isValid(clean)
    ? { $or: [{ _id: clean }, { slug: clean }] }
    : { slug: clean };
  const doc = await TrackedProduct.findOne(query).lean();
  return serializeProduct(doc);
}

export async function upsertProductFromListing({ productData, incomingListings, now, primaryListing, candidateSlug, candidateNormName, matchCandidate }) {
  let existing = null;

  if (productData.productId || productData.id) {
    const id = String(productData.productId || productData.id);
    if (mongoose.Types.ObjectId.isValid(id)) {
      existing = await TrackedProduct.findById(id).lean();
    }
  }
  if (!existing && primaryListing) {
    existing = await TrackedProduct.findOne({
      $or: [
        { 'listings.canonicalUrl': primaryListing.canonicalUrl },
        { 'listings.url': primaryListing.url },
      ],
    }).lean();
  }
  if (!existing && productData.slug) {
    existing = await TrackedProduct.findOne({ slug: slugify(productData.slug) }).lean();
  }
  if (!existing && candidateNormName) {
    existing = await TrackedProduct.findOne({ normalizedName: candidateNormName }).lean();
  }
  if (!existing && productData.title) {
    const allDocs = await TrackedProduct.find({}, 'title normalizedName brand currentBestPrice').lean();
    const matchIdx = findBestMatchIndex(allDocs, matchCandidate);
    if (matchIdx >= 0) {
      existing = await TrackedProduct.findById(allDocs[matchIdx]._id).lean();
    }
  }

  const merged = mergeProductState(existing, productData, incomingListings, now);

  if (existing) {
    const updated = await TrackedProduct.findByIdAndUpdate(
      existing._id,
      { $set: merged },
      { returnDocument: 'after' }
    ).lean();
    return serializeProduct(updated);
  }

  let slug = candidateSlug || `product-${crypto.randomUUID().slice(0, 8)}`;
  const slugTaken = await TrackedProduct.exists({ slug });
  if (slugTaken) {
    slug = `${slug}-${crypto.randomUUID().slice(0, 6)}`;
  }

  const created = await TrackedProduct.create({ slug, ...merged });
  return serializeProduct(created.toObject());
}

export async function updateProductEnrichment({ existing, mergedSpecs, nextMrp, nextOffers, nextUpdatedAt }) {
  const updated = await TrackedProduct.findByIdAndUpdate(
    existing.id,
    {
      $set: {
        specs: mergedSpecs,
        ...(nextMrp > 0 ? { mrp: nextMrp } : {}),
        ...(nextOffers.length > 0 ? { bankOffers: nextOffers } : {}),
        specsUpdatedAt: nextUpdatedAt,
      },
    },
    { returnDocument: 'after' }
  ).lean();
  return serializeProduct(updated);
}

export async function createOrUpdateAlert({ uid, pid, email, price, resolvedChannels }) {
  const doc = await PriceAlert.findOneAndUpdate(
    { userId: uid, productId: pid },
    {
      $set: {
        userEmail: email,
        targetPrice: price,
        isActive: true,
        triggeredAt: null,
        lastNotifiedPrice: null,
        channels: resolvedChannels,
      },
    },
    { upsert: true, returnDocument: 'after' }
  ).lean();
  return serializeAlert(doc);
}

export async function updateAlertChannels(aid, uid, nextChannels) {
  if (!mongoose.Types.ObjectId.isValid(aid)) return null;
  const updated = await PriceAlert.findOneAndUpdate(
    { _id: aid, userId: uid },
    { $set: { channels: nextChannels } },
    { returnDocument: 'after' }
  ).lean();
  return serializeAlert(updated);
}

export async function getUserAlerts(uid) {
  const docs = await PriceAlert.find({ userId: uid }).sort({ createdAt: -1 }).lean();
  return docs.map(serializeAlert);
}

export async function deleteAlert(aid, uid) {
  if (!mongoose.Types.ObjectId.isValid(aid)) return false;
  const deleted = await PriceAlert.findOneAndDelete({ _id: aid, userId: uid }).lean();
  return Boolean(deleted);
}

export async function getActiveAlertsForProduct(pid) {
  const docs = await PriceAlert.find({ productId: pid, isActive: true }).lean();
  return docs.map(serializeAlert);
}

export async function markAlertTriggered(aid, notifiedPrice, lastDelivery) {
  if (!mongoose.Types.ObjectId.isValid(aid)) return null;
  const updated = await PriceAlert.findByIdAndUpdate(
    aid,
    {
      $set: {
        isActive: false,
        triggeredAt: new Date(),
        lastNotifiedPrice: notifiedPrice,
        ...(lastDelivery && typeof lastDelivery === 'object' ? { lastDelivery } : {}),
      },
    },
    { returnDocument: 'after' }
  ).lean();
  return serializeAlert(updated);
}

export async function toggleWishlist(uid, pid) {
  const existing = await WishlistItem.findOneAndDelete({ userId: uid, productId: pid }).lean();
  if (existing) {
    return { wishlisted: false, productId: pid };
  }
  try {
    await WishlistItem.create({ userId: uid, productId: pid });
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }
  return { wishlisted: true, productId: pid };
}

export async function getUserWishlist(uid) {
  const docs = await WishlistItem.find({ userId: uid }).sort({ createdAt: -1 }).lean();
  return docs.map(serializeWishlistItem);
}
