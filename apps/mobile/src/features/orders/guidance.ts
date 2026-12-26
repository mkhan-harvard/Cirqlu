import { formatMeetupTime, formatMoney } from '@cirqlu/shared';

import type { Order } from './api';

export type GuidanceTone = 'info' | 'success' | 'warning' | 'danger';

/** What an order screen says first: where things stand and what to do next. */
export type Guidance = { tone: GuidanceTone; title: string; body: string };

export type GuidanceOrder = Pick<
  Order,
  | 'status'
  | 'is_seller'
  | 'kind'
  | 'other_display_name'
  | 'payment_due_at'
  | 'handoff_due_at'
  | 'protection_ends_at'
  | 'handoff_locked'
  | 'cancel_reason'
  | 'refund_cents'
  | 'total_cents'
  | 'seller_payout_cents'
  | 'refund_issued_at'
>;

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/** "on Fri, Jan 8 at 3:00 PM", or '' without a time. */
function on(iso: string | null): string {
  const time = iso ? formatMeetupTime(iso) : '';
  return time ? ` on ${time}` : '';
}

/**
 * The headline for an order, worded for the buyer or the seller. Deadlines are shown as
 * dates in the phone's time zone.
 */
export function orderGuidance(order: GuidanceOrder): Guidance {
  const other = firstName(order.other_display_name);
  const seller = order.is_seller;
  const service = order.kind === 'service';

  switch (order.status) {
    case 'awaiting_payment': {
      const until = order.payment_due_at ? ` until ${formatMeetupTime(order.payment_due_at)}` : '';
      return seller
        ? {
            tone: 'info',
            title: `Waiting for ${other} to pay`,
            body: `It's held for them${until}. If they don't pay in time, your listing goes back up.`,
          }
        : {
            tone: 'warning',
            title: 'Pay to confirm',
            body: `It's held for you${until}. Cirqlu keeps your payment safe until you've got what you paid for.`,
          };
    }

    case 'paid': {
      if (order.handoff_locked) {
        return {
          tone: 'danger',
          title: 'On hold',
          body: 'Too many wrong codes were entered, so Cirqlu support will look at this order and contact you both.',
        };
      }
      const deadline = order.handoff_due_at ? formatMeetupTime(order.handoff_due_at) : null;
      if (seller) {
        return {
          tone: 'info',
          title: `${other} paid. Time to meet`,
          body:
            (service
              ? `After the service, ask ${other} for their 6-digit code and enter it below to get paid.`
              : `Meet somewhere public. Once ${other} has checked it, ask for their 6-digit code and enter it below to get paid.`) +
            (deadline ? ` If there's no handoff by ${deadline}, ${other} gets a refund.` : ''),
        };
      }
      return {
        tone: 'info',
        title: `Paid. Now meet ${other}`,
        body:
          (service
            ? `After the service, show ${other} your code. Don't share it before then.`
            : `Check the item at the meetup, then show ${other} your code. Don't share it before you have the item.`) +
          (deadline ? ` No handoff by ${deadline}? You get a full refund automatically.` : ''),
      };
    }

    case 'handed_off':
      return seller
        ? {
            tone: 'success',
            title: 'Handed off',
            body: `You get ${formatMoney(order.seller_payout_cents)} when ${other} confirms, or automatically${on(order.protection_ends_at)}.`,
          }
        : {
            tone: 'info',
            title: 'All good?',
            body: `Tap All good to pay ${other} now. If something's wrong, report it before the payment goes to ${other} automatically${on(order.protection_ends_at)}.`,
          };

    case 'disputed':
      return {
        tone: 'warning',
        title: seller ? `${other} reported a problem` : 'Problem reported',
        body: 'Cirqlu is looking into it and will contact you both. The payment stays on hold until then.',
      };

    case 'released': {
      // Cirqlu decided a reported problem with a partial refund out of the seller's share.
      const refund = order.refund_cents ?? 0;
      if (refund > 0) {
        return seller
          ? {
              tone: 'success',
              title: 'You got paid',
              body: `${formatMoney(order.seller_payout_cents)} is in your earnings. After looking into the problem, Cirqlu refunded ${formatMoney(refund)} of the price to ${other}.`,
            }
          : {
              tone: 'info',
              title: 'Partly refunded',
              body: withRefundTiming(
                order,
                `After looking into the problem, Cirqlu refunded ${formatMoney(refund)} to your card and paid ${other} the rest.`,
              ),
            };
      }
      return seller
        ? {
            tone: 'success',
            title: 'You got paid',
            body: `${formatMoney(order.seller_payout_cents)} is in your earnings.`,
          }
        : { tone: 'success', title: 'Order complete', body: `${other} has been paid.` };
    }

    case 'cancelled':
      return { tone: 'info', title: 'Cancelled', body: cancelledBody(order, other) };

    case 'refunded':
      return { tone: 'info', title: 'Refunded', body: refundedBody(order, other) };
  }
}

function cancelledBody(order: GuidanceOrder, other: string): string {
  const byMe = (order.cancel_reason === 'seller_cancelled') === order.is_seller;
  switch (order.cancel_reason) {
    case 'buyer_cancelled':
    case 'seller_cancelled':
      return byMe ? 'You cancelled before payment.' : `${other} cancelled before payment.`;
    case 'payment_timeout':
      return 'The hold ended before payment.';
    case 'listing_removed':
      return 'Cirqlu took the listing down, so the order was cancelled before payment. No money changed hands.';
    case 'account_closed':
      return 'An account on this order was closed, so it was cancelled before payment. No money changed hands.';
    default:
      return 'This order was cancelled.';
  }
}

function refundedBody(order: GuidanceOrder, other: string): string {
  const amount = formatMoney(order.refund_cents ?? order.total_cents);
  const buyerName = order.is_seller ? other : 'you';
  let why: string;
  switch (order.cancel_reason) {
    case 'buyer_cancelled':
      why = order.is_seller
        ? `${other} cancelled and got a full refund.`
        : `You cancelled, so ${amount} goes back to your card.`;
      break;
    case 'seller_cancelled':
      why = order.is_seller
        ? `You cancelled, so ${other} gets a full refund.`
        : `${other} cancelled, so ${amount} goes back to your card.`;
      break;
    case 'no_handoff':
      why = `There was no handoff in time, so ${buyerName} got a full refund.`;
      break;
    case 'paid_after_cancel':
      why = 'The payment came in after the order closed, so it was refunded.';
      break;
    case 'dispute_refund':
      why = order.is_seller
        ? `After looking into the problem, Cirqlu refunded ${amount} to ${other}.`
        : `After looking into the problem, Cirqlu refunded ${amount} to your card.`;
      break;
    case 'admin_refund':
      why = order.is_seller
        ? `Cirqlu refunded ${other} in full. Contact Cirqlu support if you have questions.`
        : `Cirqlu refunded ${amount} to your card.`;
      break;
    case 'chargeback_lost':
      // The buyer's bank, not Cirqlu, gave the money back, so there's no refund to wait for.
      return order.is_seller
        ? `${other}'s bank reversed the card payment, so this order won't be paid out. Contact Cirqlu support if you have questions.`
        : `Your bank returned ${amount} after you disputed the card payment.`;
    default:
      why = `${amount} was refunded.`;
  }
  return order.is_seller ? why : withRefundTiming(order, why);
}

/** Once the refund is sent, the buyer is told how long their bank takes. */
function withRefundTiming(order: GuidanceOrder, text: string): string {
  return order.refund_issued_at
    ? `${text} Refunds take 5 to 10 business days to show on your statement.`
    : text;
}
