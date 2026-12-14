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

export async function upsertOTP(email, { otp, expiresAt, attempts = 0 }) {
  const normalized = normalizeEmail(email);

  if (assertStoreAvailable() === 'mongo') {
    return OTP.findOneAndUpdate(
      { email: normalized },
      { otp, expiresAt, attempts },
      { upsert: true, returnDocument: 'after' }
    ).lean();
  }

  return withLocalStoreLock((data) => {
    const record = {
      email: normalized,
      otp,
      expiresAt: expiresAt instanceof Date ? expiresAt.toISOString() : expiresAt,
      attempts,
    };
    const idx = data.otps.findIndex((o) => o.email === normalized);
    if (idx >= 0) data.otps[idx] = record;
    else data.otps.push(record);
    return record;
  });
}

export async function findOTP(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;

  if (assertStoreAvailable() === 'mongo') {
    return OTP.findOne({ email: normalized }).lean();
  }

  const data = await readLocalStore();
  return data.otps.find((o) => o.email === normalized) || null;
}

export async function incrementOTPAttempts(email) {
  const normalized = normalizeEmail(email);

  if (assertStoreAvailable() === 'mongo') {
    return OTP.findOneAndUpdate({ email: normalized }, { $inc: { attempts: 1 } }, { returnDocument: 'after' }).lean();
  }

  return withLocalStoreLock((data) => {
    const record = data.otps.find((o) => o.email === normalized);
    if (!record) return null;
    record.attempts += 1;
    return record;
  });
}

export async function deleteOTP(email) {
  const normalized = normalizeEmail(email);

  if (assertStoreAvailable() === 'mongo') {
    await OTP.deleteOne({ email: normalized });
    return;
  }

  await withLocalStoreLock((data) => {
    data.otps = data.otps.filter((o) => o.email !== normalized);
  });
}
