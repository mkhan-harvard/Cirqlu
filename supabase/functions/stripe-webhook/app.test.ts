import { describe, expect, it, vi } from 'vitest';

import { createFakeStripe, type SignedEvent } from '../_shared/fake-stripe.ts';
import { DatabaseError } from '../_shared/order-store.ts';
import { signStripePayload } from '../_shared/stripe-sdk.ts';
import { BUYER, CASHOUT, ORDER, SELLER, stubStore } from '../_shared/test-stubs.ts';
import { createWebhookApp } from './app.ts';

const SECRET = 'whsec_platform_test';

function setup(store = stubStore()) {
  const stripe = createFakeStripe({ webhookSecret: SECRET });
  const app = createWebhookApp({ stripe, store });
  const deliver = (event: Pick<SignedEvent, 'payload' | 'signature'>) =>
    app.request('/stripe-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': event.signature },
      body: event.payload,
    });
  const newIntent = () =>
    stripe.createPaymentIntent(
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
  return { app, stripe, store, deliver, newIntent };
}

async function signed(type: string, object: object, account?: string): Promise<SignedEvent> {
  const payload = JSON.stringify({
    id: `evt_${Math.random().toString(36).slice(2)}`,
    object: 'event',
    type,
    ...(account ? { account } : {}),
    data: { object },
  });
  return { id: '', type, payload, signature: await signStripePayload(payload, SECRET) };
}

describe('stripe-webhook', () => {
  it('turns away requests Stripe did not sign', async () => {
    const { app, deliver, store } = setup();
    const missing = await app.request('/stripe-webhook', { method: 'POST', body: '{}' });
    expect(missing.status).toBe(400);

    const event = await signed('payment_intent.succeeded', { id: 'pi_1' });
    const forged = await deliver({ payload: event.payload, signature: 't=1,v1=deadbeef' });
    expect(forged.status).toBe(400);
    const wrongKey = await deliver({
      payload: event.payload,
      signature: await signStripePayload(event.payload, 'whsec_someone_else'),
    });
    expect(wrongKey.status).toBe(400);
    const tampered = await deliver({
      payload: event.payload.replace('pi_1', 'pi_2'),
      signature: event.signature,
    });
    expect(tampered.status).toBe(400);
    expect(store.eventSeen).not.toHaveBeenCalled();
  });

  it('marks the order paid, once, however often Stripe sends the event', async () => {
    const store = stubStore();
    const seen = new Set<string>();
    store.eventSeen.mockImplementation(async (id) => seen.has(id));
    store.recordEvent.mockImplementation(async (id) => void seen.add(id));
    const { stripe, deliver, newIntent } = setup(store);
    const intent = await newIntent();
    const event = await stripe.pay(intent.id);

    const first = await deliver(event);
    expect(await first.json()).toEqual({ received: true, outcome: 'paid' });
    const charge = stripe.intents.get(intent.id)!.latestChargeId;
    expect(store.markOrderPaid).toHaveBeenCalledWith(ORDER, intent.id, charge, 2724);
    expect(store.recordEvent).toHaveBeenCalledWith(event.id, 'payment_intent.succeeded');

    const replay = await deliver(event);
    expect(await replay.json()).toEqual({ received: true, duplicate: true });
    expect(store.markOrderPaid).toHaveBeenCalledTimes(1);
  });

  it('refunds money that arrived after the order closed', async () => {
    const store = stubStore({ markOrderPaid: vi.fn(async () => 'refund' as const) });
    const { stripe, deliver, newIntent } = setup(store);
    const intent = await newIntent();
    const event = await stripe.pay(intent.id);
    store.pendingStripeActions.mockResolvedValue([
      {
        order_id: ORDER,
        action: 'refund',
        payment_intent_id: intent.id,
        charge_id: stripe.intents.get(intent.id)!.latestChargeId,
        amount_cents: 2724,
        destination: null,
      },
    ]);

    expect(await (await deliver(event)).json()).toEqual({ received: true, outcome: 'refund' });
    expect(stripe.refunds).toMatchObject([{ paymentIntentId: intent.id, amountCents: 2724 }]);
    expect(store.recordRefund).toHaveBeenCalledWith(ORDER, stripe.refunds[0]!.id, 2724);
    expect(stripe.calls).toContain(`createRefund refund-${ORDER}`);
  });

  it("acknowledges payments for orders this database doesn't have", async () => {
    const store = stubStore({
      markOrderPaid: vi.fn(async () => {
        throw new DatabaseError('Order not found.', 'P0002');
      }),
    });
    const { stripe, deliver, newIntent } = setup(store);
    const event = await stripe.pay((await newIntent()).id);
    const response = await deliver(event);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, outcome: 'unknown_order' });
    expect(store.recordEvent).toHaveBeenCalled();

    const notOurs = await signed('payment_intent.succeeded', {
      id: 'pi_other',
      status: 'succeeded',
      amount: 500,
      latest_charge: 'ch_other',
      metadata: {},
    });
    expect(await (await deliver(notOurs)).json()).toEqual({ received: true, outcome: 'ignored' });
  });

  it('asks Stripe for the account as it is now, then pays what the seller was waiting for', async () => {
    const store = stubStore();
    const { stripe, deliver } = setup(store);
    const account = await stripe.createAccount(
      { userId: SELLER, email: null },
      `account-${SELLER}`,
    );
    const event = await stripe.completeOnboarding(account.id);
    // A stale copy of the account in the event must not win.
    const stale = JSON.parse(event.payload);
    stale.data.object.capabilities.transfers = 'inactive';
    const payload = JSON.stringify(stale);

    const response = await deliver({
      payload,
      signature: await signStripePayload(payload, SECRET),
    });
    expect(await response.json()).toEqual({ received: true, outcome: 'account_updated' });
    expect(store.updateSellerAccount).toHaveBeenCalledWith(
      expect.objectContaining({ id: account.id, transfersEnabled: true, payoutsEnabled: true }),
    );
    expect(store.pendingStripeActions).toHaveBeenCalledWith({ sellerId: SELLER });
  });

  it("ignores accounts that aren't Cirqlu sellers", async () => {
    const store = stubStore({ updateSellerAccount: vi.fn(async () => null) });
    const { stripe, deliver } = setup(store);
    const account = await stripe.createAccount({ userId: SELLER, email: null }, 'k');
    const response = await deliver(await stripe.completeOnboarding(account.id));
    expect(await response.json()).toEqual({ received: true, outcome: 'unknown_account' });
    expect(store.pendingStripeActions).not.toHaveBeenCalled();
  });

  it('records how a cash out went', async () => {
    const store = stubStore();
    const { stripe, deliver } = setup(store);
    const account = await stripe.createAccount({ userId: SELLER, email: null }, 'k');
    await stripe.completeOnboarding(account.id);
    stripe.setCleared(account.id, 5000);
    const payout = await stripe.createPayout(
      { accountId: account.id, amountCents: 2500, cashoutId: CASHOUT },
      `payout-${CASHOUT}`,
    );

    await deliver(await stripe.settlePayout(payout.id, true));
    expect(store.updateCashout).toHaveBeenLastCalledWith(payout.id, true, null, CASHOUT);
    await deliver(await stripe.settlePayout(payout.id, false));
    expect(store.updateCashout).toHaveBeenLastCalledWith(
      payout.id,
      false,
      'The bank account number could not be found.',
      CASHOUT,
    );

    const odd = await signed(
      'payout.paid',
      { id: 'po_x', metadata: { cashout_id: 'not-a-uuid' } },
      account.id,
    );
    await deliver(odd);
    expect(store.updateCashout).toHaveBeenLastCalledWith('po_x', true, null, null);
  });

  it('holds the money when the buyer disputes the card payment', async () => {
    const store = stubStore({ findOrderIdByPaymentIntent: vi.fn(async () => ORDER) });
    const { stripe, deliver, newIntent } = setup(store);
    const intent = await newIntent();
    await stripe.pay(intent.id);
    const response = await deliver(await stripe.dispute(intent.id));
    expect(await response.json()).toEqual({ received: true, outcome: 'chargeback' });
    expect(store.findOrderIdByPaymentIntent).toHaveBeenCalledWith(intent.id);
    expect(store.recordChargeback).toHaveBeenCalledWith(ORDER, expect.stringMatching(/^dp_/), 2724);
  });

  it('acknowledges events it has no use for', async () => {
    const { deliver, store } = setup();
    const event = await signed('customer.created', { id: 'cus_1' });
    expect(await (await deliver(event)).json()).toEqual({ received: true, outcome: 'ignored' });
    expect(store.recordEvent).toHaveBeenCalledWith(expect.any(String), 'customer.created');
  });

  it('answers 500 and leaves the event unhandled when something fails, so Stripe retries', async () => {
    const store = stubStore({
      markOrderPaid: vi.fn(async () => {
        throw new DatabaseError('connection reset', '08006');
      }),
    });
    const { stripe, deliver, newIntent } = setup(store);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await deliver(await stripe.pay((await newIntent()).id));
    expect(response.status).toBe(500);
    expect(store.recordEvent).not.toHaveBeenCalled();
  });
});
