// Test helpers: an OrderStore whose methods are spies with harmless defaults, and a
// signed-in student. Tests override what they care about.
import { type Mock, vi } from 'vitest';

import type { AccountStore } from './accounts.ts';
import type { OrderRecord, OrderStore, StaffMember, Student } from './order-store.ts';

export const BUYER = '0b6c8a52-3c1e-4a8e-9d55-111111111111';
export const SELLER = '0b6c8a52-3c1e-4a8e-9d55-222222222222';
export const ORDER = '7d1e5f3a-9b2c-4d8e-8f10-333333333333';
export const CASHOUT = '7d1e5f3a-9b2c-4d8e-8f10-444444444444';

export function order(values: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: ORDER,
    status: 'awaiting_payment',
    buyer_id: BUYER,
    seller_id: SELLER,
    title: 'Desk lamp',
    total_cents: 2724,
    payment_due_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    stripe_payment_intent_id: null,
    ...values,
  };
}

/** An OrderStore whose every method is a spy. */
export type StubStore = { [K in keyof OrderStore]: Mock<OrderStore[K]> };

export function stubStore(overrides: Partial<OrderStore> = {}): StubStore {
  const store: StubStore = {
    getOrder: vi.fn<OrderStore['getOrder']>(async () => null),
    findOrderIdByPaymentIntent: vi.fn<OrderStore['findOrderIdByPaymentIntent']>(async () => null),
    attachPaymentIntent: vi.fn<OrderStore['attachPaymentIntent']>(async () => {}),
    markOrderPaid: vi.fn<OrderStore['markOrderPaid']>(async () => 'paid'),
    advanceOrders: vi.fn<OrderStore['advanceOrders']>(async () => []),
    pendingStripeActions: vi.fn<OrderStore['pendingStripeActions']>(async () => []),
    recordPaymentCancelled: vi.fn<OrderStore['recordPaymentCancelled']>(async () => {}),
    recordRefund: vi.fn<OrderStore['recordRefund']>(async () => {}),
    recordTransfer: vi.fn<OrderStore['recordTransfer']>(async () => {}),
    recordChargeback: vi.fn<OrderStore['recordChargeback']>(async () => {}),
    eventSeen: vi.fn<OrderStore['eventSeen']>(async () => false),
    recordEvent: vi.fn<OrderStore['recordEvent']>(async () => {}),
    getSellerAccount: vi.fn<OrderStore['getSellerAccount']>(async () => null),
    saveSellerAccount: vi.fn<OrderStore['saveSellerAccount']>(async (_userId, account) => ({
      stripe_account_id: account.id,
      details_submitted: account.detailsSubmitted,
      transfers_enabled: account.transfersEnabled,
      payouts_enabled: account.payoutsEnabled,
    })),
    updateSellerAccount: vi.fn<OrderStore['updateSellerAccount']>(async () => SELLER),
    beginCashout: vi.fn<OrderStore['beginCashout']>(async () => {
      throw new Error('beginCashout not stubbed');
    }),
    finishCashout: vi.fn<OrderStore['finishCashout']>(async () => {}),
    updateCashout: vi.fn<OrderStore['updateCashout']>(async () => {}),
    staleCashouts: vi.fn<OrderStore['staleCashouts']>(async () => []),
  };
  for (const [name, implementation] of Object.entries(overrides)) {
    (store as Record<string, unknown>)[name] = vi.fn(
      implementation as (...args: never[]) => unknown,
    );
  }
  return store;
}

export function student(id: string, values: Partial<Student> = {}): Student {
  return {
    id,
    email: `${id.slice(-4)}@college.harvard.edu`,
    canTrade: true,
    cancelOrder: vi.fn(async () => 'cancelled' as const),
    confirmReceived: vi.fn(async () => {}),
    ...values,
  };
}

export const ADMIN = '0b6c8a52-3c1e-4a8e-9d55-999999999999';

export function staffMember(id: string, values: Partial<StaffMember> = {}): StaffMember {
  return {
    id,
    role: 'admin',
    resolveDispute: vi.fn<StaffMember['resolveDispute']>(async (_orderId, resolution) =>
      resolution === 'refund' ? 'refunded' : 'released',
    ),
    refundOrder: vi.fn<StaffMember['refundOrder']>(async () => 'refunded'),
    ...values,
  };
}

/** An AccountStore whose every method is a spy. */
export type StubAccounts = { [K in keyof AccountStore]: Mock<AccountStore[K]> };

export function stubAccounts(): StubAccounts {
  return {
    deleteAccountData: vi.fn<AccountStore['deleteAccountData']>(async () => {}),
    deleteFiles: vi.fn<AccountStore['deleteFiles']>(async () => 0),
    deleteSignIn: vi.fn<AccountStore['deleteSignIn']>(async () => {}),
    unfinishedDeletions: vi.fn<AccountStore['unfinishedDeletions']>(async () => []),
  };
}
