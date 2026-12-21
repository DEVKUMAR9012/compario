import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { compareFoodVenues } from '../../src/lib/foodRanking.js';

process.env.NODE_ENV = 'test';
process.env.SERPER_API_KEY = 'test-serper-key';

const {
  clearFoodCache,
  compareFoodCarts,
  compareNearbyPlatforms,
  dishSimilarity,
  findRestaurantPlatforms,
  haversineKm,
  normalizeFoodPlatformUrl,
  parseCostForTwo,
  parseDishPriceMentions,
  reverseGeocodeCoords,
  searchNearbyRestaurants,
} = await import('../services/foodService.js');

const { createFoodRouter } = await import('../routes/food.js');

function startTestServer(router) {
  const app = express();
  app.use(express.json());
  app.use('/api/food', router);
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('nearby results use real venue metadata, rank before limiting, and separate map centre from GPS', async () => {
  clearFoodCache();
  const photo = 'https://lh3.googleusercontent.com/venue-photo';
  let calls = 0;
  const axiosImpl = {
    async post() {
      calls++;
      return { data: { ll: '@28.63,77.22,14z', places: [
        { title: 'Cafe', address: 'West', type: 'Cafe', latitude: 28.61, longitude: 77.22,
          rating: 9, thumbnailUrl: 'https://googleusercontent.com.invalid/photo' },
        { title: 'Cafe', address: 'East', type: 'Bakery', latitude: 28.631, longitude: 77.22,
          rating: '4.6', ratingCount: '1,240', thumbnailUrl: photo },
        { title: 'No coordinates', latitude: null, longitude: null, rating: 0, imageUrl: 'javascript:alert(1)' },
      ] } };
    },
  };
  const params = { area: 'New Delhi', venueType: 'restaurants' };
  const first = await searchNearbyRestaurants({ ...params, limit: 1 }, { axiosImpl });
  assert.equal(first.distanceOrigin, 'map');
  assert.equal(first.restaurants.length, 1);
  const venue = first.restaurants[0];
  assert.equal(venue.category, 'Bakery');
  assert.equal(venue.photoUrl, photo);
  assert.equal(venue.rating, 4.6);
  assert.equal(venue.ratingCount, 1240);
  const full = await searchNearbyRestaurants(params, { axiosImpl });
  assert.equal(calls, 1);
  assert.equal(full.restaurants.length, 3);
  assert.equal(full.restaurants[1].rating, null);
  assert.equal(full.restaurants[1].photoUrl, null);
  assert.equal(full.restaurants[2].distanceKm, null);
  assert.equal(full.restaurants[2].photoUrl, null);
  const gps = await searchNearbyRestaurants({ ...params, lat: 28.61, lng: 77.22 }, { axiosImpl });
  assert.equal(gps.distanceOrigin, 'gps');
  assert.equal(gps.restaurants[0].address, 'West');
  assert.equal(gps.restaurants[0].distanceKm, 0);
  await assert.rejects(searchNearbyRestaurants({ ...params, lat: 91, lng: 77 }, { axiosImpl }), { statusCode: 400 });
});

test('top picks balance proximity and confidence while rating and distance can be sorted separately', () => {
  const distant = { rating: 5, ratingCount: 1, distanceKm: 20 };
  const popular = { rating: 4.6, ratingCount: 500, distanceKm: 1 };
  const nearest = { rating: 3, ratingCount: 4, distanceKm: 0 };
  const venues = [distant, nearest, popular];
  assert.equal([...venues].sort(compareFoodVenues)[0], popular);
  assert.equal([...venues].sort((a,b) => compareFoodVenues(a,b,'top-rated'))[0], distant);
  assert.equal([...venues].sort((a,b) => compareFoodVenues(a,b,'nearby'))[0], nearest);
  assert.ok(compareFoodVenues({ distanceKm: null, rating: 5 }, nearest, 'nearby') > 0);
});

test('food parsers extract cost-for-two, dish snippets, distance, and reject opaque Google goto redirects', () => {
  assert.equal(parseCostForTwo('Connaught Place · Average Cost ₹1,200 for two people (approx.)'), 1200);
  assert.equal(parseCostForTwo('Biryani, Hyderabadi | ₹850 for two'), 850);
  assert.equal(parseCostForTwo('Popular South Indian | Rs. 650 for 2'), 650);
  assert.equal(parseCostForTwo('No pricing listed'), null);

  const dishes = parseDishPriceMentions(
    'Popular items: Chicken Dum Biryani - ₹349, Paneer Tikka Roll ₹199, Average Cost ₹1000 for two',
    'biryani'
  );
  assert.equal(dishes.length, 2);
  assert.equal(dishes[0].dish, 'Chicken Dum Biryani');
  assert.equal(dishes[0].price, 349);
  assert.equal(dishes[0].matchesQuery, true);

  assert.equal(
    normalizeFoodPlatformUrl('https://www.google.com/goto?url=CAESopaqueTokenBlob123'),
    ''
  );
  assert.equal(
    normalizeFoodPlatformUrl('https://www.zomato.com/ncr/biryani-blues-connaught-place-new-delhi'),
    'https://www.zomato.com/ncr/biryani-blues-connaught-place-new-delhi'
  );

  const km = haversineKm(28.6315, 77.2167, 28.6415, 77.2167);
  assert.ok(km > 1.0 && km < 1.3);

  assert.ok(dishSimilarity('Chicken Dum Biryani (Full)', 'Hyderabadi Chicken Dum Biryani') >= 0.5);
  assert.ok(dishSimilarity('Masala Dosa', 'Butter Chicken') < 0.2);
});

test('searchNearbyRestaurants and findRestaurantPlatforms cache results and preserve real ratings & links', async () => {
  clearFoodCache();
  let calls = 0;

  const mockAxios = {
    async post(url) {
      calls += 1;
      if (url.endsWith('/maps')) {
        return {
          data: {
            places: [
              {
                title: 'Bikkgane Biryani',
                address: 'Baba Kharak Singh Rd, Connaught Place',
                latitude: 28.631556,
                longitude: 77.21625,
                rating: 4.1,
                ratingCount: 9800,
                priceLevel: '₹400–1,400',
                category: 'Biryani',
                website: 'http://bikkganebiryani.com/',
                cid: '471111',
              },
              {
                title: 'Biryani Blues',
                address: 'Scindia House, Connaught Place',
                latitude: 28.6295,
                longitude: 77.2202,
                rating: 4.3,
                ratingCount: 5100,
                priceLevel: '₹400–1,000',
                category: 'Biryani',
                cid: '882222',
              },
            ],
          },
        };
      }
      return {
        data: {
          organic: [
            {
              title: 'Biryani Blues, Connaught Place',
              link: 'https://www.zomato.com/ncr/biryani-blues-connaught-place-new-delhi',
              snippet: 'Average Cost ₹1,200 for two people · Chicken Biryani ₹349',
              rating: 4.0,
              ratingCount: 3077,
            },
            {
              title: 'Order from Biryani Blues',
              link: 'https://www.swiggy.com/city/delhi/biryani-blues-connaught-place-rest8620',
              snippet: 'Biryani, Kebabs | ₹1000 for two',
              rating: 4.2,
              ratingCount: 33000,
            },
            {
              title: 'Biryani Blues opaque redirect',
              link: 'https://www.google.com/goto?url=CAESrAEBopaque',
              displayedLink: 'https://www.magicpin.in › New Delhi',
              snippet: 'Magicpin discounts available',
              rating: 4.1,
              ratingCount: 410,
            },
          ],
        },
      };
    },
  };

  const nearby1 = await searchNearbyRestaurants(
    { area: 'Connaught Place', query: 'biryani', lat: 28.63, lng: 77.22 },
    { axiosImpl: mockAxios }
  );
  assert.equal(nearby1.cached, false);
  assert.equal(nearby1.restaurants.length, 2);
  assert.equal(nearby1.restaurants[0].name, 'Biryani Blues'); // Closer to 28.63, 77.22
  assert.ok(nearby1.restaurants[0].distanceKm <= nearby1.restaurants[1].distanceKm);

  const nearby2 = await searchNearbyRestaurants(
    { area: 'Connaught Place', query: 'biryani', lat: 28.63, lng: 77.22 },
    { axiosImpl: mockAxios }
  );
  assert.equal(nearby2.cached, true);
  assert.equal(calls, 1);

  const plat1 = await findRestaurantPlatforms(
    { restaurant: 'Biryani Blues', area: 'Connaught Place', dish: 'Biryani' },
    { axiosImpl: mockAxios }
  );
  assert.equal(plat1.cached, false);
  const zomato = plat1.platforms.find((p) => p.platform === 'Zomato');
  const swiggy = plat1.platforms.find((p) => p.platform === 'Swiggy');
  const magicpin = plat1.platforms.find((p) => p.platform === 'Magicpin');
  assert.equal(zomato.urlType, 'verified_listing');
  assert.equal(zomato.costForTwo, 1200);
  assert.equal(swiggy.urlType, 'verified_listing');
  assert.equal(swiggy.costForTwo, 1000);
  assert.equal(magicpin.urlType, 'search_fallback');
  assert.ok(!magicpin.url.includes('google.com/goto'));
  assert.ok(!magicpin.url.includes('New-Delhi'));
  assert.equal(plat1.verdict?.cheapestByCost?.platform, 'Swiggy');
  assert.equal(plat1.verdict?.cheapestByCost?.savingsVsHighest, 200);
  assert.equal(plat1.verdict?.bestRated?.platform, 'Swiggy');

  const plat2 = await findRestaurantPlatforms(
    { restaurant: 'Biryani Blues', area: 'Connaught Place', dish: 'Biryani' },
    { axiosImpl: mockAxios }
  );
  assert.equal(plat2.cached, true);
  assert.equal(calls, 2);

  // Batch compare-nearby scoreboard across nearby restaurants & hotels
  const mockAxiosWithGeo = {
    async get() {
      return {
        data: {
          address: { suburb: 'Sector 18', city: 'Noida' },
        },
      };
    },
    post: mockAxios.post,
  };
  const resolved = await reverseGeocodeCoords(28.57, 77.32, { axiosImpl: mockAxiosWithGeo });
  assert.equal(resolved, 'Sector 18, Noida');

  const hotelPlacesMock = {
    get: mockAxiosWithGeo.get,
    async post(url) {
      if (url.endsWith('/maps')) {
        return {
          data: {
            places: [
              {
                title: 'Radisson Blu Hotel Restaurant',
                address: 'Sector 18, Noida',
                category: 'Hotel restaurant',
                rating: 4.5,
                latitude: 28.571,
                longitude: 77.321,
                cid: 'hotel-1',
              },
            ],
          },
        };
      }
      return mockAxios.post(url);
    },
  };
  const hotelSearch = await searchNearbyRestaurants(
    { lat: 28.57, lng: 77.32, venueType: 'hotels' },
    { axiosImpl: hotelPlacesMock }
  );
  assert.equal(hotelSearch.resolvedArea, 'Sector 18, Noida');
  assert.equal(hotelSearch.restaurants[0].venueKind, 'Hotel');

  const batchSummary = await compareNearbyPlatforms(
    { restaurants: [nearby1.restaurants[0], hotelSearch.restaurants[0]], area: 'Connaught Place', limit: 2 },
    { axiosImpl: mockAxios }
  );
  assert.equal(batchSummary.checkedCount, 2);
  assert.equal(batchSummary.venues[0].name, 'Biryani Blues');
  assert.equal(batchSummary.venues[1].cardComparison.cheapestPrice, null);
  assert.equal(batchSummary.venues[1].cardComparison.savingsAmount, 0);
  assert.equal(batchSummary.recommendedPlatform?.platform, 'Swiggy');
  assert.equal(batchSummary.venues[0].cardComparison?.cheapestPlatform, 'Swiggy');
  assert.equal(batchSummary.venues[0].cardComparison?.cheapestPrice, 1000);
  assert.equal(batchSummary.venues[0].cardComparison?.savingsAmount, 200);
});

test('unrelated, misleading and opaque results cannot provide a link, price, rating or winner', async () => {
  clearFoodCache();
  const organic = [
    { title: 'The Village Cafe, Shahganj, Agra', link: 'https://www.zomato.com/agra/the-village-cafe-3-shahganj' },
    { title: 'The Village Cafe and Bar, Malpura', link: 'https://www.swiggy.com/city/agra/other-malpura-rest123' },
    { title: 'The Village Cafe and Bar', link: 'https://www.google.com/goto?url=CAESopaque', displayedLink: 'magicpin.in' },
    { title: 'The Village Cafe and Bar', link: 'https://other.example/agra/the-village-cafe-and-bar-malpura', displayedLink: 'zomato.com' },
  ].map(item => ({ ...item, snippet: '₹400 for two · Noodles ₹120', rating: 5 }));
  const axiosImpl = { post: async () => ({ data: { organic } }) };
  const restaurants = [{ id: 'one', name: 'The Village Cafe and Bar', address: 'Raghav Complex, Malpura, Uttar Pradesh 283102, India' }];
  const batch = await compareNearbyPlatforms({ restaurants, area: 'Agra', dish: 'Noodles' }, { axiosImpl });
  assert.equal(batch.recommendedPlatform, null);
  assert.equal(batch.venues[0].cardComparison.cheapestPrice, null);
  for (const p of batch.venues[0].platforms) {
    assert.equal(p.urlType, 'search_fallback');
    assert.equal(p.rating, null);
    assert.equal(p.costForTwo, null);
    assert.deepEqual(p.dishMentions, []);
    const url = decodeURIComponent(p.url);
    assert.match(url, /The Village Cafe and Bar/);
    assert.match(url, /malpura/i);
    assert.doesNotMatch(url, /noodles|shahganj/i);
  }
});

test('Freaky matches only the selected outlet, isolates cache by address and never merges other prices', async () => {
  clearFoodCache();
  const organic = [
    { title: 'Freaky, Shahganj', link: 'https://www.zomato.com/agra/freaky-shahganj', snippet: '₹500 for two', rating: 4.9 },
    { title: 'Freaky, Malpura', link: 'https://www.zomato.com/agra/freaky-malpura/order?ref=search', rating: 4.3 },
    { title: 'Freaky, Malpura', link: 'https://www.zomato.com/mumbai/freaky-malpura-mumbai', snippet: '₹100 for two' },
    { title: 'Freaky, Malpura', link: 'https://www.zomato.com/agra/freaky-malpura-north', snippet: '₹300 for two' },
    { title: 'Freaky Pizza, Malpura', link: 'https://www.swiggy.com/city/agra/freaky-pizza-malpura-rest333', snippet: '₹200 for two' },
    { title: 'Order from Freaky online in Agra', link: 'https://www.swiggy.com/city/agra/freaky-malpura-rest123', snippet: '₹650 for two' },
    { title: 'Freaky, Malpura', link: 'https://magicpin.in/Agra/Malpura/Restaurant/Freaky/store/abc123/' },
  ];
  const axiosImpl = { post: async () => ({ data: { organic } }) };
  const lookup = address => findRestaurantPlatforms({ restaurant: 'Freaky', address, area: 'Agra' }, { axiosImpl });
  const first = await lookup('Malpura, Agra');
  const get = (result, name) => result.platforms.find(p => p.platform === name);
  assert.equal(get(first, 'Zomato').url, 'https://www.zomato.com/agra/freaky-malpura/order');
  assert.equal(get(first, 'Zomato').costForTwo, null);
  assert.equal(get(first, 'Zomato').rating, 4.3);
  assert.match(get(first, 'Swiggy').url, /rest123$/);
  assert.equal(get(first, 'Magicpin').urlType, 'verified_listing');
  assert.equal(first.verdict.cheapestByCost.savingsVsHighest, 0);
  const other = await lookup('Shahganj, Agra');
  assert.equal(get(other, 'Zomato').costForTwo, 500);
  assert.equal(get(other, 'Swiggy').urlType, 'search_fallback');
  assert.equal(get(other, 'Magicpin').urlType, 'search_fallback');
  organic.push({ title: 'Freaky, Malpura', link: 'https://www.swiggy.com/city/agra/freaky-malpura-rest456' });
  clearFoodCache();
  assert.equal(get(await lookup('Malpura, Agra'), 'Swiggy').urlType, 'search_fallback');
});

test('searchNearbyRestaurants merges restaurants and hotels without compound "and" query when venueType is all and query is empty', async () => {
  const originalKey = process.env.SERPER_API_KEY;
  process.env.SERPER_API_KEY = 'test-serper-key';
  const queriesSent = [];

  try {
    const dualMockAxios = {
      async get() {
        return { data: { address: { suburb: 'Bandra West', city: 'Mumbai' } } };
      },
      async post(url, body) {
        assert.ok(url.endsWith('/maps'));
        queriesSent.push(body.q);
        assert.equal(/\band\b/i.test(body.q), false);
        if (body.q.startsWith('hotels ')) {
          return {
            data: {
              places: [
                {
                  title: 'Taj Lands End',
                  address: 'Bandra West, Mumbai',
                  category: '5-star hotel',
                  rating: 4.7,
                  latitude: 19.044,
                  longitude: 72.819,
                  cid: 'hotel-taj-1',
                },
              ],
            },
          };
        }
        return {
          data: {
            places: [
              {
                title: 'Pali Village Cafe',
                address: 'Bandra West, Mumbai',
                category: 'Cafe',
                rating: 4.5,
                latitude: 19.062,
                longitude: 72.828,
                cid: 'rest-pali-1',
              },
            ],
          },
        };
      },
    };

    const res = await searchNearbyRestaurants(
      { lat: 19.06, lng: 72.83, venueType: 'all', limit: 10 },
      { axiosImpl: dualMockAxios }
    );
    assert.equal(queriesSent.length, 2);
    assert.equal(res.resolvedArea, 'Bandra West, Mumbai');
    assert.equal(res.restaurants.length, 2);
    assert.ok(res.restaurants.some((r) => r.venueKind === 'Restaurant' && r.name === 'Pali Village Cafe'));
    assert.ok(res.restaurants.some((r) => r.venueKind === 'Hotel' && r.name === 'Taj Lands End'));
  } finally {
    if (originalKey === undefined) delete process.env.SERPER_API_KEY;
    else process.env.SERPER_API_KEY = originalKey;
  }
});

test('compareFoodCarts aligns fuzzy dish names and computes exact rupee savings across Zomato & Swiggy', () => {
  const result = compareFoodCarts([
    {
      platform: 'Zomato',
      restaurantName: 'Biryani Blues',
      items: [
        { name: 'Hyderabadi Chicken Dum Biryani (Full)', qty: 1, price: 379 },
        { name: 'Mirchi Ka Salan', qty: 2, price: 45 },
      ],
      deliveryFee: 39,
      packagingFee: 25,
      platformFee: 10,
      gstAmount: 23,
      couponDiscount: 60,
      bankDiscount: 0,
    },
    {
      platform: 'Swiggy',
      restaurantName: 'Biryani Blues',
      items: [
        { name: 'Chicken Dum Biryani Full', qty: 1, price: 349 },
        { name: 'Mirchi Ka Salan', qty: 2, price: 45 },
      ],
      deliveryFee: 0,
      packagingFee: 20,
      platformFee: 10,
      gstAmount: 22,
      couponDiscount: 75,
      bankDiscount: 20,
      membershipLabel: 'Swiggy One',
    },
  ]);

  assert.equal(result.cheapest.platform, 'Swiggy');
  // Swiggy: (349 + 90) + 0 + 20 + 10 + 22 - 95 = 396
  assert.equal(result.cheapest.finalTotal, 396);
  // Zomato: (379 + 90) + 39 + 25 + 10 + 23 - 60 = 506
  assert.equal(result.mostExpensive.finalTotal, 506);
  assert.equal(result.savings, 110);
  assert.equal(result.dishMatches.length, 2);
  assert.equal(result.dishMatches[0].maxLineDiff, 30);
});

test('/api/food endpoints handle nearby, platforms, compare-carts, and missing query validation', async () => {
  const router = createFoodRouter({
    searchNearby: async ({ area }) => ({
      query: `restaurants in ${area}`,
      area,
      restaurants: [{ id: '1', name: 'Haldirams', address: area, rating: 4.4 }],
      cached: false,
      source: 'serper-places',
    }),
    findPlatforms: async ({ restaurant }) => ({
      restaurant,
      area: 'Noida',
      dish: '',
      platforms: [{ platform: 'Swiggy', url: 'https://www.swiggy.com/r/1', urlType: 'verified_listing' }],
      cached: false,
      source: 'serper-search',
    }),
  });

  const { server, baseUrl } = await startTestServer(router);
  try {
    const badNearby = await fetch(`${baseUrl}/api/food/nearby`);
    assert.equal(badNearby.status, 400);

    const okNearby = await fetch(`${baseUrl}/api/food/nearby?area=Noida`);
    assert.equal(okNearby.status, 200);
    const nearbyJson = await okNearby.json();
    assert.equal(nearbyJson.restaurants[0].name, 'Haldirams');

    const okPlatforms = await fetch(`${baseUrl}/api/food/platforms?restaurant=Haldirams&area=Noida`);
    assert.equal(okPlatforms.status, 200);
    const platJson = await okPlatforms.json();
    assert.equal(platJson.platforms[0].platform, 'Swiggy');

    const okCompare = await fetch(`${baseUrl}/api/food/compare-carts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        carts: [
          { platform: 'Swiggy', items: [{ name: 'Chole Bhature', qty: 1, price: 180 }], deliveryFee: 0 },
          { platform: 'Zomato', items: [{ name: 'Chole Bhature', qty: 1, price: 195 }], deliveryFee: 25 },
        ],
      }),
    });
    assert.equal(okCompare.status, 200);
    const cmpJson = await okCompare.json();
    assert.equal(cmpJson.cheapest.platform, 'Swiggy');
    assert.equal(cmpJson.savings, 40);

    const badCompareNearby = await fetch(`${baseUrl}/api/food/compare-nearby`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restaurants: [] }),
    });
    assert.equal(badCompareNearby.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Chrome extension manifest references valid icons, scripts, and CSP-safe popup', async () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const extDir = path.resolve(__dirname, '..', '..', 'extension');
  const manifest = JSON.parse(await fs.readFile(path.join(extDir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.background?.service_worker);
  await fs.access(path.join(extDir, manifest.background.service_worker));

  for (const iconPath of Object.values(manifest.icons || {})) {
    await fs.access(path.join(extDir, iconPath));
  }
  for (const cs of manifest.content_scripts || []) {
    for (const jsFile of cs.js || []) {
      await fs.access(path.join(extDir, jsFile));
    }
  }
  await fs.access(path.join(extDir, manifest.action.default_popup));
  const popupHtml = await fs.readFile(path.join(extDir, manifest.action.default_popup), 'utf8');
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(popupHtml), false);
});
