import type { ReactNode } from 'react';

/**
 * Stripe's React Native SDK has no web version. The web build loads Stripe.js only when a
 * buyer opens a checkout (src/features/orders/pay.web.tsx), not on every page.
 */
export function PaymentsProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
