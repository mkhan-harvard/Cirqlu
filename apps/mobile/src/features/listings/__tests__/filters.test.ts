import { describe, expect, it, jest } from '@jest/globals';

import { countFilters, DEFAULT_FILTERS, filtersToParams, priceRangeError } from '../filters';
import { addRecentSearch, MAX_RECENT_SEARCHES } from '../recent-searches';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('search filters', () => {
  it('counts the filters that differ from the defaults', () => {
    expect(countFilters(DEFAULT_FILTERS)).toBe(0);
    expect(
      countFilters({
        ...DEFAULT_FILTERS,
        kind: 'item',
        categoryId: 'c1',
        minPrice: '10',
        maxPrice: '20',
        conditions: ['good'],
        sort: 'newest',
      }),
    ).toBe(5);
  });

  it('checks the price range', () => {
    expect(priceRangeError({ minPrice: '', maxPrice: '' })).toBeNull();
    expect(priceRangeError({ minPrice: '10', maxPrice: '$12.50' })).toBeNull();
    expect(priceRangeError({ minPrice: 'ten', maxPrice: '' })).toBe(
      'Enter prices like 20 or 12.50.',
    );
    expect(priceRangeError({ minPrice: '30', maxPrice: '20' })).toBe(
      'The minimum is more than the maximum.',
    );
  });

  it('turns filters into search parameters', () => {
    expect(filtersToParams('  lamp ', DEFAULT_FILTERS)).toEqual({
      query: 'lamp',
      sort: 'relevance',
    });
    expect(
      filtersToParams('', {
        ...DEFAULT_FILTERS,
        kind: 'item',
        minPrice: '5',
        maxPrice: '25.5',
        conditions: ['like_new'],
      }),
    ).toEqual({
      sort: 'relevance',
      kind: 'item',
      minPriceCents: 500,
      maxPriceCents: 2550,
      conditions: ['like_new'],
    });
  });

  it('ignores conditions when searching services', () => {
    const params = filtersToParams('', {
      ...DEFAULT_FILTERS,
      kind: 'service',
      conditions: ['good'],
    });
    expect(params).not.toHaveProperty('conditions');
  });
});

describe('addRecentSearch', () => {
  it('puts the newest first without repeats, ignoring case', () => {
    expect(addRecentSearch(['bike', 'Lamp'], 'lamp')).toEqual(['lamp', 'bike']);
    expect(addRecentSearch(['bike'], '   ')).toEqual(['bike']);
  });

  it('keeps only the most recent searches', () => {
    const many = Array.from({ length: MAX_RECENT_SEARCHES }, (_, i) => `q${i}`);
    const next = addRecentSearch(many, 'new');
    expect(next).toHaveLength(MAX_RECENT_SEARCHES);
    expect(next[0]).toBe('new');
    expect(next).not.toContain(`q${MAX_RECENT_SEARCHES - 1}`);
  });
});
