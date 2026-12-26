// Deno entry point. Needs STRIPE_SECRET_KEY.
import { required, serviceClient } from '../_shared/deno-env.ts';
import { stripeFromEnv } from '../_shared/deno-stripe.ts';
import { supabaseAuthenticateStaff, supabaseOrderStore } from '../_shared/supabase-order-store.ts';
import { createAdminApp } from './app.ts';

const app = createAdminApp({
  stripe: stripeFromEnv(),
  store: supabaseOrderStore(serviceClient()),
  authenticate: supabaseAuthenticateStaff(required('SUPABASE_URL'), required('SUPABASE_ANON_KEY')),
});

Deno.serve(app.fetch);
