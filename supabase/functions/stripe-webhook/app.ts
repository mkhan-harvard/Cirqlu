import { Hono } from 'hono';

import { json, UUID } from '../_shared/http.ts';
import { DatabaseError, type OrderStore } from '../_shared/order-store.ts';
import { recordPayment, runStripeActions } from '../_shared/stripe-actions.ts';
import type { StripeEvent, StripeGateway } from '../_shared/stripe-gateway.ts';
import {
  disputeFromObject,
  payoutFromObject,
  paymentIntentFromObject,
} from '../_shared/stripe-objects.ts';

export type WebhookDeps = { stripe: StripeGateway; store: OrderStore };

/** What happened to an event, for logs and tests. */
export type Outcome =
  | 'paid'
  | 'already_paid'
  | 'refund'
  | 'account_updated'
  | 'cashout_updated'
  | 'chargeback'
  | 'ignored'
  | 'unknown_order'
  | 'unknown_account';

async function handle(event: StripeEvent, deps: WebhookDeps): Promise<Outcome> {
  const { stripe, store } = deps;
  switch (event.type) {
    case 'payment_intent.succeeded': {
      const intent = paymentIntentFromObject(event.object);
      if (!intent.orderId || !UUID.test(intent.orderId)) return 'ignored';
      try {
        const result = await recordPayment(intent, deps);
        return result === 'ignored' ? 'ignored' : result;
      } catch (error) {
        // Metadata naming an order this database doesn't have (another environment's).
        if (error instanceof DatabaseError && error.code === 'P0002') return 'unknown_order';
        throw error;
      }
    }

    case 'account.updated': {
      // Events can arrive out of order, so ask Stripe for the account as it is now.
      const account = await stripe.retrieveAccount(String(event.object.id));
      const sellerId = await store.updateSellerAccount(account);
      if (!sellerId) return 'unknown_account';
      if (account.transfersEnabled) {
        // Money released before the seller set up payouts goes out now. Anything that
        // fails here, the jobs function retries.
        await runStripeActions(await store.pendingStripeActions({ sellerId }), deps);
      }
      return 'account_updated';
    }

    case 'payout.paid':
    case 'payout.failed': {
      const payout = payoutFromObject(event.object);
      const cashoutId = payout.cashoutId && UUID.test(payout.cashoutId) ? payout.cashoutId : null;
      await store.updateCashout(
        payout.id,
        event.type === 'payout.paid',
        payout.failureMessage,
        cashoutId,
      );
      return 'cashout_updated';
    }

    case 'charge.dispute.created': {
      const dispute = disputeFromObject(event.object);
      const orderId = dispute.paymentIntentId
        ? await store.findOrderIdByPaymentIntent(dispute.paymentIntentId)
        : null;
      if (!orderId) return 'unknown_order';
      await store.recordChargeback(orderId, dispute.id, dispute.amountCents);
      return 'chargeback';
    }

    default:
      return 'ignored';
  }
}

/**
 * POST /stripe-webhook. Both of Cirqlu's Stripe endpoints point here: the platform one
 * (payment_intent.succeeded, charge.dispute.created) and the Connect one (account.updated,
 * payout.paid, payout.failed), each with its own signing secret.
 *
 * Every handler is safe to run twice, and an event is marked handled only after it ran, so
 * Stripe's retries and replays change nothing. A failure answers 500 and Stripe retries.
 */
export function createWebhookApp(deps: WebhookDeps) {
  const app = new Hono().basePath('/stripe-webhook');

  app.onError((error) => {
    console.error(error);
    return json({ error: 'Could not handle the event.' }, 500);
  });

  app.post('/', async (c) => {
    const signature = c.req.header('Stripe-Signature');
    if (!signature) return json({ error: 'Missing Stripe-Signature.' }, 400);
    const payload = await c.req.text();

    let event: StripeEvent;
    try {
      event = await deps.stripe.verifyWebhook(payload, signature);
    } catch {
      return json({ error: 'Invalid signature.' }, 400);
    }

    if (await deps.store.eventSeen(event.id)) {
      return json({ received: true, duplicate: true });
    }
    const outcome = await handle(event, deps);
    await deps.store.recordEvent(event.id, event.type);
    return json({ received: true, outcome });
  });

  app.all('*', () => json({ error: 'Not found' }, 404));
  return app;
}
