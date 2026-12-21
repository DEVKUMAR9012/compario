import { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import { type FoodVenueType, type NearbyRestaurant, type NearbyPlatformVenue } from '../../types/food';
import { useQuery } from '@tanstack/react-query';
import { fetchNearbyRestaurants, compareNearbyPlatformsApi, fetchRestaurantPlatforms } from '../../lib/api';

import { compareFoodVenues } from '../../lib/foodRanking';

type SortMode = 'recommended' | 'best-price' | 'nearby' | 'top-rated' | 'saved';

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
  const [areaInput, updateArea] = useState('');
  const [venueType, setVenueType] = useState<FoodVenueType>('restaurants');
  const [sortMode, setSortMode] = useState<SortMode>('recommended');
  const [showAllPlaces, setShowAllPlaces] = useState(false);
  const [savedVenueIds, setSavedVenueIds] = useState<string[]>(loadSavedVenues);
  const [rideKey, setRideKey] = useState(0);

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState('');
  const locationRevision = useRef(0);
  const setAreaInput = (value: string) => {
    locationRevision.current++;
    updateArea(value);
    setGeoLoading(false);
    setGeoError('');
  };
  const [submittedSearch, setSubmittedSearch] = useState<{
    area: string;
    query: string;
    venueType: FoodVenueType;
    lat: number | null;
    lng: number | null;
  }>({
    area: '',
    query: '',
    venueType: 'restaurants',
    lat: null,
    lng: null,
  });

  const [selectedRestaurant, setSelectedRestaurant] = useState<NearbyRestaurant | null>(null);
  const toggleSaveVenue = (id: string) => {
    if (sortMode === 'saved' && savedVenueIds.length === 1 && savedVenueIds.includes(id)) setSortMode('recommended');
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
      return res;
    },
    enabled: Boolean(
      submittedSearch.area || submittedSearch.lat !== null
    ),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const restaurants = useMemo(
    () => [...(nearbyQuery.data?.restaurants || [])].sort(compareFoodVenues), [nearbyQuery.data]
  );
  const activeRestaurant = useMemo(() => {
    return restaurants.find(r => r.id === selectedRestaurant?.id) || restaurants[0] || null;
  }, [selectedRestaurant, restaurants]);

  const resolvedSearchArea =
    nearbyQuery.data?.resolvedArea || submittedSearch.area || '';

  const compareNearbyQuery = useQuery({
    queryKey: [
      'food-compare-nearby',
      restaurants.slice(0, 8).map(r => [r.id, r.name, r.address, r.website]),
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
    }
    return map;
  }, [compareNearbyQuery.data]);

  const platformsQuery = useQuery({
    queryKey: [
      'food-platforms',
      activeRestaurant?.id || '',
      activeRestaurant?.name || '',
      activeRestaurant?.address,
      activeRestaurant?.website,
      resolvedSearchArea,
      submittedSearch.query,
    ],
    queryFn: () =>
      fetchRestaurantPlatforms({
        restaurant: activeRestaurant!.name,
        area: resolvedSearchArea,
        address: activeRestaurant!.address,
        dish: submittedSearch.query,
        website: activeRestaurant!.website,
      }),
    // Let the batch warm the platform cache before requesting the open breakdown.
    enabled: Boolean(activeRestaurant?.name) && !compareNearbyQuery.isLoading,
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const handleUseGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is not supported on this device.');
      return;
    }
    const revision = ++locationRevision.current;
    setGeoError('');
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (revision !== locationRevision.current) return;
        setShowAllPlaces(false);
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setCoords({ lat, lng });
        updateArea('');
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
        if (revision !== locationRevision.current) return;
        setGeoLoading(false);
        setGeoError(
          err.message || 'Location permission denied. Enter your area or pincode above.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [dishInput]);

  useEffect(() => {
    const revision = locationRevision.current;
    let active = true;
    if (!navigator.permissions?.query || !navigator.geolocation) return;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (active && revision === locationRevision.current && status.state === 'granted') {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              if (!active || revision !== locationRevision.current) return;
              const lat = Number(pos.coords.latitude.toFixed(5));
              const lng = Number(pos.coords.longitude.toFixed(5));
              setCoords({ lat, lng });
              updateArea('');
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
    return () => { active = false; };
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setRideKey((k) => k + 1);
    setGeoError('');
    setSelectedRestaurant(null);
    setShowAllPlaces(false);
    const trimmedArea = areaInput.trim();
    if (!trimmedArea && !coords) {
      setGeoError('Enter a city or choose your current location.');
      return;
    }
    const useCoords = coords;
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
    const enriched = restaurants.map((rest) => ({
      rest,
      compared: venueCompareMap.get(rest.id) || null,
    }));

    const filtered =
      sortMode === 'saved'
        ? enriched.filter(({ rest }) => savedVenueIds.includes(rest.id))
        : enriched;

    const ranked = filtered.sort((a, b) => {
      if (sortMode !== 'best-price') {
        return compareFoodVenues(a.rest, b.rest, sortMode === 'saved' ? 'recommended' : sortMode);
      }
      // Unknown prices stay behind comparable offers.
      const pa = a.compared?.cardComparison?.cheapestPrice || Infinity;
      const pb = b.compared?.cardComparison?.cheapestPrice || Infinity;
      if (pa !== pb) return pa - pb;
      return compareFoodVenues(a.rest, b.rest);
    });
    return showAllPlaces ? ranked : ranked.slice(0, 8);
  }, [restaurants, showAllPlaces, venueCompareMap, sortMode, savedVenueIds]);

  const lowestVerifiedOffer = useMemo(() => {
    let best: { id: string; price: number; platform: string; restaurant: string; basisLabel: string } | null =
      null;
    for (const v of compareNearbyQuery.data?.venues || []) {
      const cc = v.cardComparison;
      if (cc?.cheapestPrice && cc.cheapestPlatform) {
        if (!best || cc.cheapestPrice < best.price) {
          best = {
            id: v.id,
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
    setCoords, geoLoading, geoError,
    submittedSearch, setSubmittedSearch, setSelectedRestaurant, toggleSaveVenue,
    nearbyQuery, restaurants, activeRestaurant, compareNearbyQuery, venueCompareMap,
    platformsQuery, handleUseGps, handleSearchSubmit, sortedCards, lowestVerifiedOffer,
  };
}
