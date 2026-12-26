import { describe, expect, it, vi } from 'vitest';

import { createFakeStripe, type FakeStripe } from '../_shared/fake-stripe.ts';
import { DatabaseError, type StaffMember, type StripeAction } from '../_shared/order-store.ts';
import { StripeGatewayError } from '../_shared/stripe-gateway.ts';
import { ADMIN, BUYER, ORDER, SELLER, staffMember, stubStore } from '../_shared/test-stubs.ts';
import { createAdminApp } from './app.ts';

function setup(people: Record<string, StaffMember> = {}) {
  const stripe = createFakeStripe({ webhookSecret: 'whsec_test' });
  const store = stubStore();
  const admin = staffMember(ADMIN);
  const tokens: Record<string, StaffMember> = {
    'admin-token': admin,
    'moderator-token': staffMember(ADMIN, { role: 'moderator' }),
    'student-token': staffMember(BUYER, { role: 'user' }),
    ...people,
  };
  const app = createAdminApp({
    stripe,
    store,
    authenticate: async (token) => tokens[token] ?? null,
  });
  const post = (path: string, body: unknown, token: string | null = 'admin-token') =>
    app.request(`/admin${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  return { app, stripe, store, admin, post };
}

/** A paid $27.24 order in the fake Stripe, and a seller who can be paid. */
async function paidOrder(stripe: FakeStripe) {
  const intent = await stripe.createPaymentIntent(
    {
      amountCents: 2724,
      orderId: ORDER,
      buyerId: BUYER,
      sellerId: SELLER,
      description: 'Cirqlu: Desk lamp',
      receiptEmail: null,
    },
    `pi-${ORDER}`,
  );
  await stripe.pay(intent.id);
  const account = await stripe.createAccount({ userId: SELLER, email: null }, 'account-seller');
  await stripe.completeOnboarding(account.id);
  const chargeId = stripe.intents.get(intent.id)!.latestChargeId;
  const action = (values: Partial<StripeAction>): StripeAction => ({
    order_id: ORDER,
    action: 'refund',
    payment_intent_id: intent.id,
    charge_id: chargeId,
    amount_cents: 2724,
    destination: null,
    ...values,
  });
  return { intent, account, action };
}

const NOTE = 'Photos show the lamp was broken.';

describe('admin: who can decide', () => {
  it('asks for a valid access token', async () => {
    const { post, admin } = setup();
    for (const token of [null, 'expired-token']) {
      const response = await post('/refund', { order_id: ORDER, note: NOTE }, token);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: 'Sign in again to continue.' });
    }
    expect(admin.refundOrder).not.toHaveBeenCalled();
  });

  it('turns away students and moderators', async () => {
    const { post, store } = setup();
    for (const token of ['student-token', 'moderator-token']) {
      const response = await post(
        '/resolve-dispute',
        { order_id: ORDER, resolution: 'refund', note: NOTE },
        token,
      );
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: 'Only admins can do this.' });
    }
    expect(store.pendingStripeActions).not.toHaveBeenCalled();
  });

  it('passes on what the database says, such as a role it no longer sees', async () => {
    const admin = staffMember(ADMIN, {
      resolveDispute: vi.fn(async () => {
        throw new DatabaseError('Only admins can do this.', '42501');
      }),
    });
    const { post, store } = setup({ 'admin-token': admin });
    const response = await post('/resolve-dispute', {
      order_id: ORDER,
      resolution: 'release',
      note: NOTE,
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'Only admins can do this.' });
    expect(store.pendingStripeActions).not.toHaveBeenCalled();
  });

  it("answers the console's preflight", async () => {
    const { app } = setup();
    const preflight = await app.request('/admin/refund', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:3000', 'Access-Control-Request-Method': 'POST' },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});

describe('admin: what a decision needs', () => {
  it.each([
    [{ resolution: 'refund', note: NOTE }, 'order_id must be a UUID.'],
    [
      { order_id: ORDER, resolution: 'refund_all', note: NOTE },
      'resolution must be refund, partial_refund or release.',
    ],
    [
      { order_id: ORDER, resolution: 'partial_refund', note: NOTE },
      'refund_cents must be a whole number of cents.',
    ],
    [
      { order_id: ORDER, resolution: 'partial_refund', refund_cents: 12.5, note: NOTE },
      'refund_cents must be a whole number of cents.',
    ],
    [
      { order_id: ORDER, resolution: 'partial_refund', refund_cents: 0, note: NOTE },
      'refund_cents must be a whole number of cents.',
    ],
    [{ order_id: ORDER, resolution: 'refund' }, 'Write a note on the decision.'],
    [{ order_id: ORDER, resolution: 'refund', note: '   ' }, 'Write a note on the decision.'],
    [
      { order_id: ORDER, resolution: 'refund', note: 'x'.repeat(1001) },
      'Keep the note under 1000 characters.',
    ],
  ])('refuses %j', async (body, error) => {
    const { post, admin } = setup();
    const response = await post('/resolve-dispute', body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
    expect(admin.resolveDispute).not.toHaveBeenCalled();
  });

  it('wants a JSON object', async () => {
    const { app } = setup();
    const response = await app.request('/admin/refund', {
      method: 'POST',
      headers: { Authorization: 'Bearer admin-token', 'Content-Type': 'application/json' },
      body: '[1, 2]',
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Send a JSON object.' });
  });

  it("passes on the database's checks of the amount", async () => {
    const admin = staffMember(ADMIN, {
      resolveDispute: vi.fn(async () => {
        throw new DatabaseError('A partial refund is from $0.01 to $24.99.', '22023');
      }),
    });
    const { post } = setup({ 'admin-token': admin });
    const response = await post('/resolve-dispute', {
      order_id: ORDER,
      resolution: 'partial_refund',
      refund_cents: 2500,
      note: NOTE,
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'A partial refund is from $0.01 to $24.99.' });
  });
});

describe('admin: decisions move the money at once', () => {
  it('refunds the buyer in full', async () => {
    const { post, stripe, store, admin } = setup();
    const { action } = await paidOrder(stripe);
    store.pendingStripeActions.mockResolvedValue([action({})]);

    const response = await post('/resolve-dispute', {
      order_id: ORDER,
      resolution: 'refund',
      refund_cents: 100, // ignored unless the refund is partial
      note: `  ${NOTE}  `,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'refunded', settled: true });
    expect(admin.resolveDispute).toHaveBeenCalledWith(ORDER, 'refund', null, NOTE);
    expect(store.pendingStripeActions).toHaveBeenCalledWith({ orderId: ORDER });
    expect(stripe.refunds).toEqual([expect.objectContaining({ amountCents: 2724 })]);
    expect(store.recordRefund).toHaveBeenCalledWith(ORDER, stripe.refunds[0]!.id, 2724);
  });

  it('splits a partial refund between the buyer and the seller', async () => {
    const { post, stripe, store, admin } = setup();
    const { action, account } = await paidOrder(stripe);
    // $10 back to the buyer; the seller gets the $25 item price less those $10.
    store.pendingStripeActions.mockResolvedValue([
      action({ action: 'transfer', amount_cents: 1500, destination: account.id }),
      action({ amount_cents: 1000 }),
    ]);

    const response = await post('/resolve-dispute', {
      order_id: ORDER,
      resolution: 'partial_refund',
      refund_cents: 1000,
      note: NOTE,
    });
    expect(await response.json()).toEqual({ status: 'released', settled: true });
    expect(admin.resolveDispute).toHaveBeenCalledWith(ORDER, 'partial_refund', 1000, NOTE);
    expect(stripe.transfers).toEqual([
      expect.objectContaining({ destination: account.id, amountCents: 1500 }),
    ]);
    expect(stripe.refunds).toEqual([expect.objectContaining({ amountCents: 1000 })]);
    expect(store.recordTransfer).toHaveBeenCalledWith(ORDER, stripe.transfers[0]!.id);
    expect(store.recordRefund).toHaveBeenCalledWith(ORDER, stripe.refunds[0]!.id, 1000);
  });

  it('refunds a paid order', async () => {
    const { post, stripe, store, admin } = setup();
    const { action } = await paidOrder(stripe);
    store.pendingStripeActions.mockResolvedValue([action({})]);

    const response = await post('/refund', { order_id: ORDER, note: 'Seller is not responding.' });
    expect(await response.json()).toEqual({ status: 'refunded', settled: true });
    expect(admin.refundOrder).toHaveBeenCalledWith(ORDER, 'Seller is not responding.');
    expect(stripe.refunds).toHaveLength(1);
  });

  it('says when Stripe work is left for the retry', async () => {
    const { post, stripe, store } = setup();
    const { action } = await paidOrder(stripe);
    store.pendingStripeActions.mockResolvedValue([action({})]);
    stripe.failNext('createRefund', new StripeGatewayError('Stripe did not answer.', null, null));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await post('/refund', { order_id: ORDER, note: NOTE });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'refunded', settled: false });
    expect(store.recordRefund).not.toHaveBeenCalled();
  });
});
