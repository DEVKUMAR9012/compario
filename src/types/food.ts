export interface NearbyRestaurant {
  id: string;
  name: string;
  address: string;
  category: string;
  venueKind?: 'Hotel' | 'Restaurant';
  photoUrl?: string | null;
  rating: number | null;
  ratingCount: number | null;
  priceLevel: string;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  website: string;
  cid: string;
  platformSearchUrls?: Record<string, string>;
}

export type FoodVenueType = 'all' | 'restaurants' | 'hotels';

export interface NearbyRestaurantsResponse {
  query: string;
  area: string;
  resolvedArea?: string;
  distanceOrigin?: 'gps' | 'map' | null;
  venueType?: FoodVenueType;
  restaurants: NearbyRestaurant[];
  cached: boolean;
  source: string;
}

export interface DishSnippetMention {
  dish: string;
  price: number;
  matchesQuery: boolean;
}

export interface FoodPlatformOffer {
  platform: string;
  platformKey: string;
  url: string;
  urlType: 'verified_listing' | 'search_fallback';
  title: string;
  snippet: string;
  rating: number | null;
  ratingCount: number | null;
  costForTwo: number | null;
  dishMentions: DishSnippetMention[];
}

export interface RestaurantPlatformVerdict {
  verifiedCount: number;
  cheapestByCost: {
    platform: string;
    costForTwo: number;
    highestCostForTwo: number;
    savingsVsHighest: number;
  } | null;
  bestRated: {
    platform: string;
    rating: number;
    ratingCount: number | null;
  } | null;
  hasDirectSite: boolean;
  snippetDishCount: number;
  summaryLine: string;
}

export interface RestaurantPlatformsResponse {
  restaurant: string;
  area: string;
  dish: string;
  platforms: FoodPlatformOffer[];
  verdict?: RestaurantPlatformVerdict;
  cached: boolean;
  source: string;
}

export interface FoodCartItemInput {
  name: string;
  qty: number;
  price: number;
}

export interface FoodCartInput {
  capturedAt?: string;
  outletArea?: string;
  platform: string;
  restaurantName?: string;
  couponCode?: string;
  membershipLabel?: string;
  source?: string;
  applyStandardGst?: boolean;
  preferParsedTotal?: boolean;
  items: FoodCartItemInput[];
  itemSubtotal?: number;
  deliveryFee: number;
  packagingFee: number;
  platformFee: number;
  gstAmount?: number;
  couponDiscount: number;
  bankDiscount: number;
  finalTotal?: number;
}

export interface FoodCartBreakdown {
  platform: string;
  restaurantName: string;
  couponCode: string;
  membershipLabel: string;
  capturedAt: string;
  source: string;
  items: Array<{
    name: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  itemSubtotal: number;
  deliveryFee: number;
  packagingFee: number;
  platformFee: number;
  gstAmount: number;
  couponDiscount: number;
  bankDiscount: number;
  finalTotal: number;
}

export interface DishMatchRow {
  dishName: string;
  perPlatform: Record<
    string,
    {
      name: string;
      qty: number;
      unitPrice: number;
      lineTotal: number;
    }
  >;
  cheapestLineTotal: number;
  maxLineDiff: number;
}

export interface FoodCartCompareResponse {
  carts: FoodCartBreakdown[];
  cheapest: {
    platform: string;
    finalTotal: number;
    restaurantName: string;
  } | null;
  mostExpensive: {
    platform: string;
    finalTotal: number;
  } | null;
  savings: number;
  savingsPercent: number;
  dishMatches: DishMatchRow[];
}

export interface PlatformAggregateStats {
  platform: string;
  verifiedCount: number;
  totalChecked: number;
  avgRating: number | null;
  avgCostForTwo: number | null;
  cheapestWins: number;
  dishSnippetCount: number;
}

export interface VenueCardPlatformSlot {
  platform: string;
  price: number | null;
  label: string;
  rating: number | null;
  ratingCount: number | null;
  url: string;
  urlType: 'verified_listing' | 'search_fallback';
}

export interface VenueCardComparison {
  basis: 'dish' | 'cost_for_two' | 'link_only';
  basisLabel: string;
  prices: Record<string, VenueCardPlatformSlot>;
  cheapestPlatform: string | null;
  cheapestPrice: number | null;
  highestPrice: number | null;
  savingsAmount: number;
  featuredDish: string;
}

export interface NearbyPlatformVenue {
  id: string;
  name: string;
  venueKind: string;
  address: string;
  rating: number | null;
  distanceKm: number | null;
  verdict?: RestaurantPlatformVerdict;
  cardComparison?: VenueCardComparison;
  byPlatform: Record<string, FoodPlatformOffer>;
  platforms: FoodPlatformOffer[];
}

export interface CompareNearbyPlatformsResponse {
  venues: NearbyPlatformVenue[];
  overallPlatforms: PlatformAggregateStats[];
  recommendedPlatform: {
    platform: string;
    reason: string;
  } | null;
  checkedCount: number;
}
