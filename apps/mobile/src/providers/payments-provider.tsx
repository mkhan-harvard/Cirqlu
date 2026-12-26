import { StripeProvider, useStripe } from '@stripe/stripe-react-native';
import * as Linking from 'expo-linking';
import { useEffect, type ReactNode } from 'react';

import { env } from '@/lib/env';

/** Must match the Stripe config plugin's merchantIdentifier in app.json. */
const APPLE_PAY_MERCHANT_ID = 'merchant.com.cirqlu.app';

/** Sets up Stripe for PaymentSheet. Without a publishable key, payments stay off. */
export function PaymentsProvider({ children }: { children: ReactNode }) {
  if (!env.stripePublishableKey) return <>{children}</>;
  return (
    <StripeProvider
      publishableKey={env.stripePublishableKey}
      merchantIdentifier={APPLE_PAY_MERCHANT_ID}
      urlScheme="cirqlu"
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
