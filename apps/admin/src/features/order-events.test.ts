import { describe, expect, it } from 'vitest';

import { cardDisputes, staffEventLabel } from './order-events';

describe('staffEventLabel', () => {
  it('says how a dispute was decided', () => {
    expect(staffEventLabel('partial_refund', { amount_cents: 1000 })).toBe(
      'Dispute decided: $10.00 refunded, the rest paid out',
    );
    expect(staffEventLabel('refunded', { reason: 'dispute_refund', amount_cents: 2724 })).toBe(
      'Dispute decided: full refund',
    );
    expect(staffEventLabel('released')).toBe('Payment released to the seller');
  });

  it('tells Cirqlu’s refunds and cancellations apart from the students’', () => {
    expect(staffEventLabel('refunded', { reason: 'admin_refund' })).toBe(
      'Refunded in full by Cirqlu',
    );
    expect(staffEventLabel('refunded')).toBe('Cancelled after payment. Full refund');
    expect(staffEventLabel('cancelled', { reason: 'listing_removed' })).toBe(
      'Cancelled before payment: listing taken down',
    );
    expect(staffEventLabel('cancelled', { reason: 'account_closed' })).toBe(
      'Cancelled before payment: account closed',
    );
    expect(staffEventLabel('cancelled', null)).toBe('Cancelled before payment');
  });

  it('shows Stripe refunds with their amount when there is one', () => {
    expect(staffEventLabel('refund_issued', { amount_cents: 2724 })).toBe(
      'Stripe refunded $27.24 to the card',
    );
    expect(staffEventLabel('refund_issued', {})).toBe('Stripe refunded the card');
  });

  it('says what the bank decided on a card dispute', () => {
    expect(staffEventLabel('chargeback_closed', { outcome: 'won' })).toBe(
      'Card dispute closed: the bank sided with Cirqlu',
    );
    expect(staffEventLabel('chargeback_closed', { outcome: 'lost', amount_cents: 2724 })).toBe(
      'Card dispute closed: the bank returned $27.24 to the buyer',
    );
  });

  it('still shows events it does not know', () => {
    expect(staffEventLabel('something_new')).toBe('something new');
  });
});

describe('cardDisputes', () => {
  const at = (minute: number) => `2026-12-26T10:${String(minute).padStart(2, '0')}:00Z`;

  it('pairs each card dispute with the decision recorded for it', () => {
    expect(
      cardDisputes([
        { event: 'paid', data: {}, created_at: at(0) },
        {
          event: 'chargeback',
          data: { dispute_id: 'dp_1', amount_cents: 2724 },
          created_at: at(1),
        },
        {
          event: 'chargeback_closed',
          data: { dispute_id: 'dp_1', outcome: 'lost', amount_cents: 2724 },
          created_at: at(2),
        },
        { event: 'chargeback', data: { dispute_id: 'dp_2' }, created_at: at(3) },
      ]),
    ).toEqual([
      { disputeId: 'dp_1', amountCents: 2724, openedAt: at(1), outcome: 'lost', closedAt: at(2) },
      { disputeId: 'dp_2', amountCents: null, openedAt: at(3), outcome: null, closedAt: null },
    ]);
  });

  it('ignores a decision for another dispute', () => {
    const [only] = cardDisputes([
      { event: 'chargeback', data: { dispute_id: 'dp_1' }, created_at: at(1) },
      {
        event: 'chargeback_closed',
        data: { dispute_id: 'dp_9', outcome: 'won' },
        created_at: at(2),
      },
    ]);
    expect(only?.outcome).toBeNull();
  });

  it('is empty for an order nobody disputed', () => {
    expect(cardDisputes([{ event: 'created', data: null, created_at: at(0) }])).toEqual([]);
  });
});
