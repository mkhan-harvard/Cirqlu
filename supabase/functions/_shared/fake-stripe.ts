import { signStripePayload, verifyStripeSignature } from './stripe-sdk.ts';
import {
  type AccountInfo,
  type PaymentIntentInfo,
  type StripeGateway,
  StripeGatewayError,
} from './stripe-gateway.ts';

/** A webhook ready to deliver: the body and its Stripe-Signature header. */
export type SignedEvent = { id: string; type: string; payload: string; signature: string };

type FakeIntent = PaymentIntentInfo & { buyerId: string; sellerId: string; refundedCents: number };
type FakeAccount = AccountInfo & { email: string | null; userId: string };

/**
 * Stripe in memory, for tests and local runs where Stripe can't be reached. It keeps the
 * rules Cirqlu depends on: idempotency keys, PaymentIntent states, refunds up to the
 * charge, transfers only to accounts that can take them, payouts up to the cleared
 * balance. Webhooks it produces are signed like Stripe's and checked with Stripe's SDK.
 */
export type FakeStripe = StripeGateway & {
  /** The buyer pays in PaymentSheet. Returns the webhook Stripe would send. */
  pay(paymentIntentId: string): Promise<SignedEvent>;
  /** The seller finishes Stripe's onboarding form. */
  completeOnboarding(accountId: string): Promise<SignedEvent>;
  /** Stripe reports how a payout went. */
  settlePayout(payoutId: string, paid: boolean): Promise<SignedEvent>;
  /** The buyer's bank disputes the card payment. */
  dispute(paymentIntentId: string): Promise<SignedEvent>;
  /** Pretend only this much has cleared in an account (null: everything has). */
  setCleared(accountId: string, cents: number | null): void;
  /** Make the next call to `method` fail like Stripe would. */
  failNext(method: keyof StripeGateway, error: StripeGatewayError): void;
  readonly intents: Map<string, FakeIntent>;
  readonly accounts: Map<string, FakeAccount>;
  readonly refunds: { id: string; paymentIntentId: string; amountCents: number }[];
  readonly transfers: {
    id: string;
    destination: string;
    amountCents: number;
    sourceChargeId: string;
  }[];
  readonly payouts: { id: string; accountId: string; amountCents: number; cashoutId: string }[];
  /** Every request, as "method key", to check idempotency. */
  readonly calls: string[];
};

export function createFakeStripe(options: {
  webhookSecret: string;
  /** Where its stand-ins for Stripe's hosted pages (onboarding, dashboard) are served. */
  connectUrl?: string;
}): FakeStripe {
  const connectUrl = options.connectUrl ?? 'https://connect.stripe.test';
  // Ids are unique across runs too: a database keeps the ids of earlier runs' events.
  const run = Math.random().toString(36).slice(2, 8);
  let counter = 0;
  const next = (prefix: string) => `${prefix}_fake${run}${(++counter).toString().padStart(4, '0')}`;

  const intents = new Map<string, FakeIntent>();
  const accounts = new Map<string, FakeAccount>();
  const refunds: FakeStripe['refunds'] = [];
  const transfers: FakeStripe['transfers'] = [];
  const payouts: FakeStripe['payouts'] = [];
  const cleared = new Map<string, number>();
  const calls: string[] = [];
  const failures = new Map<string, StripeGatewayError>();
  const idempotent = new Map<string, { params: string; result: unknown }>();

  /** Runs a request once per idempotency key, like Stripe. */
  async function once<T>(method: string, key: string, params: unknown, run: () => T): Promise<T> {
    calls.push(`${method} ${key}`);
    const failure = failures.get(method);
    if (failure) {
      failures.delete(method);
      throw failure;
    }
    const fingerprint = JSON.stringify(params);
    const previous = idempotent.get(key);
    if (previous) {
      if (previous.params !== fingerprint) {
        throw new StripeGatewayError(
          'Keys for idempotent requests can only be used with the same parameters they were first used with.',
          'idempotency_error',
          400,
        );
      }
      return structuredClone(previous.result) as T;
    }
    const result = run();
    idempotent.set(key, { params: fingerprint, result: structuredClone(result) });
    return result;
  }

  function intent(id: string): FakeIntent {
    const found = intents.get(id);
    if (!found)
      throw new StripeGatewayError(`No such payment_intent: '${id}'`, 'resource_missing', 404);
    return found;
  }

  function account(id: string): FakeAccount {
    const found = accounts.get(id);
    if (!found) throw new StripeGatewayError(`No such account: '${id}'`, 'resource_missing', 404);
    return found;
  }

  function publicIntent(found: FakeIntent): PaymentIntentInfo {
    const { buyerId: _buyer, sellerId: _seller, refundedCents: _refunded, ...info } = found;
    return { ...info };
  }

  function publicAccount(found: FakeAccount): AccountInfo {
    const { email: _email, userId: _user, ...info } = found;
    return { ...info, requirementsDue: [...info.requirementsDue] };
  }

  function balance(accountId: string): number {
    const override = cleared.get(accountId);
    if (override !== undefined) return override;
    const received = transfers
      .filter((transfer) => transfer.destination === accountId)
      .reduce((sum, transfer) => sum + transfer.amountCents, 0);
    const paidOut = payouts
      .filter((payout) => payout.accountId === accountId)
      .reduce((sum, payout) => sum + payout.amountCents, 0);
    return received - paidOut;
  }

  async function signed(
    type: string,
    object: object,
    accountId: string | null,
  ): Promise<SignedEvent> {
    const id = next('evt');
    const payload = JSON.stringify({
      id,
      object: 'event',
      api_version: '2026-12-16.endive',
      created: Math.floor(Date.now() / 1000),
      livemode: false,
      pending_webhooks: 1,
      request: { id: null, idempotency_key: null },
      type,
      ...(accountId ? { account: accountId } : {}),
      data: { object },
    });
    return {
      id,
      type,
      payload,
      signature: await signStripePayload(payload, options.webhookSecret),
    };
  }

  function intentObject(found: FakeIntent) {
    return {
      id: found.id,
      object: 'payment_intent',
      amount: found.amountCents,
      amount_received: found.status === 'succeeded' ? found.amountCents : 0,
      currency: 'usd',
      status: found.status,
      client_secret: found.clientSecret,
      latest_charge: found.latestChargeId,
      metadata: { order_id: found.orderId, buyer_id: found.buyerId, seller_id: found.sellerId },
    };
  }

  function accountObject(found: FakeAccount) {
    return {
      id: found.id,
      object: 'account',
      type: 'express',
      email: found.email,
      details_submitted: found.detailsSubmitted,
      payouts_enabled: found.payoutsEnabled,
      charges_enabled: false,
      capabilities: { transfers: found.transfersEnabled ? 'active' : 'inactive' },
      requirements: { currently_due: found.requirementsDue },
      metadata: { user_id: found.userId },
    };
  }

  const gateway: FakeStripe = {
    intents,
    accounts,
    refunds,
    transfers,
    payouts,
    calls,

    createPaymentIntent: (input, key) =>
      once('createPaymentIntent', key, input, () => {
        const id = next('pi');
        const created: FakeIntent = {
          id,
          status: 'requires_payment_method',
          amountCents: input.amountCents,
          clientSecret: `${id}_secret_fake`,
          latestChargeId: null,
          orderId: input.orderId,
          buyerId: input.buyerId,
          sellerId: input.sellerId,
          refundedCents: 0,
        };
        intents.set(id, created);
        return publicIntent(created);
      }),

    async retrievePaymentIntent(id) {
      calls.push(`retrievePaymentIntent ${id}`);
      return publicIntent(intent(id));
    },

    cancelPaymentIntent: (id, key) =>
      once('cancelPaymentIntent', key, { id }, () => {
        const found = intent(id);
        if (found.status === 'succeeded' || found.status === 'canceled') {
          throw new StripeGatewayError(
            `You cannot cancel this PaymentIntent because it has a status of ${found.status}.`,
            'payment_intent_unexpected_state',
            400,
          );
        }
        found.status = 'canceled';
        found.clientSecret = found.clientSecret ?? null;
        return publicIntent(found);
      }),

    createRefund: (input, key) =>
      once('createRefund', key, input, () => {
        const found = intent(input.paymentIntentId);
        if (found.status !== 'succeeded') {
          throw new StripeGatewayError(
            'This PaymentIntent has no charge to refund.',
            'charge_not_refundable',
            400,
          );
        }
        if (found.refundedCents + input.amountCents > found.amountCents) {
          throw new StripeGatewayError(
            'Refund amount is greater than the unrefunded amount on the charge.',
            'amount_too_large',
            400,
          );
        }
        found.refundedCents += input.amountCents;
        const refund = {
          id: next('re'),
          paymentIntentId: found.id,
          amountCents: input.amountCents,
        };
        refunds.push(refund);
        return { id: refund.id, amountCents: refund.amountCents };
      }),

    createTransfer: (input, key) =>
      once('createTransfer', key, input, () => {
        const destination = account(input.destination);
        if (!destination.transfersEnabled) {
          throw new StripeGatewayError(
            'Your destination account needs to have the transfers capability enabled.',
            'insufficient_capabilities_for_transfer',
            400,
          );
        }
        const charge = [...intents.values()].find(
          (item) => item.latestChargeId === input.sourceChargeId,
        );
        if (!charge || charge.status !== 'succeeded') {
          throw new StripeGatewayError(
            `No such charge: '${input.sourceChargeId}'`,
            'resource_missing',
            404,
          );
        }
        if (input.amountCents > charge.amountCents - charge.refundedCents) {
          throw new StripeGatewayError(
            'Transfer exceeds the source charge.',
            'amount_too_large',
            400,
          );
        }
        const transfer = {
          id: next('tr'),
          destination: destination.id,
          amountCents: input.amountCents,
          sourceChargeId: input.sourceChargeId,
        };
        transfers.push(transfer);
        return { id: transfer.id };
      }),

    createAccount: (input, key) =>
      once('createAccount', key, input, () => {
        const created: FakeAccount = {
          id: next('acct'),
          detailsSubmitted: false,
          transfersEnabled: false,
          payoutsEnabled: false,
          requirementsDue: ['external_account', 'individual.dob.day', 'tos_acceptance.date'],
          email: input.email,
          userId: input.userId,
        };
        accounts.set(created.id, created);
        return publicAccount(created);
      }),

    async retrieveAccount(id) {
      calls.push(`retrieveAccount ${id}`);
      return publicAccount(account(id));
    },

    async createAccountLink(input) {
      calls.push(`createAccountLink ${input.accountId}`);
      account(input.accountId);
      return {
        url: `${connectUrl}/setup/${input.accountId}?return_url=${encodeURIComponent(input.returnUrl)}&refresh_url=${encodeURIComponent(input.refreshUrl)}`,
      };
    },

    async createLoginLink(accountId) {
      calls.push(`createLoginLink ${accountId}`);
      const found = account(accountId);
      if (!found.detailsSubmitted) {
        throw new StripeGatewayError(
          'Cannot create a login link for an account that has not completed onboarding.',
          'account_invalid',
          400,
        );
      }
      return { url: `${connectUrl}/express/${accountId}` };
    },

    async availableBalanceCents(accountId) {
      calls.push(`availableBalanceCents ${accountId}`);
      account(accountId);
      return Math.max(balance(accountId), 0);
    },

    createPayout: (input, key) =>
      once('createPayout', key, input, () => {
        const found = account(input.accountId);
        if (!found.payoutsEnabled) {
          throw new StripeGatewayError(
            'Payouts are not enabled for this account.',
            'payouts_not_allowed',
            400,
          );
        }
        if (input.amountCents > balance(found.id)) {
          throw new StripeGatewayError(
            'You have insufficient funds in your Stripe account for this payout.',
            'balance_insufficient',
            400,
          );
        }
        const override = cleared.get(found.id);
        if (override !== undefined) cleared.set(found.id, override - input.amountCents);
        const payout = {
          id: next('po'),
          accountId: found.id,
          amountCents: input.amountCents,
          cashoutId: input.cashoutId,
        };
        payouts.push(payout);
        return { id: payout.id };
      }),

    verifyWebhook: (payload, signature) =>
      verifyStripeSignature(payload, signature, [options.webhookSecret]),

    async pay(paymentIntentId) {
      const found = intent(paymentIntentId);
      if (found.status === 'canceled') {
        throw new StripeGatewayError(
          'This PaymentIntent has been canceled and can no longer be paid.',
          'payment_intent_unexpected_state',
          400,
        );
      }
      if (found.status !== 'succeeded') {
        found.status = 'succeeded';
        found.latestChargeId = next('ch');
      }
      return signed('payment_intent.succeeded', intentObject(found), null);
    },

    async completeOnboarding(accountId) {
      const found = account(accountId);
      found.detailsSubmitted = true;
      found.transfersEnabled = true;
      found.payoutsEnabled = true;
      found.requirementsDue = [];
      return signed('account.updated', accountObject(found), found.id);
    },

    async settlePayout(payoutId, paid) {
      const payout = payouts.find((item) => item.id === payoutId);
      if (!payout)
        throw new StripeGatewayError(`No such payout: '${payoutId}'`, 'resource_missing', 404);
      return signed(
        paid ? 'payout.paid' : 'payout.failed',
        {
          id: payout.id,
          object: 'payout',
          amount: payout.amountCents,
          currency: 'usd',
          status: paid ? 'paid' : 'failed',
          failure_message: paid ? null : 'The bank account number could not be found.',
          metadata: { cashout_id: payout.cashoutId },
        },
        payout.accountId,
      );
    },

    async dispute(paymentIntentId) {
      const found = intent(paymentIntentId);
      return signed(
        'charge.dispute.created',
        {
          id: next('dp'),
          object: 'dispute',
          amount: found.amountCents,
          charge: found.latestChargeId,
          payment_intent: found.id,
          reason: 'product_not_received',
          status: 'needs_response',
        },
        null,
      );
    },

    setCleared(accountId, cents) {
      if (cents === null) cleared.delete(accountId);
      else cleared.set(accountId, cents);
    },

    failNext(method, error) {
      failures.set(method, error);
    },
  };

  return gateway;
}
