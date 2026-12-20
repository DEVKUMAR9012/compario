import { guardCartComparison } from './cartMatch.js';

const ext = globalThis.chrome;

const ENV_PRESETS = {
  production: {
    apiBase: 'https://compario-gzab.onrender.com/api',
    webBase: 'https://compario-nine.vercel.app',
  },
  local: {
    apiBase: 'http://localhost:5001/api',
    webBase: 'http://localhost:5173',
  },
};

const CARTS_STORAGE_KEY = 'compario_food_carts';
const ENV_STORAGE_KEY = 'compario_env_mode';

async function getConfig() {
  const res = await ext.storage.local.get([ENV_STORAGE_KEY]);
  const mode = res[ENV_STORAGE_KEY] === 'local' ? 'local' : 'production';
  return { mode, ...ENV_PRESETS[mode] };
}

function tokenizeDish(name = '') {
  const stop = new Set([
    'veg', 'non', 'with', 'and', 'the', 'in', 'of', 'special', 'classic',
    'regular', 'medium', 'large', 'small', 'full', 'half', 'plate', 'combo',
  ]);
  return String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !stop.has(t));
}

function dishSimilarity(a, b) {
  const ta = new Set(tokenizeDish(a));
  const tb = new Set(tokenizeDish(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let overlap = 0;
  for (const t of ta) if (tb.has(t)) overlap += 1;
  return overlap / Math.max(ta.size, tb.size);
}

function compareCartsLocally(carts = []) {
  const valid = (Array.isArray(carts) ? carts : [])
    .map((c) => {
      const items = (Array.isArray(c.items) ? c.items : [])
        .map((it) => {
          const qty = Math.max(1, Number(it.qty || 1));
          const price = Math.max(0, Number(it.unitPrice ?? it.price ?? 0));
          const lineTotal = Number(it.lineTotal) > 0 ? Number(it.lineTotal) : price * qty;
          return { name: String(it.name || '').trim(), qty, unitPrice: price, lineTotal };
        })
        .filter((it) => it.name && it.lineTotal > 0);
      const sub = items.length > 0 ? items.reduce((s, i) => s + i.lineTotal, 0) : Number(c.itemSubtotal || 0);
      const fees =
        Number(c.deliveryFee || 0) +
        Number(c.packagingFee || 0) +
        Number(c.platformFee || 0) +
        Number(c.gstAmount || 0);
      const off = Number(c.couponDiscount || 0) + Number(c.bankDiscount || 0);
      const computed = Math.max(0, Math.round(sub + fees - off));
      const finalTotal = Number(c.finalTotal) > 0 ? Math.round(Number(c.finalTotal)) : computed;
      return {
        ...c,
        items,
        itemSubtotal: Math.round(sub),
        finalTotal,
      };
    })
    .filter((c) => c.itemSubtotal > 0 || c.finalTotal > 0);

  if (valid.length === 0) {
    return { carts: [], cheapest: null, mostExpensive: null, savings: 0, savingsPercent: 0, dishMatches: [] };
  }

  const sorted = [...valid].sort((a, b) => a.finalTotal - b.finalTotal);
  const cheapest = sorted[0];
  const mostExpensive = sorted[sorted.length - 1];
  const savings = Math.max(0, Math.round(mostExpensive.finalTotal - cheapest.finalTotal));
  const savingsPercent = mostExpensive.finalTotal > 0 ? Math.round((savings / mostExpensive.finalTotal) * 100) : 0;

  const dishMatches = [];
  const used = new Map(sorted.map((c) => [c.platform, new Set()]));
  for (const item of cheapest.items) {
    const perPlatform = { [cheapest.platform]: item };
    used.get(cheapest.platform)?.add(item.name);
    for (let i = 1; i < sorted.length; i += 1) {
      const other = sorted[i];
      let best = null;
      let bestScore = 0;
      for (const cand of other.items) {
        if (used.get(other.platform)?.has(cand.name)) continue;
        const sim = dishSimilarity(item.name, cand.name);
        if (sim >= 0.45 && sim > bestScore) {
          bestScore = sim;
          best = cand;
        }
      }
      if (best) {
        used.get(other.platform)?.add(best.name);
        perPlatform[other.platform] = best;
      }
    }
    const vals = Object.values(perPlatform).map((x) => x.lineTotal);
    dishMatches.push({
      dishName: item.name,
      perPlatform,
      cheapestLineTotal: Math.min(...vals),
      maxLineDiff: Math.round(Math.max(...vals) - Math.min(...vals)),
    });
  }

  return {
    carts: sorted,
    cheapest: {
      platform: cheapest.platform,
      finalTotal: cheapest.finalTotal,
      restaurantName: cheapest.restaurantName || '',
    },
    mostExpensive: {
      platform: mostExpensive.platform,
      finalTotal: mostExpensive.finalTotal,
    },
    savings,
    savingsPercent,
    dishMatches,
  };
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data?.error || `HTTP ${response.status}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function handleTrackOrCompare(payload) {
  const { apiBase, webBase } = await getConfig();
  try {
    const res = await fetchJsonWithTimeout(`${apiBase}/products/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: payload.url,
        fallbackProduct: payload.fallbackProduct,
        autoCompare: true,
      }),
    }, 20000);
    if (!res?.product) throw new Error('Product unavailable');
    return { ok: true, product: res.product, webBase, source: 'track' };
  } catch (trackErr) {
    const title = String(payload?.fallbackProduct?.title || '').trim();
    if (!title) {
      return { ok: false, error: trackErr.message, webBase };
    }
    try {
      const live = await fetchJsonWithTimeout(
        `${apiBase}/products/live-search?q=${encodeURIComponent(title.slice(0, 80))}&limit=10`,
        {},
        15000
      );
      return { ok: true, liveResults: live.results || [], webBase, source: 'live-search' };
    } catch (liveErr) {
      return { ok: false, error: liveErr.message || trackErr.message, webBase };
    }
  }
}

async function handleLookupFoodPlatforms(payload) {
  const { apiBase, webBase } = await getConfig();
  const params = new URLSearchParams();
  if (payload.restaurant) params.set('restaurant', payload.restaurant);
  if (payload.area) params.set('area', payload.area);
  if (payload.dish) params.set('dish', payload.dish);
  try {
    const data = await fetchJsonWithTimeout(`${apiBase}/food/platforms?${params.toString()}`, {}, 15000);
    return { ok: true, data, webBase };
  } catch (err) {
    return { ok: false, error: err.message, webBase };
  }
}

async function getSavedFoodCarts() {
  const stored = await ext.storage.local.get([CARTS_STORAGE_KEY]);
  const carts = Array.isArray(stored[CARTS_STORAGE_KEY]) ? stored[CARTS_STORAGE_KEY] : [];
  const { webBase } = await getConfig();
  return { ok: true, carts, comparison: guardCartComparison(carts, compareCartsLocally(carts)), webBase };
}

async function handleSaveFoodCart(cart) {
  if (cart.menuOnly || cart.hasUsefulData === false || !cart.platform || !(cart.items?.length || cart.finalTotal > 0 || cart.itemSubtotal > 0)) return getSavedFoodCarts();
  const stored = await ext.storage.local.get([CARTS_STORAGE_KEY]);
  const existing = Array.isArray(stored[CARTS_STORAGE_KEY]) ? stored[CARTS_STORAGE_KEY] : [];
  const filtered = existing.filter(
    (c) => String(c.platform || '').toLowerCase() !== String(cart.platform || '').toLowerCase()
  );
  const next = [
    ...filtered,
    {
      ...cart,
      source: 'chrome-extension',
      preferParsedTotal: true,
      capturedAt: new Date().toISOString(),
    },
  ];
  await ext.storage.local.set({ [CARTS_STORAGE_KEY]: next });
  const { apiBase, webBase } = await getConfig();

  let comparison = compareCartsLocally(next);
  try {
    const remote = await fetchJsonWithTimeout(
      `${apiBase}/food/compare-carts`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ carts: next }),
      },
      10000
    );
    if (remote && Array.isArray(remote.carts)) {
      comparison = remote;
    }
  } catch {
    // Local comparison fallback already computed cleanly
  }

  return { ok: true, carts: next, comparison: guardCartComparison(next, comparison), webBase };
}

ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case 'GET_CONFIG': {
        sendResponse({ ok: true, ...(await getConfig()) });
        break;
      }
      case 'SET_ENV_MODE': {
        const mode = message.mode === 'local' ? 'local' : 'production';
        await ext.storage.local.set({ [ENV_STORAGE_KEY]: mode });
        sendResponse({ ok: true, ...(await getConfig()) });
        break;
      }
      case 'TRACK_OR_COMPARE_PRODUCT': {
        sendResponse(await handleTrackOrCompare(message.payload || {}));
        break;
      }
      case 'LOOKUP_FOOD_PLATFORMS': {
        sendResponse(await handleLookupFoodPlatforms(message.payload || {}));
        break;
      }
      case 'SAVE_FOOD_CART': {
        sendResponse(await handleSaveFoodCart(message.cart || {}));
        break;
      }
      case 'GET_FOOD_CARTS': {
        sendResponse(await getSavedFoodCarts());
        break;
      }
      case 'CLEAR_FOOD_CARTS': {
        await ext.storage.local.set({ [CARTS_STORAGE_KEY]: [] });
        sendResponse({ ok: true, carts: [], comparison: compareCartsLocally([]) });
        break;
      }
      default:
        sendResponse({ ok: false, error: 'Unknown message type' });
    }
  })();

  return true;
});
