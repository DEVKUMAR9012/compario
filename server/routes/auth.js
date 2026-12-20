import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { isOtpEmailConfigured, sendOTPEmail } from '../services/mailer.js';
import {
  createUser,
  deleteOTP,
  claimOTPAttempt,
  findUserByEmail,
  findUserByGoogleId,
  findUserById,
  serializeUser,
  updateUser,
  upsertOTP,
} from '../store.js';

const router = express.Router();

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

// Rate limiters
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

const sendOtpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  message: { error: 'Too many OTP requests. Please wait 10 minutes.' },
});

const verifyOtpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: { error: 'Too many verification attempts. Please wait.' },
});

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function getJwtSecret() {
  return process.env.JWT_SECRET || 'compario_secret_key';
}

function getGoogleClientId() {
  const id = (process.env.GOOGLE_CLIENT_ID || '').trim();
  return id && !id.startsWith('your_') ? id : '';
}

function generateOTP() {
  return crypto.randomInt(100000, 1000000).toString();
}

function signToken(userId) {
  return jwt.sign({ id: String(userId) }, getJwtSecret(), { expiresIn: '7d' });
}

export function getAuthCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

function issueAuthResponse(res, user, statusCode = 200) {
  const token = signToken(user._id || user.id);
  res.cookie('compario_token', token, getAuthCookieOptions());
  return res.status(statusCode).json({
    success: true,
    user: serializeUser(user),
    token,
  });
}

function handleRouteError(res, tag, err, fallbackMessage) {
  if (err && typeof err.statusCode === 'number') {
    return res.status(err.statusCode).json({ error: err.message });
  }
  console.error(`[${tag}]`, err);
  return res.status(500).json({ error: fallbackMessage });
}

async function sendCode(email, purpose, name) {
  if (!isOtpEmailConfigured()) {
    throw Object.assign(new Error('Email verification is temporarily unavailable. Please try again later.'), { statusCode: 503 });
  }
  const otp = generateOTP();
  const digest = await bcrypt.hash(otp, 10);
  await upsertOTP(email, { otp: digest, purpose, expiresAt: new Date(Date.now() + 600_000) });
  try {
    await sendOTPEmail(email, otp, name, purpose);
  } catch {
    await deleteOTP(email, purpose, digest);
    throw Object.assign(new Error('Could not send the verification email. Please try again later.'), { statusCode: 503 });
  }
}

async function consumeAndVerifyOTP(email, otp, purpose) {
  const code = String(otp ?? '').trim();
  const invalid = { ok: false, status: 400, error: 'Invalid or expired code. Request a new code.' };
  if (!/^\d{6}$/.test(code)) return { ...invalid, error: 'Enter the 6-digit verification code.' };
  const record = await claimOTPAttempt(email, purpose);
  if (!record) return invalid;
  if (!(await bcrypt.compare(code, record.otp))) {
    return record.attempts >= 5
      ? { ok: false, status: 429, error: 'Too many attempts. Request a new code.' }
      : { ...invalid, error: 'Incorrect code. Please try again.' };
  }
  if (!(await deleteOTP(email, purpose, record.otp))) return invalid;
  return { ok: true };
}

async function verifyGoogleCredentials({ accessToken, credential }) {
  const googleClientId = getGoogleClientId();
  if (!googleClientId) {
    const err = new Error(
      'Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID to server/.env and restart the auth server.'
    );
    err.statusCode = 503;
    throw err;
  }

  if (credential) {
    const tokenRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!tokenRes.ok) {
      const err = new Error('Invalid or expired Google ID token.');
      err.statusCode = 401;
      throw err;
    }
    const data = await tokenRes.json();
    const emailVerified = data.email_verified === true || data.email_verified === 'true';
    if (data.aud !== googleClientId || !emailVerified || !data.email) {
      const err = new Error('Google account verification failed.');
      err.statusCode = 401;
      throw err;
    }
    return {
      googleId: data.sub,
      email: normalizeEmail(data.email),
      name: data.name || '',
      avatar: data.picture || '',
    };
  }

  if (accessToken) {
    const tokenRes = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!tokenRes.ok) {
      const err = new Error('Invalid or expired Google access token.');
      err.statusCode = 401;
      throw err;
    }
    const tokenInfo = await tokenRes.json();
    if (tokenInfo.aud !== googleClientId && tokenInfo.azp !== googleClientId) {
      const err = new Error('Google token was not issued for this application.');
      err.statusCode = 401;
      throw err;
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userRes.ok) {
      const err = new Error('Failed to fetch Google user profile.');
      err.statusCode = 401;
      throw err;
    }
    const profile = await userRes.json();
    const emailVerified =
      profile.email_verified === true ||
      profile.email_verified === 'true' ||
      tokenInfo.email_verified === true ||
      tokenInfo.email_verified === 'true';

    if (!profile.email || !emailVerified) {
      const err = new Error('Your Google account email must be verified.');
      err.statusCode = 401;
      throw err;
    }

    return {
      googleId: profile.sub || tokenInfo.sub,
      email: normalizeEmail(profile.email),
      name: profile.name || '',
      avatar: profile.picture || '',
    };
  }

  const err = new Error('Google access token or credential is required.');
  err.statusCode = 400;
  throw err;
}

// ─── GET /api/auth/config ────────────────────────────────────────────────────
router.get('/config', (_req, res) => {
  return res.json({
    googleClientId: getGoogleClientId(),
    emailConfigured: isOtpEmailConfigured(),
  });
});

// ─── POST /api/auth/register ─────────────────────────────────────────────────
// Keep /register for existing clients. New clients request a code without
// exposing credentials to older deployments that created accounts immediately.
router.post('/register', sendOtpLimiter, (req, res) => register(req, res, 'legacy'));
router.post('/register/request', sendOtpLimiter, (req, res) => register(req, res, 'request'));
router.post('/register/verify', verifyOtpLimiter, (req, res) => register(req, res, 'verify'));

async function register(req, res, step) {
  try {
    const email = normalizeEmail(req.body?.email);
    const name = String(req.body?.name || '').trim();
    const password = String(req.body?.password || '');

    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (step !== 'request' && (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH)) {
      return res.status(400).json({
        error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      });
    }

    const existingUser = await findUserByEmail(email, { includePassword: true });
    if (existingUser) {
      return res.status(409).json({
        code: 'ACCOUNT_EXISTS',
        error: existingUser.passwordHash
          ? 'An account with this email already exists. Please sign in.'
          : 'An account with this email already exists via Google or OTP. Sign in with Google or use Forgot password.',
      });
    }

    if (step !== 'verify') {
      await sendCode(email, 'signup', name);
      return res.status(202).json({ success: true, verificationRequired: true, expiresIn: 600 });
    }

    const check = await consumeAndVerifyOTP(email, req.body.otp, 'signup');
    if (!check.ok) return res.status(check.status).json({ error: check.error });

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await createUser({
      email,
      name: name || email.split('@')[0],
      passwordHash,
      authProvider: 'local',
      isVerified: true,
    });

    return issueAuthResponse(res, user, 201);
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    return handleRouteError(res, 'register', err, 'Registration failed. Please try again.');
  }
}

// ─── POST /api/auth/login ────────────────────────────────────────────────────
router.post('/login', authLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || '');

    if (!EMAIL_RE.test(email) || !password) {
      return res.status(400).json({ error: 'Valid email and password are required.' });
    }

    const user = await findUserByEmail(email, { includePassword: true });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (!user.passwordHash) {
      return res.status(401).json({
        error: 'This account has no password set yet. Use Continue with Google or Forgot password to set one.',
      });
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches || !user.isVerified) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    return issueAuthResponse(res, user);
  } catch (err) {
    return handleRouteError(res, 'login', err, 'Sign in failed. Please try again.');
  }
});

// ─── POST /api/auth/google ───────────────────────────────────────────────────
router.post('/google', authLimiter, async (req, res) => {
  try {
    const { accessToken, credential } = req.body || {};
    const profile = await verifyGoogleCredentials({ accessToken, credential });

    let user =
      (await findUserByGoogleId(profile.googleId)) ||
      (await findUserByEmail(profile.email));

    if (!user) {
      user = await createUser({
        email: profile.email,
        name: profile.name || profile.email.split('@')[0],
        googleId: profile.googleId,
        avatar: profile.avatar,
        authProvider: 'google',
        isVerified: true,
      });
    } else {
      const updates = {};
      if (!user.googleId && profile.googleId) updates.googleId = profile.googleId;
      if (!user.avatar && profile.avatar) updates.avatar = profile.avatar;
      if (!user.name && profile.name) updates.name = profile.name;
      if (!user.isVerified) updates.isVerified = true;
      if (Object.keys(updates).length > 0) {
        user = await updateUser(user._id || user.id, updates);
      }
    }

    return issueAuthResponse(res, user);
  } catch (err) {
    return handleRouteError(res, 'google-auth', err, 'Google sign-in failed. Please try again.');
  }
});

// ─── POST /api/auth/forgot-password ──────────────────────────────────────────
router.post('/forgot-password', sendOtpLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    if (!isOtpEmailConfigured()) {
      return res.status(503).json({
        error: 'Email verification is temporarily unavailable. Please try again later.',
      });
    }

    const user = await findUserByEmail(email);
    if (user) {
      await sendCode(email, 'reset', user.name || '');
    }

    return res.json({
      success: true,
      message: 'If an account exists for that email, a 6-digit verification code has been sent.',
    });
  } catch (err) {
    return handleRouteError(res, 'forgot-password', err, 'Failed to send reset code. Please try again.');
  }
});

// ─── POST /api/auth/reset-password ───────────────────────────────────────────
router.post('/reset-password', authLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const otp = req.body?.otp;
    const newPassword = String(req.body?.newPassword || '');

    if (!EMAIL_RE.test(email) || !otp) {
      return res.status(400).json({ error: 'Email and 6-digit code are required.' });
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({
        error: `New password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      });
    }

    const check = await consumeAndVerifyOTP(email, otp, 'reset');
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }

    const user = await findUserByEmail(email);
    if (!user) {
      return res.status(404).json({ error: 'Account not found. Please create a new account.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updatedUser = await updateUser(user._id || user.id, {
      passwordHash,
      isVerified: true,
    });

    return issueAuthResponse(res, updatedUser);
  } catch (err) {
    return handleRouteError(res, 'reset-password', err, 'Password reset failed. Please try again.');
  }
});

// ─── POST /api/auth/send-otp ─────────────────────────────────────────────────
router.post('/send-otp', sendOtpLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const name = String(req.body?.name || '').trim();

    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Valid email is required.' });
    }

    if (!isOtpEmailConfigured()) {
      return res.status(503).json({
        error: 'Email verification is temporarily unavailable. Please try again later.',
      });
    }

    const existingUser = await findUserByEmail(email);
    await sendCode(email, 'login', name || existingUser?.name || '');

    return res.json({
      success: true,
      message: 'OTP sent to your email.',
      isNewUser: !existingUser,
    });
  } catch (err) {
    return handleRouteError(res, 'send-otp', err, 'Failed to send OTP. Please try again.');
  }
});

// ─── POST /api/auth/verify-otp ───────────────────────────────────────────────
router.post('/verify-otp', verifyOtpLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const otp = req.body?.otp;
    const name = String(req.body?.name || '').trim();

    if (!EMAIL_RE.test(email) || !otp) {
      return res.status(400).json({ error: 'Email and OTP are required.' });
    }

    const check = await consumeAndVerifyOTP(email, otp, 'login');
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }

    let user = await findUserByEmail(email);
    if (!user) {
      user = await createUser({
        email,
        name: name || email.split('@')[0],
        authProvider: 'otp',
        isVerified: true,
      });
    } else {
      const updates = { isVerified: true };
      if (name && !user.name) updates.name = name;
      user = await updateUser(user._id || user.id, updates);
    }

    return issueAuthResponse(res, user);
  } catch (err) {
    return handleRouteError(res, 'verify-otp', err, 'Verification failed. Please try again.');
  }
});

// ─── GET /api/auth/me ────────────────────────────────────────────────────────
router.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token =
      req.cookies?.compario_token ||
      (bearer && bearer !== 'null' && bearer !== 'undefined' ? bearer : '');

    if (!token) return res.status(401).json({ error: 'Not authenticated.' });

    const decoded = jwt.verify(token, getJwtSecret());
    const user = await findUserById(decoded.id);

    if (!user) return res.status(404).json({ error: 'User not found.' });

    return res.json({ user: serializeUser(user) });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
});

// ─── POST /api/auth/logout ───────────────────────────────────────────────────
router.post('/logout', (_req, res) => {
  const { maxAge: _maxAge, ...clearOpts } = getAuthCookieOptions();
  res.clearCookie('compario_token', clearOpts);
  return res.json({ success: true, message: 'Logged out successfully.' });
});

export default router;
