import { beforeAll, describe, expect, it } from 'vitest';

import { createFakeStripe } from './fake-stripe.ts';
import { StripeGatewayError } from './stripe-gateway.ts';
import { signStripePayload, stripeGateway, verifyStripeSignature } from './stripe-sdk.ts';

const PAYLOAD = JSON.stringify({
  id: 'evt_1',
  object: 'event',
  type: 'account.updated',
  account: 'acct_1',
  data: { object: { id: 'acct_1', object: 'account' } },
});

describe('webhook signatures', () => {
  it("accepts Stripe's signature from either endpoint's secret", async () => {
    const platform = await signStripePayload(PAYLOAD, 'whsec_platform');
    const connect = await signStripePayload(PAYLOAD, 'whsec_connect');
    for (const signature of [platform, connect]) {
      const event = await verifyStripeSignature(PAYLOAD, signature, [
        'whsec_platform',
        'whsec_connect',
      ]);
      expect(event).toEqual({
        id: 'evt_1',
        type: 'account.updated',
        account: 'acct_1',
        object: { id: 'acct_1', object: 'account' },
      });
    }
  });

  it('rejects a wrong secret, a changed body and an old signature', async () => {
    const signature = await signStripePayload(PAYLOAD, 'whsec_platform');
    await expect(verifyStripeSignature(PAYLOAD, signature, ['whsec_other'])).rejects.toThrow(
      StripeGatewayError,
    );
    await expect(
      verifyStripeSignature(PAYLOAD.replace('acct_1', 'acct_2'), signature, ['whsec_platform']),
    ).rejects.toThrow(StripeGatewayError);
    const old = signature.replace(/t=\d+/, `t=${Math.floor(Date.now() / 1000) - 3600}`);
    await expect(verifyStripeSignature(PAYLOAD, old, ['whsec_platform'])).rejects.toThrow();
    await expect(verifyStripeSignature(PAYLOAD, signature, [])).rejects.toThrow(StripeGatewayError);
  });

  it("verifies the fake's events with Stripe's own code", async () => {
    const stripe = createFakeStripe({ webhookSecret: 'whsec_fake' });
    const account = await stripe.createAccount({ userId: 'u1', email: null }, 'account-u1');
    const event = await stripe.completeOnboarding(account.id);
    const verified = await verifyStripeSignature(event.payload, event.signature, ['whsec_fake']);
    expect(verified).toMatchObject({ type: 'account.updated', account: account.id });
  });
});

describe('the fake Stripe', () => {
  it('keeps the idempotency rules', async () => {
    const stripe = createFakeStripe({ webhookSecret: 'whsec_fake' });
    const input = {
      amountCents: 1000,
      orderId: 'o1',
      buyerId: 'b',
      sellerId: 's',
      description: 'd',
      receiptEmail: null,
    };
    const first = await stripe.createPaymentIntent(input, 'pi-o1');
    expect(await stripe.createPaymentIntent(input, 'pi-o1')).toEqual(first);
    await expect(
      stripe.createPaymentIntent({ ...input, amountCents: 999 }, 'pi-o1'),
    ).rejects.toMatchObject({
      code: 'idempotency_error',
      status: 400,
    });
  });

  it("won't refund more than was paid or pay out more than has cleared", async () => {
    const stripe = createFakeStripe({ webhookSecret: 'whsec_fake' });
    const intent = await stripe.createPaymentIntent(
      {
        amountCents: 1000,
        orderId: 'o1',
        buyerId: 'b',
        sellerId: 's',
        description: 'd',
        receiptEmail: null,
      },
      'pi-o1',
    );
    await expect(
      stripe.createRefund({ paymentIntentId: intent.id, amountCents: 1000, orderId: 'o1' }, 'r0'),
    ).rejects.toMatchObject({
      code: 'charge_not_refundable',
    });
    await stripe.pay(intent.id);
    await stripe.createRefund(
      { paymentIntentId: intent.id, amountCents: 600, orderId: 'o1' },
      'r1',
    );
    await expect(
      stripe.createRefund({ paymentIntentId: intent.id, amountCents: 600, orderId: 'o1' }, 'r2'),
    ).rejects.toMatchObject({
      code: 'amount_too_large',
    });

    const account = await stripe.createAccount({ userId: 's', email: null }, 'a');
    await expect(
      stripe.createTransfer(
        { amountCents: 100, destination: account.id, sourceChargeId: 'ch', orderId: 'o1' },
        't0',
      ),
    ).rejects.toMatchObject({ code: 'insufficient_capabilities_for_transfer' });
    await stripe.completeOnboarding(account.id);
    await stripe.createTransfer(
      {
        amountCents: 400,
        destination: account.id,
        sourceChargeId: stripe.intents.get(intent.id)!.latestChargeId!,
        orderId: 'o1',
      },
      't1',
    );
    expect(await stripe.availableBalanceCents(account.id)).toBe(400);
    await expect(
      stripe.createPayout({ accountId: account.id, amountCents: 500, cashoutId: 'c1' }, 'p1'),
    ).rejects.toMatchObject({
      code: 'balance_insufficient',
    });
    await stripe.createPayout({ accountId: account.id, amountCents: 400, cashoutId: 'c2' }, 'p2');
    expect(await stripe.availableBalanceCents(account.id)).toBe(0);
  });
});

/**
 * The SDK adapter against stripe-mock (Stripe's API simulator, `docker run -p 12111:12111
 * stripe/stripe-mock`), so request shapes are checked against Stripe's real API spec.
 * Skipped when stripe-mock isn't running, unless STRIPE_MOCK_REQUIRED is set (as in CI).
 */
const MOCK = {
  host: process.env.STRIPE_MOCK_HOST ?? '127.0.0.1',
  port: Number(process.env.STRIPE_MOCK_PORT ?? 12111),
};
let mockRunning = false;

beforeAll(async () => {
  try {
    const response = await fetch(`http://${MOCK.host}:${MOCK.port}/v1/balance`, {
      headers: { Authorization: 'Bearer sk_test_123' },
      signal: AbortSignal.timeout(1000),
    });
    mockRunning = response.ok;
  } catch {
    mockRunning = false;
  }
  if (!mockRunning && process.env.STRIPE_MOCK_REQUIRED) {
    throw new Error(`stripe-mock isn't answering at ${MOCK.host}:${MOCK.port}`);
  }
});

describe('stripe-sdk against stripe-mock', () => {
  const stripe = () =>
    stripeGateway({
      secretKey: 'sk_test_123',
      webhookSecrets: [],
      host: { host: MOCK.host, port: MOCK.port, protocol: 'http' },
    });

  it('creates, reads and cancels a PaymentIntent', async (context) => {
    if (!mockRunning) return context.skip();
    const created = await stripe().createPaymentIntent(
      {
        amountCents: 2724,
        orderId: '7d1e5f3a-9b2c-4d8e-8f10-333333333333',
        buyerId: 'b',
        sellerId: 's',
        description: 'Cirqlu: Desk lamp',
        receiptEmail: 'buyer@college.harvard.edu',
      },
      'pi-test',
    );
    expect(created.id).toMatch(/^pi_/);
    expect(created.clientSecret).toBeTruthy();
    expect(typeof created.amountCents).toBe('number');
    const read = await stripe().retrievePaymentIntent(created.id);
    expect(read.id).toBe(created.id);
    const cancelled = await stripe().cancelPaymentIntent(created.id, 'cancel-test');
    expect(cancelled.id).toBe(created.id);
  });

  it('refunds and transfers', async (context) => {
    if (!mockRunning) return context.skip();
    const refund = await stripe().createRefund(
      { paymentIntentId: 'pi_123', amountCents: 2724, orderId: 'o1' },
      'refund-test',
    );
    expect(refund.id).toMatch(/^re_/);
    expect(typeof refund.amountCents).toBe('number');
    const transfer = await stripe().createTransfer(
      { amountCents: 2500, destination: 'acct_123', sourceChargeId: 'ch_123', orderId: 'o1' },
      'transfer-test',
    );
    expect(transfer.id).toMatch(/^tr_/);
  });

  it('sets up a seller and pays them out', async (context) => {
    if (!mockRunning) return context.skip();
    const account = await stripe().createAccount(
      { userId: 'u1', email: 'seller@college.harvard.edu' },
      'account-test',
    );
    expect(account.id).toMatch(/^acct_/);
    expect(Array.isArray(account.requirementsDue)).toBe(true);
    expect((await stripe().retrieveAccount(account.id)).id).toBe(account.id);
    const link = await stripe().createAccountLink({
      accountId: account.id,
      refreshUrl: 'https://example.test/payments/payouts/return?retry=1',
      returnUrl: 'https://example.test/payments/payouts/return',
    });
    expect(link.url).toMatch(/^https:/);
    expect((await stripe().createLoginLink(account.id)).url).toMatch(/^https:/);
    expect(typeof (await stripe().availableBalanceCents(account.id))).toBe('number');
    const payout = await stripe().createPayout(
      { accountId: account.id, amountCents: 2500, cashoutId: 'c1' },
      'payout-test',
    );
    expect(payout.id).toMatch(/^po_/);
  });

  it("turns Stripe's errors into gateway errors", async (context) => {
    if (!mockRunning) return context.skip();
    await expect(
      stripeGateway({
        secretKey: 'not-a-key',
        webhookSecrets: [],
        host: { ...MOCK, protocol: 'http' },
      }).retrieveAccount('acct_1'),
    ).rejects.toMatchObject({ name: 'StripeGatewayError', status: 401 });
  });
});
