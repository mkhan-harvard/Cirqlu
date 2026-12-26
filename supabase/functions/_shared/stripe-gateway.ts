/**
 * What Cirqlu needs from Stripe, in Cirqlu's terms. stripe-sdk.ts talks to Stripe; tests
 * and local runs use fake-stripe.ts. Every call that moves money takes an idempotency key
 * of the form `{action}-{id}`, so a retry can never pay or refund twice.
 */

export type PaymentIntentStatus =
  | 'requires_payment_method'
  | 'requires_confirmation'
  | 'requires_action'
  | 'processing'
  | 'requires_capture'
  | 'canceled'
  | 'succeeded';

export type PaymentIntentInfo = {
  id: string;
  status: PaymentIntentStatus;
  amountCents: number;
  clientSecret: string | null;
  latestChargeId: string | null;
  /** From the PaymentIntent's metadata. */
  orderId: string | null;
};

export type AccountInfo = {
  id: string;
  /** The seller finished Stripe's onboarding form. */
  detailsSubmitted: boolean;
  /** Cirqlu can send them money. */
  transfersEnabled: boolean;
  /** They can move it to their bank. */
  payoutsEnabled: boolean;
  requirementsDue: string[];
};

/** A verified webhook event. */
export type StripeEvent = {
  id: string;
  type: string;
  /** The connected account an event came from (Connect webhooks), or null for Cirqlu's own. */
  account: string | null;
  object: Record<string, unknown>;
};

export class StripeGatewayError extends Error {
  /** Stripe's error code, e.g. "payment_intent_unexpected_state" or "balance_insufficient". */
  readonly code: string | null;
  /** The HTTP status Stripe answered with; null when the request got no answer. */
  readonly status: number | null;

  constructor(message: string, code: string | null = null, status: number | null = null) {
    super(message);
    this.name = 'StripeGatewayError';
    this.code = code;
    this.status = status;
  }
}

export type StripeGateway = {
  createPaymentIntent(
    input: {
      amountCents: number;
      orderId: string;
      buyerId: string;
      sellerId: string;
      description: string;
      receiptEmail: string | null;
    },
    idempotencyKey: string,
  ): Promise<PaymentIntentInfo>;
  retrievePaymentIntent(id: string): Promise<PaymentIntentInfo>;
  cancelPaymentIntent(id: string, idempotencyKey: string): Promise<PaymentIntentInfo>;
  createRefund(
    input: { paymentIntentId: string; amountCents: number; orderId: string },
    idempotencyKey: string,
  ): Promise<{ id: string; amountCents: number }>;
  /** Sends a seller their share, from the buyer's charge (separate charges and transfers). */
  createTransfer(
    input: { amountCents: number; destination: string; sourceChargeId: string; orderId: string },
    idempotencyKey: string,
  ): Promise<{ id: string }>;
  /** A Connect Express account for a seller, set to manual payouts. */
  createAccount(
    input: { userId: string; email: string | null },
    idempotencyKey: string,
  ): Promise<AccountInfo>;
  retrieveAccount(id: string): Promise<AccountInfo>;
  /** Stripe's hosted onboarding form. */
  createAccountLink(input: {
    accountId: string;
    refreshUrl: string;
    returnUrl: string;
  }): Promise<{ url: string }>;
  /** The seller's Express dashboard. */
  createLoginLink(accountId: string): Promise<{ url: string }>;
  /** Money in the seller's account that has cleared and can be paid out, in cents. */
  availableBalanceCents(accountId: string): Promise<number>;
  createPayout(
    input: { accountId: string; amountCents: number; cashoutId: string },
    idempotencyKey: string,
  ): Promise<{ id: string }>;
  /** Checks a webhook's signature and returns the event, or throws. */
  verifyWebhook(payload: string, signature: string): Promise<StripeEvent>;
};
