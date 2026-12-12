import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const LOGOS_DIR = path.join(ROOT_DIR, 'public', 'images', 'logos');
const STORES_DIR = path.join(LOGOS_DIR, 'stores');
const BRANDS_DIR = path.join(LOGOS_DIR, 'brands');

// Stores, marketplaces, quick-commerce, and retail apps (present in Compario + future Indian commerce)
const STORE_ENTRIES = [
  { name: 'Amazon', slug: 'amazon', domain: 'amazon.in', wikimedia: 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Amazon_logo.svg' },
  { name: 'Flipkart', slug: 'flipkart', domain: 'flipkart.com', wikimedia: 'https://upload.wikimedia.org/wikipedia/commons/e/e5/Flipkart_logo_%282026%29.svg', simpleIcon: 'flipkart' },
  { name: 'Croma', slug: 'croma', domain: 'croma.com' },
  { name: 'Reliance Digital', slug: 'reliance-digital', domain: 'reliancedigital.in', wikimedia: 'https://upload.wikimedia.org/wikipedia/commons/a/ad/Reliance_Digital.svg' },
  { name: 'Myntra', slug: 'myntra', domain: 'myntra.com' },
  { name: 'Ajio', slug: 'ajio', domain: 'ajio.com' },
  { name: 'Tata Cliq', slug: 'tata-cliq', domain: 'tatacliq.com' },
  { name: 'Vijay Sales', slug: 'vijay-sales', domain: 'vijaysales.com' },
  { name: 'JioMart', slug: 'jiomart', domain: 'jiomart.com' },
  { name: 'Nykaa', slug: 'nykaa', domain: 'nykaa.com' },
  { name: 'Meesho', slug: 'meesho', domain: 'meesho.com' },
  { name: 'Snapdeal', slug: 'snapdeal', domain: 'snapdeal.com' },
  { name: 'Blinkit', slug: 'blinkit', domain: 'blinkit.com', wikimedia: 'https://upload.wikimedia.org/wikipedia/commons/2/2f/Blinkit-yellow-app-icon.svg' },
  { name: 'Zepto', slug: 'zepto', domain: 'zeptonow.com' },
  { name: 'BigBasket', slug: 'bigbasket', domain: 'bigbasket.com' },
  { name: 'Swiggy Instamart', slug: 'swiggy', domain: 'swiggy.com', simpleIcon: 'swiggy' },
  { name: 'Zomato', slug: 'zomato', domain: 'zomato.com', simpleIcon: 'zomato' },
  { name: 'eBay', slug: 'ebay', domain: 'ebay.com', wikimedia: 'https://upload.wikimedia.org/wikipedia/commons/1/1b/EBay_logo.svg', simpleIcon: 'ebay' },
  { name: 'Poorvika', slug: 'poorvika', domain: 'poorvika.com' },
  { name: 'Sangeetha Mobiles', slug: 'sangeetha-mobiles', domain: 'sangeethamobiles.com' },
  { name: 'Lotus Electronics', slug: 'lotus-electronics', domain: 'lotuselectronics.com' },
  { name: 'Darling Retail', slug: 'darling-retail', domain: 'darlingretail.com' },
  { name: 'PrimeABGB', slug: 'primeabgb', domain: 'primeabgb.com' },
  { name: 'MDComputers', slug: 'mdcomputers', domain: 'mdcomputers.in' },
  { name: 'Theitdepot', slug: 'theitdepot', domain: 'theitdepot.com' },
  { name: 'Vedant Computers', slug: 'vedant-computers', domain: 'vedantcomputers.com' },
  { name: 'GameLoot', slug: 'gameloot', domain: 'gameloot.in' },
  { name: 'Desertcart', slug: 'desertcart', domain: 'desertcart.in' },
  { name: 'Ubuy', slug: 'ubuy', domain: 'ubuy.co.in' },
  { name: 'ShopClues', slug: 'shopclues', domain: 'shopclues.com' },
  { name: 'Paytm', slug: 'paytm', domain: 'paytm.com', simpleIcon: 'paytm' },
  { name: 'PhonePe', slug: 'phonepe', domain: 'phonepe.com', simpleIcon: 'phonepe' },
  { name: 'Pepperfry', slug: 'pepperfry', domain: 'pepperfry.com' },
  { name: 'FirstCry', slug: 'firstcry', domain: 'firstcry.com' },
  { name: 'Lenskart', slug: 'lenskart', domain: 'lenskart.com' },
  { name: 'Decathlon', slug: 'decathlon', domain: 'decathlon.in' },
  { name: 'IKEA', slug: 'ikea', domain: 'ikea.com', simpleIcon: 'ikea' },
  { name: 'Bajaj Markets', slug: 'bajaj-markets', domain: 'bajajfinservmarkets.in' },
  { name: 'Gadgets Now', slug: 'gadgets-now', domain: 'gadgetsnow.com' },
  { name: 'FoneZone', slug: 'fonezone', domain: 'fonezone.com' },
  { name: 'e2zSTORE', slug: 'e2zstore', domain: 'e2zstore.com' },
  { name: 'Sahu Infotech', slug: 'sahu-infotech', domain: 'sahuinfotech.com' },
  { name: 'Kamal Imaging', slug: 'kamal-imaging', domain: 'kamalimaging.com' },
  { name: 'Flipshope', slug: 'flipshope', domain: 'flipshope.com' },
  { name: 'vlebazaar', slug: 'vlebazaar', domain: 'vlebazaar.in' },
  { name: 'Titan', slug: 'titan', domain: 'titan.co.in' },
  { name: 'Fastrack', slug: 'fastrack', domain: 'fastrack.in' },
  { name: 'AliExpress', slug: 'aliexpress', domain: 'aliexpress.com', simpleIcon: 'aliexpress' },
  { name: 'Walmart', slug: 'walmart', domain: 'walmart.com', simpleIcon: 'walmart' },
  { name: 'Best Buy', slug: 'best-buy', domain: 'bestbuy.com', simpleIcon: 'bestbuy' },
  { name: 'Target', slug: 'target', domain: 'target.com', simpleIcon: 'target' },
];

// Tech, smartphone, audio, laptop, gaming, camera, and accessory companies (present + future)
const BRAND_ENTRIES = [
  { name: 'Apple', slug: 'apple', domain: 'apple.com', simpleIcon: 'apple' },
  { name: 'Samsung', slug: 'samsung', domain: 'samsung.com', simpleIcon: 'samsung' },
  { name: 'OnePlus', slug: 'oneplus', domain: 'oneplus.in', simpleIcon: 'oneplus' },
  { name: 'Google', slug: 'google', domain: 'store.google.com', simpleIcon: 'google' },
  { name: 'Xiaomi', slug: 'xiaomi', domain: 'mi.com', simpleIcon: 'xiaomi' },
  { name: 'Redmi', slug: 'redmi', domain: 'mi.com', simpleIcon: 'xiaomi' },
  { name: 'Realme', slug: 'realme', domain: 'realme.com' },
  { name: 'Motorola', slug: 'motorola', domain: 'motorola.in', simpleIcon: 'motorola' },
  { name: 'Nothing', slug: 'nothing', domain: 'nothing.tech', simpleIcon: 'nothing' },
  { name: 'iQOO', slug: 'iqoo', domain: 'iqoo.com' },
  { name: 'Vivo', slug: 'vivo', domain: 'vivo.com', simpleIcon: 'vivo' },
  { name: 'Oppo', slug: 'oppo', domain: 'oppo.com', simpleIcon: 'oppo' },
  { name: 'Poco', slug: 'poco', domain: 'po.co' },
  { name: 'Honor', slug: 'honor', domain: 'honor.com', simpleIcon: 'honor' },
  { name: 'Huawei', slug: 'huawei', domain: 'huawei.com', simpleIcon: 'huawei' },
  { name: 'Sony', slug: 'sony', domain: 'sony.co.in', simpleIcon: 'sony' },
  { name: 'Bose', slug: 'bose', domain: 'boseindia.com', simpleIcon: 'bose' },
  { name: 'Sennheiser', slug: 'sennheiser', domain: 'sennheiser-hearing.com', simpleIcon: 'sennheiser' },
  { name: 'JBL', slug: 'jbl', domain: 'jbl.com', simpleIcon: 'jbl' },
  { name: 'Audio-Technica', slug: 'audio-technica', domain: 'audio-technica.com', simpleIcon: 'audiotechnica' },
  { name: 'Beats', slug: 'beats', domain: 'beatsbydre.com', simpleIcon: 'beatsbydre' },
  { name: 'Marshall', slug: 'marshall', domain: 'marshall.com' },
  { name: 'boAt', slug: 'boat', domain: 'boat-lifestyle.com' },
  { name: 'Noise', slug: 'noise', domain: 'gonoise.com' },
  { name: 'Dell', slug: 'dell', domain: 'dell.com', simpleIcon: 'dell' },
  { name: 'HP', slug: 'hp', domain: 'hp.com', simpleIcon: 'hp' },
  { name: 'Lenovo', slug: 'lenovo', domain: 'lenovo.com', simpleIcon: 'lenovo' },
  { name: 'ASUS', slug: 'asus', domain: 'asus.com', simpleIcon: 'asus' },
  { name: 'Acer', slug: 'acer', domain: 'acer.com', simpleIcon: 'acer' },
  { name: 'MSI', slug: 'msi', domain: 'msi.com', simpleIcon: 'msi' },
  { name: 'LG', slug: 'lg', domain: 'lg.com', simpleIcon: 'lg' },
  { name: 'BenQ', slug: 'benq', domain: 'benq.com', simpleIcon: 'benq' },
  { name: 'Gigabyte', slug: 'gigabyte', domain: 'gigabyte.com', simpleIcon: 'gigabyte' },
  { name: 'Garmin', slug: 'garmin', domain: 'garmin.com', simpleIcon: 'garmin' },
  { name: 'Amazfit', slug: 'amazfit', domain: 'amazfit.com', simpleIcon: 'amazfit' },
  { name: 'Fitbit', slug: 'fitbit', domain: 'fitbit.com', simpleIcon: 'fitbit' },
  { name: 'Canon', slug: 'canon', domain: 'canon.co.in', simpleIcon: 'canon' },
  { name: 'Nikon', slug: 'nikon', domain: 'nikon.co.in', simpleIcon: 'nikon' },
  { name: 'Fujifilm', slug: 'fujifilm', domain: 'fujifilm.com', simpleIcon: 'fujifilm' },
  { name: 'GoPro', slug: 'gopro', domain: 'gopro.com', simpleIcon: 'gopro' },
  { name: 'DJI', slug: 'dji', domain: 'dji.com', simpleIcon: 'dji' },
  { name: 'Insta360', slug: 'insta360', domain: 'insta360.com', simpleIcon: 'insta360' },
  { name: 'Nintendo', slug: 'nintendo', domain: 'nintendo.com', simpleIcon: 'nintendo' },
  { name: 'PlayStation', slug: 'playstation', domain: 'playstation.com', simpleIcon: 'playstation' },
  { name: 'Xbox', slug: 'xbox', domain: 'xbox.com', simpleIcon: 'xbox' },
  { name: 'Microsoft', slug: 'microsoft', domain: 'microsoft.com' },
  { name: 'NVIDIA', slug: 'nvidia', domain: 'nvidia.com', simpleIcon: 'nvidia' },
  { name: 'AMD', slug: 'amd', domain: 'amd.com', simpleIcon: 'amd' },
  { name: 'Intel', slug: 'intel', domain: 'intel.com', simpleIcon: 'intel' },
  { name: 'Anker', slug: 'anker', domain: 'anker.com', simpleIcon: 'anker' },
  { name: 'SanDisk', slug: 'sandisk', domain: 'sandisk.com', simpleIcon: 'sandisk' },
  { name: 'Logitech', slug: 'logitech', domain: 'logitech.com', simpleIcon: 'logitech' },
  { name: 'Razer', slug: 'razer', domain: 'razer.com', simpleIcon: 'razer' },
  { name: 'Keychron', slug: 'keychron', domain: 'keychron.com' },
  { name: 'Corsair', slug: 'corsair', domain: 'corsair.com', simpleIcon: 'corsair' },
  { name: 'Belkin', slug: 'belkin', domain: 'belkin.com' },
  { name: 'Crucial', slug: 'crucial', domain: 'crucial.com', simpleIcon: 'crucial' },
  { name: 'Western Digital', slug: 'western-digital', domain: 'westerndigital.com', simpleIcon: 'westerndigital' },
  { name: 'Seagate', slug: 'seagate', domain: 'seagate.com', simpleIcon: 'seagate' },
  { name: 'Zotac', slug: 'zotac', domain: 'zotac.com' },
  { name: 'Spigen', slug: 'spigen', domain: 'spigen.com' },
  { name: 'Zebronics', slug: 'zebronics', domain: 'zebronics.com' },
  { name: 'Portronics', slug: 'portronics', domain: 'portronics.com' },
  { name: 'Ugreen', slug: 'ugreen', domain: 'ugreen.com' },
];

const HEADERS = {
  'User-Agent': 'ComparioLogoSync/1.0 (+https://github.com/DEVKUMAR9012/compario)',
  Accept: 'image/svg+xml,image/png,image/webp,image/x-icon,*/*;q=0.8',
};

function detectAssetType(buffer, contentType = '') {
  if (!buffer || buffer.length < 40) return null;
  const ct = String(contentType).toLowerCase();

  // Check SVG text safely
  const headText = buffer.subarray(0, 512).toString('utf8').trimStart();
  if (headText.includes('<svg') && !headText.toLowerCase().includes('<html')) {
    return 'svg';
  }

  // PNG magic bytes: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  // ICO: 00 00 01 00
  if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
    return 'ico';
  }
  if (ct.includes('svg') && headText.includes('<svg')) return 'svg';
  return null;
}

async function fetchAsset(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: controller.signal, redirect: 'follow' });
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    const ext = detectAssetType(buf, res.headers.get('content-type') || '');
    if (!ext) return null;
    return { buf, ext };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function downloadEntry(entry, targetDir, publicPrefix) {
  const candidates = [];
  if (entry.wikimedia) candidates.push(entry.wikimedia);
  if (entry.simpleIcon) candidates.push(`https://cdn.simpleicons.org/${entry.simpleIcon}`);
  if (entry.domain) {
    candidates.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(entry.domain)}&sz=128`);
    candidates.push(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(entry.domain)}.ico`);
    candidates.push(`https://${entry.domain}/favicon.ico`);
    candidates.push(`https://www.${entry.domain}/favicon.ico`);
  }

  for (const url of candidates) {
    const asset = await fetchAsset(url);
    if (!asset) continue;

    // Remove older variants with different extensions if regenerating
    for (const oldExt of ['svg', 'png', 'webp', 'jpg', 'ico']) {
      if (oldExt !== asset.ext) {
        await fs.rm(path.join(targetDir, `${entry.slug}.${oldExt}`), { force: true }).catch(() => {});
      }
    }

    const fileName = `${entry.slug}.${asset.ext}`;
    await fs.writeFile(path.join(targetDir, fileName), asset.buf);
    return {
      name: entry.name,
      slug: entry.slug,
      domain: entry.domain || '',
      path: `${publicPrefix}/${fileName}`,
      ext: asset.ext,
      bytes: asset.buf.length,
    };
  }

  return null;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  async function next() {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => next()));
  return results;
}

async function main() {
  await fs.mkdir(STORES_DIR, { recursive: true });
  await fs.mkdir(BRANDS_DIR, { recursive: true });

  console.log(`⬇️  Downloading ${STORE_ENTRIES.length} store/app logos and ${BRAND_ENTRIES.length} brand logos...`);

  const storeResults = await runPool(STORE_ENTRIES, 6, (entry) =>
    downloadEntry(entry, STORES_DIR, '/images/logos/stores')
  );
  const brandResults = await runPool(BRAND_ENTRIES, 6, (entry) =>
    downloadEntry(entry, BRANDS_DIR, '/images/logos/brands')
  );

  const storesMap = {};
  const failedStores = [];
  storeResults.forEach((res, i) => {
    const entry = STORE_ENTRIES[i];
    if (res) {
      storesMap[entry.name] = res.path;
    } else {
      failedStores.push(entry.name);
    }
  });

  const brandsMap = {};
  const failedBrands = [];
  brandResults.forEach((res, i) => {
    const entry = BRAND_ENTRIES[i];
    if (res) {
      brandsMap[entry.name] = res.path;
    } else {
      failedBrands.push(entry.name);
    }
  });

  const manifest = {
    generatedAt: new Date().toISOString(),
    storesCount: Object.keys(storesMap).length,
    brandsCount: Object.keys(brandsMap).length,
    stores: storesMap,
    brands: brandsMap,
  };

  await fs.writeFile(
    path.join(LOGOS_DIR, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  const tsLines = [
    '// Auto-generated by server/scripts/downloadLogos.js — do not edit manually.',
    `export const STORE_LOGO_PATHS: Record<string, string> = ${JSON.stringify(storesMap, null, 2)};`,
    '',
    `export const BRAND_LOGO_PATHS: Record<string, string> = ${JSON.stringify(brandsMap, null, 2)};`,
    '',
  ];
  await fs.writeFile(
    path.join(ROOT_DIR, 'src', 'lib', 'logoManifest.ts'),
    tsLines.join('\n'),
    'utf8'
  );

  console.log(`✅ Stores downloaded: ${manifest.storesCount}/${STORE_ENTRIES.length}`);
  if (failedStores.length > 0) console.log('⚠️  Failed stores:', failedStores.join(', '));
  console.log(`✅ Brands downloaded: ${manifest.brandsCount}/${BRAND_ENTRIES.length}`);
  if (failedBrands.length > 0) console.log('⚠️  Failed brands:', failedBrands.join(', '));
}

main().catch((err) => {
  console.error('❌ Logo download failed:', err);
  process.exit(1);
});
