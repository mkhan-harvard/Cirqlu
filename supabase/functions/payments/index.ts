// Deno entry point. Needs STRIPE_SECRET_KEY. PAYMENTS_PUBLIC_URL overrides this function's
// public URL (the one Stripe's onboarding form returns to), and APP_URL the app's link prefix.
// WEB_APP_URL is the web app's address (https://app.cirqlu.app/, say): sellers who set up
// payouts in the web app go back there.
import { required, serviceClient } from '../_shared/deno-env.ts';
import { stripeFromEnv } from '../_shared/deno-stripe.ts';
import { supabaseAuthenticate, supabaseOrderStore } from '../_shared/supabase-order-store.ts';
import { createPaymentsApp } from './app.ts';

const url = required('SUPABASE_URL');

const app = createPaymentsApp({
  stripe: stripeFromEnv(),
  store: supabaseOrderStore(serviceClient()),
  authenticate: supabaseAuthenticate(url, required('SUPABASE_ANON_KEY')),
  publicUrl: Deno.env.get('PAYMENTS_PUBLIC_URL') ?? `${url}/functions/v1/payments`,
  appUrl: Deno.env.get('APP_URL') ?? 'cirqlu://',
  webAppUrl: Deno.env.get('WEB_APP_URL'),
});

Deno.serve(app.fetch);
