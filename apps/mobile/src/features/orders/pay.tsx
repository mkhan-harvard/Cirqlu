import { useStripe } from '@stripe/stripe-react-native';
import * as Linking from 'expo-linking';
import { useCallback, type ReactNode } from 'react';

import { formatPrice, type OrderStatus } from '@cirqlu/shared';

import { env } from '@/lib/env';
import { AppError } from '@/lib/functions';

import { startCheckout } from './api';
import { trackOrderPaid, type PayableOrder } from './funnel';

/** Why this build can't take payments, or null when it can. */
export const paymentsUnavailableReason: string | null = env.stripePublishableKey
  ? null
  : "This build of Cirqlu can't take payments yet.";

/**
 * 'canceled': nothing was paid, and there's nothing to report (the buyer closed the payment
 * sheet, or the web's card form shows what to fix). Otherwise the order's status afterwards.
 */
export type PayOutcome = 'canceled' | OrderStatus;

/**
 * Wraps the checkout. In the apps there's nothing to set up: PaymentSheet asks for the card
 * when the buyer taps Pay. On the web it loads Stripe's card form (pay.web.tsx) while
 * `active` (the order can still be paid).
 */
export function PaymentForm({
  children,
}: {
  order: PayableOrder;
  active: boolean;
  children: ReactNode;
}) {
  return <>{children}</>;
}

/** Where the buyer enters their card on the web. In the apps, PaymentSheet does that. */
export function PaymentFields(_props: { email: string | null }) {
  return null;
}

/** Whether Pay can be tapped yet. The web's card form takes a moment to load. */
export function usePaymentReady(): boolean {
  return true;
}

/**
 * Pays for an order with Stripe's PaymentSheet: cards, Apple Pay and Google Pay. The
 * amount comes from the order on the server.
 */
export function usePayOrder() {
  const { initPaymentSheet, presentPaymentSheet } = useStripe();

  return useCallback(
    async (order: PayableOrder, email: string | null): Promise<PayOutcome> => {
      if (paymentsUnavailableReason) throw new AppError(paymentsUnavailableReason, 400);
      const session = await startCheckout(order.id);
      if (session.status !== 'awaiting_payment') return session.status;

      const { error: setupError } = await initPaymentSheet({
        merchantDisplayName: 'Cirqlu',
        paymentIntentClientSecret: session.client_secret,
        applePay: { merchantCountryCode: 'US' },
        googlePay: {
          merchantCountryCode: 'US',
          currencyCode: 'USD',
          testEnv: env.stripePublishableKey.startsWith('pk_test_'),
        },
        // Where a bank's 3-D Secure page sends the buyer back to.
        returnURL: Linking.createURL('stripe-redirect'),
        ...(email ? { defaultBillingDetails: { email } } : {}),
        allowsDelayedPaymentMethods: false,
        primaryButtonLabel: `Pay ${formatPrice(session.amount_cents)}`,
      });
      if (setupError) throw new AppError(setupError.localizedMessage ?? setupError.message, 400);

      const { error } = await presentPaymentSheet();
      if (error) {
        if (String(error.code) === 'Canceled') return 'canceled';
        throw new AppError(error.localizedMessage ?? error.message, 402);
      }
      trackOrderPaid(order);
      // Paid. Asking again records it now instead of waiting for Stripe's webhook.
      const after = await startCheckout(order.id).catch(() => null);
      return after?.status ?? 'paid';
    },
    [initPaymentSheet, presentPaymentSheet],
  );
}
