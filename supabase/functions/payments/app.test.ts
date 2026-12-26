import { describe, expect, it, vi } from 'vitest';

import { createFakeStripe } from '../_shared/fake-stripe.ts';
import { DatabaseError, type Student } from '../_shared/order-store.ts';
import { StripeGatewayError } from '../_shared/stripe-gateway.ts';
import { BUYER, CASHOUT, ORDER, order, SELLER, student, stubStore } from '../_shared/test-stubs.ts';
import { createPaymentsApp } from './app.ts';

const PUBLIC_URL = 'https://ref.supabase.co/functions/v1/payments';

function setup(
  options: {
    students?: Record<string, Student>;
    store?: ReturnType<typeof stubStore>;
    webAppUrl?: string;
  } = {},
) {
  const stripe = createFakeStripe({ webhookSecret: 'whsec_test' });
  const store = options.store ?? stubStore();
  const students = options.students ?? {
    'buyer-token': student(BUYER),
    'seller-token': student(SELLER),
  };
  const app = createPaymentsApp({
    stripe,
    store,
    authenticate: async (token) => students[token] ?? null,
    publicUrl: `${PUBLIC_URL}/`,
    appUrl: 'cirqlu://',
    webAppUrl: options.webAppUrl,
  });
  const post = (path: string, body: unknown = {}, token: string | null = 'buyer-token') =>
    app.request(`/payments${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  return { app, stripe, store, students, post };
}

describe('payments: signing in and input', () => {
  it('asks for a valid access token', async () => {
    const { post } = setup();
    for (const token of [null, 'expired-token']) {
      const response = await post('/checkout', { order_id: ORDER }, token);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: 'Sign in again to continue.' });
    }
  });

  it('wants an order id', async () => {
    const { post } = setup();
    for (const body of [{}, { order_id: 'nope' }, { order_id: 42 }]) {
      expect((await post('/checkout', body)).status).toBe(400);
    }
  });

  it("answers the browser's preflight and adds CORS headers to errors", async () => {
    const { app, post } = setup();
    const preflight = await app.request('/payments/checkout', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:8081', 'Access-Control-Request-Method': 'POST' },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const failed = await post('/checkout', {}, null);
    expect(failed.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('payments: checkout', () => {
  it('makes one PaymentIntent for the order total, however many times the buyer taps', async () => {
    const store = stubStore();
    let current = order();
    store.getOrder.mockImplementation(async () => current);
    store.attachPaymentIntent.mockImplementation(async (_id, paymentIntentId) => {
      current = { ...current, stripe_payment_intent_id: paymentIntentId };
    });
    const { post, stripe } = setup({ store });

    const first = await post('/checkout', { order_id: ORDER });
    expect(first.status).toBe(200);
    const body = (await first.json()) as { client_secret: string; payment_intent_id: string };
    expect(body).toMatchObject({ status: 'awaiting_payment', amount_cents: 2724 });
    expect(body.client_secret).toMatch(/^pi_.*_secret_/);
    expect(store.attachPaymentIntent).toHaveBeenCalledWith(ORDER, body.payment_intent_id);

    const intent = stripe.intents.get(body.payment_intent_id)!;
    expect(intent).toMatchObject({
      amountCents: 2724,
      orderId: ORDER,
      buyerId: BUYER,
      sellerId: SELLER,
    });

    const again = (await (await post('/checkout', { order_id: ORDER })).json()) as typeof body;
    expect(again.payment_intent_id).toBe(body.payment_intent_id);
    expect(stripe.intents.size).toBe(1);
    expect(stripe.calls.filter((call) => call.startsWith('createPaymentIntent'))).toEqual([
      `createPaymentIntent pi-${ORDER}`,
    ]);
  });

  it("won't show someone else's order", async () => {
    const store = stubStore({ getOrder: vi.fn(async () => order({ buyer_id: SELLER })) });
    const { post, stripe } = setup({ store });
    expect((await post('/checkout', { order_id: ORDER })).status).toBe(404);
    expect(stripe.calls).toEqual([]);
  });

  it('returns the status of an order that is no longer waiting for payment', async () => {
    const store = stubStore({ getOrder: vi.fn(async () => order({ status: 'paid' })) });
    const { post, stripe } = setup({ store });
    const response = await post('/checkout', { order_id: ORDER });
    expect(await response.json()).toEqual({ status: 'paid' });
    expect(stripe.calls).toEqual([]);
  });

  it('refuses once the hold has ended', async () => {
    const past = new Date(Date.now() - 1000).toISOString();
    const store = stubStore({ getOrder: vi.fn(async () => order({ payment_due_at: past })) });
    const { post } = setup({ store });
    const response = await post('/checkout', { order_id: ORDER });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'The hold on this item ended. Try buying it again.',
    });
  });

  it("records a payment that went through before Stripe's webhook arrived", async () => {
    const store = stubStore();
    const { post, stripe } = setup({ store });
    const intent = await stripe.createPaymentIntent(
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
    await stripe.pay(intent.id);
    store.getOrder.mockResolvedValue(order({ stripe_payment_intent_id: intent.id }));

    const response = await post('/checkout', { order_id: ORDER });
    expect(await response.json()).toEqual({ status: 'paid' });
    expect(store.markOrderPaid).toHaveBeenCalledWith(
      ORDER,
      intent.id,
      stripe.intents.get(intent.id)!.latestChargeId,
      2724,
    );
  });

  it('asks students to finish their account before paying', async () => {
    const { post } = setup({ students: { 'buyer-token': student(BUYER, { canTrade: false }) } });
    expect((await post('/checkout', { order_id: ORDER })).status).toBe(403);
  });

  it('says so when Stripe is down, without its details', async () => {
    const store = stubStore({ getOrder: vi.fn(async () => order()) });
    const { post, stripe } = setup({ store });
    stripe.failNext('createPaymentIntent', new StripeGatewayError('socket hang up'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await post('/checkout', { order_id: ORDER });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: 'Payments are having trouble right now. Try again in a minute.',
    });
    expect(store.attachPaymentIntent).not.toHaveBeenCalled();
  });
});

describe('payments: cancel and confirm', () => {
  it('cancels the order as the student, then cancels its PaymentIntent', async () => {
    const store = stubStore();
    const { post, stripe, students } = setup({ store });
    const intent = await stripe.createPaymentIntent(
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
    store.pendingStripeActions.mockResolvedValue([
      {
        order_id: ORDER,
        action: 'cancel_payment',
        payment_intent_id: intent.id,
        charge_id: null,
        amount_cents: null,
        destination: null,
      },
    ]);

    const response = await post('/cancel', { order_id: ORDER });
    expect(await response.json()).toEqual({ status: 'cancelled', settled: true });
    expect(students['buyer-token']!.cancelOrder).toHaveBeenCalledWith(ORDER);
    expect(store.pendingStripeActions).toHaveBeenCalledWith({ orderId: ORDER });
    expect(stripe.intents.get(intent.id)!.status).toBe('canceled');
    expect(store.recordPaymentCancelled).toHaveBeenCalledWith(ORDER);
  });

  it("passes on the database's reason when an order can't be cancelled", async () => {
    const buyer = student(BUYER, {
      cancelOrder: vi.fn(async () => {
        throw new DatabaseError("This order can't be cancelled now.", '22023');
      }),
    });
    const { post } = setup({ students: { 'buyer-token': buyer } });
    const response = await post('/cancel', { order_id: ORDER });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "This order can't be cancelled now." });
  });

  it('pays the seller as soon as the buyer confirms', async () => {
    const store = stubStore();
    const { post, stripe } = setup({ store });
    const account = await stripe.createAccount(
      { userId: SELLER, email: null },
      `account-${SELLER}`,
    );
    await stripe.completeOnboarding(account.id);
    const intent = await stripe.createPaymentIntent(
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
    await stripe.pay(intent.id);
    store.pendingStripeActions.mockResolvedValue([
      {
        order_id: ORDER,
        action: 'transfer',
        payment_intent_id: intent.id,
        charge_id: stripe.intents.get(intent.id)!.latestChargeId,
        amount_cents: 2500,
        destination: account.id,
      },
    ]);

    const response = await post('/confirm-received', { order_id: ORDER });
    expect(await response.json()).toEqual({ status: 'released', settled: true });
    expect(stripe.transfers).toMatchObject([{ destination: account.id, amountCents: 2500 }]);
    expect(store.recordTransfer).toHaveBeenCalledWith(ORDER, stripe.transfers[0]!.id);
  });
});

describe('payments: payouts', () => {
  it('makes one Stripe account per seller and links to its onboarding form', async () => {
    const store = stubStore();
    const { post, stripe } = setup({ store });

    const response = await post('/payouts/onboarding', {}, 'seller-token');
    const { url } = (await response.json()) as { url: string };
    const account = [...stripe.accounts.values()][0]!;
    expect(url).toContain(account.id);
    expect(url).toContain(encodeURIComponent(`${PUBLIC_URL}/payouts/return`));
    expect(store.saveSellerAccount).toHaveBeenCalledWith(
      SELLER,
      expect.objectContaining({ id: account.id }),
    );
    expect(stripe.calls).toContain(`createAccount account-${SELLER}`);

    store.getSellerAccount.mockResolvedValue({
      stripe_account_id: account.id,
      details_submitted: false,
      transfers_enabled: false,
      payouts_enabled: false,
    });
    await post('/payouts/onboarding', {}, 'seller-token');
    expect(stripe.accounts.size).toBe(1);
  });

  it('sends Stripe back to the app', async () => {
    const { app } = setup();
    const done = await app.request('/payments/payouts/return');
    expect(done.status).toBe(302);
    expect(done.headers.get('Location')).toBe('cirqlu://earnings?onboarding=done');
    const retry = await app.request('/payments/payouts/return?retry=1');
    expect(retry.headers.get('Location')).toBe('cirqlu://earnings?onboarding=retry');
  });

  it('sends sellers who started in the web app back to the web app', async () => {
    const { app, post } = setup({ webAppUrl: 'https://app.cirqlu.test' });

    const response = await post('/payouts/onboarding', { platform: 'web' }, 'seller-token');
    const { url } = (await response.json()) as { url: string };
    const link = new URL(url);
    expect(link.searchParams.get('return_url')).toBe(`${PUBLIC_URL}/payouts/return?to=web`);
    expect(link.searchParams.get('refresh_url')).toBe(
      `${PUBLIC_URL}/payouts/return?retry=1&to=web`,
    );

    const done = await app.request('/payments/payouts/return?to=web');
    expect(done.headers.get('Location')).toBe('https://app.cirqlu.test/earnings?onboarding=done');
    const retry = await app.request('/payments/payouts/return?retry=1&to=web');
    expect(retry.headers.get('Location')).toBe('https://app.cirqlu.test/earnings?onboarding=retry');
  });

  it('sends everyone back to the phone app when the web app has no address set', async () => {
    const { app, post } = setup();

    const response = await post('/payouts/onboarding', { platform: 'web' }, 'seller-token');
    const { url } = (await response.json()) as { url: string };
    expect(new URL(url).searchParams.get('return_url')).toBe(`${PUBLIC_URL}/payouts/return`);
    const done = await app.request('/payments/payouts/return?to=web');
    expect(done.headers.get('Location')).toBe('cirqlu://earnings?onboarding=done');
  });

  it('checks the account with Stripe and pays out what was waiting for it', async () => {
    const store = stubStore();
    const { post, stripe } = setup({ store });
    const account = await stripe.createAccount(
      { userId: SELLER, email: null },
      `account-${SELLER}`,
    );
    store.getSellerAccount.mockResolvedValue({
      stripe_account_id: account.id,
      details_submitted: false,
      transfers_enabled: false,
      payouts_enabled: false,
    });

    const before = await (await post('/payouts/refresh', {}, 'seller-token')).json();
    expect(before).toMatchObject({
      has_account: true,
      details_submitted: false,
      payouts_enabled: false,
    });
    expect(store.pendingStripeActions).not.toHaveBeenCalled();

    await stripe.completeOnboarding(account.id);
    const after = await (await post('/payouts/refresh', {}, 'seller-token')).json();
    expect(after).toMatchObject({
      details_submitted: true,
      payouts_enabled: true,
      requirements_due: [],
    });
    expect(store.updateSellerAccount).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: account.id, transfersEnabled: true }),
    );
    expect(store.pendingStripeActions).toHaveBeenCalledWith({ sellerId: SELLER });
  });

  it('opens the Express dashboard only after onboarding', async () => {
    const store = stubStore();
    const { post } = setup({ store });
    expect((await post('/payouts/dashboard', {}, 'seller-token')).status).toBe(409);
  });

  it('cashes out what has cleared, once per cash out', async () => {
    const store = stubStore();
    const { post, stripe } = setup({ store });
    const account = await stripe.createAccount(
      { userId: SELLER, email: null },
      `account-${SELLER}`,
    );
    await stripe.completeOnboarding(account.id);
    stripe.setCleared(account.id, 4000);
    store.getSellerAccount.mockResolvedValue({
      stripe_account_id: account.id,
      details_submitted: true,
      transfers_enabled: true,
      payouts_enabled: true,
    });
    store.beginCashout.mockResolvedValue({
      cashoutId: CASHOUT,
      amountCents: 2500,
      accountId: account.id,
    });

    const response = await post('/payouts/cash-out', {}, 'seller-token');
    expect(await response.json()).toEqual({
      status: 'pending',
      cashout_id: CASHOUT,
      amount_cents: 2500,
    });
    expect(store.beginCashout).toHaveBeenCalledWith(SELLER, 4000);
    expect(stripe.payouts).toMatchObject([
      { accountId: account.id, amountCents: 2500, cashoutId: CASHOUT },
    ]);
    expect(stripe.calls).toContain(`createPayout payout-${CASHOUT}`);
    expect(store.finishCashout).toHaveBeenCalledWith(CASHOUT, stripe.payouts[0]!.id, null);
  });

  it('marks a cash out failed when Stripe refuses it, and keeps it when Stripe is unreachable', async () => {
    const store = stubStore();
    const { post, stripe } = setup({ store });
    const account = await stripe.createAccount(
      { userId: SELLER, email: null },
      `account-${SELLER}`,
    );
    await stripe.completeOnboarding(account.id);
    store.getSellerAccount.mockResolvedValue({
      stripe_account_id: account.id,
      details_submitted: true,
      transfers_enabled: true,
      payouts_enabled: true,
    });
    store.beginCashout.mockResolvedValue({
      cashoutId: CASHOUT,
      amountCents: 2500,
      accountId: account.id,
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    stripe.failNext(
      'createPayout',
      new StripeGatewayError('No bank account', 'invalid_request_error', 400),
    );
    const refused = await post('/payouts/cash-out', {}, 'seller-token');
    expect(refused.status).toBe(400);
    expect(store.finishCashout).toHaveBeenCalledWith(CASHOUT, null, 'No bank account');

    store.finishCashout.mockClear();
    stripe.failNext('createPayout', new StripeGatewayError('timeout'));
    const unknown = await post('/payouts/cash-out', {}, 'seller-token');
    expect(unknown.status).toBe(202);
    expect(store.finishCashout).not.toHaveBeenCalled();
  });

  it("explains why a cash out can't start", async () => {
    const store = stubStore();
    const { post, stripe } = setup({ store });
    const none = await post('/payouts/cash-out', {}, 'seller-token');
    expect(none.status).toBe(409);
    expect(await none.json()).toEqual({ error: 'Set up payouts first.' });

    const account = await stripe.createAccount(
      { userId: SELLER, email: null },
      `account-${SELLER}`,
    );
    await stripe.completeOnboarding(account.id);
    store.getSellerAccount.mockResolvedValue({
      stripe_account_id: account.id,
      details_submitted: true,
      transfers_enabled: true,
      payouts_enabled: true,
    });
    store.beginCashout.mockRejectedValue(
      new DatabaseError('You can cash out once you have $1 or more.', '22023'),
    );
    const empty = await post('/payouts/cash-out', {}, 'seller-token');
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ error: 'You can cash out once you have $1 or more.' });
    expect(stripe.payouts).toEqual([]);
  });
});
