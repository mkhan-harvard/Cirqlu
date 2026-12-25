import { z } from 'zod';

import type { Enums, TablesInsert } from './db';
import { formatPrice, MAX_PRICE_CENTS, parseDollarsToCents } from './money';

export type ListingKind = Enums<'listing_kind'>;
export type ListingStatus = Enums<'listing_status'>;
export type ItemCondition = Enums<'item_condition'>;
export type PriceUnit = Enums<'price_unit'>;

export const MAX_LISTING_PHOTOS = 10;

export const ITEM_CONDITIONS = [
  'new',
  'like_new',
  'good',
  'fair',
  'poor',
] as const satisfies readonly ItemCondition[];

export const CONDITION_LABELS: Record<ItemCondition, string> = {
  new: 'New',
  like_new: 'Like new',
  good: 'Good',
  fair: 'Fair',
  poor: 'Poor',
};

export const SERVICE_PRICE_UNITS = ['session', 'hour'] as const satisfies readonly PriceUnit[];

export const PRICE_UNIT_LABELS: Record<(typeof SERVICE_PRICE_UNITS)[number], string> = {
  session: 'Per session',
  hour: 'Per hour',
};

/** "Free", "$25", "$20/session", "$25/hr". */
export function formatListingPrice(cents: number, unit: PriceUnit): string {
  if (cents === 0) return 'Free';
  const price = formatPrice(cents);
  if (unit === 'hour') return `${price}/hr`;
  if (unit === 'session') return `${price}/session`;
  return price;
}

/** 45 -> "45 min", 60 -> "1 hr", 90 -> "1 hr 30 min". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

const priceField = z
  .string()
  .trim()
  .min(1, 'Enter a price, or 0 if it’s free.')
  .transform((value, ctx) => {
    const cents = parseDollarsToCents(value);
    if (cents === null) {
      ctx.addIssue({
        code: 'custom',
        message: `Enter a price from $0 to ${formatPrice(MAX_PRICE_CENTS)}.`,
      });
      return z.NEVER;
    }
    return cents;
  });

const optionalMinutes = z
  .string()
  .trim()
  .transform((value, ctx) => {
    if (value === '') return null;
    const minutes = Number(value);
    if (!Number.isInteger(minutes) || minutes < 15 || minutes > 600) {
      ctx.addIssue({ code: 'custom', message: 'Enter 15 to 600 minutes, or leave it empty.' });
      return z.NEVER;
    }
    return minutes;
  });

const commonFields = {
  categoryId: z.string({ error: 'Pick a category.' }).min(1, 'Pick a category.'),
  title: z
    .string()
    .trim()
    .min(3, 'Give it a title of at least 3 characters.')
    .max(80, 'Keep the title under 80 characters.'),
  description: z.string().trim().max(2000, 'Keep the description under 2,000 characters.'),
  price: priceField,
  negotiable: z.boolean(),
  locationNote: z.string().trim().max(80, 'Keep the location under 80 characters.'),
  shopId: z.string().nullable(),
};

export const itemListingSchema = z.object({
  kind: z.literal('item'),
  ...commonFields,
  condition: z.enum(ITEM_CONDITIONS, { error: 'Pick a condition.' }),
});

export const serviceListingSchema = z.object({
  kind: z.literal('service'),
  ...commonFields,
  priceUnit: z.enum(SERVICE_PRICE_UNITS, { error: 'Pick how you charge.' }),
  durationMinutes: optionalMinutes,
});

/** The sell form, for an item or a service. Field values are what the inputs hold. */
export const listingFormSchema = z.discriminatedUnion('kind', [
  itemListingSchema,
  serviceListingSchema,
]);

export type ListingFormInput = z.input<typeof listingFormSchema>;
export type ListingFormValues = z.output<typeof listingFormSchema>;

/** Columns the app may write when it creates or edits a listing. */
export type ListingWrite = Pick<
  TablesInsert<'listings'>,
  | 'kind'
  | 'category_id'
  | 'title'
  | 'description'
  | 'price_cents'
  | 'price_unit'
  | 'condition'
  | 'quantity'
  | 'negotiable'
  | 'duration_minutes'
  | 'location_note'
  | 'shop_id'
>;

/** Turns checked form values into the listing columns. */
export function listingFormToRow(values: ListingFormValues): ListingWrite {
  const common = {
    kind: values.kind,
    category_id: values.categoryId,
    title: values.title,
    description: values.description,
    price_cents: values.price,
    negotiable: values.negotiable,
    location_note: values.locationNote === '' ? null : values.locationNote,
    shop_id: values.shopId,
  };
  if (values.kind === 'item') {
    return {
      ...common,
      condition: values.condition,
      quantity: 1,
      price_unit: 'each',
      duration_minutes: null,
    };
  }
  return {
    ...common,
    condition: null,
    quantity: 1,
    price_unit: values.priceUnit,
    duration_minutes: values.durationMinutes,
  };
}

// Shops ----------------------------------------------------------------------------------

export const shopSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Give your shop a name.')
    .max(50, 'Keep the name under 50 characters.'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/,
      'Use 3-40 lowercase letters, numbers or hyphens, starting and ending with a letter or number.',
    ),
  about: z.string().trim().max(1000, 'Keep it under 1,000 characters.'),
});

export type ShopFormInput = z.input<typeof shopSchema>;
export type ShopFormValues = z.output<typeof shopSchema>;

/** A shop link from its name: "Sam's Cuts!" -> "sams-cuts". */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}
