export function isExcludedInternationalStoreUrl(
  rawUrl?: string | null,
  storeName?: string | null
): boolean {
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

  try {
    const host = new URL(String(rawUrl || '')).hostname.toLowerCase().replace(/\.$/, '');
    return (
      host.endsWith('.ae') ||
      host.endsWith('.sa') ||
      /(^|\.)mygsm\.me$/.test(host) ||
      /(^|\.)etoren\.com$/.test(host) ||
      /(^|\.)desertcart\./.test(host) ||
      /(^|\.)ubuy\./.test(host)
    );
  } catch {
    return true;
  }
}
