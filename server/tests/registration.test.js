import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import express from 'express';
import nodemailer from 'nodemailer';

const dir = await mkdtemp(join(tmpdir(), 'compario-register-'));
process.env.AUTH_STORE_PATH = join(dir, 'auth.json');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only';
process.env.EMAIL_USER = 'sender@example.org';
process.env.EMAIL_PASS = 'test-only';
delete process.env.RESEND_API_KEY;
delete process.env.EMAIL_FROM;
const store = await import('../store.js');
const { default: auth } = await import('../routes/auth.js');
after(() => rm(dir, { recursive: true, force: true }));

async function setup(t) {
  const outbox = [];
  t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail(mail) {
      outbox.push(mail);
      if (mail.to === 'offline@example.org') throw new Error('Delivery failed');
    },
  }));
  const app = express().use(express.json()).use('/auth', auth);
  const server = await new Promise(resolve => {
    const handle = app.listen(0, '127.0.0.1', () => resolve(handle));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = globalThis.fetch;
  const post = async (route, payload) => {
    const res = await request('http://127.0.0.1:' + server.address().port + '/auth/' + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    return { status: res.status, cookie: res.headers.get('set-cookie'), data: await res.json() };
  };
  const code = () => outbox.at(-1).text.match(/\b\d{6}\b/)[0];
  return { post, outbox, code };
}

const account = { name: 'Test User', email: 'Test@Example.org', password: 'test-password' };

test('registration creates no account or session until the signup code is verified once', async t => {
  const { post, outbox, code } = await setup(t);
  const start = await post('register/request', { name: account.name, email: account.email });
  assert.equal(start.status, 202);
  assert.equal(start.data.verificationRequired, true);
  assert.equal(start.cookie, null);
  assert.equal(start.data.token, undefined);
  assert.equal(outbox[0].to, 'test@example.org');
  assert.equal(await store.findUserByEmail(account.email), null);
  const otp = code();
  assert.equal((await post('register/verify', { email: account.email, otp })).status, 400);
  const saved = JSON.parse(await readFile(process.env.AUTH_STORE_PATH, 'utf8'));
  assert.notEqual(saved.otps[0].otp, otp);
  assert.equal((await post('login', account)).status, 401);
  assert.equal((await post('verify-otp', { email: account.email, otp })).status, 400);
  assert.equal((await post('register/verify', { ...account, otp: '000000' })).status, 400);
  assert.equal(await store.findUserByEmail(account.email), null);

  const results = await Promise.all([0, 1].map(() => post('register/verify', { ...account, otp })));
  const success = results.find(r => r.status === 201);
  assert.equal(results.filter(r => r.cookie).length, 1);
  assert.ok(success?.data.token);
  assert.equal(success.data.user.isVerified, true);
  assert.equal(success.data.user.authProvider, 'local');
  assert.equal(success.data.user.passwordHash, undefined);
  assert.match(success.cookie, /HttpOnly/);
  assert.equal((await post('login', account)).status, 200);
  const duplicate = await post('register/request', { email: account.email });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.code, 'ACCOUNT_EXISTS');
  assert.equal(outbox.length, 1);
});

test('expired and failed delivery codes never create an account', async t => {
  const { post, code } = await setup(t);
  const offline = { ...account, email: 'offline@example.org' };
  assert.equal((await post('register', offline)).status, 503);
  assert.equal((await post('register/verify', { ...offline, otp: code() })).status, 400);
  assert.equal(await store.findUserByEmail(offline.email), null);

  const expired = { ...account, email: 'expired@example.org' };
  await store.upsertOTP(expired.email, { purpose: 'signup', otp: 'expired', expiresAt: new Date(0) });
  assert.equal((await post('register/verify', { ...expired, otp: '000000' })).status, 400);
  assert.equal(await store.findUserByEmail(expired.email), null);
});

test('HTTPS signup mail uses the configured sender and a resend replaces the challenge', async t => {
  const { post } = await setup(t);
  process.env.RESEND_API_KEY = 'test-only';
  process.env.EMAIL_FROM = 'verify@example.org';
  t.after(() => {
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
  });
  const emails = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    emails.push(JSON.parse(options.body));
    return Response.json({ id: 'test' });
  });
  const signup = { ...account, email: 'resend@example.org' };
  assert.equal((await post('register', signup)).status, 202);
  const before = JSON.parse(await readFile(process.env.AUTH_STORE_PATH, 'utf8')).otps;
  assert.equal((await post('register/request', { email: signup.email })).status, 202);
  assert.equal(emails.length, 2);
  assert.equal(emails[1].from, process.env.EMAIL_FROM);
  assert.equal(emails[1].to, signup.email);
  assert.equal(await store.deleteOTP(signup.email, 'signup', before.find(o => o.email === signup.email).otp), false);
  const otp = emails[1].text.match(/\b\d{6}\b/)[0];
  assert.equal((await post('register/verify', { ...signup, otp })).status, 201);
});

test('Google sign-in continues to require verified Google email', async t => {
  const { post } = await setup(t);
  process.env.GOOGLE_CLIENT_ID = 'test-client';
  let verified = false;
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    aud: 'test-client', sub: 'test-id', email: 'google@example.org', email_verified: verified,
  }));
  assert.equal((await post('google', { credential: 'test' })).status, 401);
  verified = true;
  const result = await post('google', { credential: 'test' });
  assert.equal(result.data.user.isVerified, true);
  assert.ok(result.data.token);
});
