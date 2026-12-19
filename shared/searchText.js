export function normalizeQuery(text) {
  return String(text || '').toLowerCase().replace(/(\d)\s+(gb|tb)\b/g, '$1$2')
    .replace(/[\s\-_/]+/g, ' ').trim();
}
