import { describe, expect, it } from 'vitest';

import { staffEventLabel } from './order-events';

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

  it('still shows events it does not know', () => {
    expect(staffEventLabel('something_new')).toBe('something new');
  });
});
