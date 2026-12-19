import { sanitizeScrapedText } from '../urlScraper.js';

const TIER_TOKENS = new Set([
  'pro',
  'max',
  'plus',
  'ultra',
  'mini',
  'lite',
  'fe',
  'se',
  'air',
  'fold',
  'flip',
]);

export const STOPWORDS_AND_NOISE = new Set([
  'with',
  'for',
  'and',
  'the',
  'in',
  'on',
  'of',
  'by',
  'to',
  'new',
  'latest',
  'edition',
  'offer',
  'offers',
  'bank',
  'emi',
  'free',
  'delivery',
  'limited',
  'deal',
  'smartphone',
  'mobile',
  'phone',
  'laptop',
  'wireless',
  'bluetooth',
  '5g',
  '4g',
  'black',
  'white',
  'blue',
  'silver',
  'gold',
  'green',
  'red',
  'pink',
  'purple',
  'yellow',
  'orange',
  'grey',
  'gray',
  'titanium',
  'midnight',
  'starlight',
  'onyx',
  'graphite',
  'obsidian',
  'porcelain',
  'cream',
  'matte',
  'space',
  'natural',
  'desert',
]);

export function cleanText(val) {
  return sanitizeScrapedText(val);
}

export function normalizeForTokens(text) {
  return cleanText(text)
    .toLowerCase()
    // Join capacity numbers and units: "128 GB" -> "128gb"
    .replace(/\b(\d+(?:\.\d+)?)\s*(gb|tb)\b/gi, '$1$2')
    // Join short alpha prefix + 3+ digit model codes: "WH 1000XM5" -> "wh1000xm5"
    .replace(/\b([a-z]{1,2})\s+(\d{3,}[a-z0-9]*)\b/gi, '$1$2')
    // Join hyphenated model codes like "WH-1000XM5" -> "wh1000xm5"
    .replace(/([a-z]+)-(\d+[a-z0-9]*)/gi, '$1$2')
    .replace(/([a-z0-9]+)-([a-z0-9]+)/gi, '$1$2')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeProduct(title, brand = '') {
  const combined = `${brand ? `${brand} ` : ''}${title || ''}`;
  const normalized = normalizeForTokens(combined);
  const rawTokens = normalized.split(' ').filter(Boolean);

  const uniqueCore = new Set();
  const modelTokens = new Set();
  const ramCapacities = new Set();
  const storageCapacities = new Set();
  const tiers = new Set();

  for (const token of rawTokens) {
    const capMatch = token.match(/^(\d+(?:\.\d+)?)(gb|tb)$/);
    if (capMatch) {
      const amount = Number(capMatch[1]);
      const unit = capMatch[2];
      if (unit === 'tb' || amount >= 64) {
        storageCapacities.add(token);
      } else {
        ramCapacities.add(token);
      }
      modelTokens.add(token);
      uniqueCore.add(token);
      continue;
    }

    if (TIER_TOKENS.has(token)) {
      tiers.add(token);
      modelTokens.add(token);
      uniqueCore.add(token);
      continue;
    }

    if (STOPWORDS_AND_NOISE.has(token)) {
      continue;
    }

    uniqueCore.add(token);
    if (/\d/.test(token) && !/^(202[0-9]|100)$/.test(token)) {
      modelTokens.add(token);
    }
  }

  return {
    core: uniqueCore,
    model: modelTokens,
    ram: ramCapacities,
    storage: storageCapacities,
    tiers,
  };
}

export function explicitVariantTokens(text) {
  const value = cleanText(text).toLowerCase();
  const capacities = new Set();
  const sizes = new Set();
  for (const match of value.matchAll(/\b(\d+(?:\.\d+)?)\s*(gb|tb)\b/g)) {
    capacities.add(`${Number(match[1])}${match[2]}`);
  }
  for (const match of value.matchAll(/\b(\d{2,3})\s*(?:inches?\b|in\b|["”])/g)) {
    sizes.add(`${Number(match[1])}inch`);
  }
  return { capacities, sizes };
}

const KNOWN_BRANDS = [
  'Royal Enfield', 'Maruti Suzuki', 'Maruti', 'Hyundai', 'Tata Motors', 'Mahindra',
  'Kia', 'Toyota', 'Skoda', 'Volkswagen', 'Honda', 'Hero', 'Yamaha', 'Bajaj', 'TVS',
  'KTM', 'Suzuki', 'Kawasaki', 'Ducati', 'Ola', 'Ather', 'Revolt',
  'Apple', 'Samsung', 'OnePlus', 'Google', 'Xiaomi', 'Redmi', 'Realme', 'Motorola',
  'Nothing', 'iQOO', 'Vivo', 'Oppo', 'Poco', 'Sony', 'Bose', 'Sennheiser', 'JBL',
  'Marshall', 'Sonos', 'Harman Kardon', 'boAt', 'Dell', 'HP', 'Lenovo', 'ASUS', 'Acer', 'MSI', 'LG', 'BenQ', 'ViewSonic',
  'Gigabyte', 'AMD', 'Intel', 'NVIDIA', 'Zotac', 'Sapphire', 'Corsair', 'Kingston', 'Western Digital', 'Seagate', 'WD',
  'TP-Link', 'Netgear', 'D-Link', 'Epson', 'Brother', 'Zebronics', 'Portronics', 'Ambrane',
  'TCL', 'Hisense', 'Haier', 'Whirlpool', 'Voltas', 'Daikin', 'Blue Star', 'IFB', 'Bosch',
  'Garmin', 'Amazfit', 'Fitbit', 'Noise', 'Canon', 'Nikon', 'Fujifilm',
  'GoPro', 'DJI', 'Insta360', 'Nintendo', 'PlayStation', 'Xbox', 'Anker', 'SanDisk',
  'Logitech', 'Razer', 'Keychron', 'Belkin', 'Crucial',
  'Nike', 'Adidas', 'Puma', 'Reebok', 'Skechers', 'Crocs', 'Levi\'s', 'Allen Solly',
  'Woodland', 'Bata', 'American Tourister', 'Samsonite', 'Skybags', 'Safari',
  'Dyson', 'Philips', 'Prestige', 'Havells', 'Kent', 'Eureka Forbes',
  'Milton', 'Cello', 'Wakefit', 'IKEA', 'Minimalist', 'L\'Oreal', 'Nivea', 'Mamaearth',
  'Maybelline', 'Cetaphil', 'Garnier', 'Plum', 'Lakme', 'Himalaya',
  'Yonex', 'Nivia', 'Cosco', 'Decathlon', 'Optimum Nutrition', 'MuscleBlaze',
  'Nescafe', 'Tata', 'Saffola', 'Ferrero Rocher', 'Surf Excel', 'Aashirvaad', 'Fortune',
  'Penguin', 'HarperCollins', 'Casio', 'Fender', 'Cort', 'Gibson', 'Roland', 'Ibanez', 'Korg',
];

// Single-pass precompiled brand detector (O(1) alternation vs compiling ~120 regexes per item)
const CANONICAL_BRAND_MAP = new Map(KNOWN_BRANDS.map((b) => [b.toLowerCase(), b]));

CANONICAL_BRAND_MAP.set('maruti', 'Maruti Suzuki');
CANONICAL_BRAND_MAP.set('tata motors', 'Tata');

const BRAND_MATCH_REGEX = new RegExp(
  `\\b(${[...CANONICAL_BRAND_MAP.keys()]
    .sort((a, b) => b.length - a.length)
    .map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})\\b`,
  'i'
);

export function inferBrandFromTitle(title) {
  const m = String(title || '').match(BRAND_MATCH_REGEX);
  if (!m) return '';
  return CANONICAL_BRAND_MAP.get(m[1].toLowerCase()) || m[1];
}

const VEHICLE_AUTO_REGEX =
  /\b(cars?|bikes?|motorcycles?|motorbikes?|scooters?|scooty|two[- ]wheelers?|suvs?|sedans?|hatchbacks?|ev\s*cars?|ex-?showroom|on-?road|mileage|royal\s*enfield|bullet|hunter\s*350|classic\s*350|himalayan|meteor\s*350|maruti|swift|baleno|brezza|dzire|hyundai|creta|verna|tata\s*punch|nexon|harrier|safari|mahindra|thar|scorpio|xuv\d*|kia\s*seltos|sonet|fortuner|innova|honda\s*(?:city|amaze|activa|shine)|yamaha|r15|mt[- ]?15|ktm|duke|pulsar|apache|jupiter|splendor|ola\s*s1|ather)\b/i;

export function isVehicleOrAutoQuery(query = '') {
  return VEHICLE_AUTO_REGEX.test(cleanText(query));
}
