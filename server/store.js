import { EVENT_LIMIT, REPEAT_MS, feedEvent, recentEvents } from '../shared/feedActivity.js';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMongoConnected } from './db.js';
import { OTP } from './models/OTP.js';
import { User } from './models/User.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORE_PATH = process.env.AUTH_STORE_PATH || path.join(__dirname, 'data', 'auth-store.json');

let writeChain = Promise.resolve();

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function assertStoreAvailable() {
  if (isMongoConnected()) return 'mongo';
  if (process.env.NODE_ENV === 'production') {
    const err = new Error('Database is not connected.');
    err.statusCode = 503;
    throw err;
  }
  return 'local';
}

async function readLocalStore() {
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      otps: Array.isArray(parsed.otps) ? parsed.otps : [],
    };
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return { users: [], otps: [] };
    }
    throw err;
  }
}

async function writeLocalStore(data) {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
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

export function serializeUser(user) {
  if (!user) return null;
  return {
    id: String(user._id || user.id),
    email: user.email,
    name: user.name || '',
    avatar: user.avatar || '',
    authProvider: user.authProvider || 'local',
    isVerified: Boolean(user.isVerified),
    telegramChatId: user.telegramChatId || '',
    telegramUsername: user.telegramUsername || '',
    whatsappPhone: user.whatsappPhone || '',
    whatsappHasApiKey: Boolean(user.whatsappApiKey),
    alertChannels: {
      email: user.alertChannels?.email !== false,
      whatsapp: user.alertChannels?.whatsapp !== false,
      telegram: user.alertChannels?.telegram !== false,
    },
    wishlist: Array.isArray(user.wishlist) ? user.wishlist : [],
    priceAlerts: Array.isArray(user.priceAlerts) ? user.priceAlerts : [],
  };
}

export async function findUserByEmail(email, { includePassword = false } = {}) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;

  if (assertStoreAvailable() === 'mongo') {
    const query = User.findOne({ email: normalized });
    return includePassword ? query.select('+passwordHash').lean() : query.lean();
  }

  const data = await readLocalStore();
  return data.users.find((u) => u.email === normalized) || null;
}

export async function findUserByGoogleId(googleId) {
  if (!googleId) return null;
  if (assertStoreAvailable() === 'mongo') {
    return User.findOne({ googleId }).lean();
  }
  const data = await readLocalStore();
  return data.users.find((u) => u.googleId === googleId) || null;
}

export async function findUserById(id) {
  if (!id) return null;
  if (assertStoreAvailable() === 'mongo') {
    return User.findById(id).select('-__v').lean();
  }
  const data = await readLocalStore();
  return data.users.find((u) => u.id === String(id)) || null;
}

export async function createUser({
  email,
  name = '',
  passwordHash = undefined,
  googleId = undefined,
  avatar = '',
  authProvider = 'local',
  isVerified = true,
}) {
  const normalized = normalizeEmail(email);

  if (assertStoreAvailable() === 'mongo') {
    const doc = await User.create({
      email: normalized,
      name: String(name || '').trim(),
      ...(passwordHash ? { passwordHash } : {}),
      ...(googleId ? { googleId } : {}),
      avatar,
      authProvider,
      isVerified,
    });
    return doc.toObject();
  }

  return withLocalStoreLock((data) => {
    const existing = data.users.find((u) => u.email === normalized);
    if (existing) {
      const err = new Error('User already exists');
      err.code = 11000;
      throw err;
    }
    const now = new Date().toISOString();
    const user = {
      id: crypto.randomUUID(),
      email: normalized,
      name: String(name || '').trim(),
      ...(passwordHash ? { passwordHash } : {}),
      ...(googleId ? { googleId } : {}),
      avatar: avatar || '',
      authProvider,
      isVerified,
      telegramChatId: '',
      telegramUsername: '',
      whatsappPhone: '',
      whatsappApiKey: '',
      alertChannels: { email: true, whatsapp: true, telegram: true },
      wishlist: [],
      priceAlerts: [],
      createdAt: now,
      updatedAt: now,
    };
    data.users.push(user);
    return user;
  });
}

export async function updateUser(id, updates) {
  if (!id) return null;

  if (assertStoreAvailable() === 'mongo') {
    return User.findByIdAndUpdate(id, { $set: updates }, { returnDocument: 'after' }).lean();
  }

  return withLocalStoreLock((data) => {
    const idx = data.users.findIndex((u) => u.id === String(id));
    if (idx === -1) return null;
    data.users[idx] = {
      ...data.users[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    return data.users[idx];
  });
}

export async function rememberSearchTopic(id, topic) {
  return rememberFeedEvent(id, { type: 'search', topic });
}

// A single update keeps simultaneous tabs from overwriting each other. The
// first write migrates the old newest-first list without resetting interests.
export async function rememberFeedEvent(id, input) {
  const event = feedEvent(input);
  if (!id || !event) return;
  if (assertStoreAvailable() === 'mongo') {
    const field = event.topic ? 'topic' : 'productId';
    const prior = { $cond: [
      { $gt: [{ $size: { $ifNull: ['$feedEvents', []] } }, 0] }, '$feedEvents',
      { $map: { input: { $ifNull: ['$searchTopics', []] }, as: 't',
        in: { type: 'search', topic: '$$t', at: event.at } } },
    ] };
    const keep = { $filter: { input: prior, as: 'old', cond: { $or: [
      { $ne: ['$$old.type', event.type] },
      { $ne: ['$$old.' + field, event[field]] },
      { $lte: ['$$old.at', event.at - REPEAT_MS] },
    ] } } };
    await User.updateOne({ _id: id }, [
      { $set: {
        feedEvents: { $slice: [{ $concatArrays: [{ $literal: [event] }, keep] }, EVENT_LIMIT] },
        searchTopics: [],
      } },
    ], { updatePipeline: true });
    return;
  }
  await withLocalStoreLock(data => {
    const user = data.users.find(u => u.id === String(id));
    if (!user) return;
    const previous = user.feedEvents?.length ? user.feedEvents : user.searchTopics || [];
    user.feedEvents = recentEvents([event, ...previous], event.at);
    user.searchTopics = [];
  });
}

export async function startPhoneReview(id, phoneReview) {
  if (assertStoreAvailable() === 'mongo') {
    return User.findOneAndUpdate(
      { _id: id, isVerified: true, verifiedPhone: { $exists: false } },
      { $set: { phoneReview } }, { returnDocument: 'after' },
    ).lean();
  }
  return withLocalStoreLock(data => {
    const user = data.users.find(u => u.id === id && u.isVerified && !u.verifiedPhone);
    if (!user) return null;
    user.phoneReview = phoneReview;
    return user;
  });
}

// Resolve the exact request atomically. A cancellation, replacement or previous
// decision invalidates the old code even if a reviewer still has the message.
export async function decidePhoneReview({ reviewerId, recipient, phone, code, approve }) {
  const now = new Date();
  const decision = approve
    ? { verifiedPhone: phone, phoneVerifiedAt: now }
    : { phoneReview: { rejected: true } };
  if (assertStoreAvailable() === 'mongo') {
    const result = await User.updateOne({
      _id: { $ne: reviewerId }, isVerified: true,
      'phoneReview.reviewerId': reviewerId, 'phoneReview.recipient': recipient,
      'phoneReview.phone': phone, 'phoneReview.code': code,
      'phoneReview.expiresAt': { $gt: now },
    }, approve ? { $set: decision, $unset: { phoneReview: 1 } } : { $set: decision });
    return result.modifiedCount === 1;
  }
  return withLocalStoreLock(data => {
    const user = data.users.find(u => {
      const review = u.phoneReview;
      return u.id !== reviewerId && u.isVerified && review?.reviewerId === reviewerId &&
        review.recipient === recipient && review.phone === phone && review.code === code &&
        new Date(review.expiresAt) > now;
    });
    if (!user) return false;
    if (approve && data.users.some(u => u.id !== user.id && u.verifiedPhone === phone)) {
      throw Object.assign(new Error('Number already linked'), { code: 11000 });
    }
    if (approve) delete user.phoneReview;
    Object.assign(user, decision);
    return true;
  });
}

export async function clearPhoneVerification(id) {
  if (assertStoreAvailable() === 'mongo') {
    return User.findByIdAndUpdate(id, {
      $unset: { verifiedPhone: 1, phoneVerifiedAt: 1, phoneReview: 1 },
    }, { returnDocument: 'after' }).lean();
  }
  return withLocalStoreLock(data => {
    const user = data.users.find(u => u.id === id);
    if (!user) return null;
    delete user.verifiedPhone;
    delete user.phoneVerifiedAt;
    delete user.phoneReview;
    return user;
  });
}

export async function upsertOTP(email, { otp, expiresAt, attempts = 0, purpose = 'login' }) {
  const normalized = normalizeEmail(email);

  if (assertStoreAvailable() === 'mongo') {
    return OTP.findOneAndUpdate(
      { email: normalized, purpose },
      { otp, expiresAt, attempts },
      { upsert: true, returnDocument: 'after' }
    ).lean();
  }

  return withLocalStoreLock((data) => {
    const record = {
      email: normalized,
      purpose,
      otp,
      expiresAt: expiresAt instanceof Date ? expiresAt.toISOString() : expiresAt,
      attempts,
    };
    const idx = data.otps.findIndex((o) => o.email === normalized && o.purpose === purpose);
    if (idx >= 0) data.otps[idx] = record;
    else data.otps.push(record);
    return record;
  });
}

// Reserve an attempt before comparing so concurrent requests share the same limit.
export async function claimOTPAttempt(email, purpose) {
  const normalized = normalizeEmail(email);
  const now = new Date();
  if (assertStoreAvailable() === 'mongo') {
    return OTP.findOneAndUpdate(
      { email: normalized, purpose, expiresAt: { $gt: now }, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    ).lean();
  }
  return withLocalStoreLock(data => {
    const record = data.otps.find(o => o.email === normalized && o.purpose === purpose);
    if (!record || record.attempts >= 5 || !(new Date(record.expiresAt) > now)) return null;
    record.attempts += 1;
    return record;
  });
}

// Match the exact digest so a stale verification cannot consume a replacement code.
export async function deleteOTP(email, purpose, digest) {
  const normalized = normalizeEmail(email);
  if (assertStoreAvailable() === 'mongo') {
    const result = await OTP.deleteOne({ email: normalized, purpose, otp: digest });
    return result.deletedCount === 1;
  }
  return withLocalStoreLock(data => {
    const index = data.otps.findIndex(o =>
      o.email === normalized && o.purpose === purpose && o.otp === digest
    );
    if (index === -1) return false;
    data.otps.splice(index, 1);
    return true;
  });
}
