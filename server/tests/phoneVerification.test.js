import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';

test('WhatsApp verification requires a matching, current sender and a separate authorized reviewer', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'compario-review-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  process.env.AUTH_STORE_PATH = join(dir, 'auth.json');
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-only';
  delete process.env.PHONE_REVIEWER_ID;
  process.env.WHATSAPP_REVIEW_PHONE = '+91 99999 99999';
  const store = await import('../store.js');
  const { default: router } = await import('../routes/phoneVerification.js');
  const app = express().use(express.json()).use('/verify', router);
  const server = await new Promise(resolve => {
    const handle = app.listen(0, '127.0.0.1', () => resolve(handle));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/verify';
  const customer = await store.createUser({ email: 'one@example.org' });
  const second = await store.createUser({ email: 'two@example.org' });
  const reviewer = await store.createUser({ email: 'owner@example.org' });
  const unverified = await store.createUser({ email: 'pending@example.org', isVerified: false });
  async function call(user, expected, route = '', payload) {
    const response = await fetch(url + route, {
      method: payload ? 'POST' : route ? 'DELETE' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: user.id }, process.env.JWT_SECRET) },
      body: JSON.stringify(payload),
    });
    const json = await response.json();
    assert.equal(response.status, expected, JSON.stringify(json));
    return json;
  }
  const phone = '9876543210';
  const request = async (user = customer) => {
    const data = await call(user, 201, '/request', { phone });
    assert.equal(data.state, 'pending');
    assert.equal(data.verifiedPhone, null);
    const link = new URL(data.link);
    assert.equal(link.origin + link.pathname, 'https://wa.me/919999999999');
    return link.searchParams.get('text').match(/CP-[A-F0-9]{16}/)[0];
  };
  const review = (code, expected, changes = {}, user = reviewer) => call(user, expected, '/review',
    { sender: '+91 98765 43210', code, decision: 'approve', ...changes });
  assert.equal((await fetch(url)).status, 401);
  await call(unverified, 403);
  await call(customer, 503, '/request', { phone });
  process.env.PHONE_REVIEWER_ID = reviewer.id;
  assert.equal((await call(reviewer, 200)).reviewer, true);
  await call(reviewer, 403, '/request', { phone });
  await call(customer, 400, '/request', { phone: 'invalid' });
  const original = await request();
  await review(original, 403, {}, customer);
  await review(original, 409, { sender: '9876543211' });
  const replacement = await request();
  await review(original, 409);
  await review(replacement, 200, { decision: 'reject' });
  assert.equal((await call(customer, 200)).state, 'rejected');
  await review(replacement, 409);
  const expired = await request();
  const { phoneReview } = await store.findUserById(customer.id);
  await store.updateUser(customer.id, { phoneReview: { ...phoneReview, expiresAt: new Date(0) } });
  assert.equal((await call(customer, 200)).state, 'expired');
  await review(expired, 409);
  const cancelled = await request();
  await call(customer, 200, '/');
  await review(cancelled, 409);
  const code = await request();
  await review(code, 200);
  await review(code, 409);
  assert.equal((await call(customer, 200)).verifiedPhone, '91' + phone);
  assert.equal((await store.findUserById(customer.id)).whatsappPhone, '');
  await call(customer, 409, '/request', { phone });
  const duplicate = await request(second);
  await review(duplicate, 409);
  assert.equal((await call(customer, 200, '/')).verifiedPhone, null);
  await review(duplicate, 200);
});

test('Telegram accepts plain-text product names and only confirmed delivery consumes an alert', async () => {
  const { sendPriceDropTelegram } = await import('../services/telegram.js');
  const { checkAlertsForProduct } = await import('../services/priceMonitor.js');
  process.env.TELEGRAM_BOT_TOKEN = 'test-only';
  const product = { id: 'item', currentBestPrice: 200, title: 'Item_[2]*', listings: [] };
  let accepted = false;
  const sendTelegramImpl = payload => sendPriceDropTelegram({
    ...payload,
    fetchImpl: async (_, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.chat_id, '123');
      assert.equal(body.parse_mode, undefined);
      assert.ok(body.text.includes(product.title));
      return Response.json({ ok: accepted });
    },
  });
  const opts = {
    authStore: { findUserById: async () => ({ telegramChatId: '123' }) },
    store: {
      getActiveAlertsForProduct: async () => [{ id: 'alert', targetPrice: 220, channels: { telegram: true, email: false, whatsapp: false } }],
      markAlertTriggered: async (id, price, delivery) => ({ id, price, delivery }),
    },
    sendTelegramImpl,
  };
  assert.equal((await checkAlertsForProduct(product, opts)).triggeredCount, 0);
  accepted = true;
  const { triggeredAlerts } = await checkAlertsForProduct(product, opts);
  assert.equal(triggeredAlerts[0].delivery.telegram, 'sent');
});
