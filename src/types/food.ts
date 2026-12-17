export interface NearbyRestaurant {
  id: string;
  name: string;
  address: string;
  category: string;
  rating: number | null;
  ratingCount: number | null;
  priceLevel: string;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  website: string;
  cid: string;
}

export interface NearbyRestaurantsResponse {
  query: string;
  area: string;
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

export interface RestaurantPlatformsResponse {
  restaurant: string;
  area: string;
  dish: string;
  platforms: FoodPlatformOffer[];
  cached: boolean;
  source: string;
}

export interface FoodCartItemInput {
  name: string;
  qty: number;
  price: number;
}

export interface FoodCartInput {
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
