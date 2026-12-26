import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createAccountApp } from '@cirqlu/functions/account';
import { createAdminApp } from '@cirqlu/functions/admin';
import { createFakeStripe, type SignedEvent } from '@cirqlu/functions/fake-stripe';
import { createPaymentsApp } from '@cirqlu/functions/payments';
import { createWebhookApp } from '@cirqlu/functions/stripe-webhook';
import { supabaseAccountStore } from '@cirqlu/functions/supabase-account-store';
import {
  supabaseAuthenticate,
  supabaseAuthenticateStaff,
  supabaseOrderStore,
} from '@cirqlu/functions/supabase-order-store';

import { adminClient, apiUrl, publicClient, publishableKey } from './env';
import { JPEG, postItem } from './fixtures';
import { signInWithCode, signUpStaff, signUpStudent, type Student } from './students';

/**
 * Trust and safety against the local stack: a report that ends in a moderator's action,
 * dispute decisions that move money through the admin function, and account deletion
 * through the account function. The functions run in this process with a Stripe that
 * lives in memory; Auth, Storage, the database rules and the ledger are real.
 */

const stripe = createFakeStripe({ webhookSecret: 'whsec_trust_safety' });
const admin = adminClient();
const store = supabaseOrderStore(admin);
const authenticate = supabaseAuthenticate(apiUrl(), publishableKey());
const payments = createPaymentsApp({
  stripe,
  store,
  authenticate,
  publicUrl: `${apiUrl()}/functions/v1/payments`,
  appUrl: 'cirqlu://',
});
const webhook = createWebhookApp({ stripe, store });
const adminFunction = createAdminApp({
  stripe,
  store,
  authenticate: supabaseAuthenticateStaff(apiUrl(), publishableKey()),
});
const accountFunction = createAccountApp({ accounts: supabaseAccountStore(admin), authenticate });

let seller: Student;
let buyer: Student;
let reporter: Student;
let moderator: Student;
let boss: Student;
const leavers: string[] = [];

beforeAll(async () => {
  [seller, buyer, reporter, moderator, boss] = await Promise.all([
    signUpStudent('college.harvard.edu', 'Safe Seller'),
    signUpStudent('college.harvard.edu', 'Safe Buyer'),
    signUpStudent('college.harvard.edu', 'Safe Reporter'),
    signUpStaff('moderator'),
    signUpStaff('admin'),
  ]);
}, 150_000);

afterAll(async () => {
  const people = [seller, buyer, reporter, moderator, boss].filter(Boolean);
  const ids = [...people.map((person) => person.userId), ...leavers];
  if (ids.length === 0) return;
  // Orders keep the people and listings they name; remove this run's first.
  await admin.from('orders').delete().or(`buyer_id.in.(${ids}),seller_id.in.(${ids})`);
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  await admin
    .from('signup_allowlist')
    .delete()
    .in(
      'email',
      [moderator, boss].filter(Boolean).map((person) => person.email),
    );
});

async function token(person: Student): Promise<string> {
  const { data } = await person.client.auth.getSession();
  return data.session!.access_token;
}

type Reply = { status: number; body: Record<string, unknown> };

async function post(
  app: { request: (path: string, init: RequestInit) => Response | Promise<Response> },
  path: string,
  person: Student,
  body: unknown = {},
): Promise<Reply> {
  const response = await app.request(path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token(person)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function deliver(event: SignedEvent) {
  const response = await webhook.request('/stripe-webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': event.signature },
    body: event.payload,
  });
  expect(response.status).toBe(200);
}

async function notifications(person: Student, kind: string) {
  const { data, error } = await person.client
    .from('notifications')
    .select('title, body')
    .eq('kind', kind as never);
  if (error) throw error;
  return data;
}

describe('reports', () => {
  it('a report leads to a moderator taking the listing down', async () => {
    const item = await postItem(seller, {
      title: `Novelty ID card ${randomUUID().slice(0, 6)}`,
      priceCents: 4000,
    });
    const { data: reportId, error: reportError } = await reporter.client.rpc('report_content', {
      p_reason: 'prohibited',
      p_details: 'This is a fake ID.',
      p_listing_id: item.id,
    });
    expect(reportError).toBeNull();

    // Students can't read reports, even their own; staff see the queue.
    const { data: hidden } = await reporter.client.from('reports').select('id');
    expect(hidden).toEqual([]);
    const { data: queue } = await moderator.client
      .from('reports')
      .select('id, reason, status, listing_id, reported_user_id')
      .eq('id', reportId!);
    expect(queue).toEqual([
      {
        id: reportId,
        reason: 'prohibited',
        status: 'open',
        listing_id: item.id,
        reported_user_id: seller.userId,
      },
    ]);

    // Only staff can act on it.
    const { error: notStaff } = await reporter.client.rpc('staff_moderate_listing', {
      p_listing_id: item.id,
      p_action: 'remove',
      p_reason: 'No.',
    });
    expect(notStaff?.message).toBe('Only Cirqlu staff can do this.');

    const { data: status, error } = await moderator.client.rpc('staff_moderate_listing', {
      p_listing_id: item.id,
      p_action: 'remove',
      p_reason: 'Fake IDs are not allowed on Cirqlu.',
      p_report_id: reportId!,
    });
    expect(error).toBeNull();
    expect(status).toBe('removed');

    // Classmates can't see it; the seller sees why and can't change it.
    const { data: seen } = await buyer.client.from('listings').select('id').eq('id', item.id);
    expect(seen).toEqual([]);
    const { data: own } = await seller.client
      .from('listings')
      .select('status, removed_reason')
      .eq('id', item.id)
      .single();
    expect(own).toEqual({
      status: 'removed',
      removed_reason: 'Fake IDs are not allowed on Cirqlu.',
    });
    const { error: editError } = await seller.client
      .from('listings')
      .update({ title: 'Totally normal card' })
      .eq('id', item.id);
    expect(editError?.message).toBe("Cirqlu took this listing down, so it can't be changed.");

    expect(await notifications(seller, 'listing_removed')).toEqual([
      {
        title: 'Listing taken down',
        body: expect.stringContaining('Fake IDs are not allowed on Cirqlu.'),
      },
    ]);
    expect(await notifications(reporter, 'report_resolved')).toHaveLength(1);
    const { data: report } = await moderator.client
      .from('reports')
      .select('status, resolved_by')
      .eq('id', reportId!)
      .single();
    expect(report).toEqual({ status: 'resolved', resolved_by: moderator.userId });
    const { data: log } = await moderator.client
      .from('moderation_actions')
      .select('action, actor_id, report_id')
      .eq('listing_id', item.id);
    expect(log).toEqual([
      { action: 'remove_listing', actor_id: moderator.userId, report_id: reportId },
    ]);
  });
});

describe('dispute decisions', () => {
  beforeAll(async () => {
    // The seller sets up payouts, so released money goes straight out.
    const onboarding = await post(payments, '/payments/payouts/onboarding', seller);
    expect(onboarding.status).toBe(200);
    const account = [...stripe.accounts.values()].find((item) => item.userId === seller.userId)!;
    await deliver(await stripe.completeOnboarding(account.id));
  });

  /** A $25 item, paid ($27.24) and handed off, that the buyer then disputes. */
  async function disputedOrder() {
    const item = await postItem(seller, {
      title: `Desk lamp ${randomUUID().slice(0, 6)}`,
      priceCents: 2500,
    });
    const { data: orderId, error } = await buyer.client.rpc('create_order', {
      p_listing_id: item.id,
    });
    if (error) throw error;
    const checkout = await post(payments, '/payments/checkout', buyer, { order_id: orderId });
    const paymentIntentId = checkout.body.payment_intent_id as string;
    await deliver(await stripe.pay(paymentIntentId));

    const { data: secret } = await buyer.client
      .from('order_secrets')
      .select('handoff_code')
      .eq('order_id', orderId)
      .single();
    const { error: handoffError } = await seller.client.rpc('confirm_handoff', {
      p_order_id: orderId,
      p_code: secret!.handoff_code,
    });
    if (handoffError) throw handoffError;
    const { error: disputeError } = await buyer.client.rpc('open_dispute', {
      p_order_id: orderId,
      p_reason: 'damaged',
      p_details: 'The shade arrived cracked.',
    });
    if (disputeError) throw disputeError;
    return { orderId: orderId!, paymentIntentId };
  }

  async function ledger(orderId: string) {
    const { data } = await admin
      .from('ledger_entries')
      .select('kind, amount_cents')
      .eq('order_id', orderId)
      .order('created_at');
    return data;
  }

  it('a partial refund pays the buyer back part and the seller the rest', async () => {
    const { orderId, paymentIntentId } = await disputedOrder();
    const decision = {
      order_id: orderId,
      resolution: 'partial_refund',
      refund_cents: 1000,
      note: 'The shade is cracked but the lamp works. $10 back.',
    };

    expect(await post(adminFunction, '/admin/resolve-dispute', moderator, decision)).toEqual({
      status: 403,
      body: { error: 'Only admins can do this.' },
    });
    expect(
      await post(adminFunction, '/admin/resolve-dispute', boss, {
        ...decision,
        refund_cents: 2500,
      }),
    ).toEqual({ status: 400, body: { error: 'A partial refund is from $0.01 to $24.99.' } });

    expect(await post(adminFunction, '/admin/resolve-dispute', boss, decision)).toEqual({
      status: 200,
      body: { status: 'released', settled: true },
    });
    const { data: order } = await admin
      .from('orders')
      .select('status, refund_cents, seller_refund_cents, seller_payout_cents, total_cents')
      .eq('id', orderId)
      .single();
    expect(order).toEqual({
      status: 'released',
      refund_cents: 1000,
      seller_refund_cents: 1000,
      seller_payout_cents: 1500,
      total_cents: 2724,
    });
    expect(stripe.refunds.filter((refund) => refund.paymentIntentId === paymentIntentId)).toEqual([
      expect.objectContaining({ amountCents: 1000 }),
    ]);
    const charge = stripe.intents.get(paymentIntentId)!.latestChargeId;
    expect(stripe.transfers.filter((transfer) => transfer.sourceChargeId === charge)).toEqual([
      expect.objectContaining({ amountCents: 1500 }),
    ]);
    expect(await ledger(orderId)).toEqual(
      expect.arrayContaining([
        { kind: 'charge', amount_cents: 2724 },
        { kind: 'transfer', amount_cents: -1500 },
        { kind: 'refund', amount_cents: -1000 },
      ]),
    );

    const { data: dispute } = await buyer.client
      .from('disputes')
      .select('status, resolution_note')
      .eq('order_id', orderId)
      .single();
    expect(dispute).toMatchObject({ resolution_note: decision.note });
    expect(await notifications(buyer, 'dispute_resolved')).toContainEqual({
      title: 'Partial refund approved',
      body: expect.stringContaining('$10'),
    });
    // The seller hears they got paid the rest.
    expect(await notifications(seller, 'order_released')).toContainEqual({
      title: 'You got paid',
      body: expect.stringContaining('$15'),
    });

    // Deciding twice changes nothing.
    const again = await post(adminFunction, '/admin/resolve-dispute', boss, decision);
    expect(again.status).toBe(400);
    expect(
      stripe.refunds.filter((refund) => refund.paymentIntentId === paymentIntentId),
    ).toHaveLength(1);
  });

  it('a full refund gives the buyer everything back', async () => {
    const { orderId, paymentIntentId } = await disputedOrder();
    expect(
      await post(adminFunction, '/admin/resolve-dispute', boss, {
        order_id: orderId,
        resolution: 'refund',
        note: 'The lamp does not work.',
      }),
    ).toEqual({ status: 200, body: { status: 'refunded', settled: true } });
    expect(stripe.refunds.filter((refund) => refund.paymentIntentId === paymentIntentId)).toEqual([
      expect.objectContaining({ amountCents: 2724 }),
    ]);
    const charge = stripe.intents.get(paymentIntentId)!.latestChargeId;
    expect(stripe.transfers.filter((transfer) => transfer.sourceChargeId === charge)).toEqual([]);
    expect(await ledger(orderId)).toEqual([
      { kind: 'charge', amount_cents: 2724 },
      { kind: 'refund', amount_cents: -2724 },
    ]);
  });
});

describe('account deletion', () => {
  async function newLeaver(name: string) {
    const leaver = await signUpStudent('college.harvard.edu', name);
    leavers.push(leaver.userId);
    return leaver;
  }

  it('deletes the account, its photos and its sign-in, and the email can join again', async () => {
    const leaver = await newLeaver('Lee Leaver');
    const item = await postItem(leaver, {
      title: `Old couch ${randomUUID().slice(0, 6)}`,
      priceCents: 5000,
    });
    const avatar = `${leaver.userId}/${randomUUID()}.jpg`;
    const { error: uploadError } = await leaver.client.storage
      .from('avatars')
      .upload(avatar, JPEG, { contentType: 'image/jpeg' });
    expect(uploadError).toBeNull();
    await leaver.client.from('profiles').update({ avatar_path: avatar }).eq('id', leaver.userId);

    expect(await post(accountFunction, '/account/delete', leaver)).toEqual({
      status: 200,
      body: { deleted: true },
    });

    const { data: profile } = await admin
      .from('profiles')
      .select('display_name, username, avatar_path, deleted_at')
      .eq('id', leaver.userId)
      .single();
    expect(profile).toMatchObject({
      display_name: 'Deleted user',
      username: null,
      avatar_path: null,
    });
    expect(profile!.deleted_at).not.toBeNull();
    const { data: listing } = await admin.from('listings').select('id').eq('id', item.id);
    expect(listing).toEqual([]);
    for (const bucket of ['avatars', 'listing-media']) {
      const { data: files } = await admin.storage.from(bucket).list(leaver.userId);
      expect(files).toEqual([]);
    }

    // Signed out everywhere, and the address is free for a new account.
    const { error: signedOut } = await leaver.client.auth.refreshSession();
    expect(signedOut).not.toBeNull();
    const again = await signInWithCode(leaver.email);
    leavers.push(again.userId);
    expect(again.userId).not.toBe(leaver.userId);
  });

  it('says what stops a deletion', async () => {
    const leaver = await newLeaver('Pat Pending');
    const item = await postItem(seller, {
      title: `Mini fridge ${randomUUID().slice(0, 6)}`,
      priceCents: 3000,
    });
    const { data: orderId } = await leaver.client.rpc('create_order', { p_listing_id: item.id });
    const checkout = await post(payments, '/payments/checkout', leaver, { order_id: orderId });
    await deliver(await stripe.pay(checkout.body.payment_intent_id as string));

    const { data: blockers } = await leaver.client.rpc('account_deletion_blockers');
    expect(blockers).toEqual(['You have an order in progress. Finish or cancel it first.']);
    expect(await post(accountFunction, '/account/delete', leaver)).toEqual({
      status: 400,
      body: { error: 'You have an order in progress. Finish or cancel it first.' },
    });
    const { data: profile } = await admin
      .from('profiles')
      .select('deleted_at')
      .eq('id', leaver.userId)
      .single();
    expect(profile).toEqual({ deleted_at: null });
  });

  it("a suspended student can delete their account, but their email can't join again", async () => {
    const leaver = await newLeaver('Sam Suspended');
    const { error } = await moderator.client.rpc('staff_set_account_status', {
      p_user_id: leaver.userId,
      p_status: 'suspended',
      p_reason: 'Spam listings.',
    });
    expect(error).toBeNull();
    const { data: status } = await leaver.client.rpc('my_account_status').single();
    expect(status).toMatchObject({ status: 'suspended', reason: 'Spam listings.' });

    expect((await post(accountFunction, '/account/delete', leaver)).status).toBe(200);
    const { error: refused } = await publicClient().auth.signInWithOtp({ email: leaver.email });
    expect(refused?.message).toBe(
      'Cirqlu closed the account that used this email. Contact Cirqlu support for help.',
    );
  });
});
