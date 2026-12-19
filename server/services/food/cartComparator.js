import { normalizeSpace, dishSimilarity } from './foodParsers.js';

export function normalizeCartBreakdown(raw = {}) {
  const items = Array.isArray(raw.items)
    ? raw.items
        .map((it) => {
          const name = normalizeSpace(it?.name || '');
          const qty = Math.max(1, Math.round(Number(it?.qty || 1)));
          const unitPrice = Math.max(0, Number(it?.unitPrice ?? it?.price ?? 0));
          const lineTotal =
            Number.isFinite(Number(it?.lineTotal)) && Number(it.lineTotal) > 0
              ? Number(it.lineTotal)
              : unitPrice * qty;
          return { name, qty, unitPrice: Math.round(unitPrice * 100) / 100, lineTotal: Math.round(lineTotal * 100) / 100 };
        })
        .filter((it) => it.name && it.lineTotal > 0)
    : [];

  const computedItemSubtotal = items.reduce((s, it) => s + it.lineTotal, 0);
  const itemSubtotal =
    computedItemSubtotal > 0
      ? computedItemSubtotal
      : Math.max(0, Number(raw.itemSubtotal || 0));

  const deliveryFee = Math.max(0, Number(raw.deliveryFee || 0));
  const packagingFee = Math.max(0, Number(raw.packagingFee || 0));
  const platformFee = Math.max(0, Number(raw.platformFee || 0));
  const explicitGst = raw.gstAmount !== undefined && raw.gstAmount !== null && raw.gstAmount !== ''
    ? Math.max(0, Number(raw.gstAmount))
    : null;
  const gstAmount =
    explicitGst !== null
      ? explicitGst
      : raw.applyStandardGst
        ? Math.round(itemSubtotal * 0.05)
        : 0;

  const couponDiscount = Math.max(0, Number(raw.couponDiscount || 0));
  const bankDiscount = Math.max(0, Number(raw.bankDiscount || 0));
  const totalDiscount = couponDiscount + bankDiscount;

  const computedTotal = Math.max(
    0,
    Math.round((itemSubtotal + deliveryFee + packagingFee + platformFee + gstAmount - totalDiscount) * 100) / 100
  );
  const parsedDomTotal = Number(raw.finalTotal || 0);
  const finalTotal =
    raw.preferParsedTotal && Number.isFinite(parsedDomTotal) && parsedDomTotal > 0
      ? Math.round(parsedDomTotal * 100) / 100
      : computedTotal;

  return {
    platform: normalizeSpace(raw.platform || 'Platform'),
    restaurantName: normalizeSpace(raw.restaurantName || ''),
    couponCode: normalizeSpace(raw.couponCode || ''),
    membershipLabel: normalizeSpace(raw.membershipLabel || ''),
    capturedAt: raw.capturedAt || new Date().toISOString(),
    source: raw.source || 'manual',
    items,
    itemSubtotal: Math.round(itemSubtotal * 100) / 100,
    deliveryFee: Math.round(deliveryFee * 100) / 100,
    packagingFee: Math.round(packagingFee * 100) / 100,
    platformFee: Math.round(platformFee * 100) / 100,
    gstAmount: Math.round(gstAmount * 100) / 100,
    couponDiscount: Math.round(couponDiscount * 100) / 100,
    bankDiscount: Math.round(bankDiscount * 100) / 100,
    finalTotal,
  };
}

export function compareFoodCarts(rawCarts = []) {
  const normalized = (Array.isArray(rawCarts) ? rawCarts : [])
    .map(normalizeCartBreakdown)
    .filter((c) => c.itemSubtotal > 0 || c.finalTotal > 0);

  if (normalized.length === 0) {
    return {
      carts: [],
      cheapest: null,
      mostExpensive: null,
      savings: 0,
      savingsPercent: 0,
      dishMatches: [],
    };
  }

  const sorted = [...normalized].sort((a, b) => a.finalTotal - b.finalTotal);
  const cheapest = sorted[0];
  const mostExpensive = sorted[sorted.length - 1];
  const savings = Math.max(0, Math.round((mostExpensive.finalTotal - cheapest.finalTotal) * 100) / 100);
  const savingsPercent =
    mostExpensive.finalTotal > 0 ? Math.round((savings / mostExpensive.finalTotal) * 100) : 0;

  // Build dish-by-dish alignment matrix across platforms using primary cart as anchor
  const anchor = sorted[0];
  const dishMatches = [];
  const usedByPlatform = new Map(sorted.map((c) => [c.platform, new Set()]));

  for (const item of anchor.items) {
    const perPlatform = {
      [anchor.platform]: {
        name: item.name,
        qty: item.qty,
        unitPrice: item.unitPrice,
        lineTotal: item.lineTotal,
      },
    };
    usedByPlatform.get(anchor.platform)?.add(item.name);

    for (let i = 1; i < sorted.length; i += 1) {
      const other = sorted[i];
      const usedSet = usedByPlatform.get(other.platform);
      let bestMatch = null;
      let bestScore = 0;

      for (const candidate of other.items) {
        if (usedSet?.has(candidate.name)) continue;
        const sim = dishSimilarity(item.name, candidate.name);
        if (sim >= 0.45 && sim > bestScore) {
          bestScore = sim;
          bestMatch = candidate;
        }
      }

      if (bestMatch) {
        usedSet?.add(bestMatch.name);
        perPlatform[other.platform] = {
          name: bestMatch.name,
          qty: bestMatch.qty,
          unitPrice: bestMatch.unitPrice,
          lineTotal: bestMatch.lineTotal,
        };
      }
    }

    const prices = Object.values(perPlatform).map((p) => p.lineTotal);
    const minLine = Math.min(...prices);
    const maxLine = Math.max(...prices);
    dishMatches.push({
      dishName: item.name,
      perPlatform,
      cheapestLineTotal: minLine,
      maxLineDiff: Math.round((maxLine - minLine) * 100) / 100,
    });
  }

  return {
    carts: sorted,
    cheapest: {
      platform: cheapest.platform,
      finalTotal: cheapest.finalTotal,
      restaurantName: cheapest.restaurantName,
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
