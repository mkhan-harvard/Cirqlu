import type { ReactNode } from 'react';

/** Stripe's React Native SDK has no web version; the web build doesn't take payments. */
export function PaymentsProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
