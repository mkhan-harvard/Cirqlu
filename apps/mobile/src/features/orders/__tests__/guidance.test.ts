import { describe, expect, it } from '@jest/globals';

import { firstName, orderGuidance } from '../guidance';

import { testOrder } from '@/test/orders';

describe('firstName', () => {
  it('takes the first word, and copes with odd spacing', () => {
    expect(firstName('Sam Rivera')).toBe('Sam');
    expect(firstName('  Ana   Lee ')).toBe('Ana');
    expect(firstName('Prince')).toBe('Prince');
  });
});

describe('orderGuidance', () => {
  it('asks the buyer to pay, and tells the seller who they are waiting for', () => {
    const buyer = orderGuidance(testOrder());
    expect(buyer.title).toBe('Pay to confirm');
    expect(buyer.tone).toBe('warning');
    expect(buyer.body).toMatch(/held for you until/);

    const seller = orderGuidance(testOrder({ is_seller: true, other_display_name: 'Jo Park' }));
    expect(seller.title).toBe('Waiting for Jo to pay');
    expect(seller.body).toMatch(/goes back up/);
  });

  it('tells the buyer to keep the code until they have the item, and the seller to ask for it', () => {
    const paid = { status: 'paid' as const, handoff_due_at: '2026-12-08T15:00:00.000Z' };
    const buyer = orderGuidance(testOrder(paid));
    expect(buyer.title).toBe('Paid. Now meet Sam');
    expect(buyer.body).toMatch(/Don't share it before you have the item/);
    expect(buyer.body).toMatch(/full refund automatically/);

    const seller = orderGuidance(testOrder({ ...paid, is_seller: true, other_display_name: 'Jo' }));
    expect(seller.body).toMatch(/ask for their 6-digit code/);
    expect(seller.body).toMatch(/Jo gets a refund/);

    const service = orderGuidance(testOrder({ ...paid, kind: 'service' }));
    expect(service.body).toMatch(/After the service, show Sam your code/);
  });

  it('puts a locked handoff on hold for both people', () => {
    for (const is_seller of [false, true]) {
      const guidance = orderGuidance(
        testOrder({ status: 'paid', handoff_locked: true, is_seller }),
      );
      expect(guidance).toMatchObject({ tone: 'danger', title: 'On hold' });
    }
  });

  it('lets the buyer confirm or report after the handoff', () => {
    const handedOff = {
      status: 'handed_off' as const,
      protection_ends_at: '2026-12-03T15:00:00.000Z',
    };
    expect(orderGuidance(testOrder(handedOff)).body).toMatch(/^Tap All good to pay Sam now/);
    expect(orderGuidance(testOrder({ ...handedOff, is_seller: true })).body).toMatch(
      /^You get \$25\.00 when Sam confirms, or automatically on /,
    );
  });

  it('explains who cancelled', () => {
    const cancelled = { status: 'cancelled' as const, cancel_reason: 'buyer_cancelled' };
    expect(orderGuidance(testOrder(cancelled)).body).toBe('You cancelled before payment.');
    expect(orderGuidance(testOrder({ ...cancelled, is_seller: true })).body).toBe(
      'Sam cancelled before payment.',
    );
    expect(
      orderGuidance(testOrder({ status: 'cancelled', cancel_reason: 'payment_timeout' })).body,
    ).toBe('The hold ended before payment.');
  });

  it('explains refunds, and how long the card takes once the refund is sent', () => {
    const refunded = {
      status: 'refunded' as const,
      cancel_reason: 'no_handoff',
      refund_cents: 2724,
    };
    expect(orderGuidance(testOrder(refunded)).body).toBe(
      'There was no handoff in time, so you got a full refund.',
    );
    expect(orderGuidance(testOrder({ ...refunded, is_seller: true })).body).toBe(
      'There was no handoff in time, so Sam got a full refund.',
    );
    expect(
      orderGuidance(testOrder({ ...refunded, refund_issued_at: '2026-12-02T00:00:00.000Z' })).body,
    ).toMatch(/5 to 10 business days/);
    expect(
      orderGuidance(
        testOrder({ status: 'refunded', cancel_reason: 'seller_cancelled', refund_cents: 2724 }),
      ).body,
    ).toBe('Sam cancelled, so $27.24 goes back to your card.');
  });

  it('tells the seller they got paid', () => {
    expect(orderGuidance(testOrder({ status: 'released', is_seller: true }))).toEqual({
      tone: 'success',
      title: 'You got paid',
      body: '$25.00 is in your earnings.',
    });
  });

  it('explains a partial refund after a reported problem to both people', () => {
    const decided = {
      status: 'released' as const,
      refund_cents: 1000,
      seller_payout_cents: 1500,
    };
    expect(orderGuidance(testOrder({ ...decided, is_seller: true }))).toEqual({
      tone: 'success',
      title: 'You got paid',
      body: '$15.00 is in your earnings. After looking into the problem, Cirqlu refunded $10.00 of the price to Sam.',
    });
    const buyer = orderGuidance(testOrder(decided));
    expect(buyer).toEqual({
      tone: 'info',
      title: 'Partly refunded',
      body: 'After looking into the problem, Cirqlu refunded $10.00 to your card and paid Sam the rest.',
    });
    expect(
      orderGuidance(testOrder({ ...decided, refund_issued_at: '2026-12-02T00:00:00.000Z' })).body,
    ).toMatch(/paid Sam the rest\. Refunds take 5 to 10 business days/);
  });

  it('explains orders Cirqlu closed', () => {
    expect(
      orderGuidance(testOrder({ status: 'cancelled', cancel_reason: 'listing_removed' })).body,
    ).toBe(
      'Cirqlu took the listing down, so the order was cancelled before payment. No money changed hands.',
    );
    expect(
      orderGuidance(
        testOrder({ status: 'cancelled', cancel_reason: 'account_closed', is_seller: true }),
      ).body,
    ).toMatch(/^An account on this order was closed/);

    const refunded = {
      status: 'refunded' as const,
      cancel_reason: 'admin_refund',
      refund_cents: 2724,
    };
    expect(orderGuidance(testOrder(refunded)).body).toBe('Cirqlu refunded $27.24 to your card.');
    expect(orderGuidance(testOrder({ ...refunded, is_seller: true })).body).toBe(
      'Cirqlu refunded Sam in full. Contact Cirqlu support if you have questions.',
    );

    // The buyer's bank refunded them after a card dispute.
    const reversed = {
      status: 'refunded' as const,
      cancel_reason: 'chargeback_lost',
      refund_cents: 2724,
      refund_issued_at: '2026-12-02T00:00:00.000Z',
    };
    expect(orderGuidance(testOrder(reversed)).body).toBe(
      'Your bank returned $27.24 after you disputed the card payment.',
    );
    expect(orderGuidance(testOrder({ ...reversed, is_seller: true })).body).toBe(
      "Sam's bank reversed the card payment, so this order won't be paid out. Contact Cirqlu support if you have questions.",
    );
  });
});
