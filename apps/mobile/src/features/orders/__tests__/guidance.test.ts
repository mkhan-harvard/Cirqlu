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
});
