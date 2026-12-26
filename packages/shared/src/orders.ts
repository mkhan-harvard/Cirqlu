import { z } from 'zod';

import type { Enums } from './db';
import { formatMoney } from './money';

export type OrderStatus = Enums<'order_status'>;
export type DisputeReason = Enums<'dispute_reason'>;

/** The rules in migration 0004 (orders_payments). */
export const DEFAULT_BUYER_FEE_BPS = 500;
export const DEFAULT_BUYER_FEE_FIXED_CENTS = 99;
/** Hours after the handoff that the buyer can report a problem, unless the campus differs. */
export const DEFAULT_PROTECTION_HOURS = 48;
export const BUY_NOW_HOLD_MINUTES = 30;
export const OFFER_PAYMENT_HOURS = 12;
export const ITEM_HANDOFF_DAYS = 7;
export const SERVICE_HANDOFF_HOURS = 24;
export const HANDOFF_CODE_LENGTH = 6;
export const MAX_HANDOFF_ATTEMPTS = 5;
export const MIN_CASH_OUT_CENTS = 100;

/**
 * The buyer protection fee on an item price: a share in basis points plus a fixed part.
 * Mirrors public.buyer_fee_cents. Amounts shown to buyers come from the server; this is
 * for explaining fees and for tests.
 */
export function buyerFeeCents(
  itemCents: number,
  bps: number = DEFAULT_BUYER_FEE_BPS,
  fixedCents: number = DEFAULT_BUYER_FEE_FIXED_CENTS,
): number {
  return Math.round((itemCents * bps) / 10_000) + fixedCents;
}

/** Orders that still need something from the buyer, the seller or Cirqlu. */
export const OPEN_ORDER_STATUSES: readonly OrderStatus[] = [
  'awaiting_payment',
  'paid',
  'handed_off',
  'disputed',
];

export function isOpenOrder(status: OrderStatus): boolean {
  return OPEN_ORDER_STATUSES.includes(status);
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_payment: 'Waiting for payment',
  paid: 'Paid, ready to meet',
  handed_off: 'Handed off',
  released: 'Complete',
  disputed: 'Problem reported',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

export const DISPUTE_REASON_LABELS: Record<DisputeReason, string> = {
  not_as_described: 'Not as described',
  not_received: "I didn't get it",
  damaged: 'Damaged or broken',
  other: 'Something else',
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "12 min left", "5 hr left", "6 days left", or null once the time has passed. */
export function timeLeft(iso: string | null | undefined, now: Date = new Date()): string | null {
  if (!iso) return null;
  const left = new Date(iso).getTime() - now.getTime();
  if (Number.isNaN(left) || left <= 0) return null;
  if (left < HOUR) return `${Math.max(1, Math.ceil(left / MINUTE))} min left`;
  if (left < 2 * DAY) return `${Math.floor(left / HOUR)} hr left`;
  return `${Math.floor(left / DAY)} days left`;
}

/** Digits only, as many as a code has. People paste codes with spaces or dashes. */
export function normalizeHandoffCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, HANDOFF_CODE_LENGTH);
}

/** "123 456": easier to read out loud at a meetup. */
export function formatHandoffCode(code: string): string {
  const digits = normalizeHandoffCode(code);
  return digits.length === HANDOFF_CODE_LENGTH
    ? `${digits.slice(0, 3)} ${digits.slice(3)}`
    : digits;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QR_PREFIX = 'cirqlu://handoff/';

/** What the buyer's QR code holds. The seller's app scans it instead of typing the code. */
export function handoffQrValue(orderId: string, code: string): string {
  return `${QR_PREFIX}${orderId}/${normalizeHandoffCode(code)}`;
}

/** The order and code in a scanned QR code, or null if it isn't a Cirqlu handoff code. */
export function parseHandoffQr(value: string): { orderId: string; code: string } | null {
  if (!value.startsWith(QR_PREFIX)) return null;
  const [orderId, code, ...rest] = value.slice(QR_PREFIX.length).split('/');
  if (rest.length > 0 || !orderId || !UUID.test(orderId)) return null;
  if (!code || !new RegExp(`^\\d{${HANDOFF_CODE_LENGTH}}$`).test(code)) return null;
  return { orderId: orderId.toLowerCase(), code };
}

/**
 * One line of an order's timeline (public.order_events), worded for whoever is looking.
 * `data` is the event's data, which says why Cirqlu cancelled or refunded an order.
 * Null for steps that only matter to the other person.
 */
export function orderEventLabel(
  event: string,
  isSeller: boolean,
  data: unknown = null,
): string | null {
  const details = (data && typeof data === 'object' ? data : {}) as {
    reason?: unknown;
    amount_cents?: unknown;
    outcome?: unknown;
  };
  switch (event) {
    case 'created':
      return 'Order placed';
    case 'meetup_spot':
      return 'Meetup spot updated';
    case 'paid':
      return 'Paid. Cirqlu is holding the payment';
    case 'cancelled':
      return details.reason === 'listing_removed' || details.reason === 'account_closed'
        ? 'Cancelled by Cirqlu before payment'
        : 'Cancelled';
    case 'refunded':
      if (details.reason === 'dispute_refund' || details.reason === 'admin_refund') {
        return isSeller ? 'Cirqlu refunded the buyer in full' : 'Cirqlu refunded you in full';
      }
      return 'Cancelled after payment. Full refund';
    case 'partial_refund': {
      const amount =
        typeof details.amount_cents === 'number' ? formatMoney(details.amount_cents) : 'part';
      return isSeller
        ? `Cirqlu refunded ${amount} of the price to the buyer`
        : `Cirqlu refunded ${amount} of the price to you`;
    }
    case 'handoff_unlocked':
      return 'Taken off hold by Cirqlu';
    case 'payment_timeout':
      return 'The hold ended before payment';
    case 'no_handoff':
      return 'No handoff in time. Full refund';
    case 'paid_after_cancel':
      return 'Payment came in after the order closed. Full refund';
    case 'refund_issued':
      return 'Refund sent to the card';
    case 'wrong_code':
      return isSeller ? 'You entered a wrong code' : 'A wrong code was entered';
    case 'handoff_locked':
      return 'On hold after too many wrong codes';
    case 'handed_off':
      return 'Handoff confirmed';
    case 'disputed':
      return 'Problem reported';
    case 'chargeback':
      return 'Card payment disputed';
    case 'chargeback_closed':
      // The bank decided the card dispute: the buyer got the money back, or the payment stands.
      if (details.outcome === 'lost') {
        return isSeller
          ? "The buyer's bank reversed the payment"
          : 'Your bank returned the payment';
      }
      return 'Card dispute closed. The payment stands';
    case 'released':
      return isSeller ? 'You got paid' : 'Payment released to the seller';
    case 'transferred':
      return isSeller ? 'Sent to your payout account' : null;
    default:
      return null;
  }
}

export const disputeSchema = z.object({
  reason: z.enum(['not_as_described', 'not_received', 'damaged', 'other'], {
    error: 'Pick what went wrong.',
  }),
  details: z
    .string()
    .trim()
    .min(10, 'Tell us what happened in a sentence or two.')
    .max(2000, 'Keep it under 2,000 characters.'),
});

export type DisputeInput = z.input<typeof disputeSchema>;

export const reviewSchema = z.object({
  rating: z.number().int().min(1, 'Pick one to five stars.').max(5, 'Pick one to five stars.'),
  body: z.string().trim().max(1000, 'Keep your review under 1,000 characters.').optional(),
});

export type ReviewInput = z.input<typeof reviewSchema>;
