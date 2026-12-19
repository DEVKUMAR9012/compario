import { cleanText, parsePrice } from './indianPriceParser.js';
import { canonicalizeUrl, detectStore } from './storeRegistry.js';
import * as cheerio from 'cheerio';
import { ScrapeError } from './ssrfGuard.js';

function stripStoreTitleSuffix(title) {
  return cleanText(title)
    .replace(/\s*[:|-]\s*(Amazon\.in|Amazon\.com|Flipkart\.com|Flipkart|Croma|Reliance Digital|Myntra|Ajio|Tata CLiQ|JioMart|Vijay Sales|Nykaa|Snapdeal).*$/i, '')
    .replace(/^Buy\s+/i, '')
    .trim();
}

export function buildNormalizedName(title, brand = '') {
  let cleaned = cleanText(title)
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:with|free|limited|bank|exchange|offer|emi|new|latest)[^)]*\)/gi, ' ')
    .replace(/\b(?:with bank offer|limited time deal|free delivery|best price in india|online at best price|5g smartphone)\b/gi, ' ');

  const normBrand = cleanText(brand).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const tokens = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const result = [];
  if (normBrand) {
    for (const bt of normBrand.split(/\s+/)) {
      if (bt && !result.includes(bt)) result.push(bt);
    }
  }
  for (const t of tokens) {
    if (result[result.length - 1] === t) continue;
    if (normBrand && result.length <= normBrand.split(/\s+/).length && result.includes(t)) continue;
    result.push(t);
  }
  return result.slice(0, 12).join(' ').trim();
}

export function classifyCategory(title = '', url = '', contextText = '') {
  const text = `${title} ${url} ${contextText}`.toLowerCase();

  const rules = [
    {
      category: 'Accessories',
      pattern: /\b(chargers?|adapters?|power\s*banks?|usb[-\s]?c|hdmi|cables?|docks?|hubs?|cases?|covers?|tempered glass|screen guards?|mechanical keyboards?|gaming m(?:ouse|ice)|wireless m(?:ouse|ice)|portable ssds?|external ssds?|pen drives?|styluses)\b/,
    },
    {
      category: 'Tablets',
      pattern: /\b(ipads?|tablets?|galaxy tab|xiaomi pad|oneplus pad|lenovo tab|redmi pad|kindles?|e-?readers?|surface pro)\b/,
    },
    {
      category: 'Smart TVs',
      pattern: /\b(smart\s*tvs?|qled\s*tvs?|oled\s*tvs?|led\s*tvs?|4k\s*tvs?|google\s*tvs?|android\s*tvs?|televisions?|bravia|projectors?)\b/,
    },
    {
      category: 'Speakers & Audio',
      pattern: /\b(soundbars?|bluetooth speakers?|portable speakers?|party speakers?|home theatres?|subwoofers?|studio monitors?|echo dot|echo pop|alexa speakers?|marshall (?:emberton|acton|stanmore|willen)|jbl (?:flip|charge|boombox|partybox|go))\b/,
    },
    {
      category: 'PC Components',
      pattern: /\b(ryzen|intel core|processors?|cpus?|motherboards?|ddr[45]\s*ram|desktop ram|nvme|m\.2\s*ssd|internal ssds?|internal hdds?|power supply|smps|pc cabinets?|liquid coolers?|cpu coolers?|geforce|rtx\s*\d+|radeon|graphics cards?)\b/,
    },
    {
      category: 'Networking & Printers',
      pattern: /\b(wi-?fi\s*routers?|mesh wi-?fi|routers?|modems?|range extenders?|inktank|ecotank|laserjet|printers?|scanners?|webcams?|network switches?|nas drives?)\b/,
    },
    {
      category: 'Headphones',
      pattern: /\b(headphones?|earphones?|earbuds?|airpods|neckbands?|tws|headsets?|wh-?1000\w*|wf-?1000\w*|bose quietcomfort)\b/,
    },
    {
      category: 'Smartwatches',
      pattern: /\b(smartwatch(?:es)?|smart\s*watch(?:es)?|apple watch|galaxy watch|pixel watch|garmin|fitness bands?|amazfit)\b/,
    },
    {
      category: 'Laptops',
      pattern: /\b(laptops?|macbooks?|notebooks?|ultrabooks?|chromebooks?|thinkpad|ideapad|vivobook|zenbook|pavilion|inspiron|rog strix)\b/,
    },
    {
      category: 'Monitors',
      pattern: /\b(monitors?|ultrawides?|curved displays?|4k displays?|gaming displays?|ips panels?)\b/,
    },
    {
      category: 'Gaming',
      pattern: /\b(playstation|ps5|ps4|xbox|nintendo switch|steam deck|rog ally|gaming consoles?|dualsense|controllers?)\b/,
    },
    {
      category: 'Cameras',
      pattern: /\b(mirrorless|dslr|cameras?|gopro|insta360|action cams?|camcorders?|dji osmo|drones?|lenses?)\b/,
    },
    {
      category: 'Smartphones',
      pattern: /\b(iphones?|smartphones?|galaxy s\d+|galaxy a\d+|galaxy z|pixel \d+|oneplus \d+|oneplus nord|redmi|realme|poco|iqoo|vivo|oppo|nothing phone|motorola edge|moto g)\b/,
    },
    {
      category: 'Appliances',
      pattern: /\b(refrigerators?|double door fridge|washing\s*machines?|front load|top load|air\s*conditioners?|split\s*ac|inverter\s*ac|window\s*ac|dishwashers?|vacuum\s*cleaners?|robot\s*vacuums?|water\s*purifiers?|ro\s*purifiers?|air\s*purifiers?|geysers?|water heaters?|ceiling\s*fans?)\b/,
    },
    {
      category: 'Beauty',
      pattern: /\b(sunscreens?|moisturi[sz]ers?|face\s*serums?|niacinamide|vitamin\s*c\s*serum|face\s*wash(?:es)?|cleansers?|shampoos?|conditioners?|perfumes?|eau\s*de\s*parfum|deodorants?|trimmers?|beard\s*trimmers?|hair\s*dryers?|straighteners?|airwraps?|lipsticks?|foundations?|mascaras?|skincare|cosmetics?|body\s*lotions?|grooming\s*kits?)\b/,
    },
    {
      category: 'Books',
      pattern: /\b(paperbacks?|hardcovers?|atomic\s*habits|psychology\s*of\s*money|indian\s*polity|laxmikanth|ncert|novels?|fiction\s*books?|self[- ]help\s*books?|upsc|textbooks?|study\s*guides?|bestsellers?|stationery|fountain\s*pens?)\b/,
    },
    {
      category: 'Grocery',
      pattern: /\b(instant\s*coffee|coffee\s*powder|coffee\s*beans|nescafe|tata\s*tea|green\s*tea|almonds|cashews|walnuts|olive\s*oil|cooking\s*oil|mustard\s*oil|desi\s*ghee|basmati\s*rice|oats|muesli|peanut\s*butter|cornflakes|chocolates?|ferrero\s*rocher|detergents?|surf\s*excel|dishwash\s*gel|laundry\s*pods?|grocery)\b/,
    },
    {
      category: 'Sports',
      pattern: /\b(dumbbells?|barbells?|kettlebells?|treadmills?|exercise\s*bikes?|yoga\s*mats?|badminton\s*rackets?|shuttlecocks?|cricket\s*bats?|footballs?|basketballs?|bicycles?|mountain\s*bikes?|whey\s*protein|creatine|mass\s*gainer|skipping\s*ropes?|resistance\s*bands?|fitness\s*gear|sportswear)\b/,
    },
    {
      category: 'Fashion',
      pattern: /\b(t-?shirts?|polo\s*shirts?|shirts?|jeans|denim|trousers?|chinos|sneakers?|running\s*shoes?|casual\s*shoes?|formal\s*shoes?|shoes|sandals?|clogs?|crocs|loafers?|slippers?|kurtas?|kurtis?|sarees?|lehengas?|dresses|jackets?|hoodies?|sweatshirts?|apparel|footwear|handbags?|tote\s*bags?|backpacks?|luggage|suitcases?|sunglasses|belts|wallets?)\b/,
    },
    {
      category: 'Home & Kitchen',
      pattern: /\b(microwaves?|otg\s*ovens?|air\s*fryers?|mixer\s*grinders?|blenders?|juicers?|induction\s*cooktops?|rice\s*cookers?|coffee\s*makers?|pressure\s*cookers?|cookware|non-?stick\s*pans?|mattress(?:es)?|office\s*chairs?|study\s*desks?|study\s*tables?|recliners?|sofas?|wardrobes?)\b/,
    },
    {
      category: 'Bikes & Scooters',
      pattern: /\b(motorcycles?|motorbikes?|scooters?|scooty|two[- ]wheelers?|royal\s*enfield|hunter\s*350|classic\s*350|meteor\s*350|himalayan|bullet\s*350|yamaha\s*(?:r15|mt[- ]?15|fz)|ktm\s*(?:duke|rc)|bajaj\s*(?:pulsar|dominar|chetak)|tvs\s*(?:apache|jupiter|ntorq|raider|iqube)|honda\s*(?:activa|shine|cb\d+|sp\s*125)|hero\s*(?:splendor|xtreme|xoom)|ola\s*s1|ather\s*(?:450|rizta)|suzuki\s*(?:access|gixxer|burgman))\b/,
    },
    {
      category: 'Cars & Vehicles',
      pattern: /\b(cars?|suvs?|sedans?|hatchbacks?|ev\s*cars?|maruti\s*(?:suzuki\s*)?(?:swift|baleno|brezza|dzire|alto|wagonr|ertiga|fronx|grand\s*vitara)|hyundai\s*(?:creta|i20|verna|venue|exter)|tata\s*(?:punch|nexon|harrier|safari|altroz|tiago|curvv)|mahindra\s*(?:thar|scorpio|xuv\d*|bolero)|kia\s*(?:seltos|sonet|carens)|toyota\s*(?:fortuner|innova|hyryder)|honda\s*(?:city|amaze|elevate)|mg\s*(?:hector|comet|windsor)|skoda\s*(?:slavia|kushaq)|volkswagen\s*(?:virtus|taigun))\b/,
    },
    {
      category: 'Musical Instruments',
      pattern: /\b(guitars?|acoustic\s*guitars?|electric\s*guitars?|bass\s*guitars?|digital\s*pianos?|musical\s*keyboards?|ukuleles?|violins?|drum\s*kits?|cajons?|flutes?|harmoniums?|synthesizers?|studio\s*monitors?)\b/,
    },
  ];

  for (const rule of rules) {
    if (rule.pattern.test(text)) return rule.category;
  }
  return 'General';
}

function isAntiBotPage(html, title, statusCode = 200) {
  const lowerHtml = String(html || '').toLowerCase();
  const lowerTitle = String(title || '').toLowerCase();

  if (
    lowerHtml.includes('type the characters you see in this image') ||
    lowerHtml.includes('enter the characters you see below') ||
    lowerHtml.includes("sorry, we just need to make sure you're not a robot") ||
    lowerHtml.includes('api-services-support@amazon') ||
    lowerHtml.includes('cf-browser-verification') ||
    lowerHtml.includes('challenges.cloudflare.com') ||
    lowerTitle.includes('captcha') ||
    lowerTitle.includes('robot check') ||
    lowerTitle.includes('just a moment...') ||
    lowerTitle.includes('attention required!')
  ) {
    return true;
  }

  if ((statusCode === 403 || statusCode === 429) && !lowerHtml.includes('application/ld+json')) {
    return true;
  }
  return false;
}

// ─── JSON-LD EXTRACTION ──────────────────────────────────────────────────────
function isProductType(typeValue) {
  if (typeof typeValue === 'string') return typeValue.toLowerCase() === 'product';
  if (Array.isArray(typeValue)) {
    return typeValue.some((t) => typeof t === 'string' && t.toLowerCase() === 'product');
  }
  return false;
}

function findProductNode(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findProductNode(item);
      if (found) return found;
    }
    return null;
  }
  if (isProductType(node['@type'])) return node;
  if (Array.isArray(node['@graph'])) {
    const found = findProductNode(node['@graph']);
    if (found) return found;
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      const found = findProductNode(val);
      if (found) return found;
    }
  }
  return null;
}

function extractImagesFromJsonLd(imageField) {
  const out = [];
  const list = Array.isArray(imageField) ? imageField : [imageField];
  for (const item of list) {
    if (!item) continue;
    if (typeof item === 'string') out.push(item.trim());
    else if (typeof item === 'object') {
      const u = item.url || item.contentUrl || item['@id'];
      if (typeof u === 'string' && u.trim()) out.push(u.trim());
    }
  }
  return out.filter(Boolean);
}

function extractOfferFromJsonLd(offersField) {
  if (!offersField) return {};
  const list = Array.isArray(offersField) ? offersField : [offersField];
  const offer = list.find((o) => o && typeof o === 'object') || {};
  const nested = Array.isArray(offer.offers) ? offer.offers[0] || {} : {};
  const target = offer.price !== undefined || offer.lowPrice !== undefined ? offer : nested;

  const price = parsePrice(target.price ?? target.lowPrice ?? target.highPrice);
  const mrp = parsePrice(target.highPrice);
  const currency = typeof target.priceCurrency === 'string' ? target.priceCurrency.toUpperCase() : 'INR';
  const avail = String(target.availability || '').toLowerCase();
  const inStock = avail
    ? !avail.includes('outofstock') && !avail.includes('soldout') && !avail.includes('discontinued')
    : true;
  const seller =
    typeof target.seller === 'string'
      ? target.seller
      : typeof target.seller?.name === 'string'
        ? target.seller.name
        : '';

  return { price, mrp, currency, inStock, seller: cleanText(seller) };
}

function extractJsonLdLayer($) {
  let productNode = null;
  $('script[type="application/ld+json"]').each((_i, el) => {
    if (productNode) return;
    const raw = $(el).text().trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      productNode = findProductNode(parsed);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  });

  if (!productNode) return {};

  const title = cleanText(productNode.name);
  const brand = cleanText(
    typeof productNode.brand === 'string' ? productNode.brand : productNode.brand?.name
  );
  const images = extractImagesFromJsonLd(productNode.image);
  const offerData = extractOfferFromJsonLd(productNode.offers);
  const specs = {};

  if (Array.isArray(productNode.additionalProperty)) {
    for (const prop of productNode.additionalProperty) {
      if (Object.keys(specs).length >= 10) break;
      const k = cleanText(prop?.name);
      const v = cleanText(prop?.value);
      if (k && v && k.length <= 60 && v.length <= 150) {
        specs[k] = v;
      }
    }
  }

  return {
    title,
    brand,
    images,
    ...offerData,
    specs,
  };
}

// ─── STORE-SPECIFIC CSS EXTRACTION ───────────────────────────────────────────
function firstNonEmptyText($, selectors) {
  for (const sel of selectors) {
    const el = $(sel).first();
    const txt = cleanText(el.text());
    if (txt) return txt;
  }
  return '';
}

function firstValidPrice($, selectors) {
  for (const sel of selectors) {
    const nodes = $(sel);
    for (let i = 0; i < nodes.length; i += 1) {
      const p = parsePrice($(nodes[i]).text() || $(nodes[i]).attr('content'));
      if (p !== null) return p;
    }
  }
  return null;
}

function extractTableSpecs($, rowSelectors, specs) {
  for (const sel of rowSelectors) {
    $(sel).each((_i, row) => {
      if (Object.keys(specs).length >= 10) return;
      const cells = $(row).find('th, td');
      if (cells.length >= 2) {
        const key = cleanText($(cells[0]).text()).replace(/:$/, '');
        const val = cleanText($(cells[1]).text());
        if (key && val && key.length <= 60 && val.length <= 150 && !specs[key]) {
          specs[key] = val;
        }
      }
    });
  }
}

function extractStoreLayer($, store) {
  const specs = {};
  let title = '';
  let price = null;
  let mrp = null;
  let brand = '';
  let seller = '';
  let inStock = true;
  const images = [];

  if (store === 'Amazon') {
    title = firstNonEmptyText($, ['#productTitle', 'h1#title span', 'h1#title']);
    price = firstValidPrice($, [
      '#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen',
      '#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price) .a-offscreen',
      '.priceToPay .a-offscreen',
      '.a-price:not(.a-text-price) .a-offscreen',
      '.a-price:not(.a-text-price) .a-price-whole',
      '#priceblock_ourprice',
      '#priceblock_dealprice',
      '#priceblock_saleprice',
    ]);
    mrp = firstValidPrice($, [
      '.basisPrice .a-text-price .a-offscreen',
      '.a-text-price .a-offscreen',
      '#priceblock_strikeprice',
    ]);

    const imgEl = $('#landingImage, #imgBlkFront, .imgTagWrapper img').first();
    const imgUrl = imgEl.attr('data-old-hires') || imgEl.attr('src');
    if (imgUrl) images.push(imgUrl.trim());

    const byline = firstNonEmptyText($, ['#bylineInfo', 'tr.po-brand td.a-span9']);
    brand = byline
      .replace(/^Visit the\s+/i, '')
      .replace(/\s+Store$/i, '')
      .replace(/^Brand:\s*/i, '')
      .trim();

    seller = firstNonEmptyText($, ['#sellerProfileTriggerId', '#merchant-info']);
    const availText = firstNonEmptyText($, ['#availability span', '#outOfStock']).toLowerCase();
    if (availText && (availText.includes('currently unavailable') || availText.includes('out of stock'))) {
      inStock = false;
    }

    extractTableSpecs(
      $,
      [
        '#productDetails_techSpec_section_1 tr',
        '#productDetails_detailBullets_sections1 tr',
        'table.a-keyvalue tr',
        'table.a-normal tr',
      ],
      specs
    );
    if (Object.keys(specs).length === 0) {
      $('#feature-bullets li span.a-list-item').each((idx, el) => {
        if (Object.keys(specs).length >= 6) return;
        const bullet = cleanText($(el).text());
        if (bullet && bullet.length <= 150) {
          specs[`Highlight ${idx + 1}`] = bullet;
        }
      });
    }
  } else if (store === 'Flipkart') {
    title = firstNonEmptyText($, ['span.VU-ZEz', 'span.B_NuCI', 'h1._6EBuvT', 'h1']);
    price = firstValidPrice($, ['div.Nx9bqj.CxhGGd', 'div.Nx9bqj', 'div._30jeq3._16Jk6d', 'div._30jeq3']);
    mrp = firstValidPrice($, ['div.yRaY8j', 'div._3I9_wc._2p6lqe']);
    const imgUrl = $('img.DByuf4, img._0DkuPH, img._396cs4').first().attr('src');
    if (imgUrl) images.push(imgUrl.trim());
    seller = firstNonEmptyText($, ['#sellerName span']);
    const bodyText = cleanText($('body').text()).toLowerCase();
    if (bodyText.includes('currently out of stock') || bodyText.includes('sold out')) {
      inStock = false;
    }
    extractTableSpecs($, ['table._0ZhAN9 tr', 'div._1UhVsV tr', 'table tr'], specs);
  } else if (store === 'Croma') {
    title = firstNonEmptyText($, ['h1.pd-title', 'h1']);
    price = firstValidPrice($, ['.new-price .amount', '[data-testid="new-price"]', '.pdp-price']);
    mrp = firstValidPrice($, ['.old-price .amount']);
    const imgUrl = $('.pdp-gallery img, .product-image img').first().attr('src');
    if (imgUrl) images.push(imgUrl.trim());
    extractTableSpecs($, ['.cp-specification tr', 'table tr'], specs);
  } else if (store === 'Reliance Digital') {
    title = firstNonEmptyText($, ['h1.pdp__title', 'h1']);
    price = firstValidPrice($, ['.pdp__offerPrice', '.OfferPrice', '[itemprop="price"]']);
    mrp = firstValidPrice($, ['.pdp__mrpPrice']);
    const imgUrl = $('.pdp__main-image img, img.pdp-image').first().attr('src');
    if (imgUrl) images.push(imgUrl.trim());
    extractTableSpecs($, ['.pdp__specification tr', 'table tr'], specs);
  } else if (store === 'Myntra') {
    title = firstNonEmptyText($, ['h1.pdp-name', 'h1.pdp-title', 'h1']);
    brand = firstNonEmptyText($, ['h1.pdp-title']);
    price = firstValidPrice($, ['.pdp-price strong', '.pdp-price']);
    mrp = firstValidPrice($, ['.pdp-mrp s', '.pdp-mrp']);
    const imgUrl = $('.image-grid-image').first().attr('style')?.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
    if (imgUrl) images.push(imgUrl.trim());
  } else {
    title = firstNonEmptyText($, ['h1[itemprop="name"]', 'h1.product-title', 'h1']);
    price = firstValidPrice($, ['[itemprop="price"]', '.product-price', '.price']);
    extractTableSpecs($, ['table tr'], specs);
  }

  return { title, price, mrp, brand, seller, inStock, images, specs };
}

// ─── META / OPENGRAPH EXTRACTION ─────────────────────────────────────────────
function extractMetaLayer($) {
  const title = stripStoreTitleSuffix(
    $('meta[property="og:title"]').attr('content') ||
      $('meta[name="twitter:title"]').attr('content') ||
      $('title').text()
  );

  const ogImage =
    $('meta[property="og:image"]').attr('content') ||
    $('meta[name="twitter:image"]').attr('content') ||
    '';

  const price =
    parsePrice($('meta[property="product:price:amount"]').attr('content')) ||
    parsePrice($('meta[property="og:price:amount"]').attr('content')) ||
    parsePrice($('meta[itemprop="price"]').attr('content'));

  const currency = cleanText(
    $('meta[property="product:price:currency"]').attr('content') ||
      $('meta[property="og:price:currency"]').attr('content') ||
      'INR'
  ).toUpperCase();

  const brand = cleanText(
    $('meta[property="product:brand"]').attr('content') ||
      $('meta[itemprop="brand"]').attr('content')
  );

  return {
    title,
    images: ogImage ? [ogImage.trim()] : [],
    price,
    currency: currency || 'INR',
    brand,
  };
}

export function extractSpecsFromTitle(title = '', _category = '') {
  const raw = cleanText(title);
  if (!raw) return {};

  const out = {};

  // Match paired RAM + Storage (e.g., "8GB + 128GB", "16GB RAM, 512GB SSD")
  const ramExplicit = raw.match(/\b(\d{1,2})\s*GB\s*(?:RAM|Memory|Unified Memory)\b/i);
  const ramPlusMatch = raw.match(/\b(\d{1,2})\s*GB\s*[+/]\s*(\d{2,4}\s*(?:GB|TB))\b/i);
  if (ramExplicit) {
    out.RAM = `${ramExplicit[1]} GB`;
  } else if (ramPlusMatch) {
    out.RAM = `${ramPlusMatch[1]} GB`;
    out.Storage = ramPlusMatch[2].replace(/^(\d+)\s*(GB|TB)$/i, (_, n, u) => `${n} ${u.toUpperCase()}`);
  }

  if (!out.Storage) {
    const storageMatches = Array.from(raw.matchAll(/\b(64|128|256|512|1024)\s*GB\b|\b(1|2|4)\s*TB\b/gi));
    if (storageMatches.length > 0) {
      const m = storageMatches[storageMatches.length - 1];
      out.Storage = m[0].replace(/^(\d+)\s*(GB|TB)$/i, (_, n, u) => `${n} ${u.toUpperCase()}`);
    }
  }

  // Screen / Display size e.g. 6.7-inch, 27", 15.6 inch
  const displayMatch = raw.match(/\b(\d{1,2}(?:\.\d{1,2})?)\s*(?:-?\s*inch(?:es)?|"|”)\b/i);
  if (displayMatch) {
    out.Display = `${displayMatch[1]}"`;
  }

  // Resolution e.g. 4K UHD, QHD+, FHD+, Full HD
  const resMatch = raw.match(/\b(4K\s*UHD|4K|UHD|WQHD\+?|QHD\+?|FHD\+?|Full\s*HD|Retina|Liquid Retina|Super Retina XDR|AMOLED|LTPO AMOLED|OLED|IPS)\b/i);
  if (resMatch) {
    out.Display = out.Display ? `${out.Display} ${resMatch[1]}` : resMatch[1];
  }

  // Refresh Rate
  const hzMatch = raw.match(/\b(60|90|120|144|165|180|240)\s*Hz\b/i);
  if (hzMatch) {
    out['Refresh Rate'] = `${hzMatch[1]}Hz`;
  }

  // Chipset / Processor
  const cpuMatch = raw.match(
    /\b(Apple\s*M[1-5](?:\s*(?:Pro|Max|Ultra))?|A1[4-9]\s*(?:Pro\s*)?Bionic|Snapdragon\s+[4678]\s*(?:s\s*)?Gen\s*\d+|Snapdragon\s+\d{3}|Exynos\s+\d{4}[a-z]?|MediaTek\s+Dimensity\s+\d{3,4}[a-z0-9\s]*|Dimensity\s+\d{3,4}[a-z]?|Intel\s*Core\s*(?:Ultra\s*\d+|i[3579](?:-\d{4,5}[A-Z]*)?)|AMD\s*Ryzen\s*[3579]\s*(?:\d{4}[A-Z]*)?)\b/i
  );
  if (cpuMatch) {
    out.Processor = cleanText(cpuMatch[1]);
  }

  // Battery mAh / Hours
  const batteryMah = raw.match(/\b([3-9]\d{3})\s*mAh\b/i);
  const batteryHr = raw.match(/\b(\d{1,3})\s*(?:Hrs?|Hours?)\s*(?:Playback|Battery|Backup)?\b/i);
  if (batteryMah) {
    out.Battery = `${batteryMah[1]} mAh`;
  } else if (batteryHr && Number(batteryHr[1]) <= 120) {
    out.Battery = `${batteryHr[1]} Hours`;
  }

  // Connectivity
  const connTokens = [];
  if (/\b5G\b/i.test(raw)) connTokens.push('5G');
  const btMatch = raw.match(/\bBluetooth\s*(?:v?\d(?:\.\d)?)?\b/i);
  if (btMatch) connTokens.push(cleanText(btMatch[0]));
  if (/\bANC\b|Active Noise Cancel/i.test(raw)) connTokens.push('Active Noise Cancellation');
  if (connTokens.length > 0) {
    out.Connectivity = connTokens.join(', ');
  }

  return out;
}

function extractBankOffers($, store) {
  const containers =
    store === 'Amazon'
      ? '#itembox-InstantBankDiscount, #sopp_feature_div, #promoPriceBlockMessage_feature_div, #tradeInInstantSavings'
      : store === 'Flipkart'
        ? '._3j4Zjq, .k91u4s, .I\\+eqAE'
        : '.bank-offer, .offer-list li';

  const seen = new Set();
  const offers = [];
  $(containers).each((_i, el) => {
    if (offers.length >= 4) return;
    const txt = cleanText($(el).text());
    if (!txt || txt.length < 12 || txt.length > 220) return;
    if (!/\b(HDFC|ICICI|SBI|Axis|Kotak|Citibank|HSBC|RBL|American Express|Bank|EMI|Exchange|SuperCoin|Cashback)\b/i.test(txt)) {
      return;
    }
    const bankMatch = txt.match(/\b(HDFC|ICICI|SBI|Axis|Kotak|HSBC|OneCard|No-Cost EMI|Exchange)\b/i);
    const amountMatch = txt.match(/(?:₹|rs\.?|inr)\s*([\d,]+)/i);
    const discountValue = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : 0;
    const key = txt.slice(0, 80).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    offers.push({
      bank: bankMatch ? bankMatch[1] : store,
      title: txt.slice(0, 140),
      discountText: discountValue > 0 ? `-₹${discountValue.toLocaleString('en-IN')}` : '',
      discountValue: Number.isFinite(discountValue) && discountValue > 0 && discountValue <= 50000 ? discountValue : 0,
      maxDiscount: 0,
    });
  });
  return offers;
}

// ─── PUBLIC EXTRACTION & SCRAPING API ────────────────────────────────────────
export function parseProductHtml(html, finalUrl, statusCode = 200) {
  const canonicalUrl = canonicalizeUrl(finalUrl);
  const store = detectStore(canonicalUrl);
  const $ = cheerio.load(String(html || ''));
  const docTitle = cleanText($('title').text());

  if (isAntiBotPage(html, docTitle, statusCode)) {
    throw new ScrapeError(
      `${store} blocked automated access with an anti-bot or CAPTCHA check.`,
      'SCRAPE_BLOCKED',
      422,
      { store, canonicalUrl }
    );
  }

  const jsonLd = extractJsonLdLayer($);
  const storeCss = extractStoreLayer($, store);
  const meta = extractMetaLayer($);

  const title = stripStoreTitleSuffix(jsonLd.title || storeCss.title || meta.title);
  const price = jsonLd.price ?? storeCss.price ?? meta.price;
  const mrpCandidate = jsonLd.mrp ?? storeCss.mrp;
  const mrp = mrpCandidate && price && mrpCandidate > price ? mrpCandidate : undefined;
  const brand = cleanText(jsonLd.brand || storeCss.brand || meta.brand);
  const currency = jsonLd.currency || meta.currency || 'INR';
  const inStock = jsonLd.inStock !== undefined ? jsonLd.inStock : storeCss.inStock;
  const seller = cleanText(jsonLd.seller || storeCss.seller);

  const imageSet = new Set([
    ...(jsonLd.images || []),
    ...(storeCss.images || []),
    ...(meta.images || []),
  ]);
  const images = Array.from(imageSet).filter((u) => /^https?:\/\//i.test(u));
  const image = images[0] || '';

  const breadcrumbs = cleanText(
    $('#wayfinding-breadcrumbs_feature_div, .breadcrumb, nav[aria-label="breadcrumb"]').text()
  );
  const category = classifyCategory(title, canonicalUrl, breadcrumbs);
  const normalizedName = buildNormalizedName(title, brand);

  const rawSpecs = { ...(storeCss.specs || {}), ...(jsonLd.specs || {}) };
  const titleSpecs = extractSpecsFromTitle(title, category);
  const hasStorageKey = Object.keys(rawSpecs).some((k) => /storage/i.test(k));
  const hasRamKey = Object.keys(rawSpecs).some((k) => /\bram\b|\bmemory\b/i.test(k) && !/storage/i.test(k));
  for (const [k, v] of Object.entries(titleSpecs)) {
    if (k === 'Storage' && hasStorageKey) continue;
    if (k === 'RAM' && hasRamKey) continue;
    if (!rawSpecs[k]) {
      rawSpecs[k] = v;
    }
  }
  const cappedSpecs = Object.fromEntries(Object.entries(rawSpecs).slice(0, 12));
  const bankOffers = extractBankOffers($, store);

  if (!title || !Number.isFinite(price) || price <= 0) {
    throw new ScrapeError(
      `Could not extract product price from ${store}. The page may be dynamic or blocked.`,
      'PRICE_NOT_FOUND',
      422,
      { store, canonicalUrl }
    );
  }

  return {
    title,
    normalizedName,
    brand,
    category,
    image,
    images,
    specs: cappedSpecs,
    ...(mrp ? { mrp } : {}),
    ...(bankOffers.length > 0 ? { bankOffers } : {}),
    listing: {
      store,
      url: canonicalUrl,
      canonicalUrl,
      price,
      ...(mrp ? { mrp } : {}),
      currency,
      inStock,
      seller,
      shipping: '',
      lastCheckedAt: new Date(),
    },
  };
}
