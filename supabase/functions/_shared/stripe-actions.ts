import { isPermanentStripeError } from './http.ts';
import type { OrderStore, StripeAction } from './order-store.ts';
import {
  type PaymentIntentInfo,
  type StripeGateway,
  StripeGatewayError,
} from './stripe-gateway.ts';

export type PaymentDeps = { stripe: StripeGateway; store: OrderStore };

export type ActionSummary = {
  done: number;
  failed: { order_id: string; action: string; error: string }[];
};

/**
 * Records a succeeded PaymentIntent on its order. If the order had already closed (the
 * hold ran out, or someone cancelled), the money goes straight back.
 */
export async function recordPayment(
  intent: PaymentIntentInfo,
  deps: PaymentDeps,
): Promise<'paid' | 'already_paid' | 'refund' | 'ignored'> {
  if (intent.status !== 'succeeded' || !intent.orderId || !intent.latestChargeId) return 'ignored';
  const result = await deps.store.markOrderPaid(
    intent.orderId,
    intent.id,
    intent.latestChargeId,
    intent.amountCents,
  );
  if (result === 'refund') {
    await runStripeActions(
      await deps.store.pendingStripeActions({ orderId: intent.orderId }),
      deps,
    );
  }
  return result;
}

async function runAction(action: StripeAction, deps: PaymentDeps): Promise<void> {
  const { stripe, store } = deps;
  const orderId = action.order_id;

  switch (action.action) {
    case 'cancel_payment': {
      const paymentIntentId = action.payment_intent_id!;
      try {
        await stripe.cancelPaymentIntent(paymentIntentId, `cancel-${orderId}`);
        await store.recordPaymentCancelled(orderId);
      } catch (error) {
        if (
          !(error instanceof StripeGatewayError) ||
          error.code !== 'payment_intent_unexpected_state'
        ) {
          throw error;
        }
        // Already cancelled, or the buyer paid just as the order closed.
        const intent = await stripe.retrievePaymentIntent(paymentIntentId);
        if (intent.status === 'canceled') {
          await store.recordPaymentCancelled(orderId);
        } else if (intent.status === 'succeeded') {
          await recordPayment(intent, deps);
        } else {
          throw error;
        }
      }
      return;
    }
    case 'refund': {
      const refund = await stripe.createRefund(
        { paymentIntentId: action.payment_intent_id!, amountCents: action.amount_cents!, orderId },
        `refund-${orderId}`,
      );
      await store.recordRefund(orderId, refund.id, refund.amountCents);
      return;
    }
    case 'transfer': {
      const transfer = await stripe.createTransfer(
        {
          amountCents: action.amount_cents!,
          destination: action.destination!,
          sourceChargeId: action.charge_id!,
          orderId,
        },
        `transfer-${orderId}`,
      );
      await store.recordTransfer(orderId, transfer.id);
      return;
    }
  }
}

/**
 * Does the Stripe work the database listed: cancel unpaid PaymentIntents, refund, pay
 * sellers. Each call has an idempotency key per order, so running a list twice, or two
 * runs at once, moves money once. Failures are reported and retried by the next run.
 */
export async function runStripeActions(
  actions: StripeAction[],
  deps: PaymentDeps,
): Promise<ActionSummary> {
  const summary: ActionSummary = { done: 0, failed: [] };
  for (const action of actions) {
    try {
      await runAction(action, deps);
      summary.done += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Stripe ${action.action} for order ${action.order_id} failed: ${message}`);
      summary.failed.push({ order_id: action.order_id, action: action.action, error: message });
    }
  }
  return summary;
}

/** Asks Stripe again about cash outs that never got an answer. */
export async function retryStaleCashouts(deps: PaymentDeps): Promise<ActionSummary> {
  const summary: ActionSummary = { done: 0, failed: [] };
  for (const cashout of await deps.store.staleCashouts()) {
    try {
      const payout = await deps.stripe.createPayout(
        {
          accountId: cashout.accountId,
          amountCents: cashout.amountCents,
          cashoutId: cashout.cashoutId,
        },
        `payout-${cashout.cashoutId}`,
      );
      await deps.store.finishCashout(cashout.cashoutId, payout.id, null);
      summary.done += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Stripe said no (not "try later"): the money stays available to cash out again.
      if (isPermanentStripeError(error))
        await deps.store.finishCashout(cashout.cashoutId, null, message);
      summary.failed.push({ order_id: cashout.cashoutId, action: 'payout', error: message });
    }
  }
  return summary;
}
