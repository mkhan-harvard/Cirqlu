import type { ListingCardData } from '@/features/listings/api';

/** Rows of listings between ads in the feed. Ads always start a new row. */
export const ROWS_PER_AD = 5;

/** The narrowest a listing card gets before its row holds one fewer. */
export const MIN_CARD_WIDTH = 200;

/** Phones show two listings to a row; wide browser windows up to this many. */
export const MAX_COLUMNS = 5;

export type GridRow =
  { type: 'listing'; listing: ListingCardData; column: number } | { type: 'ad'; id: string };

/** How many listings fit in a row of the grid's width, with `gap` between them. */
export function gridColumns(width: number, gap: number): number {
  const fit = Math.floor((width + gap) / (MIN_CARD_WIDTH + gap));
  return Math.max(2, Math.min(MAX_COLUMNS, fit));
}

/**
 * Listings `columns` to a row, with a full-width ad after every `ROWS_PER_AD` rows when
 * more listings follow.
 */
export function gridRows(
  listings: readonly ListingCardData[],
  withAds: boolean,
  columns = 2,
): GridRow[] {
  const perAd = columns * ROWS_PER_AD;
  const rows: GridRow[] = [];
  listings.forEach((listing, index) => {
    if (withAds && index > 0 && index % perAd === 0) {
      rows.push({ type: 'ad', id: `ad-${index / perAd}` });
    }
    rows.push({ type: 'listing', listing, column: index % columns });
  });
  return rows;
}

/**
 * The space either side of a card in `column` of `columns`, so every card is the same
 * width and the gap between neighbors is `gap`.
 */
export function cardPadding(column: number, columns: number, gap: number) {
  return {
    paddingLeft: (gap * column) / columns,
    paddingRight: (gap * (columns - 1 - column)) / columns,
  };
}
