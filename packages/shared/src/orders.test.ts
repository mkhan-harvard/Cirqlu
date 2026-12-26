import { describe, expect, it } from 'vitest';

import {
  buyerFeeCents,
  disputeSchema,
  formatHandoffCode,
  handoffQrValue,
  isOpenOrder,
  normalizeHandoffCode,
  orderEventLabel,
  parseHandoffQr,
  reviewSchema,
  timeLeft,
} from './orders';

const ORDER = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('buyerFeeCents', () => {
  it('charges 5% plus $0.99 by default', () => {
    expect(buyerFeeCents(2500)).toBe(224);
    expect(2500 + buyerFeeCents(2500)).toBe(2724);
  });

  it('rounds half cents up, like the database', () => {
    expect(buyerFeeCents(1010)).toBe(150);
    expect(buyerFeeCents(1009)).toBe(149);
  });

  it('uses a campus schedule when given one', () => {
    expect(buyerFeeCents(10_000, 300, 50)).toBe(350);
    expect(buyerFeeCents(10_000, 0, 0)).toBe(0);
  });

  it('handles the largest order', () => {
    expect(buyerFeeCents(1_000_000)).toBe(50_099);
  });
});

describe('isOpenOrder', () => {
  it('is true until the order completes or closes', () => {
    expect(isOpenOrder('awaiting_payment')).toBe(true);
    expect(isOpenOrder('disputed')).toBe(true);
    expect(isOpenOrder('released')).toBe(false);
    expect(isOpenOrder('refunded')).toBe(false);
  });
});

describe('timeLeft', () => {
  const now = new Date('2027-01-08T12:00:00Z');

  it('counts minutes, hours, then days', () => {
    expect(timeLeft('2027-01-08T12:29:10Z', now)).toBe('30 min left');
    expect(timeLeft('2027-01-08T12:00:20Z', now)).toBe('1 min left');
    expect(timeLeft('2027-01-08T23:59:00Z', now)).toBe('11 hr left');
    expect(timeLeft('2027-01-10T11:00:00Z', now)).toBe('47 hr left');
    expect(timeLeft('2027-01-15T12:00:00Z', now)).toBe('7 days left');
  });

  it('is null once the time has passed or is missing', () => {
    expect(timeLeft('2027-01-08T12:00:00Z', now)).toBeNull();
    expect(timeLeft('2027-01-08T11:00:00Z', now)).toBeNull();
    expect(timeLeft(null, now)).toBeNull();
    expect(timeLeft('not a date', now)).toBeNull();
  });
});

describe('handoff codes', () => {
  it('keeps the digits people type or paste', () => {
    expect(normalizeHandoffCode(' 123-456 ')).toBe('123456');
    expect(normalizeHandoffCode('1234567')).toBe('123456');
    expect(normalizeHandoffCode('abc')).toBe('');
  });

  it('reads in two groups', () => {
    expect(formatHandoffCode('012345')).toBe('012 345');
    expect(formatHandoffCode('123')).toBe('123');
  });

  it('round-trips through the QR code', () => {
    const value = handoffQrValue(ORDER, '012 345');
    expect(value).toBe(`cirqlu://handoff/${ORDER}/012345`);
    expect(parseHandoffQr(value)).toEqual({ orderId: ORDER, code: '012345' });
  });

  it('ignores QR codes that are not Cirqlu handoffs', () => {
    expect(parseHandoffQr('https://example.com')).toBeNull();
    expect(parseHandoffQr(`cirqlu://handoff/${ORDER}/12345`)).toBeNull();
    expect(parseHandoffQr(`cirqlu://handoff/not-an-id/123456`)).toBeNull();
    expect(parseHandoffQr(`cirqlu://handoff/${ORDER}/123456/extra`)).toBeNull();
  });
});

describe('orderEventLabel', () => {
  it('words steps for each side', () => {
    expect(orderEventLabel('released', true)).toBe('You got paid');
    expect(orderEventLabel('released', false)).toBe('Payment released to the seller');
    expect(orderEventLabel('wrong_code', true)).toBe('You entered a wrong code');
  });

  it('says when Cirqlu stepped in', () => {
    expect(orderEventLabel('refunded', false, { reason: 'dispute_refund' })).toBe(
      'Cirqlu refunded you in full',
    );
    expect(orderEventLabel('refunded', true, { reason: 'admin_refund' })).toBe(
      'Cirqlu refunded the buyer in full',
    );
    expect(orderEventLabel('refunded', false)).toBe('Cancelled after payment. Full refund');
    expect(orderEventLabel('partial_refund', true, { amount_cents: 1000 })).toBe(
      'Cirqlu refunded $10.00 of the price to the buyer',
    );
    expect(orderEventLabel('partial_refund', false, { amount_cents: 1000 })).toBe(
      'Cirqlu refunded $10.00 of the price to you',
    );
    expect(orderEventLabel('cancelled', true, { reason: 'listing_removed' })).toBe(
      'Cancelled by Cirqlu before payment',
    );
    expect(orderEventLabel('handoff_unlocked', false)).toBe('Taken off hold by Cirqlu');
  });

  it("follows a card dispute to the bank's decision", () => {
    expect(orderEventLabel('chargeback', true)).toBe('Card payment disputed');
    expect(orderEventLabel('chargeback_closed', true, { outcome: 'won' })).toBe(
      'Card dispute closed. The payment stands',
    );
    expect(orderEventLabel('chargeback_closed', true, { outcome: 'lost' })).toBe(
      "The buyer's bank reversed the payment",
    );
    expect(orderEventLabel('chargeback_closed', false, { outcome: 'lost' })).toBe(
      'Your bank returned the payment',
    );
  });

  it('hides steps that only matter to the other side', () => {
    expect(orderEventLabel('transferred', false)).toBeNull();
    expect(orderEventLabel('transferred', true)).toBe('Sent to your payout account');
    expect(orderEventLabel('something_new', true)).toBeNull();
  });
});

describe('disputeSchema', () => {
  it('needs a reason and a few words', () => {
    expect(
      disputeSchema.safeParse({ reason: 'damaged', details: ' Cracked screen on arrival ' }),
    ).toMatchObject({ success: true, data: { details: 'Cracked screen on arrival' } });
    const short = disputeSchema.safeParse({ reason: 'damaged', details: 'bad' });
    expect(short.success).toBe(false);
    expect(short.error?.issues[0]?.message).toBe('Tell us what happened in a sentence or two.');
    const noReason = disputeSchema.safeParse({ details: 'It never showed up at the meetup.' });
    expect(noReason.error?.issues[0]?.message).toBe('Pick what went wrong.');
  });
});

describe('reviewSchema', () => {
  it('takes one to five stars and an optional note', () => {
    expect(reviewSchema.safeParse({ rating: 5 }).success).toBe(true);
    expect(reviewSchema.safeParse({ rating: 4, body: ' Quick and friendly ' }).data?.body).toBe(
      'Quick and friendly',
    );
    expect(reviewSchema.safeParse({ rating: 0 }).error?.issues[0]?.message).toBe(
      'Pick one to five stars.',
    );
    expect(reviewSchema.safeParse({ rating: 3.5 }).success).toBe(false);
  });
});
