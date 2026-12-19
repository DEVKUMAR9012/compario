export const PRICE_FLOOR_RATIO: number;
export const PRICE_CEILING_RATIO: number;
export const TRUSTED_STORE: RegExp;
export const STORE_SOURCE_PATTERNS: [RegExp, string][];
export function isExcludedInternationalDomain(url?: string | null, store?: string | null): boolean;
export function isTrustedStoreUrl(url: string): boolean;
