import { formatMoney } from '@cirqlu/shared';

/**
 * One line of an order's timeline for staff. The app words these for the buyer or the
 * seller ("you got paid"); staff see who did what.
 */
export function staffEventLabel(event: string, data: unknown = null): string {
  const details = (data && typeof data === 'object' ? data : {}) as {
    reason?: unknown;
    amount_cents?: unknown;
    outcome?: unknown;
  };
  const amount =
    typeof details.amount_cents === 'number' ? formatMoney(details.amount_cents) : null;
  switch (event) {
    case 'created':
      return 'Order placed';
    case 'meetup_spot':
      return 'Meetup spot changed';
    case 'paid':
      return 'Paid. Cirqlu is holding the money';
    case 'cancelled':
      if (details.reason === 'listing_removed')
        return 'Cancelled before payment: listing taken down';
      if (details.reason === 'account_closed') return 'Cancelled before payment: account closed';
      return 'Cancelled before payment';
    case 'refunded':
      if (details.reason === 'dispute_refund') return 'Dispute decided: full refund';
      if (details.reason === 'admin_refund') return 'Refunded in full by Cirqlu';
      return 'Cancelled after payment. Full refund';
    case 'partial_refund':
      return `Dispute decided: ${amount ?? 'part of the price'} refunded, the rest paid out`;
    case 'handoff_unlocked':
      return 'Taken off hold by Cirqlu';
    case 'payment_timeout':
      return 'Not paid in time';
    case 'no_handoff':
      return 'No handoff in time. Full refund';
    case 'paid_after_cancel':
      return 'Payment came in after the order closed. Full refund';
    case 'refund_issued':
      return amount ? `Stripe refunded ${amount} to the card` : 'Stripe refunded the card';
    case 'wrong_code':
      return 'Wrong handoff code entered';
    case 'handoff_locked':
      return 'On hold after too many wrong codes';
    case 'handed_off':
      return "Handoff confirmed with the buyer's code";
    case 'disputed':
      return 'Buyer reported a problem';
    case 'chargeback':
      return 'Buyer disputed the card payment with their bank';
    case 'chargeback_closed':
      if (details.outcome === 'lost') {
        return `Card dispute closed: the bank returned ${amount ?? 'the payment'} to the buyer`;
      }
      return 'Card dispute closed: the bank sided with Cirqlu';
    case 'released':
      return 'Payment released to the seller';
    case 'transferred':
      return "Sent to the seller's Stripe account";
    default:
      return event.replaceAll('_', ' ');
  }
}

/** A card dispute (chargeback) on an order, as its timeline tells it. */
export type CardDispute = {
  /** Stripe's dispute id. */
  disputeId: string | null;
  /** What the bank took back, as Stripe reported it. */
  amountCents: number | null;
  openedAt: string;
  /** The bank's decision, once an admin has recorded it. */
  outcome: 'won' | 'lost' | null;
  closedAt: string | null;
};

type TimelineEvent = { event: string; data: unknown; created_at: string };

/**
 * The order's card disputes, oldest first. A 'chargeback_closed' event closes the open one
 * with the same dispute id, as private.open_chargeback() does in the database.
 */
export function cardDisputes(events: TimelineEvent[]): CardDispute[] {
  const disputes: CardDispute[] = [];
  for (const { event, data, created_at: at } of events) {
    const details = (data && typeof data === 'object' ? data : {}) as {
      dispute_id?: unknown;
      amount_cents?: unknown;
      outcome?: unknown;
    };
    const disputeId = typeof details.dispute_id === 'string' ? details.dispute_id : null;
    if (event === 'chargeback') {
      disputes.push({
        disputeId,
        amountCents: typeof details.amount_cents === 'number' ? details.amount_cents : null,
        openedAt: at,
        outcome: null,
        closedAt: null,
      });
    } else if (event === 'chargeback_closed') {
      const open = disputes.findLast(
        (dispute) => dispute.outcome === null && dispute.disputeId === disputeId,
      );
      if (open) {
        open.outcome = details.outcome === 'lost' ? 'lost' : 'won';
        open.closedAt = at;
      }
    }
  }
  return disputes;
}
