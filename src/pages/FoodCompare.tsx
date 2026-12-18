import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Plus,
  Puzzle,
  Search,
  Sparkles,
  Star,
  Trash2,
  TrendingDown,
  UtensilsCrossed,
} from 'lucide-react';
import LogoBadge from '../components/LogoBadge';
import {
  compareFoodCartsApi,
  compareNearbyPlatformsApi,
  extractApiError,
  fetchNearbyRestaurants,
  fetchRestaurantPlatforms,
} from '../lib/api';
import { getStoreLogo } from '../lib/logos';
import type {
  FoodCartCompareResponse,
  FoodCartInput,
  FoodVenueType,
  NearbyRestaurant,
} from '../types/food';

const QUICK_AREAS = [
  'Connaught Place, New Delhi',
  'Sector 18, Noida',
  'Indiranagar, Bengaluru',
  'Bandra West, Mumbai',
  'FC Road, Pune',
];

const QUICK_DISHES = ['Biryani', 'Pizza', 'North Indian', 'Burgers', 'South Indian', 'Chinese'];

interface EditableDishRow {
  id: string;
  name: string;
  qty: number;
  zomatoPrice: string;
  swiggyPrice: string;
  magicpinPrice: string;
}

interface PlatformFeesState {
  deliveryFee: string;
  packagingFee: string;
  platformFee: string;
  couponDiscount: string;
  bankDiscount: string;
  couponCode: string;
  applyGst: boolean;
}

type PlatformFeeMap = Record<'Zomato' | 'Swiggy' | 'Magicpin', PlatformFeesState>;

declare global {
  interface Window {
    __COMPARIO_EXTENSION_CARTS__?: FoodCartInput[];
  }
}

function formatInr(val: number) {
  return `₹${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;
}

function localCompareFallback(carts: FoodCartInput[]): FoodCartCompareResponse {
  const normalized = carts
    .map((raw) => {
      const items = (raw.items || [])
        .map((it) => ({
          name: it.name.trim(),
          qty: Math.max(1, Math.round(Number(it.qty || 1))),
          unitPrice: Math.max(0, Number(it.price || 0)),
          lineTotal: Math.max(0, Number(it.price || 0)) * Math.max(1, Math.round(Number(it.qty || 1))),
        }))
        .filter((it) => it.name && it.lineTotal > 0);

      const itemSubtotal =
        items.length > 0
          ? items.reduce((s, i) => s + i.lineTotal, 0)
          : Math.max(0, Number(raw.itemSubtotal || 0));
      const gstAmount =
        raw.gstAmount !== undefined && raw.gstAmount !== null
          ? Math.max(0, Number(raw.gstAmount))
          : raw.applyStandardGst
            ? Math.round(itemSubtotal * 0.05)
            : 0;
      const deliveryFee = Math.max(0, Number(raw.deliveryFee || 0));
      const packagingFee = Math.max(0, Number(raw.packagingFee || 0));
      const platformFee = Math.max(0, Number(raw.platformFee || 0));
      const couponDiscount = Math.max(0, Number(raw.couponDiscount || 0));
      const bankDiscount = Math.max(0, Number(raw.bankDiscount || 0));
      const computed = Math.max(
        0,
        Math.round(
          itemSubtotal +
            deliveryFee +
            packagingFee +
            platformFee +
            gstAmount -
            couponDiscount -
            bankDiscount
        )
      );
      const finalTotal =
        raw.preferParsedTotal && raw.finalTotal && raw.finalTotal > 0
          ? Math.round(raw.finalTotal)
          : computed;

      return {
        platform: raw.platform,
        restaurantName: raw.restaurantName || '',
        couponCode: raw.couponCode || '',
        membershipLabel: raw.membershipLabel || '',
        capturedAt: new Date().toISOString(),
        source: raw.source || 'manual',
        items,
        itemSubtotal,
        deliveryFee,
        packagingFee,
        platformFee,
        gstAmount,
        couponDiscount,
        bankDiscount,
        finalTotal,
      };
    })
    .filter((c) => c.itemSubtotal > 0 || c.finalTotal > 0);

  if (normalized.length === 0) {
    return {
      carts: [],
      cheapest: null,
      mostExpensive: null,
      savings: 0,
      savingsPercent: 0,
      dishMatches: [],
    };
  }

  const sorted = [...normalized].sort((a, b) => a.finalTotal - b.finalTotal);
  const cheapest = sorted[0];
  const mostExpensive = sorted[sorted.length - 1];
  const savings = Math.max(0, Math.round(mostExpensive.finalTotal - cheapest.finalTotal));
  const savingsPercent =
    mostExpensive.finalTotal > 0 ? Math.round((savings / mostExpensive.finalTotal) * 100) : 0;

  return {
    carts: sorted,
    cheapest: {
      platform: cheapest.platform,
      finalTotal: cheapest.finalTotal,
      restaurantName: cheapest.restaurantName,
    },
    mostExpensive: {
      platform: mostExpensive.platform,
      finalTotal: mostExpensive.finalTotal,
    },
    savings,
    savingsPercent,
    dishMatches: [],
  };
}

export default function FoodCompare() {
  const [dishInput, setDishInput] = useState('');
  const [areaInput, setAreaInput] = useState('Connaught Place, New Delhi');
  const [venueType, setVenueType] = useState<FoodVenueType>('all');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [locationBannerDismissed, setLocationBannerDismissed] = useState(false);
  const autoGeoCheckedRef = useRef(false);
  const [submittedSearch, setSubmittedSearch] = useState<{
    area: string;
    query: string;
    venueType: FoodVenueType;
    lat: number | null;
    lng: number | null;
  }>({
    area: 'Connaught Place, New Delhi',
    query: '',
    venueType: 'all',
    lat: null,
    lng: null,
  });

  const [selectedRestaurant, setSelectedRestaurant] = useState<NearbyRestaurant | null>(null);
  const [showExtensionGuide, setShowExtensionGuide] = useState(false);
  const [extensionCarts, setExtensionCarts] = useState<FoodCartInput[]>(() =>
    Array.isArray(window.__COMPARIO_EXTENSION_CARTS__) ? window.__COMPARIO_EXTENSION_CARTS__ : []
  );
  const [useExtensionCarts, setUseExtensionCarts] = useState<boolean>(
    () => Array.isArray(window.__COMPARIO_EXTENSION_CARTS__) && window.__COMPARIO_EXTENSION_CARTS__.length > 0
  );

  const [dishRows, setDishRows] = useState<EditableDishRow[]>([
    {
      id: 'dish-1',
      name: '',
      qty: 1,
      zomatoPrice: '',
      swiggyPrice: '',
      magicpinPrice: '',
    },
  ]);

  const [fees, setFees] = useState<PlatformFeeMap>({
    Zomato: {
      deliveryFee: '35',
      packagingFee: '20',
      platformFee: '10',
      couponDiscount: '0',
      bankDiscount: '0',
      couponCode: '',
      applyGst: true,
    },
    Swiggy: {
      deliveryFee: '35',
      packagingFee: '20',
      platformFee: '10',
      couponDiscount: '0',
      bankDiscount: '0',
      couponCode: '',
      applyGst: true,
    },
    Magicpin: {
      deliveryFee: '25',
      packagingFee: '15',
      platformFee: '5',
      couponDiscount: '0',
      bankDiscount: '0',
      couponCode: '',
      applyGst: true,
    },
  });

  // Listen for live Zomato/Swiggy carts synced from Compario Chrome Extension
  useEffect(() => {
    const syncFromWindow = () => {
      if (Array.isArray(window.__COMPARIO_EXTENSION_CARTS__)) {
        setExtensionCarts(window.__COMPARIO_EXTENSION_CARTS__);
        if (window.__COMPARIO_EXTENSION_CARTS__.length > 0) {
          setUseExtensionCarts(true);
        }
      }
    };

    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ carts?: FoodCartInput[] }>;
      const next = custom.detail?.carts;
      if (Array.isArray(next)) {
        window.__COMPARIO_EXTENSION_CARTS__ = next;
        setExtensionCarts(next);
        if (next.length > 0) setUseExtensionCarts(true);
      }
    };

    syncFromWindow();
    window.addEventListener('compario-extension-carts', handler);
    return () => window.removeEventListener('compario-extension-carts', handler);
  }, []);

  const nearbyQuery = useQuery({
    queryKey: [
      'food-nearby',
      submittedSearch.area,
      submittedSearch.query,
      submittedSearch.venueType,
      submittedSearch.lat,
      submittedSearch.lng,
    ],
    queryFn: async () => {
      const res = await fetchNearbyRestaurants({
        area: submittedSearch.area,
        query: submittedSearch.query,
        venueType: submittedSearch.venueType,
        lat: submittedSearch.lat,
        lng: submittedSearch.lng,
        limit: 18,
      });
      if (res.resolvedArea && !submittedSearch.area) {
        setAreaInput(res.resolvedArea);
      }
      return res;
    },
    enabled: Boolean(
      submittedSearch.area || submittedSearch.query || submittedSearch.lat !== null
    ),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const restaurants = useMemo(() => nearbyQuery.data?.restaurants || [], [nearbyQuery.data]);
  const activeRestaurant = useMemo(() => {
    if (selectedRestaurant && restaurants.some((r) => r.id === selectedRestaurant.id)) {
      return selectedRestaurant;
    }
    return restaurants[0] || null;
  }, [selectedRestaurant, restaurants]);

  const resolvedSearchArea =
    nearbyQuery.data?.resolvedArea || submittedSearch.area || activeRestaurant?.address || '';

  const compareNearbyQuery = useQuery({
    queryKey: [
      'food-compare-nearby',
      restaurants.slice(0, 5).map((r) => r.id).join('|'),
      resolvedSearchArea,
      submittedSearch.query,
    ],
    queryFn: () =>
      compareNearbyPlatformsApi({
        restaurants: restaurants.slice(0, 5).map((r) => ({
          id: r.id,
          name: r.name,
          address: r.address,
          venueKind: r.venueKind,
          rating: r.rating,
          distanceKm: r.distanceKm,
          website: r.website,
        })),
        area: resolvedSearchArea,
        dish: submittedSearch.query,
        limit: 5,
      }),
    enabled: restaurants.length > 0,
    staleTime: 15 * 60 * 1000,
    retry: false,
  });

  const platformsQuery = useQuery({
    queryKey: [
      'food-platforms',
      activeRestaurant?.name || '',
      resolvedSearchArea,
      submittedSearch.query,
    ],
    queryFn: () =>
      fetchRestaurantPlatforms({
        restaurant: activeRestaurant!.name,
        area: resolvedSearchArea || activeRestaurant!.address,
        dish: submittedSearch.query,
        website: activeRestaurant!.website,
      }),
    enabled: Boolean(activeRestaurant?.name),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const handleUseGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is not supported on this device.');
      return;
    }
    setGeoError('');
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setCoords({ lat, lng });
        setAreaInput('');
        setGeoLoading(false);
        setSelectedRestaurant(null);
        setSubmittedSearch((prev) => ({
          area: '',
          query: dishInput.trim(),
          venueType: prev.venueType,
          lat,
          lng,
        }));
      },
      (err) => {
        setGeoLoading(false);
        setGeoError(
          err.message || 'Location permission denied. Enter your area or pincode above.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [dishInput]);

  // Silently auto-detect GPS on mount only if permission was already granted
  useEffect(() => {
    if (autoGeoCheckedRef.current) return;
    autoGeoCheckedRef.current = true;
    if (!navigator.permissions?.query || !navigator.geolocation) return;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (status.state === 'granted') {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const lat = Number(pos.coords.latitude.toFixed(5));
              const lng = Number(pos.coords.longitude.toFixed(5));
              setCoords({ lat, lng });
              setAreaInput('');
              setSubmittedSearch((prev) => ({ ...prev, area: '', lat, lng }));
            },
            () => {
              // Ignore silent background failure; user still has manual prompt
            },
            { enableHighAccuracy: true, timeout: 8000 }
          );
        }
      })
      .catch(() => {
        // Permissions API unsupported
      });
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setGeoError('');
    setSelectedRestaurant(null);
    const trimmedArea = areaInput.trim();
    const useCoords = !trimmedArea && coords ? coords : null;
    setSubmittedSearch({
      area: trimmedArea,
      query: dishInput.trim(),
      venueType,
      lat: useCoords?.lat ?? null,
      lng: useCoords?.lng ?? null,
    });
  };

  const manualCartsPayload = useMemo<FoodCartInput[]>(() => {
    const platforms = ['Zomato', 'Swiggy', 'Magicpin'] as const;
    return platforms
      .map((plat): FoodCartInput | null => {
        const fee = fees[plat];
        const items = dishRows
          .map((row) => {
            const rawPrice =
              plat === 'Zomato'
                ? row.zomatoPrice
                : plat === 'Swiggy'
                  ? row.swiggyPrice
                  : row.magicpinPrice;
            const numPrice = Number(rawPrice);
            return {
              name: row.name.trim() || 'Dish Item',
              qty: Math.max(1, Number(row.qty || 1)),
              price: Number.isFinite(numPrice) && numPrice > 0 ? numPrice : 0,
            };
          })
          .filter((it) => it.price > 0);

        if (items.length === 0) return null;

        return {
          platform: plat,
          restaurantName: activeRestaurant?.name || 'Selected Restaurant',
          couponCode: fee.couponCode,
          applyStandardGst: fee.applyGst,
          items,
          deliveryFee: Number(fee.deliveryFee) || 0,
          packagingFee: Number(fee.packagingFee) || 0,
          platformFee: Number(fee.platformFee) || 0,
          couponDiscount: Number(fee.couponDiscount) || 0,
          bankDiscount: Number(fee.bankDiscount) || 0,
        };
      })
      .filter((c): c is FoodCartInput => c !== null);
  }, [dishRows, fees, activeRestaurant]);

  const activeCartsInput = useMemo(() => {
    if (useExtensionCarts && extensionCarts.length > 0) return extensionCarts;
    return manualCartsPayload;
  }, [useExtensionCarts, extensionCarts, manualCartsPayload]);

  const compareQuery = useQuery({
    queryKey: ['food-compare-carts', JSON.stringify(activeCartsInput)],
    queryFn: () => compareFoodCartsApi(activeCartsInput),
    enabled: activeCartsInput.length > 0,
    staleTime: 60_000,
    retry: false,
  });

  const comparisonResult = useMemo<FoodCartCompareResponse>(() => {
    if (compareQuery.data) return compareQuery.data;
    return localCompareFallback(activeCartsInput);
  }, [compareQuery.data, activeCartsInput]);

  const updateFeeField = (
    plat: 'Zomato' | 'Swiggy' | 'Magicpin',
    field: keyof PlatformFeesState,
    value: string | boolean
  ) => {
    setFees((prev) => ({
      ...prev,
      [plat]: {
        ...prev[plat],
        [field]: value,
      },
    }));
  };

  const addDishRow = () => {
    setDishRows((prev) => [
      ...prev,
      {
        id: `dish-${Date.now()}`,
        name: '',
        qty: 1,
        zomatoPrice: '',
        swiggyPrice: '',
        magicpinPrice: '',
      },
    ]);
  };

  const updateDishRow = (id: string, patch: Partial<EditableDishRow>) => {
    setDishRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeDishRow = (id: string) => {
    setDishRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const prefillDishFromSnippet = (platformName: string, dish: string, price: number) => {
    const platKey =
      platformName === 'Zomato'
        ? 'zomatoPrice'
        : platformName === 'Swiggy'
          ? 'swiggyPrice'
          : platformName === 'Magicpin'
            ? 'magicpinPrice'
            : null;
    if (!platKey) return;
    setUseExtensionCarts(false);
    setDishRows((prev) => {
      const existingIdx = prev.findIndex(
        (r) => r.name.trim().toLowerCase() === dish.trim().toLowerCase() || !r.name.trim()
      );
      if (existingIdx >= 0) {
        return prev.map((r, i) =>
          i === existingIdx ? { ...r, name: dish, [platKey]: String(price) } : r
        );
      }
      return [
        ...prev,
        {
          id: `dish-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: dish,
          qty: 1,
          zomatoPrice: platKey === 'zomatoPrice' ? String(price) : '',
          swiggyPrice: platKey === 'swiggyPrice' ? String(price) : '',
          magicpinPrice: platKey === 'magicpinPrice' ? String(price) : '',
        },
      ];
    });
  };

  const whatsappShareUrl = useMemo(() => {
    if (!comparisonResult.cheapest || comparisonResult.carts.length < 2) return '';
    const summaryLines = comparisonResult.carts.map(
      (c) => `${c.platform}: ${formatInr(c.finalTotal)}`
    );
    const msg = [
      `Food Price Comparison${activeRestaurant ? ` for ${activeRestaurant.name}` : ''}:`,
      ...summaryLines,
      comparisonResult.savings > 0
        ? `Best option: ${comparisonResult.cheapest.platform} (Save ${formatInr(comparisonResult.savings)}!)`
        : '',
      'Checked via Compario Food Compare',
    ]
      .filter(Boolean)
      .join(' | ');
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [comparisonResult, activeRestaurant]);

  return (
    <div className="space-y-8 pb-20">
      {/* Header & Location/Dish Finder */}
      <section className="bg-surface border border-border rounded-3xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold mb-3">
              <UtensilsCrossed className="w-3.5 h-3.5" />
              <span>Nearby Food &amp; Platform Comparison</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-text-primary tracking-tight">
              Compare Hotels &amp; Restaurants Across Zomato, Swiggy &amp; Magicpin
            </h1>
            <p className="text-sm text-text-secondary mt-1.5 max-w-3xl">
              Share your location to discover nearby hotels &amp; restaurants, see overall platform ratings &amp; cost-for-two verdicts (BuyHatke style), and calculate exact checkout savings.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowExtensionGuide((v) => !v)}
            className="inline-flex items-center gap-2 self-start lg:self-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
          >
            <Puzzle className="w-4 h-4" />
            <span>BuyHatke-Style Chrome Extension</span>
            {showExtensionGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Location Ask / GPS Prompt Banner */}
        {!coords && !locationBannerDismissed && (
          <div className="mb-5 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-emerald-100 p-2 text-emerald-700 shrink-0">
                <Navigation className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  Allow Location for Exact Nearby Hotels &amp; Restaurants
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Detect your current street/city automatically, sort venues by distance (km), and rank Zomato vs Swiggy around you.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleUseGps}
                disabled={geoLoading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                {geoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
                <span>Use My Location</span>
              </button>
              <button
                type="button"
                onClick={() => setLocationBannerDismissed(true)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Skip
              </button>
            </div>
          </div>
        )}

        {showExtensionGuide && (
          <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 text-xs text-slate-700 space-y-2">
            <p className="font-bold text-emerald-900 text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-700" />
              Auto-Read Real Zomato &amp; Swiggy Carts (Zero Anti-Bot Blocks)
            </p>
            <p>
              Because Zomato &amp; Swiggy protect live dish carts behind per-user GPS &amp; login sessions, the included{' '}
              <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-semibold">C:\Compario\extension</code>{' '}
              Chrome extension reads your real cart directly inside your open browser tab and syncs it right here:
            </p>
            <ol className="list-decimal pl-5 space-y-1 text-slate-700">
              <li>
                <a
                  href="/downloads/compario-extension.zip"
                  download="compario-extension.zip"
                  className="font-semibold text-emerald-800 underline hover:text-emerald-950"
                >
                  Download compario-extension.zip (Free)
                </a>{' '}
                and extract it — or on this PC use <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200">C:\Compario\extension</code> directly.
              </li>
              <li>Open <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200">chrome://extensions</code> in Chrome/Edge and enable <strong>Developer mode</strong>.</li>
              <li>Click <strong>Load unpacked</strong> and select the extension folder. Open any restaurant on <strong>Zomato</strong> or <strong>Swiggy</strong> (or Amazon/Flipkart) to compare live!</li>
            </ol>
          </div>
        )}

        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={dishInput}
              onChange={(e) => setDishInput(e.target.value)}
              placeholder="Dish, cuisine, or restaurant (e.g. Biryani, Pizza, Haldiram)"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-background text-sm text-text-primary focus:bg-surface focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
            />
          </div>

          <div className="md:col-span-4 relative">
            <MapPin className="w-4 h-4 text-text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={areaInput}
              onChange={(e) => {
                setAreaInput(e.target.value);
                if (e.target.value.trim()) setCoords(null);
              }}
              placeholder="Area, city, or pincode (e.g. Sector 18 Noida)"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-background text-sm text-text-primary focus:bg-surface focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
            />
          </div>

          <div className="md:col-span-3 flex gap-2">
            <button
              type="button"
              onClick={handleUseGps}
              disabled={geoLoading}
              title="Use my current GPS location"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-xl border border-border bg-background hover:border-emerald-400 text-xs font-semibold text-text-primary transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            >
              {geoLoading ? <Loader2 className="w-4 h-4 animate-spin text-emerald-700" /> : <Navigation className="w-4 h-4 text-emerald-700" />}
              <span>GPS</span>
            </button>

            <button
              type="submit"
              disabled={nearbyQuery.isFetching}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {nearbyQuery.isFetching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Searching...</span>
                </>
              ) : (
                <span>Find Restaurants</span>
              )}
            </button>
          </div>
        </form>

        {geoError && (
          <p className="mt-2.5 text-xs text-red-600 font-medium">{geoError}</p>
        )}

        {coords && (
          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-800">
            <Navigation className="w-3 h-3" />
            <span>GPS active ({coords.lat.toFixed(3)}, {coords.lng.toFixed(3)}) — sorted by distance</span>
          </div>
        )}

        {/* Venue Type Tabs + Quick presets */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mr-1">
            Show:
          </span>
          {(
            [
              ['all', 'All (Hotels & Restaurants)'],
              ['restaurants', 'Restaurants & Cafes'],
              ['hotels', 'Hotels & Dining'],
            ] as const
          ).map(([typeVal, label]) => (
            <button
              key={typeVal}
              type="button"
              onClick={() => {
                setVenueType(typeVal);
                setSelectedRestaurant(null);
                setSubmittedSearch((prev) => ({ ...prev, venueType: typeVal }));
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                submittedSearch.venueType === typeVal
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-background text-text-secondary border-border hover:border-slate-300 hover:text-text-primary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mr-1">
            Areas:
          </span>
          {QUICK_AREAS.map((area) => (
            <button
              key={area}
              type="button"
              onClick={() => {
                setCoords(null);
                setAreaInput(area);
                setSelectedRestaurant(null);
                setSubmittedSearch((prev) => ({
                  ...prev,
                  area,
                  query: dishInput.trim(),
                  lat: null,
                  lng: null,
                }));
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                submittedSearch.area === area
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-background text-text-secondary border-border hover:border-emerald-300 hover:text-text-primary'
              }`}
            >
              {area}
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary mr-1">
            Cravings:
          </span>
          {QUICK_DISHES.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                setDishInput(d);
                setSelectedRestaurant(null);
                setSubmittedSearch((prev) => ({ ...prev, query: d }));
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                submittedSearch.query === d
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-background text-text-secondary border-border hover:border-slate-300 hover:text-text-primary'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </section>

      {/* Synced Extension Banner if carts present */}
      {extensionCarts.length > 0 && (
        <section className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>Live Carts Synced from Compario Chrome Extension ({extensionCarts.length} platforms)</span>
            </div>
            <p className="text-xs text-emerald-800 mt-1">
              {extensionCarts
                .map((c) => `${c.platform}${c.restaurantName ? ` (${c.restaurantName})` : ''}: ${formatInr(c.finalTotal || c.itemSubtotal || 0)}`)
                .join('  •  ')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUseExtensionCarts((v) => !v)}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              {useExtensionCarts ? 'Using Live Extension Carts ✓' : 'Load Extension Carts'}
            </button>
          </div>
        </section>
      )}

      {/* BuyHatke-Style Overall Area Platform Leaderboard */}
      {(compareNearbyQuery.isLoading || (compareNearbyQuery.data && compareNearbyQuery.data.checkedCount > 0)) && (
        <section className="bg-surface border border-border rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-emerald-700" />
                <h2 className="text-base sm:text-lg font-bold text-text-primary">
                  Overall Platform Comparison Around {nearbyQuery.data?.area || submittedSearch.area || 'You'}
                </h2>
              </div>
              <p className="text-xs text-text-secondary mt-0.5">
                {compareNearbyQuery.isLoading
                  ? 'Scanning Zomato, Swiggy, Magicpin & EatSure across your top nearby hotels & restaurants...'
                  : compareNearbyQuery.data?.recommendedPlatform
                    ? `Winner: ${compareNearbyQuery.data.recommendedPlatform.platform} — ${compareNearbyQuery.data.recommendedPlatform.reason}`
                    : `Scanned top ${compareNearbyQuery.data?.checkedCount || 0} nearby venues`}
              </p>
            </div>
            {compareNearbyQuery.data?.recommendedPlatform && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800 self-start sm:self-center shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                Best Overall: {compareNearbyQuery.data.recommendedPlatform.platform}
              </span>
            )}
          </div>

          {compareNearbyQuery.isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="h-20 rounded-2xl border border-border bg-background animate-pulse" />
              ))}
            </div>
          ) : compareNearbyQuery.data ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {compareNearbyQuery.data.overallPlatforms.slice(0, 4).map((plat, idx) => (
                <div
                  key={plat.platform}
                  className={`rounded-2xl border p-3.5 ${
                    idx === 0
                      ? 'border-emerald-300 bg-emerald-50/50'
                      : 'border-border bg-background/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <LogoBadge src={getStoreLogo(plat.platform)} alt={plat.platform} size="sm" />
                      <span className="font-bold text-xs sm:text-sm text-text-primary truncate">
                        {plat.platform}
                      </span>
                    </div>
                    {idx === 0 && (
                      <span className="rounded-full bg-emerald-700 text-white text-[9px] font-bold px-2 py-0.5 shrink-0">
                        TOP
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between text-xs">
                    <span className="text-text-secondary">
                      {plat.verifiedCount}/{plat.totalChecked} indexed
                    </span>
                    {plat.avgRating !== null && (
                      <span className="font-bold text-amber-700">{plat.avgRating.toFixed(1)}★</span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-text-primary">
                    {plat.avgCostForTwo
                      ? `Avg ${formatInr(plat.avgCostForTwo)} for two`
                      : plat.dishSnippetCount > 0
                        ? `${plat.dishSnippetCount} live dish prices`
                        : 'Live search verified'}
                    {plat.cheapestWins > 0 ? ` · ${plat.cheapestWins} cheapest` : ''}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Real Nearby Restaurants */}
        <section className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="text-lg font-bold text-text-primary">
                Nearby Hotels &amp; Restaurants
              </h2>
              <p className="text-xs text-text-secondary">
                Real Google Places listings in {nearbyQuery.data?.area || submittedSearch.area || 'your area'}
                {nearbyQuery.data?.cached ? ' · cached' : ''}
              </p>
            </div>
            {restaurants.length > 0 && (
              <span className="text-xs font-semibold bg-surface border border-border px-2.5 py-1 rounded-full text-text-secondary">
                {restaurants.length} found
              </span>
            )}
          </div>

          {nearbyQuery.isLoading ? (
            <div className="bg-surface border border-border rounded-2xl p-10 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-700 mx-auto mb-3" />
              <p className="text-sm font-semibold text-text-primary">Finding real restaurants near you...</p>
            </div>
          ) : nearbyQuery.isError ? (
            <div className="bg-surface border border-red-200 rounded-2xl p-6 text-xs text-red-700">
              {extractApiError(nearbyQuery.error, 'Could not fetch nearby restaurants.').message}
            </div>
          ) : restaurants.length === 0 ? (
            <div className="bg-surface border border-border rounded-2xl p-8 text-center text-sm text-text-secondary">
              No restaurants found for that filter. Try another area or broader dish keyword.
            </div>
          ) : (
            <div className="space-y-3 max-h-[820px] overflow-y-auto pr-1">
              {restaurants.map((rest) => {
                const isSelected = activeRestaurant?.id === rest.id;
                return (
                  <div
                    key={rest.id}
                    onClick={() => setSelectedRestaurant(rest)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedRestaurant(rest);
                      }
                    }}
                    className={`w-full text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/60 border-emerald-500 shadow-sm'
                        : 'bg-surface border-border hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-bold text-text-primary text-sm sm:text-base">
                            {rest.name}
                          </h3>
                          {rest.venueKind === 'Hotel' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                              <Building2 className="w-2.5 h-2.5" />
                              Hotel
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-emerald-700 font-medium mt-0.5">
                          {rest.category}
                          {rest.priceLevel ? ` · ${rest.priceLevel}` : ''}
                          {rest.distanceKm !== null ? ` · ${rest.distanceKm} km away` : ''}
                        </p>
                      </div>
                      {rest.rating !== null && (
                        <div className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2 py-1 text-xs font-bold text-amber-800 shrink-0">
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                          <span>{rest.rating.toFixed(1)}</span>
                          {rest.ratingCount !== null && (
                            <span className="font-normal text-[10px] text-amber-700">
                              ({rest.ratingCount > 999 ? `${(rest.ratingCount / 1000).toFixed(1)}k` : rest.ratingCount})
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {rest.address && (
                      <p className="text-xs text-text-secondary mt-2 line-clamp-2">{rest.address}</p>
                    )}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className={isSelected ? 'font-semibold text-emerald-800' : 'text-text-secondary'}>
                        {isSelected ? 'Selected for comparison →' : 'Click to inspect platforms'}
                      </span>
                      {rest.platformSearchUrls && (
                        <div
                          className="flex flex-wrap items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {(['Zomato', 'Swiggy', 'Magicpin'] as const).map((pName) => (
                            <a
                              key={pName}
                              href={rest.platformSearchUrls![pName]}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-md border border-border bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-emerald-400 hover:text-emerald-800"
                            >
                              {pName}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Platform Listings + Real Final Bill Comparator */}
        <section className="lg:col-span-7 space-y-6">
          {/* Platform Intelligence Box */}
          <div className="bg-surface border border-border rounded-3xl p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-lg font-bold text-text-primary">
                  {activeRestaurant ? activeRestaurant.name : 'Select a Restaurant'}
                </h2>
                <p className="text-xs text-text-secondary">
                  Live platform links, verified ratings &amp; cost-for-two indexed across delivery apps
                </p>
              </div>
              {platformsQuery.data?.cached && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 self-start">
                  Cached 30m
                </span>
              )}
            </div>

            {!activeRestaurant ? (
              <p className="text-sm text-text-secondary py-6 text-center">
                Pick any restaurant on the left to inspect its Zomato, Swiggy, Magicpin, EatSure &amp; direct links.
              </p>
            ) : platformsQuery.isLoading ? (
              <div className="py-10 text-center">
                <Loader2 className="w-7 h-7 animate-spin text-emerald-700 mx-auto mb-2" />
                <p className="text-xs text-text-secondary">
                  Checking Zomato, Swiggy, Magicpin &amp; EatSure for {activeRestaurant.name}...
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {platformsQuery.data?.verdict && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      <div className="text-xs">
                        <span className="font-bold text-emerald-950">BuyHatke Verdict: </span>
                        <span className="text-emerald-900">{platformsQuery.data.verdict.summaryLine}</span>
                      </div>
                    </div>
                    {platformsQuery.data.verdict.hasDirectSite && (
                      <span className="rounded-full bg-white border border-emerald-300 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 shrink-0 self-start sm:self-center">
                        Direct Venue Site Found
                      </span>
                    )}
                  </div>
                )}

                {(platformsQuery.data?.platforms || []).map((offer) => (
                  <div
                    key={offer.platform}
                    className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      offer.urlType === 'verified_listing'
                        ? 'bg-background/60 border-border'
                        : 'bg-surface border-dashed border-border'
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <LogoBadge
                          src={getStoreLogo(offer.platform, offer.url)}
                          alt={offer.platform}
                          size="sm"
                        />
                        <span className="font-bold text-sm text-text-primary">{offer.platform}</span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                            offer.urlType === 'verified_listing'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {offer.urlType === 'verified_listing' ? 'Verified Direct Page' : 'Platform Search'}
                        </span>
                        {offer.rating !== null && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                            <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                            {offer.rating.toFixed(1)}
                            {offer.ratingCount ? ` (${offer.ratingCount.toLocaleString('en-IN')})` : ''}
                          </span>
                        )}
                        {offer.costForTwo !== null && (
                          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                            ~{formatInr(offer.costForTwo)} for two
                          </span>
                        )}
                      </div>

                      {offer.snippet && (
                        <p className="text-xs text-text-secondary line-clamp-2">{offer.snippet}</p>
                      )}

                      {offer.dishMentions && offer.dishMentions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {offer.dishMentions.map((dm, i) => (
                            <button
                              key={`${dm.dish}-${i}`}
                              type="button"
                              onClick={() => prefillDishFromSnippet(offer.platform, dm.dish, dm.price)}
                              title="Click to load dish & price into Checkout Calculator below"
                              className="inline-flex items-center gap-1 text-[11px] bg-white border border-border hover:border-emerald-400 rounded-md px-2 py-0.5 text-text-primary cursor-pointer transition-colors"
                            >
                              <span>{dm.dish}:</span>
                              <strong>{formatInr(dm.price)}</strong>
                              {(offer.platform === 'Zomato' || offer.platform === 'Swiggy' || offer.platform === 'Magicpin') && (
                                <span className="text-[10px] font-semibold text-emerald-700">+ Compare</span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <a
                      href={offer.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors shrink-0"
                    >
                      <span>
                        {offer.urlType === 'verified_listing'
                          ? `Open ${offer.platform}`
                          : `Search ${offer.platform}`}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Real Rupee-Exact Cart & Coupon Comparator */}
          <div className="bg-surface border border-border rounded-3xl p-6 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-text-primary">
                  Final Checkout Cart &amp; Coupon Comparator
                </h2>
                <p className="text-xs text-text-secondary">
                  {useExtensionCarts && extensionCarts.length > 0
                    ? 'Showing live Zomato / Swiggy cart numbers synced from your Chrome Extension.'
                    : 'Enter dish prices from Zomato / Swiggy / Magicpin tabs (plus delivery, packaging, GST & coupons) to see exact savings.'}
                </p>
              </div>
              {extensionCarts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setUseExtensionCarts((v) => !v)}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer self-start"
                >
                  {useExtensionCarts ? 'Switch to Manual Calculator' : 'Switch to Synced Extension Carts'}
                </button>
              )}
            </div>

            {!useExtensionCarts && (
              <div className="space-y-4">
                {/* Dish rows */}
                <div className="space-y-2">
                  <div className="grid grid-cols-12 gap-2 text-[11px] font-semibold uppercase tracking-wider text-text-secondary px-1">
                    <span className="col-span-4">Dish Name</span>
                    <span className="col-span-1 text-center">Qty</span>
                    <span className="col-span-2">Zomato ₹</span>
                    <span className="col-span-2">Swiggy ₹</span>
                    <span className="col-span-2">Magicpin ₹</span>
                    <span className="col-span-1" />
                  </div>
                  {dishRows.map((row) => (
                    <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => updateDishRow(row.id, { name: e.target.value })}
                        placeholder="e.g. Chicken Dum Biryani"
                        className="col-span-4 px-3 py-2 rounded-lg border border-border bg-background text-xs text-text-primary focus:border-emerald-600 outline-none"
                      />
                      <input
                        type="number"
                        min={1}
                        value={row.qty}
                        onChange={(e) => updateDishRow(row.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
                        className="col-span-1 px-2 py-2 rounded-lg border border-border bg-background text-xs text-center text-text-primary focus:border-emerald-600 outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        value={row.zomatoPrice}
                        onChange={(e) => updateDishRow(row.id, { zomatoPrice: e.target.value })}
                        placeholder="379"
                        className="col-span-2 px-2.5 py-2 rounded-lg border border-border bg-background text-xs text-text-primary focus:border-emerald-600 outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        value={row.swiggyPrice}
                        onChange={(e) => updateDishRow(row.id, { swiggyPrice: e.target.value })}
                        placeholder="349"
                        className="col-span-2 px-2.5 py-2 rounded-lg border border-border bg-background text-xs text-text-primary focus:border-emerald-600 outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        value={row.magicpinPrice}
                        onChange={(e) => updateDishRow(row.id, { magicpinPrice: e.target.value })}
                        placeholder="329"
                        className="col-span-2 px-2.5 py-2 rounded-lg border border-border bg-background text-xs text-text-primary focus:border-emerald-600 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => removeDishRow(row.id)}
                        disabled={dishRows.length <= 1}
                        title="Remove dish"
                        className="col-span-1 flex justify-center text-text-secondary hover:text-red-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={addDishRow}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 pt-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Another Dish</span>
                  </button>
                </div>

                {/* Fees & Discounts per Platform */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-border">
                  {(['Zomato', 'Swiggy', 'Magicpin'] as const).map((plat) => {
                    const state = fees[plat];
                    return (
                      <div key={plat} className="rounded-2xl border border-border bg-background/60 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <LogoBadge src={getStoreLogo(plat)} alt={plat} size="sm" />
                            <span className="font-bold text-xs text-text-primary">{plat} Fees &amp; Offers</span>
                          </div>
                          <label className="inline-flex items-center gap-1 text-[11px] text-text-secondary cursor-pointer">
                            <input
                              type="checkbox"
                              checked={state.applyGst}
                              onChange={(e) => updateFeeField(plat, 'applyGst', e.target.checked)}
                              className="accent-emerald-700"
                            />
                            <span>5% GST</span>
                          </label>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <label className="space-y-1">
                            <span className="text-[10px] text-text-secondary">Delivery ₹</span>
                            <input
                              type="number"
                              min={0}
                              value={state.deliveryFee}
                              onChange={(e) => updateFeeField(plat, 'deliveryFee', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-border bg-white text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[10px] text-text-secondary">Packaging ₹</span>
                            <input
                              type="number"
                              min={0}
                              value={state.packagingFee}
                              onChange={(e) => updateFeeField(plat, 'packagingFee', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-border bg-white text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[10px] text-text-secondary">Platform Fee ₹</span>
                            <input
                              type="number"
                              min={0}
                              value={state.platformFee}
                              onChange={(e) => updateFeeField(plat, 'platformFee', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-border bg-white text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[10px] text-emerald-700 font-semibold">Coupon Off ₹</span>
                            <input
                              type="number"
                              min={0}
                              value={state.couponDiscount}
                              onChange={(e) => updateFeeField(plat, 'couponDiscount', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs font-semibold text-emerald-800"
                            />
                          </label>
                          <label className="space-y-1 col-span-2">
                            <span className="text-[10px] text-emerald-700 font-semibold">Bank / UPI Instant Offer ₹</span>
                            <input
                              type="number"
                              min={0}
                              value={state.bankDiscount}
                              onChange={(e) => updateFeeField(plat, 'bankDiscount', e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs font-semibold text-emerald-800"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Comparison Output Winner & Table */}
            {comparisonResult.carts.length > 0 ? (
              <div className="space-y-4 pt-2 border-t border-border">
                {comparisonResult.cheapest && (
                  <div className="rounded-2xl bg-emerald-700 text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-wider text-emerald-100 font-semibold">
                        Best Checkout Price Winner
                      </p>
                      <p className="text-lg sm:text-xl font-bold mt-0.5">
                        {comparisonResult.cheapest.platform} is cheapest at {formatInr(comparisonResult.cheapest.finalTotal)}
                        {comparisonResult.savings > 0
                          ? ` — Save ${formatInr(comparisonResult.savings)} (${comparisonResult.savingsPercent}%)`
                          : ''}
                      </p>
                    </div>
                    {whatsappShareUrl && (
                      <a
                        href={whatsappShareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white text-emerald-800 px-3.5 py-2 text-xs font-bold hover:bg-emerald-50 transition-colors shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Share on WhatsApp</span>
                      </a>
                    )}
                  </div>
                )}

                <div className="overflow-x-auto rounded-2xl border border-border">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-background text-text-secondary uppercase">
                      <tr>
                        <th className="px-4 py-3">Platform</th>
                        <th className="px-4 py-3">Items</th>
                        <th className="px-4 py-3">Delivery + Pack + Fee</th>
                        <th className="px-4 py-3">GST</th>
                        <th className="px-4 py-3">Coupons / Bank</th>
                        <th className="px-4 py-3 text-right">Final Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-white">
                      {comparisonResult.carts.map((cart, idx) => {
                        const isBest = idx === 0;
                        const extraFees = cart.deliveryFee + cart.packagingFee + cart.platformFee;
                        const totalOff = cart.couponDiscount + cart.bankDiscount;
                        return (
                          <tr key={`${cart.platform}-${idx}`} className={isBest ? 'bg-emerald-50/40' : ''}>
                            <td className="px-4 py-3 font-bold text-text-primary whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <LogoBadge src={getStoreLogo(cart.platform)} alt={cart.platform} size="sm" />
                                <span>{cart.platform}</span>
                                {isBest && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                    BEST
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-text-primary">{formatInr(cart.itemSubtotal)}</td>
                            <td className="px-4 py-3 text-text-secondary">+{formatInr(extraFees)}</td>
                            <td className="px-4 py-3 text-text-secondary">+{formatInr(cart.gstAmount)}</td>
                            <td className="px-4 py-3 text-emerald-700 font-semibold">
                              {totalOff > 0 ? `-${formatInr(totalOff)}` : '—'}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-sm text-text-primary">
                              {formatInr(cart.finalTotal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {comparisonResult.dishMatches.length > 0 && (
                  <div className="rounded-2xl border border-border overflow-hidden">
                    <div className="bg-background px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                      Dish-by-Dish Match Breakdown
                    </div>
                    <div className="divide-y divide-border bg-white">
                      {comparisonResult.dishMatches.map((dm, idx) => (
                        <div key={`${dm.dishName}-${idx}`} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-text-primary">{dm.dishName}</span>
                          <div className="flex flex-wrap items-center gap-2">
                            {Object.entries(dm.perPlatform).map(([plat, info]) => (
                              <span
                                key={plat}
                                className={`px-2 py-0.5 rounded-md border ${
                                  info.lineTotal === dm.cheapestLineTotal
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold'
                                    : 'border-border bg-background text-text-secondary'
                                }`}
                              >
                                {plat}: {formatInr(info.lineTotal)}
                              </span>
                            ))}
                            {dm.maxLineDiff > 0 && (
                              <span className="text-[11px] font-bold text-emerald-700">
                                Save {formatInr(dm.maxLineDiff)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-border bg-background/50 p-5 text-center text-xs text-text-secondary">
                Enter at least 1 dish price under Zomato / Swiggy above — or open Zomato &amp; Swiggy in Chrome with the Compario Extension — to see the exact final checkout comparison.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
