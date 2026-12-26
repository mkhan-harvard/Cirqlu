// Stripe for the Deno entry points that call it. Kept apart from deno-env.ts so functions
// that don't use Stripe don't load its SDK.
import { required } from './deno-env.ts';
import { stripeGateway } from './stripe-sdk.ts';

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
