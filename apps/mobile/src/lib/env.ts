// Expo inlines EXPO_PUBLIC_* variables at build time, but only for direct property access.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
// Optional: where the Edge Functions are, when not at <supabase url>/functions/v1 (the
// local dev server with a fake Stripe, for example).
const functionsUrl = process.env.EXPO_PUBLIC_FUNCTIONS_URL;
// Stripe's publishable key (pk_test_… or pk_live_…). Without it the app can't take payments.
const stripePublishableKey = process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY;
// Where students reach Cirqlu (app stores require a published contact). Set it before launch.
const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. ' +
      'Copy apps/mobile/.env.example to apps/mobile/.env and fill it in.',
  );
}

export const env = {
  supabaseUrl,
  supabaseKey,
  functionsUrl: (functionsUrl || `${supabaseUrl}/functions/v1`).replace(/\/+$/, ''),
  stripePublishableKey: stripePublishableKey ?? '',
  supportEmail: supportEmail || 'support@cirqlu.app',
} as const;
