/** All money in Cirqlu is stored as integer cents in USD. */

export const MAX_PRICE_CENTS = 1_000_000; // $10,000

const wholeDollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const withCents = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Exact amount with cents, e.g. for receipts: 2724 -> "$27.24". */
export function formatMoney(cents: number): string {
  assertCents(cents);
  return withCents.format(cents / 100);
}

/** Listing price: drops ".00" for whole dollars. 2500 -> "$25", 2550 -> "$25.50". */
export function formatPrice(cents: number): string {
  assertCents(cents);
  return cents % 100 === 0 ? wholeDollars.format(cents / 100) : withCents.format(cents / 100);
}

/** Cents as an editable price field value: 2500 -> "25", 2550 -> "25.50". */
export function centsToInput(cents: number): string {
  assertCents(cents);
  const dollars = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(dollars) : `${dollars}.${String(rest).padStart(2, '0')}`;
}

/**
 * Parses what a person types into a price field ("25", "$25.5", "1,250.00") into cents.
 * Returns null for anything that isn't a valid, non-negative amount with at most 2 decimals.
 */
export function parseDollarsToCents(input: string): number | null {
  const cleaned = input.trim().replace(/^\$/, '').replace(/,/g, '').trim();
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [dollars = '0', fraction = ''] = cleaned.split('.');
  const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > MAX_PRICE_CENTS) return null;
  return cents;
}

function assertCents(cents: number): void {
  if (!Number.isInteger(cents)) {
    throw new TypeError(`Expected integer cents, got ${cents}`);
  }
}
