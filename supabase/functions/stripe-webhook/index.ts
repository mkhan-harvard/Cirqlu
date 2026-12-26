// Deno entry point. Needs STRIPE_SECRET_KEY and the signing secrets of both webhook
// endpoints: STRIPE_WEBHOOK_SECRET and STRIPE_CONNECT_WEBHOOK_SECRET.
import { serviceClient } from '../_shared/deno-env.ts';
import { stripeFromEnv } from '../_shared/deno-stripe.ts';
import { supabaseOrderStore } from '../_shared/supabase-order-store.ts';
import { createWebhookApp } from './app.ts';

const app = createWebhookApp({
  stripe: stripeFromEnv(),
  store: supabaseOrderStore(serviceClient()),
});

Deno.serve(app.fetch);
