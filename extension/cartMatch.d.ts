import type { FoodCartInput, FoodCartCompareResponse } from '../src/types/food';

export function guardCartComparison(
  carts: FoodCartInput[],
  result: FoodCartCompareResponse,
): FoodCartCompareResponse;
