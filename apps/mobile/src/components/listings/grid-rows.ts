import type { ListingCardData } from '@/features/listings/api';

/** Listings between ads in the feed. Even, so every ad starts a new row. */
export const LISTINGS_PER_AD = 10;

export type GridRow =
  { type: 'listing'; listing: ListingCardData; column: 0 | 1 } | { type: 'ad'; id: string };

/**
 * Listings two to a row, with a full-width ad after every `LISTINGS_PER_AD` listings when
 * more follow.
 */
export function gridRows(listings: readonly ListingCardData[], withAds: boolean): GridRow[] {
  const rows: GridRow[] = [];
  listings.forEach((listing, index) => {
    if (withAds && index > 0 && index % LISTINGS_PER_AD === 0) {
      rows.push({ type: 'ad', id: `ad-${index / LISTINGS_PER_AD}` });
    }
    rows.push({ type: 'listing', listing, column: index % 2 === 0 ? 0 : 1 });
  });
  return rows;
}
