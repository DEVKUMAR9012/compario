export function normalizeSpace(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseCostForTwo(text = '') {
  const raw = normalizeSpace(text);
  if (!raw) return null;
  const match =
    raw.match(
      /(?:average\s*cost|cost\s*for\s*two|approx\.?[^₹Rs]*|(?:₹|Rs\.?\s*))\s*(?:₹|Rs\.?\s*)?([\d,]{2,6})\s*(?:for\s*two|for\s*2)/i
    ) || raw.match(/(?:₹|Rs\.?\s*)\s*([\d,]{2,6})\s*for\s*(?:two|2)/i);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(num) && num >= 50 && num <= 25000 ? num : null;
}

export function parseDishPriceMentions(text = '', dishQuery = '') {
  const raw = normalizeSpace(text);
  if (!raw) return [];
  const results = [];
  const seen = new Set();

  // Match patterns like "Chicken Biryani ₹349" or "Paneer Tikka - ₹290"
  const regex = /([A-Za-z][A-Za-z0-9\s&'()/-]{2,42}?)\s*(?:[-–:@|]|\bis\b)?\s*(?:₹|Rs\.?\s*)\s*([\d,]{2,5})/gi;
  let m;
  while ((m = regex.exec(raw)) !== null) {
    const trailing = raw.slice(m.index + m[0].length, m.index + m[0].length + 24);
    const label = normalizeSpace(m[1])
      .replace(/^(?:popular\s*(?:items|dishes)|menu|highlights|best\s*sellers?|items)\s*[:\-–]\s*/i, '')
      .replace(/^(and|or|with|for|at|from)\s+/i, '');
    const price = Number(m[2].replace(/,/g, ''));
    if (
      !label ||
      label.length < 3 ||
      /average\s*cost|cost\s*for\b|approx|for\s*(?:two|2)|delivery|discount|off\b|save|upto|above|minimum/i.test(label) ||
      /^\s*for\s*(?:two|2)/i.test(trailing) ||
      !Number.isFinite(price) ||
      price < 20 ||
      price > 5000
    ) {
      continue;
    }
    const key = `${label.toLowerCase()}::${price}`;
    if (seen.has(key)) continue;
    seen.add(key);

    let matchesQuery = false;
    if (dishQuery) {
      const qTokens = dishQuery
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 3);
      const lLower = label.toLowerCase();
      matchesQuery = qTokens.some((t) => lLower.includes(t));
    }

    results.push({ dish: label, price, matchesQuery });
    if (results.length >= 6) break;
  }

  return results;
}

const PLATFORM_RULES = [
  { key: 'zomato', name: 'Zomato', hostPattern: /(?:^|\.)zomato\.com$/i },
  { key: 'swiggy', name: 'Swiggy', hostPattern: /(?:^|\.)swiggy\.com$/i },
  { key: 'magicpin', name: 'Magicpin', hostPattern: /(?:^|\.)magicpin\.in$/i },
  { key: 'eatsure', name: 'EatSure', hostPattern: /(?:^|\.)eatsure\.com$/i },
  { key: 'eazydiner', name: 'EazyDiner', hostPattern: /(?:^|\.)eazydiner\.com$/i },
  { key: 'ondc', name: 'ONDC / Mystore', hostPattern: /(?:^|\.)(?:mystore\.in|bajajfinservmarkets\.in)$/i },
];

export function detectFoodPlatform(url = '', displayedLink = '') {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    for (const rule of PLATFORM_RULES) {
      if (rule.hostPattern.test(host)) {
        return rule;
      }
    }
  } catch {
    // Fall back to displayedLink check if URL invalid
  }

  const disp = String(displayedLink || '').toLowerCase();
  for (const rule of PLATFORM_RULES) {
    if (disp.includes(rule.key)) {
      return rule;
    }
  }
  return { key: 'direct', name: 'Restaurant Direct' };
}

export function normalizeFoodPlatformUrl(rawUrl = '') {
  const input = String(rawUrl || '').trim();
  if (!input) return '';
  try {
    const u = new URL(input);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    // Reject opaque Google redirect wrappers like https://www.google.com/goto?url=CAES...
    if (/(?:^|\.)google\.[a-z.]+$/i.test(u.hostname) && u.pathname.startsWith('/goto')) {
      const target = u.searchParams.get('url') || u.searchParams.get('q') || '';
      if (/^https?:\/\//i.test(target)) {
        return normalizeFoodPlatformUrl(target);
      }
      return '';
    }
    return u.toString();
  } catch {
    return '';
  }
}

export function buildFoodPlatformSearchUrls(restaurant, area = '', dish = '') {
  const qRestaurant = normalizeSpace([restaurant, area].filter(Boolean).join(' '));
  const qMenu = normalizeSpace([restaurant, dish, area].filter(Boolean).join(' '));
  return {
    Zomato: `https://www.zomato.com/search?q=${encodeURIComponent(qRestaurant)}`,
    Swiggy: `https://www.swiggy.com/search?query=${encodeURIComponent(qMenu || qRestaurant)}`,
    Magicpin: `https://www.magicpin.in/india/All/Search/?query=${encodeURIComponent(qRestaurant)}`,
    EatSure: `https://www.eatsure.com/search?q=${encodeURIComponent(qRestaurant)}`,
  };
}

const DISH_STOP_WORDS = new Set([
  'veg',
  'non',
  'with',
  'and',
  'the',
  'in',
  'of',
  'special',
  'classic',
  'regular',
  'medium',
  'large',
  'small',
  'full',
  'half',
  'plate',
  'combo',
  'pcs',
  'pieces',
]);

export function tokenizeDishName(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !DISH_STOP_WORDS.has(t));
}

export function dishSimilarity(nameA = '', nameB = '') {
  const aTokens = tokenizeDishName(nameA);
  const bTokens = tokenizeDishName(nameB);
  if (aTokens.length === 0 || bTokens.length === 0) return 0;
  const aSet = new Set(aTokens);
  const bSet = new Set(bTokens);
  let overlap = 0;
  for (const t of aSet) {
    if (bSet.has(t)) overlap += 1;
  }
  return overlap / Math.max(aSet.size, bSet.size);
}
