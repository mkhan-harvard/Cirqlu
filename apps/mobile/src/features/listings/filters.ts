import { parseDollarsToCents, type ItemCondition, type ListingKind } from '@cirqlu/shared';

import type { ListingSearchParams, ListingSort } from './api';

/** Search filters as the filter sheet holds them. Prices are what the person typed. */
export type SearchFilters = {
  kind: ListingKind | null;
  categoryId: string | null;
  minPrice: string;
  maxPrice: string;
  conditions: ItemCondition[];
  sort: ListingSort;
};

export const DEFAULT_FILTERS: SearchFilters = {
  kind: null,
  categoryId: null,
  minPrice: '',
  maxPrice: '',
  conditions: [],
  sort: 'relevance',
};

export const SORT_LABELS: Record<ListingSort, string> = {
  relevance: 'Best match',
  newest: 'Newest',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
};

/** How many filters differ from the defaults, for the badge on the filter button. */
export function countFilters(filters: SearchFilters): number {
  let count = 0;
  if (filters.kind) count++;
  if (filters.categoryId) count++;
  if (filters.minPrice.trim() || filters.maxPrice.trim()) count++;
  if (filters.conditions.length > 0) count++;
  if (filters.sort !== DEFAULT_FILTERS.sort) count++;
  return count;
}

/** A message for a price range that can't be used, or null if it's fine. */
export function priceRangeError(filters: Pick<SearchFilters, 'minPrice' | 'maxPrice'>) {
  const min = filters.minPrice.trim() ? parseDollarsToCents(filters.minPrice) : undefined;
  const max = filters.maxPrice.trim() ? parseDollarsToCents(filters.maxPrice) : undefined;
  if (min === null || max === null) return 'Enter prices like 20 or 12.50.';
  if (min !== undefined && max !== undefined && min > max) {
    return 'The minimum is more than the maximum.';
  }
  return null;
}

export function filtersToParams(query: string, filters: SearchFilters): ListingSearchParams {
  const params: ListingSearchParams = { sort: filters.sort };
  if (query.trim()) params.query = query.trim();
  if (filters.kind) params.kind = filters.kind;
  if (filters.categoryId) params.categoryId = filters.categoryId;
  const min = parseDollarsToCents(filters.minPrice);
  const max = parseDollarsToCents(filters.maxPrice);
  if (filters.minPrice.trim() && min !== null) params.minPriceCents = min;
  if (filters.maxPrice.trim() && max !== null) params.maxPriceCents = max;
  // Conditions only apply to items.
  if (filters.conditions.length > 0 && filters.kind !== 'service') {
    params.conditions = filters.conditions;
  }
  return params;
}
