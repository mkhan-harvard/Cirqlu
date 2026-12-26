import { describe, expect, it, vi } from 'vitest';

import { createFakeStripe } from '../_shared/fake-stripe.ts';
import { BUYER, CASHOUT, ORDER, SELLER, stubStore } from '../_shared/test-stubs.ts';
import { createJobsApp } from './app.ts';

const SECRET = 'test-jobs-secret';

function setup(store = stubStore()) {
  const stripe = createFakeStripe({ webhookSecret: 'whsec_test' });
  const app = createJobsApp({ secret: SECRET, stripe, store });
  const run = (secret: string | null = SECRET) =>
    app.request('/jobs', {
      method: 'POST',
      headers: secret ? { Authorization: `Bearer ${secret}` } : {},
    });
  return { stripe, store, run };
}

describe('jobs function', () => {
  it('turns away callers without the shared secret', async () => {
    const { run, store } = setup();
    expect((await run(null)).status).toBe(401);
    expect((await run('guess')).status).toBe(401);
    expect(store.advanceOrders).not.toHaveBeenCalled();
  });

  it("moves orders along, does the Stripe work that's due and retries stuck cash outs", async () => {
    const store = stubStore();
    const { run, stripe } = setup(store);
    const unpaid = await stripe.createPaymentIntent(
      {
        amountCents: 2724,
        orderId: ORDER,
        buyerId: BUYER,
        sellerId: SELLER,
        description: 'x',
        receiptEmail: null,
      },
      `pi-${ORDER}`,
    );
    const other = '7d1e5f3a-9b2c-4d8e-8f10-555555555555';
    const paid = await stripe.createPaymentIntent(
      {
        amountCents: 4299,
        orderId: other,
        buyerId: BUYER,
        sellerId: SELLER,
        description: 'y',
        receiptEmail: null,
      },
      `pi-${other}`,
    );
    await stripe.pay(paid.id);
    store.advanceOrders.mockResolvedValue([
      {
        order_id: ORDER,
        action: 'cancel_payment',
        payment_intent_id: unpaid.id,
        charge_id: null,
        amount_cents: null,
        destination: null,
      },
      {
        order_id: other,
        action: 'refund',
        payment_intent_id: paid.id,
        charge_id: stripe.intents.get(paid.id)!.latestChargeId,
        amount_cents: 4299,
        destination: null,
      },
    ]);
    const account = await stripe.createAccount({ userId: SELLER, email: null }, 'k');
    await stripe.completeOnboarding(account.id);
    stripe.setCleared(account.id, 3000);
    store.staleCashouts.mockResolvedValue([
      { cashoutId: CASHOUT, amountCents: 3000, accountId: account.id },
    ]);

    const response = await run();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      orders: { done: 2, failed: [] },
      cashouts: { done: 1, failed: [] },
    });
    expect(stripe.intents.get(unpaid.id)!.status).toBe('canceled');
    expect(store.recordPaymentCancelled).toHaveBeenCalledWith(ORDER);
    expect(store.recordRefund).toHaveBeenCalledWith(other, stripe.refunds[0]!.id, 4299);
    expect(store.finishCashout).toHaveBeenCalledWith(CASHOUT, stripe.payouts[0]!.id, null);
  });

  it('answers 500 when the database is unreachable', async () => {
    const store = stubStore({
      advanceOrders: vi.fn(async () => {
        throw new Error('connection refused');
      }),
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await setup(store).run()).status).toBe(500);
  });
});
