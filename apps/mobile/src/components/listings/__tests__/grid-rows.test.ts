import { describe, expect, it } from '@jest/globals';

import type { ListingCardData } from '@/features/listings/api';

import { cardPadding, gridColumns, gridRows, ROWS_PER_AD } from '../grid-rows';

const listings = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `l${index + 1}` }) as ListingCardData);

const layout = (rows: ReturnType<typeof gridRows>) =>
  rows.map((row) => (row.type === 'ad' ? 'AD' : `${row.listing.id}:${row.column}`)).join(' ');

describe('gridRows', () => {
  it('puts a full-width ad after every five rows when more listings follow', () => {
    expect(ROWS_PER_AD).toBe(5);
    const rows = gridRows(listings(21), true);
    expect(rows.filter((row) => row.type === 'ad')).toHaveLength(2);
    expect(layout(rows.slice(8, 13))).toBe('l9:0 l10:1 AD l11:0 l12:1');
    expect(layout(rows.slice(-3))).toBe('l20:1 AD l21:0');
    // Exactly ten listings: nothing follows, so no ad.
    expect(gridRows(listings(10), true).some((row) => row.type === 'ad')).toBe(false);
  });

  it('keeps ads on their own row with more columns', () => {
    const rows = gridRows(listings(31), true, 3);
    expect(rows.filter((row) => row.type === 'ad')).toHaveLength(2);
    expect(layout(rows.slice(12, 17))).toBe('l13:0 l14:1 l15:2 AD l16:0');
    expect(layout(rows.slice(-2))).toBe('AD l31:0');
  });

  it('shows no ads where they are off', () => {
    expect(gridRows(listings(25), false).some((row) => row.type === 'ad')).toBe(false);
  });
});

describe('gridColumns', () => {
  it('keeps two to a row on phones', () => {
    expect(gridColumns(342, 12)).toBe(2);
    expect(gridColumns(150, 12)).toBe(2);
  });

  it('fits more on wide screens, up to five', () => {
    expect(gridColumns(736, 12)).toBe(3);
    expect(gridColumns(992, 12)).toBe(4);
    expect(gridColumns(1152, 12)).toBe(5);
    expect(gridColumns(3000, 12)).toBe(5);
  });
});

describe('cardPadding', () => {
  it('makes every card the same width with even gaps', () => {
    const columns = 4;
    const gap = 12;
    const cell = 250;
    const paddings = [0, 1, 2, 3].map((column) => cardPadding(column, columns, gap));
    const widths = paddings.map((p) => cell - p.paddingLeft - p.paddingRight);
    expect(new Set(widths.map((w) => w.toFixed(6))).size).toBe(1);
    for (let column = 0; column < columns - 1; column++) {
      expect(paddings[column]!.paddingRight + paddings[column + 1]!.paddingLeft).toBeCloseTo(gap);
    }
    expect(paddings[0]!.paddingLeft).toBe(0);
    expect(paddings[3]!.paddingRight).toBe(0);
  });
});
