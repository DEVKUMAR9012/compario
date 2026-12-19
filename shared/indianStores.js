export const PRICE_FLOOR_RATIO = 0.55;
export const PRICE_CEILING_RATIO = 1.55;

export const TRUSTED_STORE = /amazon|flipkart|croma|reliance\s*digital|vijay\s*sales|tata\s*cliq|jiomart|poorvika|sangeetha|lotus\s*electronics/i;

export const STORE_SOURCE_PATTERNS = [
  [/\bboat(?:\s*lifestyle)?\b/i, 'boAt'],
  [/\bbig\s*basket\b|\bbigbasket\b/i, 'BigBasket'],
  [/\btitan\b/i, 'Titan'],
  [/\bamazon\b|amzn\./i, 'Amazon'],
  [/\bflipkart\b|fkrt\./i, 'Flipkart'],
  [/\bcroma\b/i, 'Croma'],
  [/\breliance\s*digital\b/i, 'Reliance Digital'],
  [/\bmyntra\b/i, 'Myntra'],
  [/\bajio\b/i, 'Ajio'],
  [/\btata\s*cliq\b/i, 'Tata Cliq'],
  [/\bvijay\s*sales\b/i, 'Vijay Sales'],
  [/\bjiomart\b/i, 'JioMart'],
  [/\bnykaa\b/i, 'Nykaa'],
  [/\bmeesho\b/i, 'Meesho'],
  [/\bsnapdeal\b/i, 'Snapdeal'],
  [/\bsangeetha\b/i, 'Sangeetha Mobiles'],
  [/\bpoorvika\b/i, 'Poorvika'],
  [/\btira\b/i, 'Tira'],
  [/\bhealthkart\b/i, 'HealthKart'],
  [/\b1mg\b|\btata\s*1mg\b/i, 'Tata 1mg'],
  [/\bpepperfry\b/i, 'Pepperfry'],
  [/\bikea\b/i, 'IKEA'],
  [/\bdecathlon\b/i, 'Decathlon'],
  [/\bblinkit\b/i, 'Blinkit'],
  [/\bzepto\b/i, 'Zepto'],
  [/\bswiggy\b/i, 'Swiggy Instamart'],
  [/\bfirstcry\b/i, 'FirstCry'],
  [/\blenskart\b/i, 'Lenskart'],
  [/\bwakefit\b/i, 'Wakefit'],
  [/\bcrossword\b/i, 'Crossword'],
  [/\bcardekho\b/i, 'CarDekho'],
  [/\bcarwale\b/i, 'CarWale'],
  [/\bbikewale\b/i, 'BikeWale'],
  [/\bbikedekho\b/i, 'BikeDekho'],
  [/\bzigwheels\b/i, 'ZigWheels'],
  [/\b91wheels\b/i, '91Wheels'],
  [/\bcars24\b/i, 'Cars24'],
  [/\bspinny\b/i, 'Spinny'],
  [/\bbajaao\b/i, 'Bajaao'],
  [/\bwooden\s*street\b|\bwoodenstreet\b/i, 'Wooden Street'],
  [/\burban\s*ladder\b|\burbanladder\b/i, 'Urban Ladder'],
  [/\bindiamart\b/i, 'IndiaMART'],
  [/\broyal\s*enfield\b/i, 'Royal Enfield'],
  [/\bmaruti\s*suzuki\b|\bmarutisuzuki\b/i, 'Maruti Suzuki'],
  [/\bhindustantimes\b/i, 'HT Auto'],
  [/\breliance\s*digital\b|reliancedigital/i, 'Reliance Digital'],
  [/\btata\s*cliq\b|tatacliq/i, 'Tata Cliq'],
  [/\bvijay\s*sales\b|vijaysales/i, 'Vijay Sales'],
  [/\bzepto/i, 'Zepto'],
  [/\bbigbasket\b/i, 'BigBasket'],
  [/\bzomato\b/i, 'Zomato'],
  [/\bebay\b/i, 'eBay'],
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
  [/\bbajaj\s*markets\b|bajajfinservmarkets/i, 'Bajaj Markets'],
  [/\bgadgets\s*now\b|gadgetsnow/i, 'Gadgets Now'],
  [/\bfonezone\b/i, 'FoneZone'],
  [/\be2zstore\b/i, 'e2zSTORE'],
  [/\bkamal\s*imaging\b|kamalimaging/i, 'Kamal Imaging'],
  [/\bflipshope\b/i, 'Flipshope'],
  [/\bvlebazaar\b/i, 'vlebazaar'],
  [/\bfastrack\b/i, 'Fastrack'],
  [/\baliexpress\b/i, 'AliExpress'],
  [/\bwalmart\b/i, 'Walmart'],
  [/\bbest\s*buy\b|bestbuy/i, 'Best Buy'],
  [/\btarget\b/i, 'Target'],
];

const TRUSTED_INDIAN_RETAILER_HOSTS = [
  /(^|\.)amazon\.in$/i,
  /(^|\.)flipkart\.com$/i,
  /(^|\.)croma\.com$/i,
  /(^|\.)reliancedigital\.in$/i,
  /(^|\.)vijaysales\.com$/i,
  /(^|\.)tatacliq\.com$/i,
  /(^|\.)jiomart\.com$/i,
  /(^|\.)poorvika\.com$/i,
  /(^|\.)sangeethamobiles\.com$/i,
  /(^|\.)lotuselectronics\.com$/i,
];

export function isExcludedInternationalDomain(rawUrl, storeName = '') {
  const cleanStore = String(storeName || '').trim().toLowerCase();
  if (
    cleanStore &&
    (/\bdesertcart\b/.test(cleanStore) ||
      /\bubuy\b/.test(cleanStore) ||
      /\bmygsm\b/.test(cleanStore) ||
      /\betoren\b/.test(cleanStore) ||
      /\.(ae|sa)\b/.test(cleanStore))
  ) {
    return true;
  }

  let host;
  try {
    host = new URL(String(rawUrl || '')).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return true;
  }

  return (
    host.endsWith('.ae') ||
    host.endsWith('.sa') ||
    /(^|\.)mygsm\.me$/.test(host) ||
    /(^|\.)etoren\.com$/.test(host) ||
    /(^|\.)desertcart\./.test(host) ||
    /(^|\.)ubuy\./.test(host)
  );
}

export function isTrustedStoreUrl(url) {
  try {
    const parsed = new URL(url);
    if (TRUSTED_INDIAN_RETAILER_HOSTS.some((pattern) => pattern.test(parsed.hostname))) return true;
    const host = parsed.hostname.toLowerCase();
    return (
      ((host === 'samsung.com' || host.endsWith('.samsung.com')) && /^\/in(?:\/|$)/i.test(parsed.pathname)) ||
      ((host === 'apple.com' || host.endsWith('.apple.com')) && /^\/in(?:\/|$)/i.test(parsed.pathname))
    );
  } catch {
    return false;
  }
}
