import { useCallback } from 'react';

import type { OrderStatus } from '@cirqlu/shared';

import { AppError } from '@/lib/functions';

import { startCheckout } from './api';
import type { PayableOrder } from './funnel';

/** Why this build can't take payments: Stripe's PaymentSheet is a native SDK. */
export const paymentsUnavailableReason: string | null =
  'Payments work in the Cirqlu app for iPhone and Android.';

export type PayOutcome = 'canceled' | OrderStatus;

/**
 * The web build (used for automated tests) can't show PaymentSheet. It still prepares the
 * payment, so tests can pay it with Stripe's test tools, and reports the order's status
 * once it's paid.
 */
export function usePayOrder() {
  return useCallback(async (order: PayableOrder, _email: string | null): Promise<PayOutcome> => {
    const session = await startCheckout(order.id);
    if (session.status !== 'awaiting_payment') return session.status;
    throw new AppError(paymentsUnavailableReason ?? '', 400);
  }, []);
}
