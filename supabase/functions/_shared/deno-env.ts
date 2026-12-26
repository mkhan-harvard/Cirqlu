// Settings for the Deno entry points. Supabase sets SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY for every function; the rest are set with `supabase secrets set`.
import { createClient } from '@supabase/supabase-js';

import { stripeGateway } from './stripe-sdk.ts';

export function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** A database client with the service role, for the order functions. */
export function serviceClient() {
  return createClient(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Stripe with STRIPE_SECRET_KEY. Webhooks are checked against STRIPE_WEBHOOK_SECRET (the
 * platform endpoint) and STRIPE_CONNECT_WEBHOOK_SECRET (the Connect endpoint).
 */
export function stripeFromEnv() {
  return stripeGateway({
    secretKey: required('STRIPE_SECRET_KEY'),
    webhookSecrets: ['STRIPE_WEBHOOK_SECRET', 'STRIPE_CONNECT_WEBHOOK_SECRET']
      .map((name) => Deno.env.get(name))
      .filter((secret): secret is string => !!secret),
  });
}
