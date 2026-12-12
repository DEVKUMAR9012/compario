import { BRAND_LOGO_PATHS, STORE_LOGO_PATHS } from './logoManifest';

function normalizeKey(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const LOWER_STORE_MAP = new Map<string, string>(
  Object.entries(STORE_LOGO_PATHS).map(([k, v]) => [normalizeKey(k), v])
);

const LOWER_BRAND_MAP = new Map<string, string>(
  Object.entries(BRAND_LOGO_PATHS).map(([k, v]) => [normalizeKey(k), v])
);

const STORE_ALIAS_RULES: [RegExp, string][] = [
  [/\bamazon\b|amzn\./i, 'Amazon'],
  [/\bflipkart\b|fkrt\./i, 'Flipkart'],
  [/\bcroma\b/i, 'Croma'],
  [/\breliance\s*digital\b|reliancedigital/i, 'Reliance Digital'],
  [/\bmyntra\b/i, 'Myntra'],
  [/\bajio\b/i, 'Ajio'],
  [/\btata\s*cliq\b|tatacliq/i, 'Tata Cliq'],
  [/\bvijay\s*sales\b|vijaysales/i, 'Vijay Sales'],
  [/\bjiomart\b/i, 'JioMart'],
  [/\bnykaa\b/i, 'Nykaa'],
  [/\bmeesho\b/i, 'Meesho'],
  [/\bsnapdeal\b/i, 'Snapdeal'],
  [/\bblinkit\b/i, 'Blinkit'],
  [/\bzepto/i, 'Zepto'],
  [/\bbigbasket\b/i, 'BigBasket'],
  [/\bswiggy\b/i, 'Swiggy Instamart'],
  [/\bzomato\b/i, 'Zomato'],
  [/\bebay\b/i, 'eBay'],
  [/\bpoorvika\b/i, 'Poorvika'],
  [/\bsangeetha/i, 'Sangeetha Mobiles'],
  [/\blotus/i, 'Lotus Electronics'],
  [/\bdarling/i, 'Darling Retail'],
  [/\bprimeabgb\b/i, 'PrimeABGB'],
  [/\bmdcomputers\b/i, 'MDComputers'],
  [/\btheitdepot\b/i, 'Theitdepot'],
  [/\bvedant/i, 'Vedant Computers'],
  [/\bgameloot\b/i, 'GameLoot'],
  [/\bdesertcart\b/i, 'Desertcart'],
  [/\bubuy\b/i, 'Ubuy'],
  [/\bshopclues\b/i, 'ShopClues'],
  [/\bpaytm\b/i, 'Paytm'],
  [/\bphonepe\b/i, 'PhonePe'],
  [/\bpepperfry\b/i, 'Pepperfry'],
  [/\bfirstcry\b/i, 'FirstCry'],
  [/\blenskart\b/i, 'Lenskart'],
  [/\bdecathlon\b/i, 'Decathlon'],
  [/\bikea\b/i, 'IKEA'],
  [/\bbajaj\s*markets\b|bajajfinservmarkets/i, 'Bajaj Markets'],
  [/\bgadgets\s*now\b|gadgetsnow/i, 'Gadgets Now'],
  [/\bfonezone\b/i, 'FoneZone'],
  [/\be2zstore\b/i, 'e2zSTORE'],
  [/\bkamal\s*imaging\b|kamalimaging/i, 'Kamal Imaging'],
  [/\bflipshope\b/i, 'Flipshope'],
  [/\bvlebazaar\b/i, 'vlebazaar'],
  [/\btitan\b/i, 'Titan'],
  [/\bfastrack\b/i, 'Fastrack'],
  [/\baliexpress\b/i, 'AliExpress'],
  [/\bwalmart\b/i, 'Walmart'],
  [/\bbest\s*buy\b|bestbuy/i, 'Best Buy'],
  [/\btarget\b/i, 'Target'],
];

const BRAND_ALIAS_RULES: [RegExp, string][] = [
  [/\bwestern\s*digital\b|\bwd\b/i, 'Western Digital'],
  [/\baudio[-\s]*technica\b/i, 'Audio-Technica'],
  [/\bboat\b/i, 'boAt'],
  [/\bapple\b/i, 'Apple'],
  [/\bsamsung\b/i, 'Samsung'],
  [/\boneplus\b/i, 'OnePlus'],
  [/\bgoogle\b|\bpixel\b/i, 'Google'],
  [/\bxiaomi\b|\bmi\b/i, 'Xiaomi'],
  [/\bredmi\b/i, 'Redmi'],
  [/\brealme\b/i, 'Realme'],
  [/\bmotorola\b|\bmoto\b/i, 'Motorola'],
  [/\bnothing\b/i, 'Nothing'],
  [/\biqoo\b/i, 'iQOO'],
  [/\bvivo\b/i, 'Vivo'],
  [/\boppo\b/i, 'Oppo'],
  [/\bpoco\b/i, 'Poco'],
  [/\bhonor\b/i, 'Honor'],
  [/\bhuawei\b/i, 'Huawei'],
  [/\bsony\b/i, 'Sony'],
  [/\bbose\b/i, 'Bose'],
  [/\bsennheiser\b/i, 'Sennheiser'],
  [/\bjbl\b/i, 'JBL'],
  [/\bbeats\b/i, 'Beats'],
  [/\bmarshall\b/i, 'Marshall'],
  [/\bnoise\b/i, 'Noise'],
  [/\bdell\b/i, 'Dell'],
  [/\bhp\b/i, 'HP'],
  [/\blenovo\b/i, 'Lenovo'],
  [/\basus\b/i, 'ASUS'],
  [/\bacer\b/i, 'Acer'],
  [/\bmsi\b/i, 'MSI'],
  [/\blg\b/i, 'LG'],
  [/\bbenq\b/i, 'BenQ'],
  [/\bgigabyte\b/i, 'Gigabyte'],
  [/\bgarmin\b/i, 'Garmin'],
  [/\bamazfit\b/i, 'Amazfit'],
  [/\bfitbit\b/i, 'Fitbit'],
  [/\bcanon\b/i, 'Canon'],
  [/\bnikon\b/i, 'Nikon'],
  [/\bfujifilm\b/i, 'Fujifilm'],
  [/\bgopro\b/i, 'GoPro'],
  [/\bdji\b/i, 'DJI'],
  [/\binsta360\b/i, 'Insta360'],
  [/\bnintendo\b/i, 'Nintendo'],
  [/\bplaystation\b|\bps5\b/i, 'PlayStation'],
  [/\bxbox\b/i, 'Xbox'],
  [/\bmicrosoft\b/i, 'Microsoft'],
  [/\bnvidia\b|\bgeforce\b/i, 'NVIDIA'],
  [/\bamd\b/i, 'AMD'],
  [/\bintel\b/i, 'Intel'],
  [/\banker\b/i, 'Anker'],
  [/\bsandisk\b/i, 'SanDisk'],
  [/\blogitech\b/i, 'Logitech'],
  [/\brazer\b/i, 'Razer'],
  [/\bkeychron\b/i, 'Keychron'],
  [/\bcorsair\b/i, 'Corsair'],
  [/\bbelkin\b/i, 'Belkin'],
  [/\bcrucial\b/i, 'Crucial'],
  [/\bseagate\b/i, 'Seagate'],
  [/\bspigen\b/i, 'Spigen'],
  [/\bzebronics\b/i, 'Zebronics'],
  [/\bportronics\b/i, 'Portronics'],
  [/\bugreen\b/i, 'Ugreen'],
];

function extractHostname(urlString?: string | null): string {
  const raw = String(urlString || '').trim();
  if (!raw) return '';
  try {
    return new URL(raw).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function getBrandLogo(brandName?: string | null): string | null {
  const norm = normalizeKey(brandName);
  if (!norm) return null;

  const exact = LOWER_BRAND_MAP.get(norm);
  if (exact) return exact;

  for (const [pattern, canonicalBrand] of BRAND_ALIAS_RULES) {
    if (pattern.test(norm)) {
      return BRAND_LOGO_PATHS[canonicalBrand] || null;
    }
  }
  return null;
}

export function getStoreLogo(
  storeName?: string | null,
  productUrl?: string | null
): string | null {
  const norm = normalizeKey(storeName);
  if (norm) {
    const exact = LOWER_STORE_MAP.get(norm);
    if (exact) return exact;

    for (const [pattern, canonicalStore] of STORE_ALIAS_RULES) {
      if (pattern.test(norm)) {
        return STORE_LOGO_PATHS[canonicalStore] || null;
      }
    }
  }

  const host = extractHostname(productUrl);
  if (host && !host.includes('google.')) {
    for (const [pattern, canonicalStore] of STORE_ALIAS_RULES) {
      if (pattern.test(host)) {
        return STORE_LOGO_PATHS[canonicalStore] || null;
      }
    }
  }

  // Brand D2C storefronts (e.g., Samsung.com, boat-lifestyle.com, Apple)
  if (norm) {
    const brandFallback = getBrandLogo(norm);
    if (brandFallback) return brandFallback;
  }

  return null;
}
