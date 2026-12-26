import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { LoadingState } from '@/components/ui';

/**
 * A bank's 3-D Secure page sends the buyer back to cirqlu://stripe-redirect. Stripe's SDK
 * picks the payment up from there (see PaymentsProvider); this screen just steps aside.
 */
export default function StripeRedirect() {
  const router = useRouter();
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  return <LoadingState />;
}
