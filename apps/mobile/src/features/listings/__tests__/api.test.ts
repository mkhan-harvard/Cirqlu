import { describe, expect, it, jest } from '@jest/globals';

import { PAGE_SIZE, searchArgs, uniqueById } from '../api';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('searchArgs', () => {
  it('sends only the filters that are set', () => {
    expect(searchArgs({}, 0)).toEqual({ p_sort: 'newest', p_limit: PAGE_SIZE, p_offset: 0 });
    expect(
      searchArgs(
        {
          query: '  calculus  ',
          kind: 'item',
          categoryId: 'c1',
          minPriceCents: 0,
          maxPriceCents: 5000,
          conditions: ['good', 'fair'],
          sort: 'price_asc',
        },
        40,
      ),
    ).toEqual({
      p_query: 'calculus',
      p_kind: 'item',
      p_category_id: 'c1',
      p_min_price_cents: 0,
      p_max_price_cents: 5000,
      p_conditions: ['good', 'fair'],
      p_sort: 'price_asc',
      p_limit: PAGE_SIZE,
      p_offset: 40,
    });
  });

  it('leaves out a blank query and an empty condition list', () => {
    const args = searchArgs({ query: '   ', conditions: [] }, 0);
    expect(args).not.toHaveProperty('p_query');
    expect(args).not.toHaveProperty('p_conditions');
  });
});

describe('uniqueById', () => {
  it('drops listings repeated across pages, keeping the first', () => {
    const pages = [
      [
        { id: 'a', n: 1 },
        { id: 'b', n: 1 },
      ],
      [
        { id: 'b', n: 2 },
        { id: 'c', n: 2 },
      ],
    ];
    expect(uniqueById(pages)).toEqual([
      { id: 'a', n: 1 },
      { id: 'b', n: 1 },
      { id: 'c', n: 2 },
    ]);
  });
});
