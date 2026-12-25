import { describe, expect, it } from 'vitest';

import {
  formatDuration,
  formatListingPrice,
  listingFormSchema,
  listingFormToRow,
  shopSchema,
  slugify,
  type ListingFormInput,
} from './listings';

const item: ListingFormInput = {
  kind: 'item',
  categoryId: '7f1c2b8e-0c4e-4a8e-9b0a-2f6d3c1e5a90',
  title: '  Mini fridge ',
  description: ' Works great. ',
  price: '$60',
  negotiable: true,
  locationNote: '',
  shopId: null,
  condition: 'like_new',
};

const service: ListingFormInput = {
  kind: 'service',
  categoryId: '7f1c2b8e-0c4e-4a8e-9b0a-2f6d3c1e5a91',
  title: 'Fade or taper',
  description: '',
  price: '20',
  negotiable: false,
  locationNote: 'Student Union',
  shopId: '20000000-0000-4000-8000-000000000001',
  priceUnit: 'session',
  durationMinutes: '45',
};

describe('listingFormSchema', () => {
  it('turns an item form into listing columns', () => {
    const values = listingFormSchema.parse(item);
    expect(listingFormToRow(values)).toEqual({
      kind: 'item',
      category_id: item.categoryId,
      title: 'Mini fridge',
      description: 'Works great.',
      price_cents: 6000,
      price_unit: 'each',
      condition: 'like_new',
      quantity: 1,
      negotiable: true,
      duration_minutes: null,
      location_note: null,
      shop_id: null,
    });
  });

  it('turns a service form into listing columns', () => {
    const values = listingFormSchema.parse(service);
    expect(listingFormToRow(values)).toMatchObject({
      kind: 'service',
      price_cents: 2000,
      price_unit: 'session',
      condition: null,
      duration_minutes: 45,
      location_note: 'Student Union',
      shop_id: service.shopId,
    });
  });

  it('allows free listings and an empty duration', () => {
    const values = listingFormSchema.parse({ ...service, price: '0', durationMinutes: '' });
    expect(listingFormToRow(values)).toMatchObject({ price_cents: 0, duration_minutes: null });
  });

  it.each([
    [{ ...item, price: '' }, 'price', 'Enter a price, or 0 if it’s free.'],
    [{ ...item, price: '12.345' }, 'price', 'Enter a price from $0 to $10,000.'],
    [{ ...item, price: '10001' }, 'price', 'Enter a price from $0 to $10,000.'],
    [{ ...item, title: 'Hi' }, 'title', 'Give it a title of at least 3 characters.'],
    [{ ...item, categoryId: '' }, 'categoryId', 'Pick a category.'],
    [
      { ...service, durationMinutes: '5' },
      'durationMinutes',
      'Enter 15 to 600 minutes, or leave it empty.',
    ],
  ])('explains what is wrong (%#)', (input, field, message) => {
    const result = listingFormSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({ path: [field], message }),
    );
  });

  it('requires a condition for items', () => {
    const { condition: _omit, ...withoutCondition } = item as Extract<
      ListingFormInput,
      { kind: 'item' }
    >;
    const result = listingFormSchema.safeParse(withoutCondition);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['condition'],
      message: 'Pick a condition.',
    });
  });
});

describe('formatListingPrice', () => {
  it.each([
    [0, 'each', 'Free'],
    [2500, 'each', '$25'],
    [2550, 'each', '$25.50'],
    [2000, 'session', '$20/session'],
    [2500, 'hour', '$25/hr'],
  ] as const)('%i %s -> %s', (cents, unit, expected) => {
    expect(formatListingPrice(cents, unit)).toBe(expected);
  });
});

describe('formatDuration', () => {
  it.each([
    [45, '45 min'],
    [60, '1 hr'],
    [90, '1 hr 30 min'],
  ])('%i -> %s', (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });
});

describe('shops', () => {
  it('slugifies a shop name', () => {
    expect(slugify("Sam's Cuts!")).toBe('sams-cuts');
    expect(slugify('  Café Crème  ')).toBe('cafe-creme');
    expect(slugify('a'.repeat(50))).toHaveLength(40);
  });

  it('checks the shop link', () => {
    expect(shopSchema.parse({ name: 'Sam’s Cuts', slug: 'Sams-Cuts', about: '' }).slug).toBe(
      'sams-cuts',
    );
    expect(shopSchema.safeParse({ name: 'X', slug: '-bad-', about: '' }).success).toBe(false);
  });
});
