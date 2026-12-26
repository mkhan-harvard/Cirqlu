import type { Database, DisputeReason, OrderStatus, Tables } from '@cirqlu/shared';

import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase';

type OrderRow = Database['public']['Functions']['my_orders']['Returns'][number];

/** Columns my_orders can return as null. The generated types can't tell for functions. */
type NullableOrderColumn =
  | 'scheduled_at'
  | 'meetup_spot_id'
  | 'meetup_spot_name'
  | 'handoff_due_at'
  | 'protection_ends_at'
  | 'cancel_reason'
  | 'refund_cents'
  | 'paid_at'
  | 'handed_off_at'
  | 'released_at'
  | 'cancelled_at'
  | 'refunded_at'
  | 'refund_issued_at'
  | 'transferred_at'
  | 'listing_cover_thumb_path'
  | 'conversation_id'
  | 'offer_id'
  | 'other_username'
  | 'other_avatar_path'
  | 'my_rating'
  | 'dispute_reason'
  | 'dispute_status';

/** An order as the app shows it: what my_orders returns, seen from the caller's side. */
export type Order = Omit<OrderRow, NullableOrderColumn> & {
  [K in NullableOrderColumn]: OrderRow[K] | null;
};

export type OrderEvent = Pick<
  Tables<'order_events'>,
  'id' | 'event' | 'actor_id' | 'data' | 'created_at'
>;

export type MeetupSpot = Pick<Tables<'meetup_spots'>, 'id' | 'name' | 'description'>;

export type Earnings = Database['public']['Functions']['my_earnings']['Returns'][number];

export type Cashout = Pick<
  Tables<'cashouts'>,
  'id' | 'amount_cents' | 'status' | 'failure_message' | 'created_at'
>;

export type Quote = Database['public']['Functions']['quote_checkout']['Returns'][number];

export type HandoffResult = { confirmed: boolean; attempts_left: number; locked: boolean };

export type Review = Pick<
  Tables<'reviews'>,
  'id' | 'rating' | 'body' | 'by_buyer' | 'created_at'
> & {
  reviewer: { display_name: string; avatar_path: string | null } | null;
};

export const ORDER_PAGE_SIZE = 50;

/** The same shape PostgREST uses for "no rows", so friendlyError explains it. */
function notFound() {
  return Object.assign(new Error('Not found'), { code: 'PGRST116' });
}

// Reading -------------------------------------------------------------------------------

export async function fetchOrder(id: string): Promise<Order> {
  const { data, error } = await supabase.rpc('my_orders', { p_order_id: id });
  if (error) throw error;
  const order = data[0] as Order | undefined;
  if (!order) throw notFound();
  return order;
}

/** Open orders (still need something) or past ones, newest first. */
export async function fetchOrders(open: boolean): Promise<Order[]> {
  const { data, error } = await supabase.rpc('my_orders', {
    p_open: open,
    p_limit: ORDER_PAGE_SIZE,
  });
  if (error) throw error;
  return data as Order[];
}

/** The newest order made in a chat, if any: the chat shows it at the top. */
export async function fetchConversationOrder(conversationId: string): Promise<Order | null> {
  const { data, error } = await supabase.rpc('my_orders', {
    p_conversation_id: conversationId,
    p_limit: 1,
  });
  if (error) throw error;
  return (data[0] as Order | undefined) ?? null;
}

export async function fetchOrderEvents(orderId: string): Promise<OrderEvent[]> {
  const { data, error } = await supabase
    .from('order_events')
    .select('id, event, actor_id, data, created_at')
    .eq('order_id', orderId)
    .order('created_at')
    .order('id');
  if (error) throw error;
  return data;
}

/** The buyer's handoff code. Only the buyer can read it, and only once they've paid. */
export async function fetchHandoffCode(orderId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('order_secrets')
    .select('handoff_code')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) throw error;
  return data?.handoff_code ?? null;
}

/** Safe public places to meet on the student's campus. */
export async function fetchMeetupSpots(): Promise<MeetupSpot[]> {
  const { data, error } = await supabase
    .from('meetup_spots')
    .select('id, name, description')
    .eq('is_active', true)
    .order('sort_order')
    .order('name');
  if (error) throw error;
  return data;
}

export async function fetchQuote(listingId: string): Promise<Quote> {
  const { data, error } = await supabase
    .rpc('quote_checkout', { p_listing_id: listingId })
    .single();
  if (error) throw error;
  return data;
}

export async function fetchEarnings(): Promise<Earnings> {
  const { data, error } = await supabase.rpc('my_earnings').single();
  if (error) throw error;
  return data;
}

export async function fetchCashouts(): Promise<Cashout[]> {
  const { data, error } = await supabase
    .from('cashouts')
    .select('id, amount_cents, status, failure_message, created_at')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return data;
}

export async function fetchReviews(userId: string, limit = 3): Promise<Review[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select(
      'id, rating, body, by_buyer, created_at, reviewer:profiles!reviews_reviewer_id_fkey(display_name, avatar_path)',
    )
    .eq('reviewee_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data as Review[];
}

// Changes made under the database's rules -----------------------------------------------

/** Buy now: holds the item for 30 minutes and returns the order to pay for. */
export async function createOrder(listingId: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_order', { p_listing_id: listingId });
  if (error) throw error;
  return data;
}

export async function setMeetupSpot(orderId: string, spotId: string) {
  const { error } = await supabase.rpc('set_meetup_spot', {
    p_order_id: orderId,
    p_spot_id: spotId,
  });
  if (error) throw error;
}

/** The seller enters the buyer's code at the meetup. */
export async function confirmHandoff(orderId: string, code: string): Promise<HandoffResult> {
  const { data, error } = await supabase.rpc('confirm_handoff', {
    p_order_id: orderId,
    p_code: code,
  });
  if (error) throw error;
  return data as HandoffResult;
}

export async function openDispute(orderId: string, reason: DisputeReason, details: string) {
  const { error } = await supabase.rpc('open_dispute', {
    p_order_id: orderId,
    p_reason: reason,
    p_details: details,
  });
  if (error) throw error;
}

export async function submitReview(orderId: string, rating: number, body: string | undefined) {
  const { error } = await supabase.rpc('submit_review', {
    p_order_id: orderId,
    p_rating: rating,
    ...(body ? { p_body: body } : {}),
  });
  if (error) throw error;
}

// The payments function (anything that talks to Stripe) ---------------------------------

/** An error the payments function wrote for students. friendlyError shows its message. */
export class PaymentsError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'PaymentsError';
    this.status = status;
  }
}

async function callPayments<T>(path: string, body: object = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new PaymentsError('Sign in again to continue.', 401);
  const response = await fetch(`${env.functionsUrl}/payments/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.supabaseKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !json) {
    throw new PaymentsError(json?.error ?? 'Something went wrong. Try again.', response.status);
  }
  return json;
}

export type CheckoutSession =
  | {
      status: 'awaiting_payment';
      payment_intent_id: string;
      client_secret: string;
      amount_cents: number;
      payment_due_at: string;
    }
  | { status: Exclude<OrderStatus, 'awaiting_payment'> };

/**
 * What PaymentSheet needs to take the payment. Asking again is safe: it returns the same
 * PaymentIntent, or the order's status once it's paid (recording a payment the webhook
 * hasn't reported yet).
 */
export function startCheckout(orderId: string) {
  return callPayments<CheckoutSession>('checkout', { order_id: orderId });
}

/** Cancels, and cancels or refunds the payment. Returns the order's new status. */
export function cancelOrder(orderId: string) {
  return callPayments<{ status: OrderStatus; settled: boolean }>('cancel', { order_id: orderId });
}

/** The buyer says all good: the seller gets paid now. */
export function confirmReceived(orderId: string) {
  return callPayments<{ status: OrderStatus; settled: boolean }>('confirm-received', {
    order_id: orderId,
  });
}

/** A link to Stripe's form for setting up payouts. */
export function startPayoutSetup() {
  return callPayments<{ url: string }>('payouts/onboarding');
}

export type PayoutStatus =
  | { has_account: false }
  | {
      has_account: true;
      details_submitted: boolean;
      payouts_enabled: boolean;
      requirements_due: string[];
    };

/** Asks Stripe how payout setup is going, and sends money that was waiting for it. */
export function refreshPayouts() {
  return callPayments<PayoutStatus>('payouts/refresh');
}

/** A link to the seller's Stripe Express dashboard (bank details, tax forms). */
export function payoutDashboard() {
  return callPayments<{ url: string }>('payouts/dashboard');
}

export function cashOut() {
  return callPayments<{ status: 'pending'; cashout_id: string; amount_cents: number }>(
    'payouts/cash-out',
  );
}
