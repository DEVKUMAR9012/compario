import type { NearbyRestaurant } from '../types/food';

export function compareFoodVenues(
  a: NearbyRestaurant, b: NearbyRestaurant, mode?: 'recommended' | 'nearby' | 'top-rated'
): number;
