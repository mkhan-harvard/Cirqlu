import { describe, expect, it, vi } from 'vitest';

import { createFakeStripe } from './fake-stripe.ts';
import type { StripeAction } from './order-store.ts';
import { recordPayment, retryStaleCashouts, runStripeActions } from './stripe-actions.ts';
import { StripeGatewayError } from './stripe-gateway.ts';
import { BUYER, CASHOUT, ORDER, SELLER, stubStore } from './test-stubs.ts';

function setup() {
  const stripe = createFakeStripe({ webhookSecret: 'whsec_test' });
  const store = stubStore();
  const newIntent = (orderId = ORDER, amountCents = 2724) =>
    stripe.createPaymentIntent(
      {
        amountCents,
        orderId,
        buyerId: BUYER,
        sellerId: SELLER,
        description: 'x',
        receiptEmail: null,
      },
      `pi-${orderId}`,
    );
  return { stripe, store, deps: { stripe, store }, newIntent };
}

const cancel = (paymentIntentId: string): StripeAction => ({
  order_id: ORDER,
  action: 'cancel_payment',
  payment_intent_id: paymentIntentId,
  charge_id: null,
  amount_cents: null,
  destination: null,
});

describe('runStripeActions', () => {
  it('cancels an unpaid PaymentIntent and records it', async () => {
    const { stripe, store, deps, newIntent } = setup();
    const intent = await newIntent();
    expect(await runStripeActions([cancel(intent.id)], deps)).toEqual({ done: 1, failed: [] });
    expect(stripe.intents.get(intent.id)!.status).toBe('canceled');
    expect(store.recordPaymentCancelled).toHaveBeenCalledWith(ORDER);

    // Running the same list again changes nothing at Stripe.
    expect(await runStripeActions([cancel(intent.id)], deps)).toEqual({ done: 1, failed: [] });
    expect(stripe.calls.filter((call) => call.startsWith('cancelPaymentIntent'))).toHaveLength(2);
  });

  it('refunds when the buyer paid just as the hold ended', async () => {
    const { stripe, store, deps, newIntent } = setup();
    const intent = await newIntent();
    await stripe.pay(intent.id);
    store.markOrderPaid.mockResolvedValue('refund');
    const charge = stripe.intents.get(intent.id)!.latestChargeId;
    store.pendingStripeActions.mockResolvedValue([
      {
        order_id: ORDER,
        action: 'refund',
        payment_intent_id: intent.id,
        charge_id: charge,
        amount_cents: 2724,
        destination: null,
      },
    ]);

    expect(await runStripeActions([cancel(intent.id)], deps)).toEqual({ done: 1, failed: [] });
    expect(store.markOrderPaid).toHaveBeenCalledWith(ORDER, intent.id, charge, 2724);
    expect(stripe.refunds).toMatchObject([{ paymentIntentId: intent.id, amountCents: 2724 }]);
    expect(store.recordPaymentCancelled).not.toHaveBeenCalled();
  });

  it('records a PaymentIntent that was already cancelled', async () => {
    const { stripe, store, deps, newIntent } = setup();
    const intent = await newIntent();
    await stripe.cancelPaymentIntent(intent.id, 'someone-else');
    expect(await runStripeActions([cancel(intent.id)], deps)).toEqual({ done: 1, failed: [] });
    expect(store.recordPaymentCancelled).toHaveBeenCalledWith(ORDER);
  });

  it('refunds and pays sellers once per order, even when asked twice', async () => {
    const { stripe, store, deps, newIntent } = setup();
    const account = await stripe.createAccount({ userId: SELLER, email: null }, 'k');
    await stripe.completeOnboarding(account.id);
    const other = '7d1e5f3a-9b2c-4d8e-8f10-555555555555';
    const refunded = await newIntent();
    const released = await newIntent(other, 4299);
    await stripe.pay(refunded.id);
    await stripe.pay(released.id);
    const actions: StripeAction[] = [
      {
        order_id: ORDER,
        action: 'refund',
        payment_intent_id: refunded.id,
        charge_id: stripe.intents.get(refunded.id)!.latestChargeId,
        amount_cents: 2724,
        destination: null,
      },
      {
        order_id: other,
        action: 'transfer',
        payment_intent_id: released.id,
        charge_id: stripe.intents.get(released.id)!.latestChargeId,
        amount_cents: 4000,
        destination: account.id,
      },
    ];

    await runStripeActions(actions, deps);
    await runStripeActions(actions, deps);
    expect(stripe.refunds).toHaveLength(1);
    expect(stripe.transfers).toHaveLength(1);
    expect(stripe.transfers[0]).toMatchObject({ destination: account.id, amountCents: 4000 });
    expect(store.recordRefund).toHaveBeenCalledTimes(2);
    expect(store.recordTransfer).toHaveBeenNthCalledWith(2, other, stripe.transfers[0]!.id);
  });

  it('reports a failure and carries on with the rest', async () => {
    const { stripe, deps, newIntent } = setup();
    const first = await newIntent();
    const second = await newIntent('7d1e5f3a-9b2c-4d8e-8f10-555555555555');
    stripe.failNext('cancelPaymentIntent', new StripeGatewayError('Stripe is down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const summary = await runStripeActions(
      [cancel(first.id), { ...cancel(second.id), order_id: 'o2' }],
      deps,
    );
    expect(summary).toEqual({
      done: 1,
      failed: [{ order_id: ORDER, action: 'cancel_payment', error: 'Stripe is down' }],
    });
    expect(stripe.intents.get(second.id)!.status).toBe('canceled');
  });
});

describe('recordPayment', () => {
  it('ignores PaymentIntents that are not paid or not for an order', async () => {
    const { store, deps, newIntent } = setup();
    expect(await recordPayment(await newIntent(), deps)).toBe('ignored');
    expect(store.markOrderPaid).not.toHaveBeenCalled();
  });
});

describe('retryStaleCashouts', () => {
  async function stuck() {
    const context = setup();
    const account = await context.stripe.createAccount({ userId: SELLER, email: null }, 'k');
    await context.stripe.completeOnboarding(account.id);
    context.stripe.setCleared(account.id, 2500);
    context.store.staleCashouts.mockResolvedValue([
      { cashoutId: CASHOUT, amountCents: 2500, accountId: account.id },
    ]);
    return { ...context, account };
  }

  it('finds a payout Stripe made before the answer got lost', async () => {
    const { stripe, store, deps, account } = await stuck();
    const original = await stripe.createPayout(
      { accountId: account.id, amountCents: 2500, cashoutId: CASHOUT },
      `payout-${CASHOUT}`,
    );
    expect(await retryStaleCashouts(deps)).toEqual({ done: 1, failed: [] });
    expect(stripe.payouts).toHaveLength(1);
    expect(store.finishCashout).toHaveBeenCalledWith(CASHOUT, original.id, null);
  });

  it('marks the cash out failed when Stripe refuses, and leaves it for later when Stripe is unreachable', async () => {
    const { stripe, store, deps } = await stuck();
    stripe.failNext('createPayout', new StripeGatewayError('Rate limited', 'rate_limit', 429));
    await retryStaleCashouts(deps);
    expect(store.finishCashout).not.toHaveBeenCalled();

    stripe.failNext('createPayout', new StripeGatewayError('Bank closed', 'account_closed', 400));
    const summary = await retryStaleCashouts(deps);
    expect(summary.failed).toHaveLength(1);
    expect(store.finishCashout).toHaveBeenCalledWith(CASHOUT, null, 'Bank closed');
  });
});
