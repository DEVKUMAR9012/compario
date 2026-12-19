import { type FoodCartInput, type FoodCartCompareResponse, type NearbyRestaurant } from '../../types/food';
import { useNearbyFoodSearch } from './useNearbyFoodSearch';
import { useFoodExtensionSync } from './useFoodExtensionSync';
import { useState, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { compareFoodCartsApi } from '../../lib/api';
import { formatInr } from './foodDisplay';
import { burstEmojis } from '../../lib/foodMotionUtils';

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

export function useFoodComparison() {
  const {
    dishInput, setDishInput, areaInput, setAreaInput, venueType, setVenueType, sortMode,
    setSortMode, showAllPlaces, setShowAllPlaces, savedVenueIds, rideKey, coords,
    setCoords, geoLoading, geoError, locationBannerDismissed, setLocationBannerDismissed,
    submittedSearch, setSubmittedSearch, setSelectedRestaurant, toggleSaveVenue,
    nearbyQuery, restaurants, activeRestaurant, compareNearbyQuery, venueCompareMap,
    platformsQuery, handleUseGps, handleSearchSubmit, sortedCards, lowestVerifiedOffer,
  } = useNearbyFoodSearch();
  const {
    extensionCarts, useExtensionCarts, setUseExtensionCarts,
  } = useFoodExtensionSync();
  const [copiedSummary, setCopiedSummary] = useState(false);
  const breakdownRef = useRef<HTMLDivElement>(null);
  const [showExtensionGuide, setShowExtensionGuide] = useState(false);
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

  return {
    dishInput, setDishInput, areaInput, setAreaInput, venueType, setVenueType, sortMode,
    setSortMode, showAllPlaces, setShowAllPlaces, savedVenueIds, rideKey, coords,
    setCoords, geoLoading, geoError, locationBannerDismissed, setLocationBannerDismissed,
    submittedSearch, setSubmittedSearch, setSelectedRestaurant, toggleSaveVenue,
    nearbyQuery, restaurants, activeRestaurant, compareNearbyQuery, platformsQuery,
    handleUseGps, handleSearchSubmit, sortedCards, lowestVerifiedOffer, extensionCarts,
    useExtensionCarts, setUseExtensionCarts, copiedSummary, breakdownRef,
    showExtensionGuide, setShowExtensionGuide, dishRows, fees, comparisonResult,
    customerSummaryText, whatsappShareUrl, copyCustomerSummary, handleOpenBreakdown,
    updateFeeField, addDishRow, updateDishRow, removeDishRow, prefillDishFromSnippet,
  };
}
