import type { QueryData } from '@supabase/supabase-js';

import type { Tables } from '@cirqlu/shared';

import { supabase } from '@/lib/supabase';

const PERSON = 'id, display_name, username, status, deleted_at';

function ordersQuery() {
  return supabase().from('orders').select(`
    id, campus_id, listing_id, conversation_id, kind, title, quantity, status, cancel_reason,
    item_cents, buyer_fee_cents, promo_fee_cents, total_cents, seller_payout_cents,
    refund_cents, seller_refund_cents, handoff_attempts, handoff_locked,
    created_at, paid_at, handed_off_at, protection_ends_at, handoff_due_at, released_at,
    cancelled_at, refunded_at, refund_issued_at, transferred_at,
    buyer:profiles!orders_buyer_id_fkey(${PERSON}),
    seller:profiles!orders_seller_id_fkey(${PERSON}),
    dispute:disputes(id, reason, details, status, resolution, resolution_note, created_at,
                     resolved_at)
  `);
}

type OrderRow = QueryData<ReturnType<typeof ordersQuery>>[number];

/**
 * An order with its amounts as plain numbers. The total and the payout are generated
 * columns, which the type generator calls nullable though they never are; the refund is
 * null until there is one.
 */
export type AdminOrder = Omit<OrderRow, 'total_cents' | 'seller_payout_cents' | 'refund_cents'> & {
  total_cents: number;
  seller_payout_cents: number;
  refund_cents: number;
};

function withAmounts(row: OrderRow): AdminOrder {
  return {
    ...row,
    total_cents: row.total_cents ?? row.item_cents + row.buyer_fee_cents,
    seller_payout_cents:
      row.seller_payout_cents ?? row.item_cents - row.promo_fee_cents - row.seller_refund_cents,
    refund_cents: row.refund_cents ?? 0,
  };
}

export type OrderView = 'disputed' | 'held' | 'recent';

export async function fetchOrders(view: OrderView): Promise<AdminOrder[]> {
  let query = ordersQuery();
  if (view === 'disputed') query = query.eq('status', 'disputed');
  if (view === 'held') query = query.eq('status', 'paid').eq('handoff_locked', true);
  const { data, error } = await query
    .order(view === 'recent' ? 'created_at' : 'updated_at', { ascending: view !== 'recent' })
    .limit(100);
  if (error) throw error;
  return data.map(withAmounts);
}

export async function fetchOrder(id: string): Promise<AdminOrder | null> {
  const { data, error } = await ordersQuery().eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? withAmounts(data) : null;
}

export type OrderEvent = Pick<
  Tables<'order_events'>,
  'id' | 'event' | 'actor_id' | 'data' | 'created_at'
>;

export async function fetchOrderEvents(orderId: string): Promise<OrderEvent[]> {
  const { data, error } = await supabase()
    .from('order_events')
    .select('id, event, actor_id, data, created_at')
    .eq('order_id', orderId)
    .order('created_at')
    .order('id');
  if (error) throw error;
  return data;
}

export type LedgerEntry = Pick<
  Tables<'ledger_entries'>,
  'id' | 'kind' | 'amount_cents' | 'user_id' | 'created_at'
>;

/** What moved in and out of Cirqlu's Stripe balance for the order. */
export async function fetchLedger(orderId: string): Promise<LedgerEntry[]> {
  const { data, error } = await supabase()
    .from('ledger_entries')
    .select('id, kind, amount_cents, user_id, created_at')
    .eq('order_id', orderId)
    .order('created_at')
    .order('id');
  if (error) throw error;
  return data;
}

export async function unlockHandoff(orderId: string, note: string) {
  const { error } = await supabase().rpc('staff_unlock_handoff', {
    p_order_id: orderId,
    p_note: note,
  });
  if (error) throw error;
}

export type CardDisputeOutcome = 'won' | 'lost';

/**
 * Records the bank's decision on the order's open card dispute (admins only). It moves no
 * money through Stripe: the bank already has, and a transfer that's due again goes out with
 * the next run of the jobs function. Returns the order's status afterwards.
 */
export async function closeCardDispute(
  orderId: string,
  outcome: CardDisputeOutcome,
  note: string,
): Promise<string> {
  const { data, error } = await supabase().rpc('admin_close_chargeback', {
    p_order_id: orderId,
    p_outcome: outcome,
    p_note: note,
  });
  if (error) throw error;
  return data;
}

export const LEDGER_LABELS: Record<LedgerEntry['kind'], string> = {
  charge: 'Card charged',
  refund: 'Refunded to the buyer',
  transfer: 'Paid to the seller',
};
