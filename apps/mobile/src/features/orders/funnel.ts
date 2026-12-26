import { track } from '@/lib/analytics';

import type { Order } from './api';

/** What paying needs to know about an order, and what order_paid reports about it. */
export type PayableOrder = Pick<
  Order,
  | 'id'
  | 'listing_id'
  | 'kind'
  | 'item_cents'
  | 'buyer_fee_cents'
  | 'total_cents'
  | 'promo_fee_cents'
  | 'offer_id'
>;

export function trackOrderPaid(order: PayableOrder): void {
  track('order_paid', {
    listing_id: order.listing_id,
    order_id: order.id,
    kind: order.kind,
    item_cents: order.item_cents,
    buyer_fee_cents: order.buyer_fee_cents,
    total_cents: order.total_cents,
    promoted: order.promo_fee_cents > 0,
    from_offer: order.offer_id !== null,
  });
}

export type HandedOffOrder = Pick<
  Order,
  'id' | 'listing_id' | 'kind' | 'item_cents' | 'promo_fee_cents'
>;

export function trackHandoffCompleted(order: HandedOffOrder): void {
  track('handoff_completed', {
    listing_id: order.listing_id,
    order_id: order.id,
    kind: order.kind,
    item_cents: order.item_cents,
    promoted: order.promo_fee_cents > 0,
  });
}
