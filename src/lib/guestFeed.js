import { feedEvent, recentEvents } from '../../shared/feedActivity.js';

export const guestKey = 'compario:guest-activity:v1';

export function guestEvents(storage) {
  try {
    storage ??= window.localStorage;
    if (storage.getItem('compario_token')) return [];
    return recentEvents(JSON.parse(storage.getItem(guestKey) || '[]'));
  } catch {
    return [];
  }
}

export function saveGuestEvent(input, storage = window.localStorage) {
  const event = feedEvent(input);
  if (!event || storage.getItem('compario_token')) return;
  const next = recentEvents([event, ...guestEvents(storage)]);
  storage.setItem(guestKey, JSON.stringify(next));
}

export function clearGuestFeed(storage) {
  try {
    (storage ?? window.localStorage).removeItem(guestKey);
  } catch {
    // Disabled site storage must not interrupt login or logout.
  }
}
