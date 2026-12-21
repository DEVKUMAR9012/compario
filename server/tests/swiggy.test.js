import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import express from 'express';
import { createSwiggyRouter, swiggyCallback } from '../routes/swiggy.js';
import { readSwiggy } from '../services/food/swiggy.js';

test('Swiggy requires an exact HTTPS callback in production', () => {
  const env = { NODE_ENV: 'production', JWT_SECRET: 'test' };
  assert.equal(swiggyCallback(env), null);
  for (const url of ['http://localhost:5173/food/swiggy/callback', 'https://example.org/food/swiggy/callback?next=other']) {
    assert.equal(swiggyCallback({ ...env, SWIGGY_REDIRECT_URI: url }), null);
  }
  const uri = 'https://example.org/food/swiggy/callback';
  assert.equal(swiggyCallback({ ...env, SWIGGY_REDIRECT_URI: uri }).href, uri);
});

test('Swiggy link binds a single-use code to the initiating Compario session and disconnects', async t => {
  const app = express();
  app.use(express.json());
  const calls = [];
  const router = createSwiggyRouter({
    env: { NODE_ENV: 'test' },
    authenticate(req, res, next) {
      req.user = { id: 'shopper' };
      next();
    },
    async request(url, options) {
      calls.push({ url, ...options });
      return Response.json(url.endsWith('/register') ? { client_id: 'test-client' } :
        { access_token: 'private-token', expires_in: 3600 });
    },
    async read(token) {
      assert.equal(token, 'private-token');
      return { addresses: [] };
    },
  });
  app.post('/logout', router.forgetLogin, (_req, res) => res.sendStatus(204));
  app.use(router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const call = (path, body, session = 'first', origin = 'http://localhost:5173') =>
    fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: path === 'session' ? 'DELETE' : body ? 'POST' : 'GET',
      headers: { Origin: origin, Authorization: 'Bearer ' + session, 'Content-Type': 'application/json', 'X-Compario-Food': '1' },
      body: JSON.stringify(body),
    });
  assert.equal((await call('start', {}, 'first', 'https://other.example')).status, 403);
  const { url, state } = await (await call('start', {})).json();
  const query = new URL(url).searchParams;
  assert.equal(query.get('code_challenge_method'), 'S256');
  assert.equal(query.get('state'), state);
  const body = { state, code: 'approval' };
  assert.equal((await call('finish', body, 'second')).status, 400);
  assert.equal((await call('finish', { ...body, state: 'wrong' })).status, 400);
  assert.deepEqual(await (await call('finish', body)).json(), { connected: true });
  const grant = JSON.parse(calls[1].body);
  assert.equal(createHash('sha256').update(grant.code_verifier).digest('base64url'), query.get('code_challenge'));
  assert.equal(grant.redirect_uri, query.get('redirect_uri'));
  assert.equal((await call('finish', body)).status, 400);
  assert.equal((await call('checkout', {}, 'second')).status, 401);
  assert.deepEqual(await (await call('checkout', {})).json(), { addresses: [] });
  assert.equal((await call('session')).status, 204);
  assert.ok(calls.at(-1).url.endsWith('/logout'));
  assert.equal((await call('checkout', {})).status, 401);
  const retry = await (await call('start', {})).json();
  assert.equal((await call('finish', { state: retry.state, code: 'second-approval' })).status, 200);
  assert.equal((await call('logout', {})).status, 204);
  assert.equal((await call('checkout', {})).status, 401);
});

test('Swiggy adapter reads only address labels and complete payable bills over JSON and event streams', async () => {
  const read = (addressId, data) => readSwiggy('token', addressId, async (url, options) => {
    assert.equal(url, 'https://mcp.swiggy.com/food');
    const msg = JSON.parse(options.body);
    if (msg.method === 'initialize') return Response.json({
      id: 1, result: { protocolVersion: '2025-06-18' },
    }, { headers: { 'mcp-session-id': 'session' } });
    assert.equal(options.headers['Mcp-Session-Id'], 'session');
    if (msg.method === 'notifications/initialized') return new Response(null, { status: 202 });
    assert.equal(msg.params.name, addressId ? 'get_food_cart' : 'get_addresses');
    const entry = { id: 2, result: { structuredContent: { success: true, data } } };
    return new Response('event: message\r\ndata: ' + JSON.stringify(entry) + '\r\n\r\n',
      { headers: { 'Content-Type': 'text/event-stream' } });
  });
  assert.deepEqual(await read(undefined, { addresses: [
    { id: '1', phoneNumber: 'private', addressLine: 'private', addressTag: 'Home' },
  ] }), { addresses: [{ id: '1', label: 'Home' }] });
  assert.deepEqual(await read('1', { data: {} }), { cart: null });
  const result = await read('1', { data: {
    restaurant: { name: 'Kitchen' }, items: [{ name: 'Dosa', quantity: 2 }],
    pricing: { item_total: 200, to_pay: 215 },
  } });
  assert.equal(result.cart.total, 215);
  assert.equal(result.cart.dishes[0].qty, 2);
});
