import type { AccountInfo } from './stripe-gateway.ts';

export type OrderStatus =
  'awaiting_payment' | 'paid' | 'handed_off' | 'released' | 'disputed' | 'cancelled' | 'refunded';

/** The columns of public.orders the payment functions read. */
export type OrderRecord = {
  id: string;
  status: OrderStatus;
  buyer_id: string;
  seller_id: string;
  title: string;
  total_cents: number;
  payment_due_at: string;
  stripe_payment_intent_id: string | null;
};

/** Stripe work the database says is due (public.pending_stripe_actions). */
export type StripeAction = {
  order_id: string;
  action: 'cancel_payment' | 'refund' | 'transfer';
  payment_intent_id: string | null;
  charge_id: string | null;
  amount_cents: number | null;
  destination: string | null;
};

export type SellerAccount = {
  stripe_account_id: string;
  details_submitted: boolean;
  transfers_enabled: boolean;
  payouts_enabled: boolean;
};

/**
 * A database error with Postgres's code, e.g. 22023 for a broken rule. The message is
 * written for students when the code is one the migrations raise on purpose.
 */
export class DatabaseError extends Error {
  readonly code: string | null;

  constructor(message: string, code: string | null) {
    super(message);
    this.name = 'DatabaseError';
    this.code = code;
  }
}

/** Cirqlu's database as the payment functions use it, with the service role. */
export type OrderStore = {
  getOrder(id: string): Promise<OrderRecord | null>;
  findOrderIdByPaymentIntent(paymentIntentId: string): Promise<string | null>;
  attachPaymentIntent(orderId: string, paymentIntentId: string): Promise<void>;
  /** 'paid', 'already_paid' for a repeat, or 'refund' if the order had already closed. */
  markOrderPaid(
    orderId: string,
    paymentIntentId: string,
    chargeId: string,
    amountCents: number,
  ): Promise<'paid' | 'already_paid' | 'refund'>;
  /** Moves orders past their deadlines and returns all Stripe work due. */
  advanceOrders(): Promise<StripeAction[]>;
  pendingStripeActions(filter: { orderId?: string; sellerId?: string }): Promise<StripeAction[]>;
  recordPaymentCancelled(orderId: string): Promise<void>;
  recordRefund(orderId: string, refundId: string, amountCents: number): Promise<void>;
  recordTransfer(orderId: string, transferId: string): Promise<void>;
  recordChargeback(orderId: string, disputeId: string, amountCents: number): Promise<void>;
  eventSeen(eventId: string): Promise<boolean>;
  recordEvent(eventId: string, type: string): Promise<void>;
  getSellerAccount(userId: string): Promise<SellerAccount | null>;
  /** Links a new Stripe account to a seller. Keeps the first one if there's already one. */
  saveSellerAccount(userId: string, account: AccountInfo): Promise<SellerAccount>;
  /** Stores an account's latest status. Returns its seller, or null if it isn't Cirqlu's. */
  updateSellerAccount(account: AccountInfo): Promise<string | null>;
  beginCashout(
    userId: string,
    clearedCents: number,
  ): Promise<{ cashoutId: string; amountCents: number; accountId: string }>;
  finishCashout(cashoutId: string, payoutId: string | null, failure: string | null): Promise<void>;
  updateCashout(
    payoutId: string,
    paid: boolean,
    failure: string | null,
    cashoutId: string | null,
  ): Promise<void>;
  staleCashouts(): Promise<{ cashoutId: string; amountCents: number; accountId: string }[]>;
};

/** A signed-in student. Their own actions run with their token, under the database's rules. */
export type Student = {
  id: string;
  email: string | null;
  /** Onboarded, active and on a campus. */
  canTrade: boolean;
  cancelOrder(orderId: string): Promise<OrderStatus>;
  confirmReceived(orderId: string): Promise<void>;
};

/** Checks an access token and returns its student, or null if it isn't valid. */
export type Authenticate = (token: string) => Promise<Student | null>;

export type DisputeResolution = 'refund' | 'partial_refund' | 'release';

/**
 * Someone signed in to the admin console. Their decisions run with their own token, so
 * the database checks their role again and records who decided.
 */
export type StaffMember = {
  id: string;
  /** From their live profile. 'user' for students, and for staff who were suspended. */
  role: 'user' | 'moderator' | 'admin';
  /** public.admin_resolve_dispute. refundCents is for partial refunds only. */
  resolveDispute(
    orderId: string,
    resolution: DisputeResolution,
    refundCents: number | null,
    note: string,
  ): Promise<OrderStatus>;
  /** public.admin_refund_order. */
  refundOrder(orderId: string, note: string): Promise<OrderStatus>;
};

/** Checks an access token and returns who it belongs to, or null if it isn't valid. */
export type AuthenticateStaff = (token: string) => Promise<StaffMember | null>;
