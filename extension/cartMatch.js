// Checkout totals are comparable only for the same order on different apps.
// Keep size, dietary qualifiers and quantities, even when dish order changes.
function basketKey(cart) {
  const normalize = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  const restaurant = normalize(cart.restaurantName);
  if ((cart.capturedAt && !(Date.parse(cart.capturedAt) > Date.now() - 1800000)) || cart.menuOnly || !Number.isFinite(Number(cart.finalTotal)) || !restaurant || /^(cart|checkout|order summary)$/.test(restaurant) || !cart.items?.length || !(cart.finalTotal > 0)) return null;
  const quantities = new Map();
  for (const item of cart.items) {
    const dish = normalize(item.name);
    const qty = Number(item.qty ?? 1);
    if (!dish || !Number.isSafeInteger(qty) || qty < 1) return null;
    quantities.set(dish, (quantities.get(dish) || 0) + qty);
  }
  return JSON.stringify([restaurant, normalize(cart.outletArea), [...quantities].sort()]);
}

export function guardCartComparison(carts, result) {
  if (carts.length < 2) return result;
  const key = basketKey(carts[0]);
  const platforms = new Set(carts.map(c => String(c.platform || '').trim().toLowerCase()));
  if (key && !platforms.has('') && platforms.size === carts.length && carts.every(cart => basketKey(cart) === key)) return result;
  return { ...result, cheapest: null, mostExpensive: null, savings: 0, savingsPercent: 0, dishMatches: [] };
}
