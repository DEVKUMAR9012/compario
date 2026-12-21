export const EVENT_LIMIT: number;
export const REPEAT_MS: number;
export type FeedSignal =
  | { type: 'search' | 'category'; topic: string }
  | { type: 'view' | 'wishlist' | 'alert'; productId: string };
export type FeedEvent = FeedSignal & { at: number };
export const SIGNAL_WEIGHTS: Readonly<Record<FeedSignal['type'], number>>;
export function feedEvent(input: unknown, at?: number): FeedEvent | null;
export function recentEvents(inputs: unknown, now?: number): FeedEvent[];
