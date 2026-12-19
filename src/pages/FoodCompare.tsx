import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Heart,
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
import { AnimatedWords, CountUp, FoodSky, ScooterRoad } from '../components/FoodMotion';
import { burstEmojis } from '../lib/foodMotionUtils';
import '../components/food-motion.css';
import type {
  FoodCartCompareResponse,
  FoodCartInput,
  FoodVenueType,
  NearbyPlatformVenue,
  NearbyRestaurant,
} from '../types/food';

const QUICK_AREAS = [
  'Connaught Place, New Delhi',
  'Sector 18, Noida',
  'Indiranagar, Bengaluru',
  'Bandra West, Mumbai',
  'FC Road, Pune',
];

const QUICK_CRAVINGS = ['Biryani', 'Pizza', 'Burger', 'Dosa', 'Noodles', 'Dessert'];

const PLATFORM_META: Record<
  'Swiggy' | 'Zomato' | 'Magicpin',
  { dotClass: string; badgeText: string }
> = {
  Swiggy: { dotClass: 'bg-orange-500', badgeText: 'Swiggy' },
  Zomato: { dotClass: 'bg-rose-600', badgeText: 'Zomato' },
  Magicpin: { dotClass: 'bg-violet-600', badgeText: 'Magicpin' },
};

type SortMode = 'best-price' | 'nearby' | 'top-rated' | 'saved';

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

const SAVED_STORAGE_KEY = 'compario_saved_food_venues';

declare global {
  interface Window {
    __COMPARIO_EXTENSION_CARTS__?: FoodCartInput[];
  }
}

function formatInr(val: number) {
  return `₹${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;
}

function loadSavedVenues(): string[] {
  try {
    const raw = localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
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
  const [sortMode, setSortMode] = useState<SortMode>('best-price');
  const [showAllPlaces, setShowAllPlaces] = useState(false);
  const [savedVenueIds, setSavedVenueIds] = useState<string[]>(loadSavedVenues);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [rideKey, setRideKey] = useState(0);

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [locationBannerDismissed, setLocationBannerDismissed] = useState(false);
  const autoGeoCheckedRef = useRef(false);
  const breakdownRef = useRef<HTMLDivElement>(null);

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

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; type?: string; carts?: FoodCartInput[] } | null;
      if (data?.source !== 'compario-extension' || data.type !== 'carts' || !Array.isArray(data.carts)) return;
      window.__COMPARIO_EXTENSION_CARTS__ = data.carts;
      setExtensionCarts(data.carts);
      if (data.carts.length > 0) setUseExtensionCarts(true);
    };

    syncFromWindow();
    window.addEventListener('compario-extension-carts', handler);
    window.addEventListener('message', onMessage);
    // Ask the extension bridge to re-send carts in case it loaded before this page mounted.
    const targetOrigin =
      window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : '*';
    window.postMessage({ source: 'compario-page', type: 'request-carts' }, targetOrigin);
    return () => {
      window.removeEventListener('compario-extension-carts', handler);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  const toggleSaveVenue = (id: string) => {
    setSavedVenueIds((prev) => {
      const next = prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id];
      try {
        localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  };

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
      restaurants.slice(0, 8).map((r) => r.id).join('|'),
      resolvedSearchArea,
      submittedSearch.query,
    ],
    queryFn: () =>
      compareNearbyPlatformsApi({
        restaurants: restaurants.slice(0, 8).map((r) => ({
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
        limit: 8,
      }),
    enabled: restaurants.length > 0,
    staleTime: 15 * 60 * 1000,
    retry: false,
  });

  const venueCompareMap = useMemo(() => {
    const map = new Map<string, NearbyPlatformVenue>();
    for (const v of compareNearbyQuery.data?.venues || []) {
      map.set(v.id, v);
      map.set(v.name, v);
    }
    return map;
  }, [compareNearbyQuery.data]);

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
        setRideKey((k) => k + 1);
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
              // Ignore silent background failure
            },
            { enableHighAccuracy: true, timeout: 8000 }
          );
        }
      })
      .catch(() => {
        // Ignore unsupported permissions query
      });
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setRideKey((k) => k + 1);
    setGeoError('');
    setSelectedRestaurant(null);
    setShowAllPlaces(false);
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

  // Sort and filter restaurants cleanly for the 2-column grid
  const sortedCards = useMemo(() => {
    const base = showAllPlaces ? restaurants : restaurants.slice(0, 8);
    const enriched = base.map((rest) => ({
      rest,
      compared: venueCompareMap.get(rest.id) || venueCompareMap.get(rest.name) || null,
    }));

    const filtered =
      sortMode === 'saved'
        ? enriched.filter(({ rest }) => savedVenueIds.includes(rest.id))
        : enriched;

    return [...filtered].sort((a, b) => {
      if (sortMode === 'nearby') {
        const da = a.rest.distanceKm ?? 9999;
        const db = b.rest.distanceKm ?? 9999;
        if (da !== db) return da - db;
        return (b.rest.rating || 0) - (a.rest.rating || 0);
      }
      if (sortMode === 'top-rated') {
        const ra = a.rest.rating || 0;
        const rb = b.rest.rating || 0;
        if (rb !== ra) return rb - ra;
        return (b.rest.ratingCount || 0) - (a.rest.ratingCount || 0);
      }
      // best-price (default): venues with verified savings & lowest price first
      const sa = a.compared?.cardComparison?.savingsAmount || 0;
      const sb = b.compared?.cardComparison?.savingsAmount || 0;
      if (sb !== sa) return sb - sa;
      const pa = a.compared?.cardComparison?.cheapestPrice ?? 999999;
      const pb = b.compared?.cardComparison?.cheapestPrice ?? 999999;
      if (pa !== pb) return pa - pb;
      return (b.rest.rating || 0) - (a.rest.rating || 0);
    });
  }, [restaurants, showAllPlaces, venueCompareMap, sortMode, savedVenueIds]);

  const lowestVerifiedOffer = useMemo(() => {
    let best: { price: number; platform: string; restaurant: string; basisLabel: string } | null =
      null;
    for (const v of compareNearbyQuery.data?.venues || []) {
      const cc = v.cardComparison;
      if (cc?.cheapestPrice && cc.cheapestPlatform) {
        if (!best || cc.cheapestPrice < best.price) {
          best = {
            price: cc.cheapestPrice,
            platform: cc.cheapestPlatform,
            restaurant: v.name,
            basisLabel: cc.basisLabel,
          };
        }
      }
    }
    return best;
  }, [compareNearbyQuery.data]);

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

  const activeVenueCardComparison = useMemo(() => {
    if (!activeRestaurant) return null;
    return (
      venueCompareMap.get(activeRestaurant.id)?.cardComparison ||
      venueCompareMap.get(activeRestaurant.name)?.cardComparison ||
      null
    );
  }, [activeRestaurant, venueCompareMap]);

  const customerSummaryText = useMemo(() => {
    if (comparisonResult.carts.length > 0 && comparisonResult.cheapest) {
      const parts = comparisonResult.carts.map((c) => `${c.platform}: ${formatInr(c.finalTotal)}`);
      return [
        `Compario Food Comparison — ${activeRestaurant?.name || 'Restaurant'}:`,
        parts.join(' | '),
        comparisonResult.savings > 0
          ? `Best Deal: ${comparisonResult.cheapest.platform} (Save ${formatInr(comparisonResult.savings)})`
          : `Lowest: ${comparisonResult.cheapest.platform} (${formatInr(comparisonResult.cheapest.finalTotal)})`,
      ].join('\n');
    }
    if (activeVenueCardComparison && activeRestaurant) {
      const priced = (['Swiggy', 'Zomato', 'Magicpin'] as const)
        .map((p) => {
          const slot = activeVenueCardComparison.prices[p];
          return slot?.price ? `${p}: ${formatInr(slot.price)} (${activeVenueCardComparison.basisLabel})` : null;
        })
        .filter(Boolean);
      if (priced.length > 0) {
        return [
          `Compario Live Index — ${activeRestaurant.name}:`,
          priced.join(' | '),
          activeVenueCardComparison.savingsAmount > 0
            ? `Cheapest: ${activeVenueCardComparison.cheapestPlatform} (Save ${formatInr(activeVenueCardComparison.savingsAmount)})`
            : '',
        ]
          .filter(Boolean)
          .join('\n');
      }
    }
    return '';
  }, [comparisonResult, activeVenueCardComparison, activeRestaurant]);

  const whatsappShareUrl = customerSummaryText
    ? `https://wa.me/?text=${encodeURIComponent(customerSummaryText)}`
    : '';

  const copyCustomerSummary = async () => {
    if (!customerSummaryText) return;
    try {
      await navigator.clipboard.writeText(customerSummaryText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleOpenBreakdown = (rest: NearbyRestaurant) => {
    setSelectedRestaurant(rest);
    // If user hasn't entered dishes yet and this restaurant has indexed dish snippets, prefill top dish
    const compared = venueCompareMap.get(rest.id) || venueCompareMap.get(rest.name);
    if ((compared?.cardComparison?.savingsAmount || 0) > 0) {
      burstEmojis(window.innerWidth / 2, window.innerHeight * 0.4, ['💸', '✨', '🪙', '💚', '✨']);
    }
    const hasTypedDishes = dishRows.some(
      (r) => r.name.trim() || r.zomatoPrice || r.swiggyPrice || r.magicpinPrice
    );
    if (!hasTypedDishes && compared?.cardComparison?.basis === 'dish') {
      const prices = compared.cardComparison.prices;
      const dishLabel = compared.cardComparison.basisLabel || 'Dish Item';
      if (prices.Zomato?.price || prices.Swiggy?.price || prices.Magicpin?.price) {
        setDishRows([
          {
            id: `dish-auto-${Date.now()}`,
            name: dishLabel,
            qty: 1,
            zomatoPrice: prices.Zomato?.price ? String(prices.Zomato.price) : '',
            swiggyPrice: prices.Swiggy?.price ? String(prices.Swiggy.price) : '',
            magicpinPrice: prices.Magicpin?.price ? String(prices.Magicpin.price) : '',
          },
        ]);
      }
    }
    setTimeout(() => {
      breakdownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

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

  return (
    <div className="space-y-6 pb-20">
      {/* Top Hero: Location + Craving Search */}
      <section className="relative isolate overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 shadow-sm">
        <FoodSky />
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div>
            <div className="fm-pop inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold mb-2.5">
              <UtensilsCrossed className="w-3.5 h-3.5" />
              <span>Compario Food Price Intelligence</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight">
              <AnimatedWords text="Compare Nearby Hotels & Restaurants Across Swiggy, Zomato & Magicpin" />
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-3xl">
              Side-by-side platform prices, cheapest deal highlights, and shareable customer checkout breakdown.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowExtensionGuide((v) => !v)}
            className="inline-flex items-center gap-2 self-start lg:self-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
          >
            <Puzzle className="w-4 h-4" />
            <span>Auto-Sync Swiggy / Zomato Carts</span>
            {showExtensionGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Location Permission Banner */}
        {!coords && !locationBannerDismissed && (
          <div className="mb-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-emerald-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-emerald-100 p-2 text-emerald-700 shrink-0">
                <Navigation className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  Allow Location for Exact Nearby Restaurants &amp; Hotels
                </p>
                <p className="text-xs text-slate-600">
                  Auto-detect your street, sort by distance (km), and find the cheapest platform around you.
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
          <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-slate-700 space-y-2">
            <p className="font-bold text-emerald-900 text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-700" />
              Auto-Read Live Swiggy &amp; Zomato Carts (Just Like BuyHatke)
            </p>
            <p>
              Install the included Chrome Extension (<a href="/downloads/compario-extension.zip" download="compario-extension.zip" className="font-semibold text-emerald-800 underline">Download compario-extension.zip</a> or load unpacked <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200">C:\Compario\extension</code> in <code className="bg-white px-1.5 py-0.5 rounded border border-emerald-200">chrome://extensions</code>) to auto-read dish prices, GST &amp; delivery fees from your open Zomato/Swiggy tabs right here.
            </p>
          </div>
        )}

        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={dishInput}
              onChange={(e) => setDishInput(e.target.value)}
              placeholder="Search dish or restaurant (e.g. Biryani, Pizza, Dosa)..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
            />
          </div>

          <div className="md:col-span-4 relative">
            <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={areaInput}
              onChange={(e) => {
                setAreaInput(e.target.value);
                if (e.target.value.trim()) setCoords(null);
              }}
              placeholder="Area or city (e.g. Sector 18 Noida)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 outline-none"
            />
          </div>

          <div className="md:col-span-3 flex gap-2">
            <button
              type="button"
              onClick={handleUseGps}
              disabled={geoLoading}
              title="Detect GPS location"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-400 text-xs font-semibold text-slate-700 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            >
              {geoLoading ? <Loader2 className="w-4 h-4 animate-spin text-emerald-700" /> : <Navigation className="w-4 h-4 text-emerald-700" />}
              <span>GPS</span>
            </button>

            <button
              type="submit"
              disabled={nearbyQuery.isFetching}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {nearbyQuery.isFetching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Searching…</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Find Deals</span>
                </>
              )}
            </button>
          </div>
        </form>

        {geoError && <p className="mt-2 text-xs text-red-600 font-medium">{geoError}</p>}

        {/* Quick Craving Pills + Venue Type + Areas */}
        <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
              Cravings:
            </span>
            <button
              type="button"
              onClick={() => {
                setDishInput('');
                setSelectedRestaurant(null);
                setSubmittedSearch((prev) => ({ ...prev, query: '' }));
              }}
              className={`fm-chip px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${submittedSearch.query === ''
                ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
                }`}
            >
              Everything Nearby
            </button>
            {QUICK_CRAVINGS.map((craving) => (
              <button
                key={craving}
                type="button"
                onClick={() => {
                  setDishInput(craving);
                  setSelectedRestaurant(null);
                  setSubmittedSearch((prev) => ({ ...prev, query: craving }));
                }}
                className={`fm-chip px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${submittedSearch.query.toLowerCase() === craving.toLowerCase()
                  ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:text-emerald-800'
                  }`}
              >
                {craving}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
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
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${submittedSearch.venueType === typeVal
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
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
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${submittedSearch.area === area && !coords
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold'
                    : 'bg-white text-slate-500 border-slate-200 hover:border-emerald-200 hover:text-slate-800'
                    }`}
                >
                  {area.split(',')[0]}
                </button>
              ))}
            </div>
          </div>
        </div>
        <ScooterRoad rideKey={rideKey} />
      </section>

      {/* Extension Cart Sync Notice */}
      {extensionCarts.length > 0 && (
        <section className="rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>Live Carts Synced from Extension ({extensionCarts.length} platforms)</span>
            </div>
            <p className="text-xs text-emerald-800 mt-0.5">
              {extensionCarts
                .map((c) => `${c.platform}: ${formatInr(c.finalTotal || c.itemSubtotal || 0)}`)
                .join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUseExtensionCarts((v) => !v)}
            className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors cursor-pointer self-start sm:self-center"
          >
            {useExtensionCarts ? 'Using Synced Carts ✓' : 'Load Synced Carts'}
          </button>
        </section>
      )}

      {/* Summary + Sort Bar (Screenshot Top Strip) */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm">
        <div className="text-xs sm:text-sm text-slate-700 font-medium">
          {nearbyQuery.isLoading ? (
            <span className="inline-flex items-center gap-2 text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
              Finding nearby hotels &amp; restaurants...
            </span>
          ) : (
            <span>
              <strong className="text-slate-950">{restaurants.length}</strong> places around{' '}
              <strong className="text-slate-950">
                {nearbyQuery.data?.area || submittedSearch.area || 'you'}
              </strong>
              {lowestVerifiedOffer ? (
                <>
                  {' · Lowest indexed: '}
                  <strong className="text-emerald-700">
                    {formatInr(lowestVerifiedOffer.price)}
                  </strong>{' '}
                  <span className="text-slate-500">({lowestVerifiedOffer.basisLabel})</span> on{' '}
                  <strong className="text-slate-900">{lowestVerifiedOffer.platform}</strong> at{' '}
                  <strong className="text-slate-900">{lowestVerifiedOffer.restaurant}</strong>
                </>
              ) : compareNearbyQuery.isLoading ? (
                <span className="text-emerald-700 font-medium">
                  {' · Scanning Swiggy, Zomato & Magicpin prices...'}
                </span>
              ) : (
                <span className="text-slate-500"> · Compare Swiggy, Zomato &amp; Magicpin below</span>
              )}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-full border border-slate-200 bg-slate-100/80 p-1 self-start md:self-auto shrink-0">
          {(
            [
              ['best-price', 'Best price', TrendingDown],
              ['nearby', 'Nearby', MapPin],
              ['top-rated', 'Top rated', Star],
              ...(savedVenueIds.length > 0
                ? ([['saved', `Saved (${savedVenueIds.length})`, Heart]] as const)
                : []),
            ] as const
          ).map(([mode, label, Icon]) => {
            const active = sortMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setSortMode(mode)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${active
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
                  }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2-Column Food Comparison Grid (Matching Screenshot Layout in Clean Light Emerald Theme) */}
      {nearbyQuery.isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="fm-shimmer h-56 rounded-2xl border border-slate-200 p-5"
            />
          ))}
        </div>
      ) : nearbyQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-white p-6 text-sm text-red-700">
          {extractApiError(nearbyQuery.error, 'Could not fetch nearby hotels & restaurants.').message}
        </div>
      ) : sortedCards.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          No matching hotels or restaurants found. Try another craving, city, or reset filters.
        </div>
      ) : (
        <section className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {sortedCards.map(({ rest, compared }, cardIdx) => {
              const cc = compared?.cardComparison;
              const isOverallCheapest =
                Boolean(lowestVerifiedOffer) &&
                cc?.cheapestPrice === lowestVerifiedOffer?.price &&
                rest.name === lowestVerifiedOffer?.restaurant;
              const isSaved = savedVenueIds.includes(rest.id);
              const isActive = activeRestaurant?.id === rest.id;
              const hasComparedRow = Boolean(compared);
              const isScanningThisCard = compareNearbyQuery.isLoading && !compared && cardIdx < 8;

              return (
                <article
                  key={rest.id}
                  style={{ '--i': Math.min(cardIdx, 10) } as React.CSSProperties}
                  className={`fm-card relative flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm transition-all ${isActive
                    ? 'border-emerald-500 ring-2 ring-emerald-500/15 shadow-md'
                    : 'border-slate-200 hover:border-emerald-300 hover:shadow-md'
                    }`}
                >
                  {(isOverallCheapest || (cc?.savingsAmount || 0) > 0) && (
                    <span className="fm-wob absolute -top-2.5 left-4 inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
                      <Sparkles className="w-3 h-3" />
                      {isOverallCheapest ? 'Cheapest Nearby' : `Save ${formatInr(cc!.savingsAmount)}`}
                    </span>
                  )}

                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${rest.venueKind === 'Hotel'
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          }`}
                      >
                        {rest.venueKind === 'Hotel' ? (
                          <Building2 className="w-6 h-6" />
                        ) : (
                          <UtensilsCrossed className="w-6 h-6" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-bold text-base text-slate-950 truncate">{rest.name}</h3>
                          {rest.venueKind === 'Hotel' && (
                            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                              Hotel
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          {rest.rating !== null && (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                              {rest.rating.toFixed(1)}
                            </span>
                          )}
                          {rest.distanceKm !== null && (
                            <span>· {rest.distanceKm} km</span>
                          )}
                          {rest.category && (
                            <span className="text-slate-500 truncate">· {rest.category}</span>
                          )}
                        </div>

                        <p className="mt-1 text-xs font-medium text-emerald-800 truncate">
                          {cc?.featuredDish
                            ? `Indexed item: ${cc.featuredDish}`
                            : rest.priceLevel
                              ? `Price range: ${rest.priceLevel}`
                              : rest.address}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleSaveVenue(rest.id)}
                      aria-label={isSaved ? 'Remove from saved' : 'Save restaurant'}
                      className={`rounded-full p-2 transition-colors cursor-pointer shrink-0 ${isSaved
                        ? 'fm-pop bg-rose-50 text-rose-600'
                        : 'text-slate-400 hover:bg-slate-100 hover:text-rose-500'
                        }`}
                    >
                      <Heart className={`w-4 h-4 ${isSaved ? 'fill-rose-500 text-rose-500' : ''}`} />
                    </button>
                  </div>

                  {/* 3 Side-by-Side Platform Tiles Inside Card */}
                  <div className="mt-4 grid grid-cols-3 gap-2.5">
                    {(['Swiggy', 'Zomato', 'Magicpin'] as const).map((platName) => {
                      const slot = cc?.prices?.[platName];
                      const meta = PLATFORM_META[platName];
                      const fallbackUrl = rest.platformSearchUrls?.[platName] || '#';
                      const targetUrl = slot?.url || fallbackUrl;
                      const isCheapestSlot =
                        Boolean(slot?.price) &&
                        cc?.cheapestPlatform === platName &&
                        (cc?.highestPrice !== cc?.cheapestPrice || Boolean(slot?.price));

                      return (
                        <a
                          key={platName}
                          href={targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`group rounded-xl border p-2.5 text-center transition-all flex flex-col justify-between min-h-[76px] ${isCheapestSlot
                            ? 'fm-glow border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500/20'
                            : 'border-slate-200 bg-slate-50/60 hover:border-emerald-300 hover:bg-white'
                            }`}
                        >
                          <div className="flex items-center justify-center gap-1.5">
                            <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                            <span className="text-[11px] font-semibold text-slate-700">{meta.badgeText}</span>
                            <ExternalLink className="w-2.5 h-2.5 text-slate-400 group-hover:text-emerald-700" />
                          </div>

                          {isScanningThisCard ? (
                            <div className="mt-2 h-4 w-12 mx-auto rounded bg-slate-200 animate-pulse" />
                          ) : slot?.price ? (
                            <div className="mt-1">
                              <p
                                className={`text-base font-bold tabular-nums leading-tight ${isCheapestSlot ? 'text-emerald-800' : 'text-slate-950'
                                  }`}
                              >
                                <CountUp value={slot.price} />
                              </p>
                              <p className="text-[9px] font-semibold uppercase tracking-wide mt-0.5 text-emerald-700">
                                {isCheapestSlot
                                  ? 'CHEAPEST'
                                  : slot.label || (cc?.basis === 'cost_for_two' ? 'for two' : 'indexed')}
                              </p>
                            </div>
                          ) : hasComparedRow && slot?.rating ? (
                            <div className="mt-1">
                              <p className="text-xs font-bold text-amber-700">
                                {slot.rating.toFixed(1)}★
                              </p>
                              <p className="text-[10px] font-medium text-emerald-700">Check ₹ ↗</p>
                            </div>
                          ) : (
                            <div className="mt-1.5">
                              <p className="text-[11px] font-semibold text-emerald-700 group-hover:underline">
                                Check live ↗
                              </p>
                            </div>
                          )}
                        </a>
                      );
                    })}
                  </div>

                  {/* Card Footer */}
                  <div className="mt-4 flex items-center justify-between gap-3 pt-1">
                    <div className="text-xs font-bold">
                      {cc && cc.savingsAmount > 0 ? (
                        <span className="text-emerald-700">
                          Save {formatInr(cc.savingsAmount)} here
                        </span>
                      ) : cc?.cheapestPrice ? (
                        <span className="text-slate-700">
                          Lowest: {formatInr(cc.cheapestPrice)} on {cc.cheapestPlatform}
                        </span>
                      ) : (
                        <span className="text-slate-500 font-medium">Open breakdown to calculate bill</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenBreakdown(rest)}
                      className="rounded-xl border border-emerald-600 bg-white px-4 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-700 hover:text-white transition-colors cursor-pointer shrink-0"
                    >
                      Compare breakdown
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {restaurants.length > 8 && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllPlaces((v) => !v)}
                className="rounded-full border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-400 hover:text-emerald-800 transition-colors cursor-pointer shadow-sm"
              >
                {showAllPlaces
                  ? 'Show Top 8 Compared Places'
                  : `Show All ${restaurants.length} Nearby Places`}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Detailed Breakdown + Customer Deal Card + Exact Cart Comparator */}
      <section
        id="breakdown-panel"
        ref={breakdownRef}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-2"
      >
        {/* Left: Live Platform Breakdown & BuyHatke Verdict */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Selected Breakdown
              </span>
              <h2 className="text-lg font-bold text-slate-950">
                {activeRestaurant ? activeRestaurant.name : 'Select a Restaurant Above'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live Swiggy, Zomato, Magicpin, EatSure &amp; direct site check
              </p>
            </div>
            {platformsQuery.data?.cached && (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                Cached 30m
              </span>
            )}
          </div>

          {!activeRestaurant ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Click <strong>Compare breakdown</strong> on any restaurant card above to inspect its full platform breakdown.
            </p>
          ) : platformsQuery.isLoading ? (
            <div className="py-10 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-700 mx-auto mb-2" />
              <p className="text-xs text-slate-500">
                Checking Swiggy, Zomato, Magicpin &amp; EatSure for {activeRestaurant.name}...
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {platformsQuery.data?.verdict && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs">
                  <div className="flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-emerald-950">BuyHatke Verdict: </span>
                      <span className="text-emerald-900">{platformsQuery.data.verdict.summaryLine}</span>
                    </div>
                  </div>
                </div>
              )}

              {(platformsQuery.data?.platforms || []).map((offer) => (
                <div
                  key={offer.platform}
                  className={`rounded-2xl border p-3.5 flex flex-col gap-2.5 ${offer.urlType === 'verified_listing'
                    ? 'bg-slate-50/70 border-slate-200'
                    : 'bg-white border-dashed border-slate-200'
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <LogoBadge
                        src={getStoreLogo(offer.platform, offer.url)}
                        alt={offer.platform}
                        size="sm"
                      />
                      <span className="font-bold text-sm text-slate-900">{offer.platform}</span>
                      {offer.rating !== null && (
                        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-700">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                          {offer.rating.toFixed(1)}
                        </span>
                      )}
                      {offer.costForTwo !== null && (
                        <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                          {formatInr(offer.costForTwo)} for 2
                        </span>
                      )}
                    </div>

                    <a
                      href={offer.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold transition-colors shrink-0"
                    >
                      <span>{offer.urlType === 'verified_listing' ? 'Open' : 'Search'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {offer.dishMentions && offer.dishMentions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {offer.dishMentions.map((dm, i) => (
                        <button
                          key={`${dm.dish}-${i}`}
                          type="button"
                          onClick={() => prefillDishFromSnippet(offer.platform, dm.dish, dm.price)}
                          title="Click to compare in checkout calculator"
                          className="inline-flex items-center gap-1 text-[11px] bg-white border border-slate-200 hover:border-emerald-400 rounded-md px-2 py-0.5 text-slate-800 cursor-pointer"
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
              ))}
            </div>
          )}
        </div>

        {/* Right: Customer Result Card & Final Checkout Cart Calculator */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-950">
                Customer Result Card &amp; Checkout Breakdown
              </h2>
              <p className="text-xs text-slate-500">
                Compare exact Swiggy, Zomato &amp; Magicpin totals (GST, packaging, delivery &amp; coupons) — ready to share with any customer
              </p>
            </div>
            {extensionCarts.length > 0 && (
              <button
                type="button"
                onClick={() => setUseExtensionCarts((v) => !v)}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer self-start"
              >
                {useExtensionCarts ? 'Switch to Manual Calculator' : 'Use Synced Extension Carts'}
              </button>
            )}
          </div>

          {/* Shareable Customer Summary Box */}
          {customerSummaryText && (
            <div className="rounded-2xl border border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                  Customer-Ready Result{activeRestaurant ? ` — ${activeRestaurant.name}` : ''}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={copyCustomerSummary}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                  >
                    {copiedSummary ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedSummary ? 'Copied!' : 'Copy Result'}</span>
                  </button>
                  {whatsappShareUrl && (
                    <a
                      href={whatsappShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp Customer</span>
                    </a>
                  )}
                </div>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs font-medium text-slate-800 bg-white/90 rounded-xl border border-emerald-100 px-3.5 py-2.5">
                {customerSummaryText}
              </pre>
            </div>
          )}

          {!useExtensionCarts && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="grid grid-cols-12 gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
                  <span className="col-span-4">Dish Name</span>
                  <span className="col-span-1 text-center">Qty</span>
                  <span className="col-span-2">Swiggy ₹</span>
                  <span className="col-span-2">Zomato ₹</span>
                  <span className="col-span-2">Magicpin ₹</span>
                  <span className="col-span-1" />
                </div>
                {dishRows.map((row) => (
                  <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) => updateDishRow(row.id, { name: e.target.value })}
                      placeholder="e.g. Masala Dosa"
                      className="col-span-4 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      value={row.qty}
                      onChange={(e) => updateDishRow(row.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
                      className="col-span-1 px-2 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-center text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      value={row.swiggyPrice}
                      onChange={(e) => updateDishRow(row.id, { swiggyPrice: e.target.value })}
                      placeholder="151"
                      className="col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      value={row.zomatoPrice}
                      onChange={(e) => updateDishRow(row.id, { zomatoPrice: e.target.value })}
                      placeholder="165"
                      className="col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      value={row.magicpinPrice}
                      onChange={(e) => updateDishRow(row.id, { magicpinPrice: e.target.value })}
                      placeholder="129"
                      className="col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => removeDishRow(row.id)}
                      disabled={dishRows.length <= 1}
                      title="Remove dish"
                      className="col-span-1 flex justify-center text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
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

              {/* Per-Platform Fees & Coupons */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
                {(['Swiggy', 'Zomato', 'Magicpin'] as const).map((plat) => {
                  const state = fees[plat];
                  return (
                    <div key={plat} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <LogoBadge src={getStoreLogo(plat)} alt={plat} size="sm" />
                          <span className="font-bold text-xs text-slate-900">{plat}</span>
                        </div>
                        <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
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
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-slate-500">Delivery ₹</span>
                          <input
                            type="number"
                            min={0}
                            value={state.deliveryFee}
                            onChange={(e) => updateFeeField(plat, 'deliveryFee', e.target.value)}
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-slate-500">Packaging ₹</span>
                          <input
                            type="number"
                            min={0}
                            value={state.packagingFee}
                            onChange={(e) => updateFeeField(plat, 'packagingFee', e.target.value)}
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-slate-500">Platform ₹</span>
                          <input
                            type="number"
                            min={0}
                            value={state.platformFee}
                            onChange={(e) => updateFeeField(plat, 'platformFee', e.target.value)}
                            className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-emerald-700 font-semibold">Coupon Off ₹</span>
                          <input
                            type="number"
                            min={0}
                            value={state.couponDiscount}
                            onChange={(e) => updateFeeField(plat, 'couponDiscount', e.target.value)}
                            className="w-full px-2 py-1 rounded-lg border border-emerald-200 bg-white text-xs font-semibold text-emerald-800"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Live Final Checkout Winner + Full Fee Table */}
          {comparisonResult.carts.length > 0 ? (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              {comparisonResult.cheapest && (
                <div className="rounded-2xl bg-emerald-700 text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-emerald-100 font-semibold">
                      Lowest Total Checkout
                    </p>
                    <p className="text-lg font-bold">
                      {comparisonResult.cheapest.platform}: <CountUp value={comparisonResult.cheapest.finalTotal} />
                      {comparisonResult.savings > 0
                        ? ` (Save ${formatInr(comparisonResult.savings)} · ${comparisonResult.savingsPercent}% less)`
                        : ''}
                    </p>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Platform</th>
                      <th className="px-4 py-2.5">Dishes</th>
                      <th className="px-4 py-2.5">Fees</th>
                      <th className="px-4 py-2.5">GST</th>
                      <th className="px-4 py-2.5">Discounts</th>
                      <th className="px-4 py-2.5 text-right">Final Bill</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {comparisonResult.carts.map((cart, idx) => {
                      const isBest = idx === 0;
                      const extraFees = cart.deliveryFee + cart.packagingFee + cart.platformFee;
                      const totalOff = cart.couponDiscount + cart.bankDiscount;
                      return (
                        <tr key={`${cart.platform}-${idx}`} className={isBest ? 'bg-emerald-50/40' : ''}>
                          <td className="px-4 py-2.5 font-bold text-slate-900 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <LogoBadge src={getStoreLogo(cart.platform)} alt={cart.platform} size="sm" />
                              <span>{cart.platform}</span>
                              {isBest && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  CHEAPEST
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{formatInr(cart.itemSubtotal)}</td>
                          <td className="px-4 py-2.5 text-slate-500">+{formatInr(extraFees)}</td>
                          <td className="px-4 py-2.5 text-slate-500">+{formatInr(cart.gstAmount)}</td>
                          <td className="px-4 py-2.5 text-emerald-700 font-semibold">
                            {totalOff > 0 ? `-${formatInr(totalOff)}` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold text-sm text-slate-950">
                            <CountUp value={cart.finalTotal} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center text-xs text-slate-500">
              Enter dish prices above (or click any indexed <strong>+ Compare</strong> dish price on the left) to compute exact Swiggy vs Zomato vs Magicpin final bills.
            </div>
          )}
        </div>
      </section>

      {/* Overall Area Platform Leaderboard (Below Breakdown) */}
      {compareNearbyQuery.data && compareNearbyQuery.data.checkedCount > 0 && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-950">
                Overall Platform Scorecard Around {nearbyQuery.data?.area || submittedSearch.area || 'You'}
              </h2>
              <p className="text-xs text-slate-500">
                {compareNearbyQuery.data.recommendedPlatform
                  ? `Winner: ${compareNearbyQuery.data.recommendedPlatform.platform} — ${compareNearbyQuery.data.recommendedPlatform.reason}`
                  : `Aggregated across top ${compareNearbyQuery.data.checkedCount} nearby venues`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {compareNearbyQuery.data.overallPlatforms.slice(0, 4).map((plat, idx) => (
              <div
                key={plat.platform}
                className={`rounded-2xl border p-3.5 ${idx === 0 ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/50'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <LogoBadge src={getStoreLogo(plat.platform)} alt={plat.platform} size="sm" />
                    <span className="font-bold text-xs text-slate-900 truncate">{plat.platform}</span>
                  </div>
                  {idx === 0 && (
                    <span className="rounded-full bg-emerald-700 text-white text-[9px] font-bold px-2 py-0.5 shrink-0">
                      TOP
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs font-semibold text-slate-800">
                  {plat.avgCostForTwo
                    ? `Avg ${formatInr(plat.avgCostForTwo)} for 2`
                    : `${plat.verifiedCount}/${plat.totalChecked} indexed`}
                  {plat.avgRating !== null ? ` · ${plat.avgRating.toFixed(1)}★` : ''}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}