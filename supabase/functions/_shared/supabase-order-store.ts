import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import {
  type Authenticate,
  type AuthenticateStaff,
  DatabaseError,
  type OrderRecord,
  type OrderStatus,
  type OrderStore,
  type SellerAccount,
  type StaffMember,
  type StripeAction,
} from './order-store.ts';

type PostgrestFailure = { message: string; code?: string } | null;

function check(error: PostgrestFailure, what: string): void {
  if (error) throw new DatabaseError(error.message || `Could not ${what}.`, error.code ?? null);
}

const ORDER_COLUMNS =
  'id, status, buyer_id, seller_id, title, total_cents, payment_due_at, stripe_payment_intent_id';
const ACCOUNT_COLUMNS = 'stripe_account_id, details_submitted, transfers_enabled, payouts_enabled';

/** The order tables and functions from migration 0004. Needs a service-role client. */
export function supabaseOrderStore(client: SupabaseClient): OrderStore {
  async function rpc<T>(fn: string, args: Record<string, unknown>, what: string): Promise<T> {
    const { data, error } = await client.rpc(fn, args);
    check(error, what);
    return data as T;
  }

  return {
    async getOrder(id) {
      const { data, error } = await client
        .from('orders')
        .select(ORDER_COLUMNS)
        .eq('id', id)
        .maybeSingle();
      check(error, 'load the order');
      return (data as OrderRecord | null) ?? null;
    },

    async findOrderIdByPaymentIntent(paymentIntentId) {
      const { data, error } = await client
        .from('orders')
        .select('id')
        .eq('stripe_payment_intent_id', paymentIntentId)
        .maybeSingle();
      check(error, 'find the order');
      return (data as { id: string } | null)?.id ?? null;
    },

    attachPaymentIntent: (orderId, paymentIntentId) =>
      rpc(
        'attach_payment_intent',
        { p_order_id: orderId, p_payment_intent_id: paymentIntentId },
        'save the payment',
      ),

    markOrderPaid: (orderId, paymentIntentId, chargeId, amountCents) =>
      rpc(
        'mark_order_paid',
        {
          p_order_id: orderId,
          p_payment_intent_id: paymentIntentId,
          p_charge_id: chargeId,
          p_amount_cents: amountCents,
        },
        'record the payment',
      ),

    async advanceOrders() {
      return (await rpc<StripeAction[] | null>('advance_orders', {}, 'advance orders')) ?? [];
    },

    async pendingStripeActions({ orderId, sellerId }) {
      return (
        (await rpc<StripeAction[] | null>(
          'pending_stripe_actions',
          { p_order_id: orderId ?? null, p_seller_id: sellerId ?? null },
          'list Stripe work',
        )) ?? []
      );
    },

    recordPaymentCancelled: (orderId) =>
      rpc('record_payment_cancelled', { p_order_id: orderId }, 'record the cancelled payment'),

    recordRefund: (orderId, refundId, amountCents) =>
      rpc(
        'record_refund',
        { p_order_id: orderId, p_refund_id: refundId, p_amount_cents: amountCents },
        'record the refund',
      ),

    recordTransfer: (orderId, transferId) =>
      rpc(
        'record_transfer',
        { p_order_id: orderId, p_transfer_id: transferId },
        'record the transfer',
      ),

    recordChargeback: (orderId, disputeId, amountCents) =>
      rpc(
        'record_chargeback',
        { p_order_id: orderId, p_dispute_id: disputeId, p_amount_cents: amountCents },
        'record the card dispute',
      ),

    async eventSeen(eventId) {
      const { data, error } = await client
        .from('stripe_events')
        .select('id')
        .eq('id', eventId)
        .maybeSingle();
      check(error, 'check the event');
      return data !== null;
    },

    async recordEvent(eventId, type) {
      await rpc('record_stripe_event', { p_id: eventId, p_type: type }, 'record the event');
    },

    async getSellerAccount(userId) {
      const { data, error } = await client
        .from('seller_accounts')
        .select(ACCOUNT_COLUMNS)
        .eq('user_id', userId)
        .maybeSingle();
      check(error, 'load the payout account');
      return (data as SellerAccount | null) ?? null;
    },

    async saveSellerAccount(userId, account) {
      const { error } = await client.from('seller_accounts').upsert(
        {
          user_id: userId,
          stripe_account_id: account.id,
          details_submitted: account.detailsSubmitted,
          transfers_enabled: account.transfersEnabled,
          payouts_enabled: account.payoutsEnabled,
          requirements_due: account.requirementsDue,
        },
        { onConflict: 'user_id', ignoreDuplicates: true },
      );
      check(error, 'save the payout account');
      const saved = await this.getSellerAccount(userId);
      if (!saved) throw new DatabaseError('Could not save the payout account.', null);
      return saved;
    },

    updateSellerAccount: (account) =>
      rpc(
        'update_seller_account',
        {
          p_account_id: account.id,
          p_details_submitted: account.detailsSubmitted,
          p_transfers_enabled: account.transfersEnabled,
          p_payouts_enabled: account.payoutsEnabled,
          p_requirements_due: account.requirementsDue,
        },
        'update the payout account',
      ),

    async beginCashout(userId, clearedCents) {
      const rows = await rpc<
        { cashout_id: string; amount_cents: number; stripe_account_id: string }[]
      >(
        'begin_cashout',
        { p_user_id: userId, p_cleared_cents: clearedCents },
        'start the cash out',
      );
      const row = rows[0];
      if (!row) throw new DatabaseError('Could not start the cash out.', null);
      return {
        cashoutId: row.cashout_id,
        amountCents: row.amount_cents,
        accountId: row.stripe_account_id,
      };
    },

    finishCashout: (cashoutId, payoutId, failure) =>
      rpc(
        'finish_cashout',
        { p_cashout_id: cashoutId, p_payout_id: payoutId, p_failure_message: failure },
        'finish the cash out',
      ),

    updateCashout: (payoutId, paid, failure, cashoutId) =>
      rpc(
        'update_cashout',
        {
          p_payout_id: payoutId,
          p_paid: paid,
          p_failure_message: failure,
          p_cashout_id: cashoutId,
        },
        'update the cash out',
      ),

    async staleCashouts() {
      const rows =
        (await rpc<
          { cashout_id: string; amount_cents: number; stripe_account_id: string }[] | null
        >('stale_cashouts', {}, 'list stuck cash outs')) ?? [];
      return rows.map((row) => ({
        cashoutId: row.cashout_id,
        amountCents: row.amount_cents,
        accountId: row.stripe_account_id,
      }));
    },
  };
}

/**
 * Checks a student's access token with Supabase Auth. Their own actions then run with
 * that token, so the database applies the same rules as for the app.
 */
export function supabaseAuthenticate(url: string, publicKey: string): Authenticate {
  return async (token) => {
    const client = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return null;
    const user = data.user;

    const { data: profile } = await client
      .from('profiles')
      .select('status, onboarded_at, campus_id')
      .eq('id', user.id)
      .maybeSingle();
    const row = profile as {
      status: string;
      onboarded_at: string | null;
      campus_id: string | null;
    } | null;

    return {
      id: user.id,
      email: user.email ?? null,
      canTrade: !!row && row.status === 'active' && !!row.onboarded_at && !!row.campus_id,
      async cancelOrder(orderId) {
        const { data: status, error: rpcError } = await client.rpc('cancel_order', {
          p_order_id: orderId,
        });
        check(rpcError, 'cancel the order');
        return status as OrderStatus;
      },
      async confirmReceived(orderId) {
        const { error: rpcError } = await client.rpc('confirm_received', { p_order_id: orderId });
        check(rpcError, 'confirm the order');
      },
    };
  };
}

/**
 * Checks an admin console user's access token. Their decisions then run with that token,
 * so the database checks their role and records who decided.
 */
export function supabaseAuthenticateStaff(url: string, publicKey: string): AuthenticateStaff {
  return async (token) => {
    const client = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return null;

    const { data: profile } = await client
      .from('profiles')
      .select('role, status')
      .eq('id', data.user.id)
      .maybeSingle();
    const row = profile as { role: StaffMember['role']; status: string } | null;

    return {
      id: data.user.id,
      role: row?.status === 'active' ? row.role : 'user',
      async resolveDispute(orderId, resolution, refundCents, note) {
        const { data: status, error: rpcError } = await client.rpc('admin_resolve_dispute', {
          p_order_id: orderId,
          p_resolution: resolution,
          p_refund_cents: refundCents,
          p_note: note,
        });
        check(rpcError, 'resolve the dispute');
        return status as OrderStatus;
      },
      async refundOrder(orderId, note) {
        const { data: status, error: rpcError } = await client.rpc('admin_refund_order', {
          p_order_id: orderId,
          p_note: note,
        });
        check(rpcError, 'refund the order');
        return status as OrderStatus;
      },
    };
  };
}
