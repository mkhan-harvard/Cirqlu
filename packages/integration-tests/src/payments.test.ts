import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createFakeStripe, type SignedEvent } from '@cirqlu/functions/fake-stripe';
import { createJobsApp } from '@cirqlu/functions/jobs';
import { createPaymentsApp } from '@cirqlu/functions/payments';
import { createWebhookApp } from '@cirqlu/functions/stripe-webhook';
import { supabaseAccountStore } from '@cirqlu/functions/supabase-account-store';
import { supabaseAuthenticate, supabaseOrderStore } from '@cirqlu/functions/supabase-order-store';

import { adminClient, apiUrl, publishableKey } from './env';
import { postItem } from './fixtures';
import { signUpStudent, type Student } from './students';

/**
 * The money loop against the local database: the payments, stripe-webhook and jobs
 * functions run in this process with a Stripe that lives in memory (fake-stripe.ts), whose
 * webhooks are signed and checked like Stripe's. Everything else is real: Auth, the SQL
 * state machine, RLS and the ledger.
 */

const WEBHOOK_SECRET = 'whsec_integration';
const JOBS_SECRET = 'jobs-integration-secret';

const stripe = createFakeStripe({ webhookSecret: WEBHOOK_SECRET });
const admin = adminClient();
const store = supabaseOrderStore(admin);

let payments: ReturnType<typeof createPaymentsApp>;
let webhook: ReturnType<typeof createWebhookApp>;
let jobs: ReturnType<typeof createJobsApp>;
let seller: Student;
let buyer: Student;
let rival: Student;

beforeAll(async () => {
  payments = createPaymentsApp({
    stripe,
    store,
    authenticate: supabaseAuthenticate(apiUrl(), publishableKey()),
    publicUrl: `${apiUrl()}/functions/v1/payments`,
    appUrl: 'cirqlu://',
  });
  webhook = createWebhookApp({ stripe, store });
  jobs = createJobsApp({
    secret: JOBS_SECRET,
    stripe,
    store,
    accounts: supabaseAccountStore(admin),
  });
  [seller, buyer, rival] = await Promise.all([
    signUpStudent('college.harvard.edu', 'Pay Seller'),
    signUpStudent('college.harvard.edu', 'Pay Buyer'),
    signUpStudent('college.harvard.edu', 'Pay Rival'),
  ]);
}, 150_000);

afterAll(async () => {
  const ids = [seller, buyer, rival].filter(Boolean).map((student) => student.userId);
  if (ids.length === 0) return;
  // Orders keep the people and listings they name; remove this run's first.
  await admin.from('orders').delete().or(`buyer_id.in.(${ids}),seller_id.in.(${ids})`);
  for (const id of ids) await admin.auth.admin.deleteUser(id);
});

type Reply = { status: number; body: Record<string, unknown> };

async function call(student: Student, path: string, body: unknown = {}): Promise<Reply> {
  const { data } = await student.client.auth.getSession();
  const response = await payments.request(`/payments${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${data.session!.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function deliver(event: SignedEvent): Promise<Record<string, unknown>> {
  const response = await webhook.request('/stripe-webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': event.signature },
    body: event.payload,
  });
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}

async function runJobs() {
  const response = await jobs.request('/jobs', {
    method: 'POST',
    headers: { Authorization: `Bearer ${JOBS_SECRET}` },
  });
  expect(response.status).toBe(200);
  return response.json();
}

async function order(id: string) {
  const { data, error } = await admin.from('orders').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
}

async function ledger(orderId: string) {
  const { data, error } = await admin
    .from('ledger_entries')
    .select('kind, amount_cents')
    .eq('order_id', orderId)
    .order('created_at');
  if (error) throw error;
  return data;
}

async function listing(id: string) {
  const { data, error } = await admin
    .from('listings')
    .select('status, quantity')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
}

/** Posts an item and has the buyer start buying it. */
async function newOrder(priceCents = 2500, who: Student = buyer) {
  const item = await postItem(seller, {
    title: `Pay test ${randomUUID().slice(0, 6)}`,
    priceCents,
  });
  const { data, error } = await who.client.rpc('create_order', { p_listing_id: item.id });
  if (error) throw error;
  return { orderId: data, listingId: item.id };
}

/** The checkout screen opens: returns the PaymentIntent it gets. */
async function checkout(orderId: string, who: Student = buyer) {
  const reply = await call(who, '/checkout', { order_id: orderId });
  expect(reply).toMatchObject({ status: 200, body: { status: 'awaiting_payment' } });
  return { paymentIntentId: reply.body.payment_intent_id as string, reply };
}

/** Checkout, then PaymentSheet succeeds: returns the webhook Stripe would send. */
async function pay(orderId: string, who: Student = buyer) {
  const { paymentIntentId } = await checkout(orderId, who);
  return { paymentIntentId, event: await stripe.pay(paymentIntentId) };
}

async function handoffCode(orderId: string) {
  const { data, error } = await buyer.client
    .from('order_secrets')
    .select('handoff_code')
    .eq('order_id', orderId)
    .single();
  if (error) throw error;
  return data.handoff_code;
}

async function handOff(orderId: string) {
  const { data, error } = await seller.client.rpc('confirm_handoff', {
    p_order_id: orderId,
    p_code: await handoffCode(orderId),
  });
  if (error) throw error;
  expect(data).toMatchObject({ confirmed: true });
}

async function earnings(student: Student) {
  const { data, error } = await student.client.rpc('my_earnings').single();
  if (error) throw error;
  return data;
}

function sellerAccountId() {
  const account = [...stripe.accounts.values()].find((item) => item.userId === seller.userId);
  if (!account) throw new Error('The seller has no Stripe account yet');
  return account.id;
}

describe('payments, end to end', () => {
  it('pays, hands off, releases, pays the seller and cashes out', async () => {
    const { orderId, listingId } = await newOrder(2500);
    const { data: quote } = await buyer.client
      .rpc('quote_checkout', { p_listing_id: listingId })
      .single();
    expect(await listing(listingId)).toEqual({ status: 'reserved', quantity: 0 });

    // Checkout: one PaymentIntent for the order's total, however often the app asks.
    const { paymentIntentId, reply } = await checkout(orderId);
    expect(reply.body).toMatchObject({ amount_cents: 2724 });
    expect(quote).toMatchObject({ item_cents: 2500, total_cents: 2724 });
    expect((await checkout(orderId)).paymentIntentId).toBe(paymentIntentId);
    const event = await stripe.pay(paymentIntentId);

    // Stripe's webhook marks it paid. Replaying it, or a second event for the same
    // payment, changes nothing.
    expect(await deliver(event)).toEqual({ received: true, outcome: 'paid' });
    const paid = await order(orderId);
    expect(paid).toMatchObject({ status: 'paid', stripe_payment_intent_id: paymentIntentId });
    expect(await deliver(event)).toEqual({ received: true, duplicate: true });
    expect(await deliver(await stripe.pay(paymentIntentId))).toEqual({
      received: true,
      outcome: 'already_paid',
    });
    expect(await order(orderId)).toEqual(paid);
    expect(await ledger(orderId)).toEqual([{ kind: 'charge', amount_cents: 2724 }]);

    // The rival can't pay for, see or cancel it.
    expect((await call(rival, '/checkout', { order_id: orderId })).status).toBe(404);
    expect((await call(rival, '/cancel', { order_id: orderId })).status).toBe(404);

    // Handoff, then the buyer says all good. The seller has no payout account yet, so the
    // money waits.
    await handOff(orderId);
    expect(await call(buyer, '/confirm-received', { order_id: orderId })).toEqual({
      status: 200,
      body: { status: 'released', settled: true },
    });
    expect(await listing(listingId)).toEqual({ status: 'sold', quantity: 0 });
    expect(await earnings(seller)).toMatchObject({
      pending_cents: 2500,
      available_cents: 0,
      has_account: false,
    });
    expect(stripe.transfers).toEqual([]);

    // Payout setup: one Stripe account, Stripe's form, then account.updated sends the money.
    const onboarding = await call(seller, '/payouts/onboarding');
    expect(onboarding.status).toBe(200);
    expect(onboarding.body.url).toContain(sellerAccountId());
    await call(seller, '/payouts/onboarding');
    expect(
      [...stripe.accounts.values()].filter((item) => item.userId === seller.userId),
    ).toHaveLength(1);
    expect((await call(seller, '/payouts/cash-out')).status).toBe(409);

    const accountEvent = await stripe.completeOnboarding(sellerAccountId());
    expect(await deliver(accountEvent)).toEqual({ received: true, outcome: 'account_updated' });
    expect(stripe.transfers).toMatchObject([{ destination: sellerAccountId(), amountCents: 2500 }]);
    expect((await order(orderId)).transferred_at).not.toBeNull();
    expect(await ledger(orderId)).toEqual([
      { kind: 'charge', amount_cents: 2724 },
      { kind: 'transfer', amount_cents: -2500 },
    ]);
    expect(await earnings(seller)).toMatchObject({
      pending_cents: 0,
      available_cents: 2500,
      payouts_enabled: true,
    });
    expect(await deliver(accountEvent)).toEqual({ received: true, duplicate: true });
    expect(stripe.transfers).toHaveLength(1);

    // Cash out what cleared, then Stripe reports the payout paid.
    const cashout = await call(seller, '/payouts/cash-out');
    expect(cashout).toMatchObject({ status: 200, body: { status: 'pending', amount_cents: 2500 } });
    expect(await earnings(seller)).toMatchObject({ available_cents: 0, cashing_out_cents: 2500 });
    expect((await call(seller, '/payouts/cash-out')).body).toEqual({
      error: 'You can cash out once you have $1 or more.',
    });
    expect(await deliver(await stripe.settlePayout(stripe.payouts[0]!.id, true))).toEqual({
      received: true,
      outcome: 'cashout_updated',
    });
    expect(await earnings(seller)).toMatchObject({ cashing_out_cents: 0, cashed_out_cents: 2500 });
  });

  it('takes the promotion fee from a sale made while promoted, and from no other', async () => {
    const item = await postItem(seller, {
      title: `Promoted ${randomUUID().slice(0, 6)}`,
      priceCents: 2500,
    });
    const { data: promotionId, error } = await seller.client.rpc('promote_listing', {
      p_listing_id: item.id,
    });
    if (error) throw error;
    const { data: shown } = await rival.client.rpc('promoted_listings', {});
    expect(shown?.map((listing) => listing.id)).toContain(item.id);

    // The order remembers the promotion: 8% of $25.00 comes out of the seller's share.
    const { data: orderId, error: orderError } = await buyer.client.rpc('create_order', {
      p_listing_id: item.id,
    });
    if (orderError) throw orderError;
    expect(await order(orderId)).toMatchObject({
      promotion_id: promotionId,
      item_cents: 2500,
      promo_fee_cents: 200,
      seller_payout_cents: 2300,
      total_cents: 2724,
    });

    // The seller set up payouts in the first test, so release sends the money at once.
    const { paymentIntentId, event } = await pay(orderId);
    await deliver(event);
    await handOff(orderId);
    expect(await call(buyer, '/confirm-received', { order_id: orderId })).toEqual({
      status: 200,
      body: { status: 'released', settled: true },
    });
    const charge = stripe.intents.get(paymentIntentId)!.latestChargeId;
    expect(stripe.transfers.filter((transfer) => transfer.sourceChargeId === charge)).toMatchObject(
      [{ destination: sellerAccountId(), amountCents: 2300 }],
    );
    // Cirqlu keeps $4.24: the $2.24 buyer protection fee and the $2.00 promotion fee.
    expect(await ledger(orderId)).toEqual([
      { kind: 'charge', amount_cents: 2724 },
      { kind: 'transfer', amount_cents: -2300 },
    ]);

    // Selling ended the promotion.
    const { data: promotion } = await admin
      .from('promotions')
      .select('status, ended_at')
      .eq('id', promotionId)
      .single();
    expect(promotion?.status).toBe('ended');
    expect(promotion?.ended_at).not.toBeNull();

    // A promotion the seller stopped before the sale costs nothing.
    const stopped = await postItem(seller, {
      title: `Was promoted ${randomUUID().slice(0, 6)}`,
      priceCents: 4000,
    });
    await seller.client.rpc('promote_listing', { p_listing_id: stopped.id });
    await seller.client.rpc('stop_promotion', { p_listing_id: stopped.id });
    const { data: unpromotedId } = await buyer.client.rpc('create_order', {
      p_listing_id: stopped.id,
    });
    expect(await order(unpromotedId!)).toMatchObject({
      promotion_id: null,
      promo_fee_cents: 0,
      seller_payout_cents: 4000,
    });
    await call(buyer, '/cancel', { order_id: unpromotedId });
  });

  it('cancels the PaymentIntent of an unpaid order, and refunds a paid one', async () => {
    const unpaid = await newOrder(1800);
    const { paymentIntentId } = await checkout(unpaid.orderId);
    expect(await call(buyer, '/cancel', { order_id: unpaid.orderId })).toEqual({
      status: 200,
      body: { status: 'cancelled', settled: true },
    });
    expect(stripe.intents.get(paymentIntentId)!.status).toBe('canceled');
    expect((await order(unpaid.orderId)).payment_cancelled_at).not.toBeNull();
    expect(await listing(unpaid.listingId)).toEqual({ status: 'active', quantity: 1 });

    const paid = await newOrder(4000);
    const payment = await pay(paid.orderId);
    await deliver(payment.event);
    // The seller backs out: the buyer gets everything back, fee included.
    expect(await call(seller, '/cancel', { order_id: paid.orderId })).toEqual({
      status: 200,
      body: { status: 'refunded', settled: true },
    });
    const total = (await order(paid.orderId)).total_cents!;
    expect(
      stripe.refunds.filter((refund) => refund.paymentIntentId === payment.paymentIntentId),
    ).toMatchObject([{ amountCents: total }]);
    expect(await ledger(paid.orderId)).toEqual([
      { kind: 'charge', amount_cents: total },
      { kind: 'refund', amount_cents: -total },
    ]);
    expect((await call(buyer, '/cancel', { order_id: paid.orderId })).body).toEqual({
      error: "This order can't be cancelled now.",
    });
  });

  it('ends unpaid holds, refunds missed handoffs and releases finished ones on the jobs run', async () => {
    const unpaid = await newOrder(1500);
    const { paymentIntentId: unpaidIntent } = await checkout(unpaid.orderId);
    const missed = await newOrder(2200);
    const missedPayment = await pay(missed.orderId);
    await deliver(missedPayment.event);
    const finished = await newOrder(3000);
    await deliver((await pay(finished.orderId)).event);
    await handOff(finished.orderId);

    const past = new Date(Date.now() - 60_000).toISOString();
    await admin.from('orders').update({ payment_due_at: past }).eq('id', unpaid.orderId);
    await admin.from('orders').update({ handoff_due_at: past }).eq('id', missed.orderId);
    await admin.from('orders').update({ protection_ends_at: past }).eq('id', finished.orderId);

    vi.spyOn(console, 'error').mockImplementation(() => {});
    await runJobs();
    expect(await order(unpaid.orderId)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'payment_timeout',
    });
    expect(stripe.intents.get(unpaidIntent)!.status).toBe('canceled');
    expect(await order(missed.orderId)).toMatchObject({
      status: 'refunded',
      cancel_reason: 'no_handoff',
    });
    expect((await order(missed.orderId)).refund_issued_at).not.toBeNull();
    expect(await order(finished.orderId)).toMatchObject({ status: 'released' });
    // The seller set up payouts in the first test, so the money goes straight out.
    expect((await order(finished.orderId)).transferred_at).not.toBeNull();

    const counts = () => [stripe.refunds.length, stripe.transfers.length];
    const before = counts();
    await runJobs();
    expect(counts()).toEqual(before);
  });

  it('refunds a payment that lands just as the hold ends', async () => {
    const { orderId } = await newOrder(1200);
    const { paymentIntentId, event } = await pay(orderId);
    // The buyer paid, but the hold ran out before Stripe's webhook arrived.
    await admin
      .from('orders')
      .update({ payment_due_at: new Date(Date.now() - 60_000).toISOString() })
      .eq('id', orderId);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await runJobs();

    const refunded = await order(orderId);
    expect(refunded).toMatchObject({ status: 'refunded', cancel_reason: 'payment_timeout' });
    expect(refunded.refund_issued_at).not.toBeNull();
    expect(
      stripe.refunds.filter((refund) => refund.paymentIntentId === paymentIntentId),
    ).toHaveLength(1);
    expect(await deliver(event)).toEqual({ received: true, outcome: 'already_paid' });
    expect(await ledger(orderId)).toEqual([
      { kind: 'charge', amount_cents: refunded.total_cents },
      { kind: 'refund', amount_cents: -refunded.total_cents! },
    ]);
  });

  it('holds the money when the buyer disputes the card payment', async () => {
    const { orderId } = await newOrder(2000);
    const { paymentIntentId, event } = await pay(orderId);
    await deliver(event);
    expect(await deliver(await stripe.dispute(paymentIntentId))).toEqual({
      received: true,
      outcome: 'chargeback',
    });
    expect(await order(orderId)).toMatchObject({ status: 'disputed' });
  });

  it('gives the last one to exactly one of two buyers', async () => {
    const item = await postItem(seller, {
      title: `Last one ${randomUUID().slice(0, 6)}`,
      priceCents: 900,
    });
    const attempts = await Promise.all(
      [buyer, rival].map((student) =>
        student.client.rpc('create_order', { p_listing_id: item.id }),
      ),
    );
    const winners = attempts.filter((attempt) => !attempt.error);
    const losers = attempts.filter((attempt) => attempt.error);
    expect(winners).toHaveLength(1);
    expect(losers.map((attempt) => attempt.error!.message)).toEqual([
      "This listing isn't available anymore.",
    ]);
  });
});
