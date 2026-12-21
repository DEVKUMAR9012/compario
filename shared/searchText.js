export function normalizeQuery(text) {
  return String(text || '').toLowerCase().replace(/(\d)\s+(gb|tb)\b/g, '$1$2')
    .replace(/[\s\-_/]+/g, ' ').trim();
}

// Save product topics, never pasted URLs, email addresses or numeric identifiers.
export function searchTopic(value) {
  if (typeof value !== 'string' || value.length > 160) return '';
  value = value.normalize('NFKC');
  // Check the original input before stripping punctuation or truncating it.
  if (/@|:\/\/|\/\/|www\.|\b[\w-]+\.[a-z]{2,}\b|\d{8,}|(?:\p{Nd}[\s().+-]*){10}|(?:mailto|tel|sms):/iu.test(value)) return '';
  const topic = normalizeQuery(value).replace(/[^\p{L}\p{M}\p{N} +&.]/gu, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 80).trim();
  return topic !== 'all' && topic.length >= 2 && /\p{L}/u.test(topic) ? topic : '';
}

export const FEED_HISTORY_LIMIT = 8;
