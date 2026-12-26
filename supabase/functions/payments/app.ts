import { Hono } from 'hono';
import { cors } from 'hono/cors';

import {
  errorResponse,
  HttpError,
  isPermanentStripeError,
  json,
  readOrderId,
} from '../_shared/http.ts';
import type { Authenticate, OrderStore, Student } from '../_shared/order-store.ts';
import { bearerToken } from '../_shared/secrets.ts';
import { recordPayment, runStripeActions } from '../_shared/stripe-actions.ts';
import type { PaymentIntentInfo, StripeGateway } from '../_shared/stripe-gateway.ts';

export type PaymentsDeps = {
  stripe: StripeGateway;
  store: OrderStore;
  authenticate: Authenticate;
  /** This function's public URL. Stripe's onboarding form sends sellers back to it. */
  publicUrl: string;
  /** The app's link prefix, e.g. "cirqlu://". */
  appUrl: string;
  /**
   * The web app's address, e.g. "https://app.cirqlu.app/". Sellers who set up payouts in
   * the web app go back there. Without it, they go back to `appUrl` like everyone else.
   */
  webAppUrl?: string | undefined;
  now?: () => Date;
};

/**
 * The app's payment requests, made with the student's access token:
 *
 *   POST /payments/checkout           {order_id}  PaymentSheet's client secret, or the order's status
 *   POST /payments/cancel             {order_id}  cancel, and cancel or refund the payment
 *   POST /payments/confirm-received   {order_id}  the buyer says all good; the seller gets paid
 *   POST /payments/payouts/onboarding {platform}  Stripe's form to set up payouts
 *   POST /payments/payouts/refresh                payout status, after the form
 *   POST /payments/payouts/dashboard              the seller's Stripe Express dashboard
 *   POST /payments/payouts/cash-out               send available earnings to the bank
 *   GET  /payments/payouts/return                 where Stripe's form ends; back to the app
 *
 * Amounts always come from the order in the database, never from the request.
 */
export function createPaymentsApp(deps: PaymentsDeps) {
  const { stripe, store } = deps;
  const now = deps.now ?? (() => new Date());
  const publicUrl = deps.publicUrl.replace(/\/+$/, '');
  const webAppUrl = deps.webAppUrl ? deps.webAppUrl.replace(/\/*$/, '/') : null;
  const app = new Hono().basePath('/payments');

  app.use(
    '*',
    cors({
      origin: '*',
      allowHeaders: ['authorization', 'x-client-info', 'apikey', 'content-type'],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
    }),
  );
  app.onError((error) => errorResponse(error));

  async function signedIn(request: Request): Promise<Student> {
    const token = bearerToken(request.headers.get('Authorization'));
    const student = token ? await deps.authenticate(token) : null;
    if (!student) throw new HttpError(401, 'Sign in again to continue.');
    return student;
  }

  function mustTrade(student: Student): void {
    if (!student.canTrade) {
      throw new HttpError(403, 'Finish setting up your account to buy and sell.');
    }
  }

  /** Does the Stripe work an order now needs. What fails here, the jobs function retries. */
  async function settle(filter: { orderId?: string; sellerId?: string }) {
    const result = await runStripeActions(await store.pendingStripeActions(filter), deps);
    return result.failed.length === 0;
  }

  app.post('/checkout', async (c) => {
    const me = await signedIn(c.req.raw);
    mustTrade(me);
    const orderId = await readOrderId(c.req.raw);
    const order = await store.getOrder(orderId);
    if (!order || order.buyer_id !== me.id) throw new HttpError(404, 'Order not found.');
    if (order.status !== 'awaiting_payment') return json({ status: order.status });
    if (new Date(order.payment_due_at) <= now()) {
      throw new HttpError(409, 'The hold on this item ended. Try buying it again.');
    }

    let intent: PaymentIntentInfo;
    if (order.stripe_payment_intent_id) {
      intent = await stripe.retrievePaymentIntent(order.stripe_payment_intent_id);
    } else {
      // The same key for every attempt, so two taps make one PaymentIntent.
      intent = await stripe.createPaymentIntent(
        {
          amountCents: order.total_cents,
          orderId: order.id,
          buyerId: order.buyer_id,
          sellerId: order.seller_id,
          description: `Cirqlu: ${order.title}`.slice(0, 200),
          receiptEmail: me.email,
        },
        `pi-${order.id}`,
      );
      await store.attachPaymentIntent(order.id, intent.id);
    }

    if (intent.status === 'succeeded') {
      // Paid, and the webhook hasn't arrived yet: record it now.
      const result = await recordPayment(intent, deps);
      return json({ status: result === 'refund' ? 'refunded' : 'paid' });
    }
    if (intent.status === 'canceled') {
      throw new HttpError(409, 'This payment was cancelled. Try buying the item again.');
    }
    return json({
      status: 'awaiting_payment',
      payment_intent_id: intent.id,
      client_secret: intent.clientSecret,
      amount_cents: intent.amountCents,
      payment_due_at: order.payment_due_at,
    });
  });

  app.post('/cancel', async (c) => {
    const me = await signedIn(c.req.raw);
    const orderId = await readOrderId(c.req.raw);
    const status = await me.cancelOrder(orderId);
    return json({ status, settled: await settle({ orderId }) });
  });

  app.post('/confirm-received', async (c) => {
    const me = await signedIn(c.req.raw);
    const orderId = await readOrderId(c.req.raw);
    await me.confirmReceived(orderId);
    return json({ status: 'released', settled: await settle({ orderId }) });
  });

  app.post('/payouts/onboarding', async (c) => {
    const me = await signedIn(c.req.raw);
    mustTrade(me);
    // Where the form sends the seller afterwards: the web app, or the phone app. Only a choice
    // between the two set up here, never an address from the request.
    const body = (await c.req.json().catch(() => null)) as { platform?: unknown } | null;
    const back = body?.platform === 'web' && webAppUrl ? 'to=web' : null;
    let account = await store.getSellerAccount(me.id);
    if (!account) {
      const created = await stripe.createAccount(
        { userId: me.id, email: me.email },
        `account-${me.id}`,
      );
      account = await store.saveSellerAccount(me.id, created);
    }
    const link = await stripe.createAccountLink({
      accountId: account.stripe_account_id,
      refreshUrl: `${publicUrl}/payouts/return?retry=1${back ? `&${back}` : ''}`,
      returnUrl: `${publicUrl}/payouts/return${back ? `?${back}` : ''}`,
    });
    return json({ url: link.url });
  });

  app.post('/payouts/refresh', async (c) => {
    const me = await signedIn(c.req.raw);
    const saved = await store.getSellerAccount(me.id);
    if (!saved) return json({ has_account: false });
    const account = await stripe.retrieveAccount(saved.stripe_account_id);
    await store.updateSellerAccount(account);
    // Money released while payouts weren't set up goes out now.
    if (account.transfersEnabled) await settle({ sellerId: me.id });
    return json({
      has_account: true,
      details_submitted: account.detailsSubmitted,
      payouts_enabled: account.payoutsEnabled && account.transfersEnabled,
      requirements_due: account.requirementsDue,
    });
  });

  app.post('/payouts/dashboard', async (c) => {
    const me = await signedIn(c.req.raw);
    const account = await store.getSellerAccount(me.id);
    if (!account?.details_submitted) throw new HttpError(409, 'Finish setting up payouts first.');
    return json(await stripe.createLoginLink(account.stripe_account_id));
  });

  app.post('/payouts/cash-out', async (c) => {
    const me = await signedIn(c.req.raw);
    const account = await store.getSellerAccount(me.id);
    if (!account || !(account.payouts_enabled && account.transfers_enabled)) {
      throw new HttpError(409, 'Set up payouts first.');
    }
    // Stripe pays out only money that has cleared in the seller's account.
    const cleared = await stripe.availableBalanceCents(account.stripe_account_id);
    const cashout = await store.beginCashout(me.id, cleared);
    const reply = { cashout_id: cashout.cashoutId, amount_cents: cashout.amountCents };
    try {
      const payout = await stripe.createPayout(
        {
          accountId: cashout.accountId,
          amountCents: cashout.amountCents,
          cashoutId: cashout.cashoutId,
        },
        `payout-${cashout.cashoutId}`,
      );
      await store.finishCashout(cashout.cashoutId, payout.id, null);
      return json({ status: 'pending', ...reply });
    } catch (error) {
      if (isPermanentStripeError(error)) {
        await store.finishCashout(cashout.cashoutId, null, error.message);
        throw new HttpError(
          400,
          "Stripe couldn't send this cash out. Check your payout details and try again.",
        );
      }
      // No answer from Stripe. The jobs function asks again with the same key.
      console.error(error);
      return json({ status: 'pending', ...reply }, 202);
    }
  });

  // Stripe's onboarding form ends here (return_url and refresh_url must be web pages).
  app.get('/payouts/return', (c) => {
    const retry = c.req.query('retry') === '1';
    const base = c.req.query('to') === 'web' && webAppUrl ? webAppUrl : deps.appUrl;
    const target = `${base}earnings?onboarding=${retry ? 'retry' : 'done'}`;
    const html =
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
      `<title>Back to Cirqlu</title><p><a href="${target}">Return to Cirqlu</a></p>`;
    return new Response(html, {
      status: 302,
      headers: { Location: target, 'Content-Type': 'text/html; charset=utf-8' },
    });
  });

  app.all('*', () => json({ error: 'Not found' }, 404));
  return app;
}
