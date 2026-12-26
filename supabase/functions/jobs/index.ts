// Deno entry point. Needs STRIPE_SECRET_KEY and JOBS_SECRET, the same value as the
// jobs_function_secret Vault secret the database sends (see private.run_order_jobs).
import { required, serviceClient, stripeFromEnv } from '../_shared/deno-env.ts';
import { supabaseOrderStore } from '../_shared/supabase-order-store.ts';
import { createJobsApp } from './app.ts';

const app = createJobsApp({
  secret: required('JOBS_SECRET'),
  stripe: stripeFromEnv(),
  store: supabaseOrderStore(serviceClient()),
});

Deno.serve(app.fetch);
