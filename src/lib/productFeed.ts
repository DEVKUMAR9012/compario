import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { feedEvent, type FeedSignal } from '../../shared/feedActivity.js';
import { clearGuestFeed, guestEvents, guestKey, saveGuestEvent } from './guestFeed';
import type { TrackedProduct } from '../types/trackedProduct';
import { api, API_BASE_URL } from './api';

interface Feed {
  topics: string[];
  products: TrackedProduct[];
  hasActivity: boolean;
  personalized: boolean;
}

const feedKey = (id?: string) => ['products', 'feed', id || 'guest'];
const headers = (id: string) => ({ 'x-compario-account': id });

// Serialize writes per account so fast searches and resets keep their original order.
export function useFeedHistory() {
  const { user, loading } = useAuth();
  const client = useQueryClient();
  const id = user?.id;
  const mutation = useMutation({
    scope: { id: 'feed-' + (id || 'guest') },
    mutationFn: async ({ owner, event }: { owner?: string; event: FeedSignal | null }) => {
      if (!owner) return event ? saveGuestEvent(event) : clearGuestFeed();
      const config = { headers: headers(owner) };
      if (!event) await api.delete('/products/feed', config);
      else if (event.type === 'search') await api.post('/products/feed/search', { topic: event.topic }, config);
      else await api.post('/products/feed/event', event, config);
    },
    onSuccess: async (_, { owner }) => {
      const queryKey = feedKey(owner);
      await client.cancelQueries({ queryKey });
      await client.invalidateQueries({ queryKey });
    },
  });
  const { mutate: save } = mutation;
  const mutate = useCallback((value: string | FeedSignal | null) => {
    if (loading) return;
    const event = feedEvent(value);
    if (value === null || event) save({ owner: id, event });
  }, [id, loading, save]);
  return { ...mutation, mutate };
}

export function useProductFeed() {
  const { user, loading } = useAuth();
  const id = user?.id;
  const client = useQueryClient();
  useEffect(() => {
    if (id || loading) return;
    const sync = (event: StorageEvent) => {
      if (event.key === guestKey) void client.invalidateQueries({ queryKey: feedKey() });
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [client, id, loading]);
  return useQuery({
    queryKey: feedKey(id),
    enabled: !loading,
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }): Promise<Feed> => {
      if (id) return (await api.get<Feed>('/products/feed', { headers: headers(id), signal })).data;
      // No ambient account cookies or Axios bearer token on guest previews.
      const res = await fetch(API_BASE_URL + '/products/feed/preview', {
        method: 'POST', credentials: 'omit', signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ events: guestEvents() }),
      });
      if (!res.ok) throw Error('Could not load recommendations.');
      return res.json();
    },
  });
}
