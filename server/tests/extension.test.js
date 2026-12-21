import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { load } from 'cheerio';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const manifest = JSON.parse(read('../../extension/manifest.json'));

// Exercise the actual MV3 entry points in manifest order, stopping at the
// message boundary. No network requests or real user carts are involved.
function capture(fixture, href = 'https://www.amazon.in/dp/B000000001', reply) {
  const $ = load(read('./fixtures/' + fixture + '.html'));
  const element = node => node && ({
    textContent: $(node).text(),
    children: $(node).children().toArray(),
    getAttribute: key => $(node).attr(key) ?? null,
    querySelector: selector => element($(node).find(selector)[0]),
  });
  let pill;
  const widget = () => ({
    addEventListener() {},
    append(...children) {
      if (this.className === 'pill') pill = children[1].textContent;
    }, appendChild() {}, querySelector: widget,
    attachShadow() { return (this.shadowRoot = widget()); },
  });
  const document = {
    title: $('title').text(), body: element($('body')[0]),
    querySelector: selector => element($(selector)[0]),
    querySelectorAll: selector => $(selector).toArray().map(element),
    documentElement: widget(), getElementById: () => null, createElement: widget,
  };
  const messages = [];
  const context = createContext({
    document, window: { location: new URL(href) }, URL,
    chrome: { runtime: { sendMessage(message, respond) {
      messages.push(structuredClone(message));
      if (reply) respond(reply);
    } } },
    MutationObserver: class { observe() {} },
    setTimeout: callback => callback(), setInterval() {},
  });
  const entry = manifest.content_scripts.find(s => s.matches.some(pattern => href.startsWith(pattern.slice(0, -1))));
  for (const file of entry.js) {
    runInContext(read('../../extension/' + file), context, { filename: file, timeout: 1000 });
  }
  return reply ? pill : messages[0];
}

test('shopping extension prioritizes available INR graph offers over unrelated CSS prices', () => {
  const message = capture('shopping-graph');
  assert.equal(message.type, 'TRACK_OR_COMPARE_PRODUCT');
  assert.deepEqual(message.payload.fallbackProduct, {
    title: 'Phone 128GB', price: 66990, image: 'https://example.org/a.jpg',
    store: 'Amazon', url: 'https://www.amazon.in/dp/B000000001',
  });
});

test('shopping extension falls back to microdata, then class selectors without merging amounts', () => {
  assert.equal(capture('shopping-microdata').payload.fallbackProduct.price, 3999);
  assert.equal(capture('shopping-css').payload.fallbackProduct.price, 699);
});

test('shopping extension skips unavailable products and category pages', () => {
  assert.equal(capture('shopping-unavailable'), undefined);
  assert.equal(capture('shopping-graph', 'https://www.amazon.in/s?k=phone'), undefined);
});

const food = fixture => capture(fixture, 'https://www.swiggy.com/restaurant/kitchen');

test('food extension resolves menu references and excludes non-INR offers', () => {
  const message = food('food-graph');
  assert.equal(message.type, 'SAVE_FOOD_CART');
  assert.equal(message.cart.restaurantName, 'Kitchen');
  assert.equal(message.cart.menuOnly, true);
  assert.equal(message.cart.itemSubtotal, 0);
  assert.deepEqual(message.cart.items, [{ name: 'Thali', price: 215, qty: 1 }]);
});

test('food extension uses order quantities, bill fees and payable total instead of nearby menu prices', () => {
  const { cart } = food('food-checkout');
  assert.deepEqual(cart.items, [{ name: 'Dosa', price: 100, qty: 2 }]);
  assert.equal(cart.itemSubtotal, 200);
  assert.equal(cart.deliveryFee, 20);
  assert.equal(cart.gstAmount, 10);
  assert.equal(cart.couponDiscount, 15);
  assert.equal(cart.finalTotal, 215);
});

test('food extension preserves a bill without line items and supports microdata after broken JSON', () => {
  const { cart } = food('food-bill');
  assert.equal(cart.restaurantName, 'Kitchen');
  assert.equal(cart.itemSubtotal, 300);
  assert.equal(cart.finalTotal, 330);
  assert.deepEqual(cart.items, []);
  assert.deepEqual(food('food-microdata').cart.items, [{ name: 'Rice Bowl', price: 135, qty: 1 }]);
});

test('shopping extension selects the open variant and ignores stale product data', () => {
  assert.equal(capture('shopping-variants').payload.fallbackProduct.price, 66990);
  assert.equal(capture('shopping-variants', 'https://www.amazon.in/dp/B000000003'), undefined);
});

test('shopping pill reserves savings for available matched store offers', () => {
  const offer = { store: 'Flipkart', price: 60000, url: 'https://www.flipkart.com/p/phone' };
  const pill = listings => capture('shopping-graph', undefined, { ok: true, product: { listings } });
  const invalid = [
    { ...offer, price: 0 }, { ...offer, price: 5000 }, { ...offer, price: 278000 },
    { ...offer, currency: 'USD' }, { ...offer, inStock: false },
    { ...offer, url: 'https://example.ae/item' }, { ...offer, store: 'Amazon' },
  ];
  assert.equal(pill(invalid), 'Compario: Track this price');
  assert.equal(pill([...invalid, offer]), 'Compario: Save ₹6,990 on Flipkart');
  assert.equal(capture('shopping-graph', undefined, { ok: true, liveResults: [offer] }), 'Compario: Similar products');
});

test('MV3 worker preserves checkout across menu views and compares only matching baskets offline', async t => {
  const storage = {};
  let listener;
  globalThis.chrome = {
    storage: { local: { get: async () => storage, set: async patch => Object.assign(storage, patch) } },
    runtime: { onMessage: { addListener: fn => { listener = fn; } } },
  };
  t.after(() => { delete globalThis.chrome; });
  t.mock.method(globalThis, 'fetch', async () => { throw Error('Offline'); });
  await import('../../extension/' + manifest.background.service_worker);
  const send = message => new Promise(resolve => listener(message, {}, resolve));
  const checkout = food('food-checkout');
  await send(checkout);
  const saved = await send(food('food-graph'));
  assert.equal(saved.carts.length, 1);
  assert.equal(saved.carts[0].finalTotal, 215);
  const second = { ...checkout.cart, platform: 'Zomato', finalTotal: 230 };
  const compare = cart => send({ type: 'SAVE_FOOD_CART', cart });
  assert.equal((await compare(second)).comparison.savings, 15);
  for (const patch of [
    { restaurantName: 'Other' }, { items: [] }, { finalTotal: 0 },
    { items: [{ name: 'Dosa', qty: 1, price: 100 }] },
    { items: [{ name: 'Paneer Dosa', qty: 2, price: 100 }] },
  ]) {
    const result = await compare({ ...second, ...patch });
    assert.equal(result.comparison.cheapest, null);
    assert.equal(result.comparison.savings, 0);
  }
  await send({ type: 'CLEAR_FOOD_CARTS' });
  await Promise.all([compare({ ...checkout.cart, outletArea: 'Malpura' }),
    compare({ ...second, outletArea: 'Shahganj' })]);
  const mismatched = await send({ type: 'GET_FOOD_CARTS' });
  assert.equal(mismatched.carts.length, 2);
  assert.equal(mismatched.comparison.cheapest, null);
  const corrected = await compare({ ...second, outletArea: 'Malpura', finalTotal: 230.25 });
  assert.equal(corrected.comparison.savings, 15.25);
  storage.compario_food_carts[0].capturedAt = new Date(Date.now() - 31 * 60000).toISOString();
  assert.equal((await send({ type: 'GET_FOOD_CARTS' })).comparison.cheapest, null);
  await send({ type: 'CLEAR_FOOD_CARTS' });
  assert.deepEqual((await send({ type: 'GET_FOOD_CARTS' })).carts, []);
});

test('bridge replays saved checkouts to the Compario page and publishes clears', () => {
  const messages = [];
  let request, changed;
  const window = {
    location: { origin: 'https://compario-nine.vercel.app' },
    postMessage: (data, origin) => messages.push({ data: structuredClone(data), origin }),
    addEventListener: (_, fn) => { request = fn; },
  };
  const carts = [food('food-checkout').cart];
  const chrome = { storage: {
    local: { get: (_, callback) => callback({ compario_food_carts: carts }) },
    onChanged: { addListener: fn => { changed = fn; } },
  } };
  runInContext(read('../../extension/comparioBridge.js'), createContext({ chrome, window }));
  request({ source: window, data: { source: 'compario-page', type: 'request-carts' } });
  assert.equal(messages.length, 2);
  assert.deepEqual(messages[1].data.carts, carts);
  assert.equal(messages[1].origin, window.location.origin);
  changed({ compario_food_carts: { newValue: [] } }, 'local');
  assert.deepEqual(messages[2].data.carts, []);
});
