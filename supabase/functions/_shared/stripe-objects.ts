import type { AccountInfo, PaymentIntentInfo, PaymentIntentStatus } from './stripe-gateway.ts';

/**
 * Reads the Stripe objects inside webhook events. Events carry the same JSON the API
 * returns, so these also back the SDK adapter.
 */

type Json = Record<string, unknown>;

const STATUSES = new Set<string>([
  'requires_payment_method',
  'requires_confirmation',
  'requires_action',
  'processing',
  'requires_capture',
  'canceled',
  'succeeded',
]);

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** An expandable field: an id, or the object with its id. */
function idOf(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return text((value as Json).id);
  return null;
}

function metadata(object: Json): Json {
  const value = object.metadata;
  return value && typeof value === 'object' ? (value as Json) : {};
}

export function paymentIntentFromObject(object: Json): PaymentIntentInfo {
  const status = String(object.status);
  return {
    id: String(object.id),
    // A status newer than this code is treated as still in progress.
    status: STATUSES.has(status) ? (status as PaymentIntentStatus) : 'processing',
    amountCents: Number(object.amount),
    clientSecret: text(object.client_secret),
    latestChargeId: idOf(object.latest_charge),
    orderId: text(metadata(object).order_id),
  };
}

export function accountFromObject(object: Json): AccountInfo {
  const capabilities = (object.capabilities ?? {}) as Json;
  const requirements = (object.requirements ?? {}) as Json;
  const due = requirements.currently_due;
  return {
    id: String(object.id),
    detailsSubmitted: object.details_submitted === true,
    transfersEnabled: capabilities.transfers === 'active',
    payoutsEnabled: object.payouts_enabled === true,
    requirementsDue: Array.isArray(due)
      ? due.filter((item): item is string => typeof item === 'string')
      : [],
  };
}

export function payoutFromObject(object: Json): {
  id: string;
  cashoutId: string | null;
  failureMessage: string | null;
} {
  return {
    id: String(object.id),
    cashoutId: text(metadata(object).cashout_id),
    failureMessage: text(object.failure_message),
  };
}

export function disputeFromObject(object: Json): {
  id: string;
  paymentIntentId: string | null;
  amountCents: number;
} {
  return {
    id: String(object.id),
    paymentIntentId: idOf(object.payment_intent),
    amountCents: Number(object.amount ?? 0),
  };
}
