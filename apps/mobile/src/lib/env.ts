// Expo inlines EXPO_PUBLIC_* variables at build time, but only for direct property access.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
// Optional: where the Edge Functions are, when not at <supabase url>/functions/v1 (the
// local dev server with a fake Stripe, for example).
const functionsUrl = process.env.EXPO_PUBLIC_FUNCTIONS_URL;
// Stripe's publishable key (pk_test_… or pk_live_…). Without it the app can't take payments.
const stripePublishableKey = process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY;
// Development builds only: the web checkout loads Stripe.js from here instead of
// js.stripe.com. The functions dev server's stand-in (http://127.0.0.1:54329/__fake-stripe/
// stripe.js) pays its in-memory Stripe, which the real Stripe.js can't reach.
const stripeJsUrl = process.env.EXPO_PUBLIC_STRIPE_JS_URL;
// Where students reach Cirqlu (app stores require a published contact). Set it before launch.
const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL;
// The Cirqlu website (apps/site), where the Terms, Privacy Policy and other policies live.
const websiteUrl = process.env.EXPO_PUBLIC_WEBSITE_URL;
// AdMob ad units for release builds. Development builds, and builds without these, use
// Google's test ads.
const admobFeedUnitIos = process.env.EXPO_PUBLIC_ADMOB_FEED_UNIT_IOS;
const admobFeedUnitAndroid = process.env.EXPO_PUBLIC_ADMOB_FEED_UNIT_ANDROID;
const admobBannerUnitIos = process.env.EXPO_PUBLIC_ADMOB_BANNER_UNIT_IOS;
const admobBannerUnitAndroid = process.env.EXPO_PUBLIC_ADMOB_BANNER_UNIT_ANDROID;
// Google AdSense, for ads in the web app (the phone apps use AdMob): the publisher ID (ca-pub-…)
// and an ad unit ID ("slot") for each place ads go. Without them the web app shows no ads.
const adsenseClient = process.env.EXPO_PUBLIC_ADSENSE_CLIENT;
const adsenseFeedSlot = process.env.EXPO_PUBLIC_ADSENSE_FEED_SLOT;
const adsenseListingSlot = process.env.EXPO_PUBLIC_ADSENSE_LISTING_SLOT;
// Crash and error reports go to Sentry when this is set. Without it nothing is sent.
const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
// Product analytics go to PostHog when its project key (phc_…) is set. Without it nothing is
// sent. The host defaults to PostHog's US cloud.
const posthogKey = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const posthogHost = process.env.EXPO_PUBLIC_POSTHOG_HOST;
// Which deployment this build is (development, preview or production), for error reports.
const appEnv = process.env.EXPO_PUBLIC_APP_ENV;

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
  stripeJsUrl: __DEV__ ? (stripeJsUrl ?? '') : '',
  supportEmail: supportEmail || 'support@cirqlu.app',
  websiteUrl: (websiteUrl || 'https://cirqlu.app').replace(/\/+$/, ''),
  admobUnits: {
    feed: { ios: admobFeedUnitIos ?? '', android: admobFeedUnitAndroid ?? '' },
    banner: { ios: admobBannerUnitIos ?? '', android: admobBannerUnitAndroid ?? '' },
  },
  adsense: {
    client: adsenseClient ?? '',
    feedSlot: adsenseFeedSlot ?? '',
    listingSlot: adsenseListingSlot ?? '',
  },
  sentryDsn: sentryDsn ?? '',
  posthogKey: posthogKey ?? '',
  posthogHost: (posthogHost || 'https://us.i.posthog.com').replace(/\/+$/, ''),
  appEnv: appEnv || (__DEV__ ? 'development' : 'production'),
} as const;
