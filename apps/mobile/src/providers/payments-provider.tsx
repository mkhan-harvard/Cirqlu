import { StripeProvider, useStripe } from '@stripe/stripe-react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { useEffect, type ReactNode } from 'react';

import { env } from '@/lib/env';

/** Must match the Stripe config plugin's merchantIdentifier in app.config.ts. */
const APPLE_PAY_MERCHANT_ID = 'merchant.com.cirqlu.app';

/**
 * This build's link scheme (cirqlu, cirqlu-preview or cirqlu-dev, from app.config.ts), so a
 * bank's page hands the payment back to the app that started it.
 */
function appScheme(): string {
  const scheme = Constants.expoConfig?.scheme;
  return (Array.isArray(scheme) ? scheme[0] : scheme) ?? 'cirqlu';
}

/** Sets up Stripe for PaymentSheet. Without a publishable key, payments stay off. */
export function PaymentsProvider({ children }: { children: ReactNode }) {
  if (!env.stripePublishableKey) return <>{children}</>;
  return (
    <StripeProvider
      publishableKey={env.stripePublishableKey}
      merchantIdentifier={APPLE_PAY_MERCHANT_ID}
      urlScheme={appScheme()}
    >
      <>
        <ReturnUrlHandler />
        {children}
      </>
    </StripeProvider>
  );
}

/** Hands bank pages' redirects (3-D Secure) back to Stripe so the payment can finish. */
function ReturnUrlHandler() {
  const { handleURLCallback } = useStripe();
  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (url.includes('stripe-redirect')) void handleURLCallback(url);
    });
    return () => subscription.remove();
  }, [handleURLCallback]);
  return null;
}
