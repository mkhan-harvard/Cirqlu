import { describe, expect, it } from '@jest/globals';

import type { ListingCardData } from '@/features/listings/api';

import { gridRows, LISTINGS_PER_AD } from '../grid-rows';

const listings = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `l${index + 1}` }) as ListingCardData);

const layout = (rows: ReturnType<typeof gridRows>) =>
  rows.map((row) => (row.type === 'ad' ? 'AD' : `${row.listing.id}:${row.column}`)).join(' ');

describe('gridRows', () => {
  it('puts a full-width ad after every ten listings when more follow', () => {
    expect(LISTINGS_PER_AD).toBe(10);
    const rows = gridRows(listings(21), true);
    expect(rows.filter((row) => row.type === 'ad')).toHaveLength(2);
    expect(layout(rows.slice(8, 13))).toBe('l9:0 l10:1 AD l11:0 l12:1');
    expect(layout(rows.slice(-3))).toBe('l20:1 AD l21:0');
    // Exactly ten listings: nothing follows, so no ad.
    expect(gridRows(listings(10), true).some((row) => row.type === 'ad')).toBe(false);
  });

  it('shows no ads where they are off', () => {
    expect(gridRows(listings(25), false).some((row) => row.type === 'ad')).toBe(false);
  });
});
