import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as defaultProductStore from '../productStore.js';
import * as defaultAuthStore from '../store.js';
import { isEmailConfigured, sendPriceDropAlertEmail } from '../services/mailer.js';
import {
  getTelegramBotUsername,
  isTelegramConfigured,
  sendPriceDropTelegram,
} from '../services/telegram.js';
import {
  getWhatsAppProviderMode,
  getWhatsAppServerProvider,
  normalizeWhatsAppPhone,
  sendPriceDropWhatsApp,
} from '../services/whatsapp.js';
import { hydrateAlertRecord, loadProductMap } from '../services/userHydrator.js';

export function createAlertsRouter({
  store = defaultProductStore,
  authStore = defaultAuthStore,
  sendEmailImpl = sendPriceDropAlertEmail,
  sendTelegramImpl = sendPriceDropTelegram,
  sendWhatsAppImpl = sendPriceDropWhatsApp,
  authMiddleware = requireAuth,
} = {}) {
  const router = express.Router();
  router.use(authMiddleware);

  // ─── GET /api/alerts ───────────────────────────────────────────────────────
  router.get('/', async (req, res) => {
    try {
      const [alerts, productMap] = await Promise.all([
        store.getUserAlerts(req.user.id),
        loadProductMap(store),
      ]);
      return res.json({
        alerts: alerts.map((alert) => hydrateAlertRecord(alert, productMap.get(alert.productId))),
      });
    } catch (err) {
      console.error('[alerts:get]', err);
      return res.status(500).json({ error: 'Failed to load price alerts.' });
    }
  });

  // ─── POST /api/alerts ──────────────────────────────────────────────────────
  router.post('/', async (req, res) => {
    try {
      const productId = String(req.body?.productId || '').trim();
      const targetPrice = Number(req.body?.targetPrice);

      if (!productId) {
        return res.status(400).json({ error: 'productId is required.' });
      }
      if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
        return res.status(400).json({ error: 'targetPrice must be greater than 0.' });
      }

      const product = await store.findProductByIdOrSlug(productId);
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const rawChannels = req.body?.channels;
      const alert = await store.createOrUpdateAlert({
        userId: req.user.id,
        userEmail: req.user.email,
        productId: product.id,
        targetPrice,
        ...(rawChannels && typeof rawChannels === 'object' ? { channels: rawChannels } : {}),
      });

      if (res.locals.account && authStore.rememberFeedEvent) {
        await authStore.rememberFeedEvent(req.user.id, { type: 'alert', productId: product.id })
          .catch(() => console.warn('[feed] Could not record alert activity'));
      }
      const alreadyBelowTarget =
        product.currentBestPrice > 0 && product.currentBestPrice <= targetPrice;

      return res.status(201).json({
        alert: hydrateAlertRecord(alert, product),
        alreadyBelowTarget,
      });
    } catch (err) {
      if (err && typeof err.statusCode === 'number') {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('[alerts:post]', err);
      return res.status(500).json({ error: 'Failed to save price alert.' });
    }
  });

  // ─── GET /api/alerts/channels ──────────────────────────────────────────────
  router.get('/channels', async (req, res) => {
    try {
      const userRecord = authStore?.findUserById ? await authStore.findUserById(req.user.id) : null;
      const chatId = String(userRecord?.telegramChatId || '').trim();
      const botConfigured = isTelegramConfigured();
      const waPhone = String(userRecord?.whatsappPhone || '').trim();
      const waProvider = getWhatsAppProviderMode(userRecord?.whatsappApiKey || '');
      const prefs = userRecord?.alertChannels || {};
      return res.json({
        email: {
          address: req.user.email,
          configured: isEmailConfigured(),
          enabled: prefs.email !== false,
        },
        whatsapp: {
          phone: waPhone,
          hasApiKey: Boolean(userRecord?.whatsappApiKey),
          serverProvider: getWhatsAppServerProvider(),
          provider: waProvider,
          connected: Boolean(waPhone && waProvider),
          enabled: prefs.whatsapp !== false,
        },
        telegram: {
          chatId,
          username: String(userRecord?.telegramUsername || '').trim(),
          botUsername: getTelegramBotUsername(),
          botConfigured,
          connected: Boolean(chatId && botConfigured),
          enabled: prefs.telegram !== false,
        },
      });
    } catch (err) {
      console.error('[alerts:channels:get]', err);
      return res.status(500).json({ error: 'Failed to load notification channels.' });
    }
  });

  // ─── POST /api/alerts/channels/whatsapp ────────────────────────────────────
  router.post('/channels/whatsapp', async (req, res) => {
    try {
      const rawPhone = String(req.body?.phone || '').trim();
      const normalizedPhone = rawPhone ? normalizeWhatsAppPhone(rawPhone) : '';
      if (rawPhone && !normalizedPhone) {
        return res.status(400).json({
          error: 'Enter a valid WhatsApp mobile number with country code (e.g. +91 98765 43210).',
        });
      }

      const apiKeyProvided = req.body?.apiKey !== undefined;
      const cleanApiKey = apiKeyProvided ? String(req.body.apiKey || '').trim() : undefined;
      if (!authStore?.updateUser) {
        return res.status(500).json({ error: 'User store unavailable.' });
      }

      const existingUser = authStore?.findUserById ? await authStore.findUserById(req.user.id) : null;
      const nextApiKey = !normalizedPhone
        ? ''
        : apiKeyProvided
          ? cleanApiKey
          : existingUser?.whatsappApiKey || '';

      const updated = await authStore.updateUser(req.user.id, {
        whatsappPhone: normalizedPhone,
        whatsappApiKey: nextApiKey,
      });
      if (!updated) {
        return res.status(404).json({ error: 'User account not found.' });
      }

      const waProvider = getWhatsAppProviderMode(updated.whatsappApiKey || '');
      return res.json({
        whatsapp: {
          phone: updated.whatsappPhone || '',
          hasApiKey: Boolean(updated.whatsappApiKey),
          serverProvider: getWhatsAppServerProvider(),
          provider: waProvider,
          connected: Boolean(updated.whatsappPhone && waProvider),
          enabled: updated.alertChannels?.whatsapp !== false,
        },
      });
    } catch (err) {
      console.error('[alerts:channels:whatsapp]', err);
      return res.status(500).json({ error: 'Failed to update WhatsApp channel settings.' });
    }
  });

  // ─── POST /api/alerts/channels/preferences ─────────────────────────────────
  router.post('/channels/preferences', async (req, res) => {
    try {
      if (!authStore?.updateUser || !authStore?.findUserById) {
        return res.status(500).json({ error: 'User store unavailable.' });
      }
      const current = await authStore.findUserById(req.user.id);
      if (!current) {
        return res.status(404).json({ error: 'User account not found.' });
      }
      const nextPrefs = {
        email: req.body?.email !== undefined ? Boolean(req.body.email) : current.alertChannels?.email !== false,
        whatsapp: req.body?.whatsapp !== undefined ? Boolean(req.body.whatsapp) : current.alertChannels?.whatsapp !== false,
        telegram: req.body?.telegram !== undefined ? Boolean(req.body.telegram) : current.alertChannels?.telegram !== false,
      };
      await authStore.updateUser(req.user.id, { alertChannels: nextPrefs });
      return res.json({ preferences: nextPrefs });
    } catch (err) {
      console.error('[alerts:channels:preferences]', err);
      return res.status(500).json({ error: 'Failed to update notification preferences.' });
    }
  });

  // ─── PATCH /api/alerts/:alertId/channels ───────────────────────────────────
  router.patch('/:alertId/channels', async (req, res) => {
    try {
      const updated = await store.updateAlertChannels(req.params.alertId, req.user.id, {
        email: req.body?.email !== false,
        whatsapp: req.body?.whatsapp !== false,
        telegram: req.body?.telegram !== false,
      });
      if (!updated) {
        return res.status(404).json({ error: 'Alert not found.' });
      }
      return res.json({ alert: updated });
    } catch (err) {
      console.error('[alerts:patch-channels]', err);
      return res.status(500).json({ error: 'Failed to update alert notification channels.' });
    }
  });

  // ─── POST /api/alerts/channels/telegram ────────────────────────────────────
  router.post('/channels/telegram', async (req, res) => {
    try {
      const chatId = String(req.body?.chatId || '').trim();
      const username = String(req.body?.username || '').trim().replace(/^@/, '');
      if (chatId && !/^-?\d{5,20}$/.test(chatId)) {
        return res.status(400).json({
          error: 'Enter a valid numeric Telegram Chat ID (e.g. 123456789). Message @userinfobot on Telegram to get yours.',
        });
      }
      if (!authStore?.updateUser) {
        return res.status(500).json({ error: 'User store unavailable.' });
      }
      const updated = await authStore.updateUser(req.user.id, {
        telegramChatId: chatId,
        telegramUsername: username,
      });
      if (!updated) {
        return res.status(404).json({ error: 'User account not found.' });
      }
      const botConfigured = isTelegramConfigured();
      return res.json({
        telegram: {
          chatId: updated.telegramChatId || '',
          username: updated.telegramUsername || '',
          botUsername: getTelegramBotUsername(),
          botConfigured,
          connected: Boolean(updated.telegramChatId && botConfigured),
        },
      });
    } catch (err) {
      console.error('[alerts:channels:telegram]', err);
      return res.status(500).json({ error: 'Failed to update Telegram channel settings.' });
    }
  });

  // ─── POST /api/alerts/test ─────────────────────────────────────────────────
  router.post('/test', async (req, res) => {
    try {
      const requestedProductId = String(req.body?.productId || '').trim();
      const [alerts, userRecord, allProducts] = await Promise.all([
        store.getUserAlerts(req.user.id),
        authStore?.findUserById ? authStore.findUserById(req.user.id) : null,
        store.getAllTrackedProducts(),
      ]);

      const productMap = new Map(allProducts.map((p) => [p.id, p]));
      const chosenAlert =
        (requestedProductId && alerts.find((a) => a.productId === requestedProductId)) || alerts[0] || null;
      const sampleProduct =
        (chosenAlert && productMap.get(chosenAlert.productId)) ||
        (requestedProductId && productMap.get(requestedProductId)) ||
        allProducts[0] ||
        null;

      if (!sampleProduct) {
        return res.status(400).json({
          error: 'Track at least one product before sending a test alert notification.',
        });
      }

      const bestListing = Array.isArray(sampleProduct.listings) ? sampleProduct.listings[0] : null;
      const clientBase = (process.env.CLIENT_URL || 'http://localhost:5173')
        .split(',')[0]
        .trim()
        .replace(/\/$/, '');
      const comparisonUrl = `${clientBase}/product/${sampleProduct.slug || sampleProduct.id}`;
      const productUrl = bestListing?.url || bestListing?.canonicalUrl || comparisonUrl;
      const targetPrice = chosenAlert?.targetPrice || sampleProduct.currentBestPrice;
      const currentPrice = sampleProduct.currentBestPrice;
      const storeName = sampleProduct.currentBestStore || bestListing?.store || 'Online Store';

      const emailResult = await sendEmailImpl({
        to: req.user.email,
        productTitle: sampleProduct.title,
        productUrl,
        comparionUrl: comparisonUrl,
        targetPrice,
        currentPrice,
        store: storeName,
        image: sampleProduct.image || '',
      }).catch(() => ({ sent: false, simulated: false, error: 'Email delivery failed' }));

      let telegramResult = { sent: false, simulated: true };
      const chatId = String(userRecord?.telegramChatId || '').trim();
      if (chatId) {
        telegramResult = await sendTelegramImpl({
          chatId,
          productTitle: sampleProduct.title,
          productUrl,
          comparionUrl: comparisonUrl,
          targetPrice,
          currentPrice,
          avgPrice90D: Number(sampleProduct.avgPrice90D || 0),
          store: storeName,
        }).catch((err) => ({ sent: false, simulated: false, error: err?.message || 'Telegram failed' }));
      }

      let whatsappResult = { sent: false, simulated: true, provider: 'none' };
      const waPhone = String(userRecord?.whatsappPhone || '').trim();
      if (waPhone) {
        whatsappResult = await sendWhatsAppImpl({
          phone: waPhone,
          apiKey: userRecord?.whatsappApiKey || '',
          productTitle: sampleProduct.title,
          productUrl,
          comparionUrl: comparisonUrl,
          targetPrice,
          currentPrice,
          avgPrice90D: Number(sampleProduct.avgPrice90D || 0),
          store: storeName,
        }).catch((err) => ({ sent: false, simulated: false, error: err?.message || 'WhatsApp failed' }));
      }

      return res.json({
        success: true,
        productTitle: sampleProduct.title,
        email: emailResult,
        telegram: telegramResult,
        whatsapp: whatsappResult,
      });
    } catch (err) {
      console.error('[alerts:test]', err);
      return res.status(500).json({ error: 'Failed to deliver test notification.' });
    }
  });

  // ─── DELETE /api/alerts/:alertId ───────────────────────────────────────────
  router.delete('/:alertId', async (req, res) => {
    try {
      const deleted = await store.deleteAlert(req.params.alertId, req.user.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Alert not found.' });
      }
      return res.json({ success: true });
    } catch (err) {
      console.error('[alerts:delete]', err);
      return res.status(500).json({ error: 'Failed to delete price alert.' });
    }
  });

  return router;
}

export default createAlertsRouter();
