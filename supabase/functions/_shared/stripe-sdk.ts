import Stripe from 'stripe';

import {
  type AccountInfo,
  type PaymentIntentInfo,
  type StripeEvent,
  type StripeGateway,
  StripeGatewayError,
} from './stripe-gateway.ts';
import { accountFromObject, paymentIntentFromObject } from './stripe-objects.ts';

const cryptoProvider = Stripe.createSubtleCryptoProvider();

/**
 * Checks a webhook signature against each secret: Cirqlu's own endpoint and the Connect
 * endpoint (events from sellers' accounts) are signed with different secrets.
 */
export async function verifyStripeSignature(
  payload: string,
  signature: string,
  secrets: string[],
): Promise<StripeEvent> {
  let lastError: unknown = new Error('No webhook secret is configured.');
  for (const secret of secrets) {
    try {
      const event = await Stripe.webhooks.constructEventAsync(
        payload,
        signature,
        secret,
        undefined,
        cryptoProvider,
      );
      return {
        id: event.id,
        type: event.type,
        account: event.account ?? null,
        object: event.data.object as unknown as Record<string, unknown>,
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw new StripeGatewayError(
    lastError instanceof Error ? lastError.message : 'Invalid signature.',
    'signature_verification_failed',
    400,
  );
}

/** Signs a payload the way Stripe signs webhooks. For tests and the fake. */
export function signStripePayload(payload: string, secret: string): Promise<string> {
  return Stripe.webhooks.generateTestHeaderStringAsync({ payload, secret, cryptoProvider });
}

function toPaymentIntent(intent: Stripe.PaymentIntent): PaymentIntentInfo {
  return paymentIntentFromObject(intent as unknown as Record<string, unknown>);
}

function toAccount(account: Stripe.Account): AccountInfo {
  return accountFromObject(account as unknown as Record<string, unknown>);
}

async function call<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError) {
      throw new StripeGatewayError(error.message, error.code ?? null, error.statusCode ?? null);
    }
    throw error;
  }
}

/** The real Stripe, through its SDK. Works in Deno and Node. */
export function stripeGateway(options: {
  secretKey: string;
  webhookSecrets: string[];
  /** For stripe-mock in tests. */
  host?: { host: string; port: number; protocol: 'http' | 'https' };
}): StripeGateway {
  const stripe = new Stripe(options.secretKey, {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 2,
    ...(options.host ?? {}),
  });

  return {
    createPaymentIntent: (input, idempotencyKey) =>
      call(async () =>
        toPaymentIntent(
          await stripe.paymentIntents.create(
            {
              amount: input.amountCents,
              currency: 'usd',
              // Cards, Apple Pay and Google Pay. Nothing that settles days later.
              allowed_payment_method_types: ['card'],
              description: input.description,
              receipt_email: input.receiptEmail ?? undefined,
              transfer_group: `order_${input.orderId}`,
              metadata: {
                order_id: input.orderId,
                buyer_id: input.buyerId,
                seller_id: input.sellerId,
              },
            },
            { idempotencyKey },
          ),
        ),
      ),

    retrievePaymentIntent: (id) =>
      call(async () => toPaymentIntent(await stripe.paymentIntents.retrieve(id))),

    cancelPaymentIntent: (id, idempotencyKey) =>
      call(async () =>
        toPaymentIntent(await stripe.paymentIntents.cancel(id, {}, { idempotencyKey })),
      ),

    createRefund: (input, idempotencyKey) =>
      call(async () => {
        const refund = await stripe.refunds.create(
          {
            payment_intent: input.paymentIntentId,
            amount: input.amountCents,
            metadata: { order_id: input.orderId },
          },
          { idempotencyKey },
        );
        return { id: refund.id, amountCents: refund.amount };
      }),

    createTransfer: (input, idempotencyKey) =>
      call(async () => {
        const transfer = await stripe.transfers.create(
          {
            amount: input.amountCents,
            currency: 'usd',
            destination: input.destination,
            source_transaction: input.sourceChargeId,
            transfer_group: `order_${input.orderId}`,
            metadata: { order_id: input.orderId },
          },
          { idempotencyKey },
        );
        return { id: transfer.id };
      }),

    createAccount: (input, idempotencyKey) =>
      call(async () =>
        toAccount(
          await stripe.accounts.create(
            {
              type: 'express',
              country: 'US',
              email: input.email ?? undefined,
              business_type: 'individual',
              capabilities: { transfers: { requested: true } },
              business_profile: { product_description: 'Selling to classmates on Cirqlu' },
              // Sellers cash out when they choose, which keeps payout fees down.
              settings: { payouts: { schedule: { interval: 'manual' } } },
              metadata: { user_id: input.userId },
            },
            { idempotencyKey },
          ),
        ),
      ),

    retrieveAccount: (id) => call(async () => toAccount(await stripe.accounts.retrieve(id))),

    createAccountLink: (input) =>
      call(async () => {
        const link = await stripe.accountLinks.create({
          account: input.accountId,
          refresh_url: input.refreshUrl,
          return_url: input.returnUrl,
          type: 'account_onboarding',
        });
        return { url: link.url };
      }),

    createLoginLink: (accountId) =>
      call(async () => {
        const link = await stripe.accounts.createLoginLink(accountId);
        return { url: link.url };
      }),

    availableBalanceCents: (accountId) =>
      call(async () => {
        const balance = await stripe.balance.retrieve({}, { stripeAccount: accountId });
        return balance.available
          .filter((entry) => entry.currency === 'usd')
          .reduce((sum, entry) => sum + entry.amount, 0);
      }),

    createPayout: (input, idempotencyKey) =>
      call(async () => {
        const payout = await stripe.payouts.create(
          { amount: input.amountCents, currency: 'usd', metadata: { cashout_id: input.cashoutId } },
          { stripeAccount: input.accountId, idempotencyKey },
        );
        return { id: payout.id };
      }),

    verifyWebhook: (payload, signature) =>
      verifyStripeSignature(payload, signature, options.webhookSecrets),
  };
}
