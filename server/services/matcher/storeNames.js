import { detectStore } from '../urlScraper.js';
import { cleanText } from './brandAndVariant.js';

import { STORE_SOURCE_PATTERNS } from '../../../shared/indianStores.js';

export function normalizeStoreName(sourceRaw, canonicalUrl = '') {
  let detected = 'Online Store';
  let host = '';
  if (canonicalUrl) {
    detected = detectStore(canonicalUrl);
    try {
      host = new URL(canonicalUrl).hostname.toLowerCase();
    } catch {
      host = '';
    }
  }

  const isAggregatorHost =
    host === 'google.com' ||
    host.endsWith('.google.com') ||
    host.endsWith('.google.co.in') ||
    host.includes('shopping.google.');

  if (!isAggregatorHost && detected && detected !== 'Online Store' && detected !== 'Google') {
    return detected;
  }

  const source = cleanText(sourceRaw);
  for (const [pattern, label] of STORE_SOURCE_PATTERNS) {
    if (pattern.test(source)) return label;
  }
  return source || (isAggregatorHost ? 'Online Store' : detected || 'Online Store');
}
