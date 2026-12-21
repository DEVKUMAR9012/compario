// A search result is only evidence about the outlet named in that result.
// Neither the originating query nor the result snippet proves its identity.
function normalize(text) {
  return String(text || '').normalize('NFKC').toLowerCase()
    .replace(/['’]/g, '').replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{M}\d]+/gu, ' ').trim()
    .replace(/\bbangalore\b/g, 'bengaluru').replace(/\bgurgaon\b/g, 'gurugram');
}

function parts(text) {
  return String(text || '').split(',').map(value => normalize(value.replace(/\b\d{6}\b/g, '')))
    .filter(value => value && !/^(india|up|uttar pradesh|maharashtra|karnataka|telangana|tamil nadu|haryana|rajasthan|gujarat|madhya pradesh|west bengal|punjab|kerala|bihar)$/.test(value));
}

export function searchLocality(address, area) {
  // Keep locality names in search links and avoid forwarding full street addresses.
  const labels = parts(address).filter(p => !/\b(shop|floor|opposite|near|plot|building|complex|behind)\b/.test(p));
  const region = parts(area);
  // Retain the locality when a map address ends in "New Delhi, Delhi".
  if (labels.at(-1) === 'delhi' && labels.at(-2) === 'new delhi') labels.pop();
  return [...new Set([...labels.slice(-2), ...region.slice(-2)])].join(', ');
}

function listingPath(url, platform) {
  let path;
  try {
    path = decodeURIComponent(url.pathname).toLowerCase().replace(/\/+$/, '');
  } catch {
    return null;
  }
  if (url.username || url.password || url.port || /\b(search|redirect|goto|collections|restaurants-near-me)\b/.test(path)) return null;
  if (platform === 'magicpin') {
    const match = path.match(/^\/([^/]+)\/([^/]+)\/restaurant\/([^/]+)\/store\/([a-z0-9]+)(?:\/(?:menu|delivery|order|photos|reviews))?$/);
    if (!match) return null;
    return { city: match[1], locality: match[2], slug: match[3], id: match[4] };
  }
  if (platform === 'swiggy') {
    const match = path.match(/^\/(?:city\/([^/]+)|restaurants)\/([^/]+)-(?:rest)?(\d+)$/);
    if (!match) return null;
    return { city: match[1], slug: match[2], id: match[3] };
  }
  if (['zomato', 'eazydiner', 'eatsure'].includes(platform)) {
    const match = path.match(/^\/([^/]+)\/([^/]+)(?:\/(?:order|menu|photos|reviews|info|delivery))?$/);
    if (!match) return null;
    return { city: match[1], slug: match[2], id: match[1] + '/' + match[2] };
  }
  return null;
}

function includesPhrase(text, phrase) {
  return Boolean(phrase) && (' ' + text + ' ').includes(' ' + phrase + ' ');
}

export function matchFoodOutlet({ restaurant, address, area }, platform, link, title) {
  const url = new URL(link);
  const path = listingPath(url, platform);
  if (!path) return null;
  const name = normalize(restaurant);
  const slug = normalize(path.slug);
  const [headline, detail] = String(title || '').split(/[|·]|\s+[-–—]\s+/)[0].split(',');
  const heading = normalize(headline
    .replace(/^(?:order(?: food)?(?: online)? from|menu of|reviews of|photos of|order)\s+/i, '')
    .replace(/\s+(?:online in .+|in .+|order online|online|food delivery|menu)$/i, ''));
  if (!name || name !== heading || (slug !== name && !slug.startsWith(name + ' '))) return null;
  if (path.locality && slug !== name) return null;

  const city = normalize(path.city);
  const region = parts(area);
  const addressParts = parts(address);
  const cityLabels = new Set([city]);
  if (['ncr', 'delhi', 'new delhi', 'delhi ncr'].includes(city)) {
    for (const label of ['new delhi', 'delhi', 'ncr']) cityLabels.add(label);
    if (city.includes('ncr')) {
      for (const label of ['noida', 'gurugram', 'ghaziabad', 'faridabad', 'greater noida']) cityLabels.add(label);
    }
  }
  // A city alone cannot distinguish two outlets of the same chain.
  const locality = normalize(path.locality || slug.slice(name.length)).replace(/^\d+\s+/, '');
  if (!locality) return null;
  const labels = (addressParts.length ? addressParts : region)
    .filter(label => !cityLabels.has(label) && !/^(road|market|sector|near|main|street|area|india|city|nagar|park|colony)$/.test(label));
  const expectedCity = region.at(-1);
  if (city && expectedCity && !cityLabels.has(expectedCity) &&
      !(region.length === 1 && includesPhrase(locality, expectedCity))) return null;
  // Avoid accepting another branch just because its slug starts with the same neighbourhood.
  const locationMatches = labels.some(label => {
    if (locality === label) return true;
    if (!locality.startsWith(label + ' ')) return false;
    const suffix = locality.slice(label.length + 1);
    if (city.includes('ncr') && expectedCity && cityLabels.has(expectedCity) &&
        !['ncr', 'delhi ncr'].includes(expectedCity)) {
      return suffix === expectedCity ||
        (['delhi', 'new delhi'].includes(expectedCity) && ['delhi', 'new delhi'].includes(suffix));
    }
    return cityLabels.has(suffix) || addressParts.includes(suffix);
  });
  if (!locationMatches) return null;
  const titleArea = normalize(detail);
  if (titleArea && !cityLabels.has(titleArea) && !includesPhrase(locality, titleArea) &&
      !addressParts.includes(titleArea)) return null;
  // Strip redirect/tracking parameters. Keep menu links tied to their canonical outlet ID.
  url.search = '';
  url.hash = '';
  return { id: path.id, url: url.href };
}
