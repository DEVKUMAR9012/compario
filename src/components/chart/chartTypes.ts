import { type PriceHistoryPoint, type StoreListing } from '../../types/trackedProduct';

export type Range = '7D' | '30D' | '90D' | '6M' | '1Y' | 'ALL';

export interface PriceChartProps {
  productId?: string;
  productTitle?: string;
  priceHistory?: PriceHistoryPoint[];
  listings?: StoreListing[];
  currentBestPrice?: number;
  currentBestStore?: string;
  lowestPrice?: number;
  mrp?: number;
  userTargetPrice?: number;
  onSetPriceAlert?: (suggestedTarget?: number) => void;
}

export interface HistoryObservation {
  timestamp: number;
  price: number;
  store: string;
  storeKey: string;
  inStock: boolean;
}

export interface ChartPoint {
  timestamp: number;
  bestPrice: number | null;
  bestStore: string;
  [key: string]: number | string | null;
}
