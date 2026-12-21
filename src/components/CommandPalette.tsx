import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  GitCompareArrows,
  Link2,
  Loader2,
  Search,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import { useFeedHistory } from '../lib/productFeed';
import LogoBadge from './LogoBadge';
import ProductImage from './ProductImage';
import { getStoreLogo } from '../lib/logos';
import { isExcludedInternationalStoreUrl } from '../lib/indianStores';
import { getPriceHistoryReadiness } from '../lib/priceHistory';
import {
  extractApiError,
  fetchLiveSearch,
  liveSearchKey,
  fetchProducts,
  looksLikeShoppingUrl,
  normalizeShoppingUrl,
  trackFromSearch,
  trackProductUrl,
} from '../lib/api';
import type { LiveSearchResult, TrackedProduct } from '../types/trackedProduct';

interface PaletteRow {
  key: string;
  kind: 'tracked' | 'live';
  title: string;
  image: string;
  price: number;
  bestStore: string;
  stores: { name: string; url?: string }[];
  badgeText: string;
  subText: string;
  tracked?: TrackedProduct;
  live?: LiveSearchResult;
}

export default function CommandPalette() {
  const navigate = useNavigate();
  const { mutate: recordTopic } = useFeedHistory();
  const inputRef = useRef<HTMLInputElement>(null);
  const focusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rowRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  // Debounce keyword query before querying live Serper API
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 320);
    return () => clearTimeout(timer);
  }, [query]);

  // Global keyboard shortcut (Cmd+K / Ctrl+K) + custom trigger event
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => {
          const next = !prev;
          if (!next) setActionError('');
          return next;
        });
      }
    };
    const onCustomOpen = () => {
      setActionError('');
      setIsOpen(true);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('compario:open-command-palette', onCustomOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('compario:open-command-palette', onCustomOpen);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    focusTimeoutRef.current = setTimeout(() => {
      focusTimeoutRef.current = null;
      inputRef.current?.focus();
    }, 20);
    return () => {
      if (focusTimeoutRef.current !== null) clearTimeout(focusTimeoutRef.current);
      focusTimeoutRef.current = null;
    };
  }, [isOpen]);

  const isUrlInput = looksLikeShoppingUrl(query);

  const { data: trackedData, isFetching: trackedFetching } = useQuery({
    queryKey: ['palette-tracked', isUrlInput ? '' : debouncedQuery],
    queryFn: () =>
      fetchProducts({
        q: !isUrlInput && debouncedQuery ? debouncedQuery : undefined,
        limit: 6,
        sort: debouncedQuery ? 'relevance' : 'popular',
      }),
    enabled: isOpen && !isUrlInput,
    staleTime: 30_000,
  });

  const shouldSearchLive = isOpen && !isUrlInput && debouncedQuery.length >= 2;
  const { data: liveData, isFetching: liveFetching } = useQuery({
    queryKey: liveSearchKey(debouncedQuery),
    queryFn: () => fetchLiveSearch(debouncedQuery),
    enabled: shouldSearchLive,
    retry: false,
    staleTime: 120_000,
  });

  const rows = useMemo<PaletteRow[]>(() => {
    if (isUrlInput) return [];
    const list: PaletteRow[] = [];
    const seenNormTitles = new Set<string>();

    const trackedProducts = trackedData?.products || [];
    for (const p of trackedProducts.slice(0, 5)) {
      const validListings = (p.listings || []).filter(
        (l) => !isExcludedInternationalStoreUrl(l.canonicalUrl || l.url, l.store)
      );
      const uniqueStores: Array<{ name: string; url?: string }> = Array.from(
        new Map<string, { name: string; url?: string }>(
          validListings.map((l) => [l.store.toLowerCase(), { name: l.store, url: l.url }])
        ).values()
      ).slice(0, 3);
      if (uniqueStores.length === 0 && p.currentBestStore) {
        uniqueStores.push({ name: p.currentBestStore });
      }
      const readiness = getPriceHistoryReadiness(p.priceHistory || []);
      const isLowest =
        readiness.hasMultipleDays &&
        p.lowestPrice > 0 &&
        p.currentBestPrice <= p.lowestPrice * 1.02;
      const badgeText =
        validListings.length > 1
          ? `Best Price (${p.currentBestStore || uniqueStores[0]?.name || 'Store'})`
          : p.currentBestStore || 'Tracked';

      const subText = isLowest
        ? 'Lowest Price'
        : p.priceDropPercentage > 0 && readiness.hasMultipleDays
          ? `Save ${p.priceDropPercentage}%`
          : validListings.length > 1
            ? `${validListings.length} stores tracked`
            : 'Track & Compare';

      seenNormTitles.add(p.title.toLowerCase().trim());
      list.push({
        key: `tracked-${p.id}`,
        kind: 'tracked',
        title: p.title,
        image: p.image,
        price: p.currentBestPrice,
        bestStore: p.currentBestStore || uniqueStores[0]?.name || 'Store',
        stores: uniqueStores,
        badgeText,
        subText,
        tracked: p,
      });
    }

    const liveResults = liveData?.results || [];
    for (const item of liveResults) {
      if (list.length >= 6) break;
      const cleanLower = item.title.toLowerCase().trim();
      if (seenNormTitles.has(cleanLower)) continue;
      seenNormTitles.add(cleanLower);

      const stores = (item.offers || [])
        .filter((o) => !isExcludedInternationalStoreUrl(o.url, o.store))
        .slice(0, 3)
        .map((o) => ({ name: o.store, url: o.url }));
      if (stores.length === 0 && item.store) {
        stores.push({ name: item.store, url: item.url });
      }

      list.push({
        key: `live-${item.id}`,
        kind: 'live',
        title: item.title,
        image: item.image,
        price: item.price,
        bestStore: item.store,
        stores,
        badgeText:
          item.storeCount > 1 ? `${item.storeCount} live stores` : `Live on ${item.store}`,
        subText: 'Track & Compare ↵',
        live: item,
      });
    }

    return list;
  }, [isUrlInput, trackedData, liveData]);

  const safeActiveIdx = rows.length > 0 ? Math.min(activeIndex, rows.length - 1) : 0;

  useEffect(() => {
    if (!isOpen) return;
    const activeRow = rows[safeActiveIdx];
    if (activeRow) rowRefs.current[activeRow.key]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen, rows, safeActiveIdx]);

  const closePalette = () => {
    setIsOpen(false);
    setActionError('');
    setPendingKey(null);
  };

  const handleTrackDirectUrl = async (rawUrl: string) => {
    if (pendingKey) return;
    const normalized = normalizeShoppingUrl(rawUrl);
    setActionError('');
    setPendingKey('url-direct');
    try {
      const res = await trackProductUrl(normalized, { autoCompare: false });
      closePalette();
      navigate(`/product/${res.product.slug || res.product.id}?autoCompare=1`);
    } catch (err) {
      setActionError(extractApiError(err, 'Failed to track that URL.').message);
      setPendingKey(null);
    }
  };

  const handleSelectRow = async (row: PaletteRow) => {
    if (pendingKey) return;
    setActionError('');
    if (row.kind === 'tracked' && row.tracked) {
      if (query.trim()) recordTopic(query.trim());
      closePalette();
      navigate(`/product/${row.tracked.slug || row.tracked.id}`);
      return;
    }

    if (row.kind === 'live' && row.live) {
      setPendingKey(row.key);
      try {
        const res = await trackFromSearch({
          url: row.live.url,
          fallbackProduct: {
            title: row.live.title,
            price: row.live.price,
            store: row.live.store,
            image: row.live.image,
            brand: row.live.brand,
            shipping: row.live.shipping,
            seller: row.live.seller,
            offers: row.live.offers,
          },
          autoCompare: row.live.storeCount <= 1,
        });
        if (query.trim()) recordTopic(query.trim());
        closePalette();
        navigate(`/product/${res.product.slug || res.product.id}`);
      } catch (err) {
        setActionError(extractApiError(err, 'Failed to open live product.').message);
        setPendingKey(null);
      }
    }
  };

  const handleModalKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
      return;
    }

    if (e.altKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      closePalette();
      navigate('/compare');
      return;
    }
    if (e.altKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      closePalette();
      navigate('/drops');
      return;
    }
    if (e.altKey && e.key.toLowerCase() === 't') {
      e.preventDefault();
      setQuery('https://');
      inputRef.current?.focus();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (rows.length > 0) setActiveIndex((prev) => (prev + 1) % rows.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length > 0) setActiveIndex((prev) => (prev - 1 + rows.length) % rows.length);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (pendingKey) return;
      if (isUrlInput) {
        void handleTrackDirectUrl(query);
        return;
      }
      if (rows[safeActiveIdx]) {
        void handleSelectRow(rows[safeActiveIdx]);
      } else if (query.trim()) {
        closePalette();
        navigate(`/search?q=${encodeURIComponent(query.trim())}`);
      }
    }
  };

  if (!isOpen) return null;

  const isLoading = trackedFetching || liveFetching;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center bg-slate-950/35 backdrop-blur-sm px-4 pt-[9vh]"
      onClick={closePalette}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick Search & Track Palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleModalKeyDown}
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Top Search Bar */}
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
          <Search className="h-5 w-5 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
              setActionError('');
            }}
            placeholder="Search products or paste product URL..."
            className="flex-1 bg-transparent text-base font-medium text-slate-900 placeholder:text-slate-400 outline-none"
          />
          {isLoading && <Loader2 className="h-4 w-4 animate-spin text-emerald-700 shrink-0" />}
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
            <button
              type="button"
              onClick={closePalette}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
            >
              ESC
            </button>
            <button
              type="button"
              disabled={Boolean(pendingKey)}
              onClick={() => {
                if (isUrlInput) {
                  void handleTrackDirectUrl(query);
                } else if (rows[safeActiveIdx]) {
                  void handleSelectRow(rows[safeActiveIdx]);
                } else if (query.trim()) {
                  closePalette();
                  navigate(`/search?q=${encodeURIComponent(query.trim())}`);
                }
              }}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
            >
              ↵ Enter
            </button>
          </div>
        </div>

        {actionError && (
          <div className="mx-4 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
            {actionError}
          </div>
        )}

        {/* Body */}
        <div className="max-h-[380px] overflow-y-auto px-3 py-3">
          {isUrlInput ? (
            <button
              type="button"
              disabled={pendingKey === 'url-direct'}
              onClick={() => handleTrackDirectUrl(query)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-left hover:bg-emerald-50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                  {pendingKey === 'url-direct' ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Link2 className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900">
                    Track &amp; Compare Product URL
                  </div>
                  <div className="text-xs text-emerald-800 truncate">{query.trim()}</div>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-700 shrink-0">
                Fetch Live Price ↵
              </span>
            </button>
          ) : (
            <>
              <div className="px-2 pb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <span>
                  {debouncedQuery ? 'Live Product Results' : 'Recently Tracked Products'}
                </span>
                {liveData && !isUrlInput && debouncedQuery.length >= 2 && (
                  <span className="inline-flex items-center gap-1 font-medium normal-case text-emerald-700">
                    <Sparkles className="h-3 w-3" />
                    Indian live catalog active
                  </span>
                )}
              </div>

              {rows.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  {isLoading
                    ? 'Searching tracked products & live Indian stores...'
                    : 'No matches found. Press Enter to run a full live store search or paste a URL.'}
                </div>
              ) : (
                <div className="space-y-1">
                  {rows.map((row, idx) => {
                    const active = idx === safeActiveIdx;
                    const busy = pendingKey === row.key;
                    return (
                      <button
                        key={row.key}
                        ref={(node) => { rowRefs.current[row.key] = node; }}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelectRow(row)}
                        className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                          active ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-11 w-11 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                            <ProductImage
                              src={row.image}
                              alt={row.title}
                              className="h-full w-full object-contain mix-blend-multiply"
                              iconClassName="h-5 w-5 text-slate-300"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 line-clamp-1">
                              {row.title}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {row.stores.map((s) => (
                                <span
                                  key={s.name}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
                                >
                                  <LogoBadge
                                    src={getStoreLogo(s.name, s.url)}
                                    alt={s.name}
                                    size="sm"
                                    showFallbackIcon={false}
                                  />
                                  <span>{s.name}</span>
                                </span>
                              ))}
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  row.kind === 'tracked'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {row.badgeText}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 pl-2">
                          <div className="text-sm font-bold text-slate-900 flex items-center justify-end gap-1.5">
                            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />}
                            <span>₹{row.price.toLocaleString('en-IN')}</span>
                          </div>
                          <div
                            className={`text-[11px] font-medium mt-0.5 ${
                              row.subText === 'Lowest Price' || row.subText.startsWith('Save')
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {row.subText}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Quick Actions */}
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Quick Actions
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setQuery('https://');
                inputRef.current?.focus();
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:text-emerald-800 transition-colors cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5 text-slate-500" />
              <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                Alt+T
              </kbd>
              <span>Track Any URL</span>
            </button>

            <button
              type="button"
              onClick={() => {
                closePalette();
                navigate('/compare');
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:text-emerald-800 transition-colors cursor-pointer"
            >
              <GitCompareArrows className="h-3.5 w-3.5 text-slate-500" />
              <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                Alt+C
              </kbd>
              <span>Open VS Compare</span>
            </button>

            <button
              type="button"
              onClick={() => {
                closePalette();
                navigate('/drops');
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:text-emerald-800 transition-colors cursor-pointer"
            >
              <TrendingDown className="h-3.5 w-3.5 text-slate-500" />
              <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                Alt+D
              </kbd>
              <span>View Price Drops</span>
            </button>
          </div>
        </div>

        {/* Footer keyboard hints */}
        <div className="border-t border-slate-100 bg-white px-4 py-2 text-[11px] text-slate-400 flex items-center gap-3">
          <span>↑↓ Navigate</span>
          <span>•</span>
          <span>Enter Select</span>
          <span>•</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
}
