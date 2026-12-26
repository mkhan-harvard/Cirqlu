import type { Enums } from './db';
import type { ListingKind, PriceUnit } from './listings';
import { formatPrice, parseDollarsToCents } from './money';

export type OfferStatus = Enums<'offer_status'>;

/** These match the rules in make_offer and respond_to_offer (migration 0003). */
export const OFFER_TTL_HOURS = 48;
export const MAX_PROPOSED_TIMES = 3;
export const MIN_LEAD_MINUTES = 30;
export const MAX_DAYS_AHEAD = 60;

export type PricedListing = {
  kind: ListingKind;
  price_cents: number;
  price_unit: PriceUnit;
  duration_minutes: number | null;
  negotiable: boolean;
  quantity: number;
};

/**
 * What a listing costs at its listed price: the item price times the quantity, or for an
 * hourly service the rate times the session length (an hour if none is set). Mirrors
 * public.listed_total_cents.
 */
export function listedTotalCents(
  listing: Pick<PricedListing, 'kind' | 'price_cents' | 'price_unit' | 'duration_minutes'>,
  quantity = 1,
): number {
  if (listing.kind === 'service') {
    if (listing.price_unit === 'hour') {
      return Math.round((listing.price_cents * (listing.duration_minutes ?? 60)) / 60);
    }
    return listing.price_cents;
  }
  return listing.price_cents * Math.max(quantity, 1);
}

export const OFFER_STATUS_LABELS: Record<OfferStatus, string> = {
  pending: 'Waiting for a reply',
  accepted: 'Accepted',
  declined: 'Declined',
  countered: 'Countered',
  withdrawn: 'Withdrawn',
  expired: 'Expired',
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** "Expires in 2 days", "Expires in 5 hr", "Expires in 12 min", or "Expired". */
export function expiresIn(iso: string, now: Date = new Date()): string {
  const left = new Date(iso).getTime() - now.getTime();
  if (Number.isNaN(left) || left <= 0) return 'Expired';
  if (left < HOUR) return `Expires in ${Math.max(1, Math.floor(left / MINUTE))} min`;
  // Rounded, so a new 48-hour offer reads "2 days" even on a clock a few seconds off.
  const hours = Math.round(left / HOUR);
  if (hours < 48) return `Expires in ${hours} hr`;
  return `Expires in ${Math.round(hours / 24)} days`;
}

export type OfferInput = {
  /** What the person typed, e.g. "15" or "$15.50". */
  amount: string;
  quantity: number;
  /** ISO start times; services only. */
  times: readonly string[];
};

export type OfferTerms = { amountCents: number; quantity: number; times: string[] | null };
export type OfferErrors = Partial<Record<'amount' | 'quantity' | 'times', string>>;

/**
 * Checks an offer or counteroffer the way the database will, so the form can point at the
 * problem before sending. Sellers may name any price; buyers must offer the listed price
 * when it is firm.
 */
export function validateOffer(
  input: OfferInput,
  listing: PricedListing,
  options: { bySeller?: boolean; now?: Date } = {},
): { ok: true; terms: OfferTerms } | { ok: false; errors: OfferErrors } {
  const now = options.now ?? new Date();
  const errors: OfferErrors = {};
  let times: string[] | null = null;
  const quantity = listing.kind === 'service' ? 1 : input.quantity;

  if (listing.kind === 'item') {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > listing.quantity) {
      errors.quantity = `Choose a quantity from 1 to ${listing.quantity}.`;
    }
  } else {
    const sorted = [...new Set(input.times.map((t) => new Date(t).getTime()))]
      .filter((t) => !Number.isNaN(t))
      .sort((a, b) => a - b);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (first === undefined || last === undefined || sorted.length > MAX_PROPOSED_TIMES) {
      errors.times = 'Suggest one to three times.';
    } else if (first < now.getTime() + MIN_LEAD_MINUTES * MINUTE) {
      errors.times = 'Pick times at least 30 minutes from now.';
    } else if (last > now.getTime() + MAX_DAYS_AHEAD * 24 * HOUR) {
      errors.times = 'Pick times within the next 60 days.';
    } else {
      times = sorted.map((t) => new Date(t).toISOString());
    }
  }

  const amountCents = input.amount.trim() === '' ? null : parseDollarsToCents(input.amount);
  if (amountCents === null) {
    errors.amount =
      input.amount.trim() === ''
        ? 'Enter an amount.'
        : 'Enter an amount like 15 or 15.50, up to $10,000.';
  } else if (!errors.quantity) {
    const listed = listedTotalCents(listing, quantity);
    if (!options.bySeller && !listing.negotiable && amountCents !== listed) {
      errors.amount = `The price is firm at ${formatPrice(listed)}.`;
    } else if (listing.price_cents > 0 && amountCents < 100) {
      errors.amount = 'Offers start at $1.';
    }
  }

  if (amountCents === null || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, terms: { amountCents, quantity, times } };
}

// Newer ICU versions put a narrow no-break space before AM/PM. Plain spaces read the same
// and keep text easy to match in tests.
const plainSpaces = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ');

const dayLabel = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
const timeLabel = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** "Fri, Jan 8 at 3:00 PM" in the device's time zone. */
export function formatMeetupTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return plainSpaces(`${dayLabel.format(date)} at ${timeLabel.format(date)}`);
}

export type TimeSlot = { iso: string; label: string };
export type TimeSlotDay = { key: string; label: string; slots: TimeSlot[] };

/**
 * Start times someone can suggest for a booking: every `stepMinutes` from `startHour` to
 * `endHour` (device time) over the next `days` days, leaving out times less than 30
 * minutes away. Days with no times left are dropped.
 */
export function buildTimeSlots(
  now: Date = new Date(),
  { days = 14, startHour = 8, endHour = 21, stepMinutes = 30 } = {},
): TimeSlotDay[] {
  const earliest = now.getTime() + MIN_LEAD_MINUTES * MINUTE;
  const result: TimeSlotDay[] = [];
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const slots: TimeSlot[] = [];
    for (let minutes = startHour * 60; minutes <= endHour * 60; minutes += stepMinutes) {
      const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
      if (start.getTime() < earliest) continue;
      slots.push({ iso: start.toISOString(), label: plainSpaces(timeLabel.format(start)) });
    }
    if (slots.length === 0) continue;
    result.push({
      key: `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`,
      label: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : plainSpaces(dayLabel.format(day)),
      slots,
    });
  }
  return result;
}
