import type { FeedEvent, FeedSignal } from '../../shared/feedActivity.js';
export const guestKey: string;
export function guestEvents(storage?: Storage): FeedEvent[];
export function saveGuestEvent(input: FeedSignal, storage?: Storage): void;
export function clearGuestFeed(storage?: Storage): void;
