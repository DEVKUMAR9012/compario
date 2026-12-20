import { randomBytes } from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { clearPhoneVerification, decidePhoneReview, startPhoneReview } from '../store.js';

const router = express.Router();
const limit = rateLimit({
  windowMs: 15 * 60_000, max: 10, keyGenerator: req => req.user.id,
  message: { error: 'Please wait 15 minutes before requesting another review.' },
});

function normalizePhone(value) {
  if (typeof value !== 'string') return '';
  const phone = value.trim().replace(/[ ()-]/g, '');
  if (/^0?[6-9]\d{9}$/.test(phone)) return '91' + phone.slice(-10);
  if (/^\+?91[6-9]\d{9}$/.test(phone)) return phone.replace(/^\+/, '');
  if (/^\+(?!91)[1-9]\d{7,14}$/.test(phone)) return phone.slice(1);
  return '';
}

function config() {
  const reviewerId = process.env.PHONE_REVIEWER_ID?.trim();
  const recipient = normalizePhone(process.env.WHATSAPP_REVIEW_PHONE);
  const secret = process.env.JWT_SECRET?.trim();
  const enabled = Boolean(reviewerId && recipient && secret && !secret.startsWith('your_') &&
    secret !== 'compario_secret_key');
  return { reviewerId, recipient, enabled };
}

function status(user) {
  const { reviewerId, recipient, enabled } = config();
  const reviewer = enabled && reviewerId === user.id;
  const info = { enabled, reviewer, verifiedPhone: user.verifiedPhone || null };
  const review = user.phoneReview;
  if (!review || !enabled || reviewer) return { ...info, state: 'idle' };
  if (review.rejected) return { ...info, state: 'rejected' };
  if (review.reviewerId !== reviewerId || review.recipient !== recipient ||
      !(new Date(review.expiresAt) > new Date())) return { ...info, state: 'expired' };
  const message = 'Please verify my WhatsApp number for my Compario account. Code CP-' + review.code;
  return {
    ...info, state: 'pending', phone: review.phone, expiresAt: review.expiresAt,
    link: 'https://wa.me/' + recipient + '?text=' + encodeURIComponent(message),
  };
}

router.use(requireAuth, async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const user = res.locals.account;
  if (!user?.isVerified) return res.status(403).json({ error: 'Verify your email first.' });
  next();
});

router.get('/', (_req, res) => res.json(status(res.locals.account)));

router.post('/request', limit, async (req, res) => {
  const { reviewerId, recipient, enabled } = config();
  if (!enabled) return res.status(503).json({ error: 'Manual review is unavailable.' });
  if (req.user.id === reviewerId) return res.status(403).json({ error: 'You cannot review your own number.' });
  const phone = normalizePhone(req.body?.phone);
  if (!phone || phone === recipient) {
    return res.status(400).json({ error: 'Enter your own WhatsApp number with country code.' });
  }
  if (res.locals.account.verifiedPhone) {
    return res.status(409).json({ error: 'Remove your verified number before changing it.' });
  }
  const phoneReview = {
    phone, recipient, reviewerId, code: randomBytes(8).toString('hex').toUpperCase(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
  };
  const updated = await startPhoneReview(req.user.id, phoneReview);
  if (!updated) return res.status(409).json({ error: 'Your account changed. Please check your status.' });
  return res.status(201).json(status(updated));
});

router.delete('/', async (req, res) => {
  const updated = await clearPhoneVerification(req.user.id);
  return res.json(status(updated));
});

router.post('/review', async (req, res) => {
  const { reviewerId, recipient, enabled } = config();
  if (!enabled || req.user.id !== reviewerId) return res.status(403).json({ error: 'Reviewer access required.' });
  const phone = normalizePhone(req.body?.sender);
  const code = String(req.body?.code ?? '').trim().toUpperCase().replace(/^CP-/, '');
  const decision = req.body?.decision;
  if (!phone || !/^[A-F0-9]{16}$/.test(code) || !['approve', 'reject'].includes(decision)) {
    return res.status(400).json({ error: 'Check the sender number, request code and decision.' });
  }
  try {
    const changed = await decidePhoneReview({ reviewerId, recipient, phone, code, approve: decision === 'approve' });
    if (!changed) return res.status(409).json({ error: 'No current request matches this sender and code.' });
    return res.json({ success: true });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'That number is already verified on another account.' });
    throw err;
  }
});

export default router;
