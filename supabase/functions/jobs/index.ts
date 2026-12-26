// Deno entry point. Needs STRIPE_SECRET_KEY and JOBS_SECRET, the same value as the
// jobs_function_secret Vault secret the database sends (see private.run_order_jobs).
import { required, serviceClient } from '../_shared/deno-env.ts';
import { stripeFromEnv } from '../_shared/deno-stripe.ts';
import { supabaseAccountStore } from '../_shared/supabase-account-store.ts';
import { supabaseOrderStore } from '../_shared/supabase-order-store.ts';
import { createJobsApp } from './app.ts';

const client = serviceClient();
const app = createJobsApp({
  secret: required('JOBS_SECRET'),
  stripe: stripeFromEnv(),
  store: supabaseOrderStore(client),
  accounts: supabaseAccountStore(client),
});

Deno.serve(app.fetch);
