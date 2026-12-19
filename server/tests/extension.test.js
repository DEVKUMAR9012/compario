import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { load } from 'cheerio';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const manifest = JSON.parse(read('../../extension/manifest.json'));

// Exercise the actual MV3 entry points in manifest order, stopping at the
// message boundary. No network requests or real user carts are involved.
function capture(fixture, href = 'https://www.amazon.in/dp/B000000001') {
  const $ = load(read('./fixtures/' + fixture + '.html'));
  const element = node => node && ({
    textContent: $(node).text(),
    children: $(node).children().toArray(),
    getAttribute: key => $(node).attr(key) ?? null,
    querySelector: selector => element($(node).find(selector)[0]),
  });
  const widget = () => ({
    append() {}, appendChild() {}, querySelector: widget,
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
    chrome: { runtime: { sendMessage: message => messages.push(structuredClone(message)) } },
    MutationObserver: class { observe() {} },
    setTimeout: callback => callback(), setInterval() {},
  });
  const entry = manifest.content_scripts.find(s => s.matches.some(pattern => href.startsWith(pattern.slice(0, -1))));
  for (const file of entry.js) {
    runInContext(read('../../extension/' + file), context, { filename: file, timeout: 1000 });
  }
  return messages[0];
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
