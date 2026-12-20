// Checkout totals are comparable only for the same order on different apps.
// Keep size, dietary qualifiers and quantities, even when dish order changes.
function basketKey(cart) {
  const normalize = value => String(value || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  const restaurant = normalize(cart.restaurantName);
  if (!restaurant || !cart.items?.length || !(cart.finalTotal > 0)) return null;
  const quantities = new Map();
  for (const item of cart.items) {
    const dish = normalize(item.name);
    const qty = Number(item.qty ?? 1);
    if (!dish || !Number.isSafeInteger(qty) || qty < 1) return null;
    quantities.set(dish, (quantities.get(dish) || 0) + qty);
  }
  return JSON.stringify([restaurant, [...quantities].sort()]);
}

export function guardCartComparison(carts, result) {
  if (carts.length < 2) return result;
  const key = basketKey(carts[0]);
  if (key && carts.every(cart => basketKey(cart) === key)) return result;
  return { ...result, cheapest: null, mostExpensive: null, savings: 0, savingsPercent: 0, dishMatches: [] };
}
