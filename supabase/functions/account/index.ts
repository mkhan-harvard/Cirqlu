// Deno entry point.
import { required, serviceClient } from '../_shared/deno-env.ts';
import { supabaseAccountStore } from '../_shared/supabase-account-store.ts';
import { supabaseAuthenticate } from '../_shared/supabase-order-store.ts';
import { createAccountApp } from './app.ts';

const app = createAccountApp({
  accounts: supabaseAccountStore(serviceClient()),
  authenticate: supabaseAuthenticate(required('SUPABASE_URL'), required('SUPABASE_ANON_KEY')),
});

Deno.serve(app.fetch);
