import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth, extractTokenFromRequest } from '../middleware/auth.js';
import { readSwiggy } from '../services/food/swiggy.js';

const authBase = 'https://mcp.swiggy.com/auth/';
const random = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('base64url');

export function swiggyCallback(env) {
  const production = env.NODE_ENV === 'production';
  const uri = env.SWIGGY_REDIRECT_URI || (!production && 'http://localhost:5173/food/swiggy/callback');
  if (!uri || (production && !env.JWT_SECRET?.trim())) return null;
  try {
    const url = new URL(uri);
    if (uri !== url.origin + '/food/swiggy/callback') return null;
    if (url.protocol === 'https:' || (!production && url.protocol === 'http:' && url.hostname === 'localhost')) return url;
  } catch { /* fail closed on a bad deployment setting */ }
  return null;
}

// Sessions are deliberately ephemeral. No provider credentials in the user
// document, browser storage, JSON fallback or extension.
export function createSwiggyRouter({
  env = process.env, authenticate = requireAuth, request = fetch, read = readSwiggy,
} = {}) {
  const callback = swiggyCallback(env);
  const pending = new Map();
  const sessions = new Map();
  let registration;
  const router = Router();
  router.forgetLogin = (req, _res, next) => {
    const token = extractTokenFromRequest(req);
    if (token) {
      pending.delete(digest(token));
      sessions.delete(digest(token));
    }
    next();
  };
  function remember(map, key, record) {
    map.set(key, record);
    const { expiry } = record;
    setTimeout(() => {
      if (map.get(key)?.expiry === expiry) map.delete(key);
    }, Math.max(0, expiry - Date.now())).unref();
  }
  const purge = () => {
    for (const map of [pending, sessions]) {
      for (const [key, data] of map) if (data.expiry <= Date.now()) map.delete(key);
    }
  };
  const post = async (path, body, token) => {
    const response = await request(authBase + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw Error('Provider rejected request');
    if (path !== 'logout') return response.json();
  };

  async function clientId() {
    if (env.SWIGGY_CLIENT_ID?.trim()) return env.SWIGGY_CLIENT_ID.trim();
    registration ??= post('register', {
      client_name: 'Compario', redirect_uris: [callback.href],
      grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'none',
    }).then(data => {
      if (!data.client_id) throw Error('Registration failed');
      return data.client_id;
    }).catch(err => { registration = undefined; throw err; });
    return registration;
  }

  router.use(rateLimit({ windowMs: 60000, limit: 45, legacyHeaders: false, standardHeaders: true }));
  router.use(authenticate, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!callback || req.get('origin') !== callback.origin || req.get('x-compario-food') !== '1') {
      return res.status(403).json({ error: 'Swiggy linking is unavailable on this site.' });
    }
    purge();
    const token = extractTokenFromRequest(req);
    if (!token) return res.sendStatus(401);
    res.locals.key = digest(token);
    next();
  });
  router.get('/status', (_req, res) => {
    const session = sessions.get(res.locals.key);
    res.json({ connected: !!session, expiresAt: session?.expiry });
  });
  router.post('/start', async (_req, res) => {
    const id = await clientId();
    const verifier = random();
    const state = random();
    remember(pending, res.locals.key, { state, verifier, id, expiry: Date.now() + 600000 });
    const query = new URLSearchParams({
      response_type: 'code', scope: 'mcp:tools', client_id: id, redirect_uri: callback.href,
      state, code_challenge: digest(verifier), code_challenge_method: 'S256',
    });
    res.json({ url: authBase + 'authorize?' + query, state });
  });
  router.post('/finish', async (req, res) => {
    const key = res.locals.key;
    const flow = pending.get(key);
    const { state, code } = req.body || {};
    if (!flow || flow.state !== state || flow.used || typeof code !== 'string' || !code || code.length > 4096) {
      return res.status(400).json({ error: 'Connection expired. Please start again.' });
    }
    flow.used = true;
    const data = await post('token', {
      grant_type: 'authorization_code', client_id: flow.id, code, code_verifier: flow.verifier,
      redirect_uri: callback.href,
    });
    if (pending.get(key) !== flow || flow.expiry <= Date.now()) return res.sendStatus(409);
    pending.delete(key);
    if (typeof data.access_token !== 'string' || !data.access_token || !(Number(data.expires_in) > 0)) {
      throw Error('No valid access token');
    }
    remember(sessions, key, {
      token: data.access_token,
      expiry: Date.now() + Math.min(86400, Number(data.expires_in)) * 1000,
    });
    res.json({ connected: true });
  });
  router.delete('/session', async (_req, res) => {
    const key = res.locals.key;
    const session = sessions.get(key);
    pending.delete(key);
    sessions.delete(key);
    if (session) await post('logout', {}, session.token);
    res.sendStatus(204);
  });
  router.post('/checkout', async (req, res) => {
    const key = res.locals.key;
    const session = sessions.get(key);
    if (!session) return res.status(401).json({ error: 'Reconnect Swiggy to read your cart.' });
    const { addressId } = req.body || {};
    if (addressId !== undefined && (typeof addressId !== 'string' || !addressId || addressId.length > 200)) {
      return res.sendStatus(400);
    }
    try {
      const result = await read(session.token, addressId);
      if (sessions.get(key) !== session || session.expiry <= Date.now()) return res.sendStatus(401);
      res.json(result);
    } catch (err) {
      if ([401, 419].includes(err.code) && sessions.get(key) === session) {
        sessions.delete(key);
        return res.status(401).json({ error: 'Reconnect Swiggy to read your cart.' });
      }
      throw err;
    }
  });
  router.use((_err, _req, res, _next) => {
    res.status(502).json({ error: 'Swiggy could not complete this request. Try again or use manual totals.' });
  });
  return router;
}
