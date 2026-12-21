import { searchTopic } from './searchText.js';

export const EVENT_LIMIT = 50;
export const REPEAT_MS = 15_000;
export const SIGNAL_WEIGHTS = Object.freeze({ search: 3, view: 2, category: 1.5, wishlist: 5, alert: 5 });

// Keep only the signal payload. Product metadata comes from the real catalogue.
export function feedEvent(input, at = Date.now()) {
  if (typeof input === 'string') input = { type: 'search', topic: input };
  const type = input?.type;
  if (typeof type !== 'string' || !Object.hasOwn(SIGNAL_WEIGHTS, type)) return null;
  if (type === 'search' || type === 'category') {
    const topic = searchTopic(input.topic);
    return topic ? { type, topic, at } : null;
  }
  const id = input.productId;
  if (typeof id !== 'string' || !/^[a-z0-9_-]{1,80}$/i.test(id)) return null;
  if (/^\d[\d-]{7,}$/.test(id) && !/^[a-f0-9]{24}$/i.test(id)) return null;
  return { type, productId: id, at };
}

export function recentEvents(inputs, now = Date.now()) {
  if (!Array.isArray(inputs)) return [];
  const events = [];
  const seen = new Map();
  for (const input of inputs.slice(0, EVENT_LIMIT + 1)) {
    const at = typeof input === 'string' ? now : input?.at ?? now;
    if (!Number.isSafeInteger(at) || at < 0) continue;
    const event = feedEvent(input, Math.min(at, now));
    if (!event) continue;
    const key = event.type + ':' + (event.topic || event.productId);
    if (seen.has(key) && Math.abs(seen.get(key) - event.at) < REPEAT_MS) continue;
    seen.set(key, event.at);
    events.push(event);
    if (events.length === EVENT_LIMIT) break;
  }
  return events;
}
