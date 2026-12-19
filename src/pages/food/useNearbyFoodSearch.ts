import { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import { type FoodVenueType, type NearbyRestaurant, type NearbyPlatformVenue } from '../../types/food';
import { useQuery } from '@tanstack/react-query';
import { fetchNearbyRestaurants, compareNearbyPlatformsApi, fetchRestaurantPlatforms } from '../../lib/api';

type SortMode = 'best-price' | 'nearby' | 'top-rated' | 'saved';

const SAVED_STORAGE_KEY = 'compario_saved_food_venues';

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

export function useNearbyFoodSearch() {
  const [dishInput, setDishInput] = useState('');
  const [areaInput, setAreaInput] = useState('Connaught Place, New Delhi');
  const [venueType, setVenueType] = useState<FoodVenueType>('all');
  const [sortMode, setSortMode] = useState<SortMode>('best-price');
  const [showAllPlaces, setShowAllPlaces] = useState(false);
  const [savedVenueIds, setSavedVenueIds] = useState<string[]>(loadSavedVenues);
  const [rideKey, setRideKey] = useState(0);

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

  return {
    dishInput, setDishInput, areaInput, setAreaInput, venueType, setVenueType, sortMode,
    setSortMode, showAllPlaces, setShowAllPlaces, savedVenueIds, rideKey, coords,
    setCoords, geoLoading, geoError, locationBannerDismissed, setLocationBannerDismissed,
    submittedSearch, setSubmittedSearch, setSelectedRestaurant, toggleSaveVenue,
    nearbyQuery, restaurants, activeRestaurant, compareNearbyQuery, venueCompareMap,
    platformsQuery, handleUseGps, handleSearchSubmit, sortedCards, lowestVerifiedOffer,
  };
}
