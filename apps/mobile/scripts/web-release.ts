/**
 * What a release build of the web app needs (`pnpm build:web`, scripts/build-web.ts). The
 * settings are baked into the JavaScript when it's built, so they're checked first: a
 * missing key, a test key in production or a local address would only show up once
 * students hit it.
 */

type Env = Record<string, string | undefined>;

const HTTPS_URL = /^https:\/\/[^\s/]+(\/\S*)?$/;
const LOCAL_URL =
  /^https?:\/\/([^\s/@]*@)?(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ADSENSE = [
  'EXPO_PUBLIC_ADSENSE_CLIENT',
  'EXPO_PUBLIC_ADSENSE_FEED_SLOT',
  'EXPO_PUBLIC_ADSENSE_LISTING_SLOT',
] as const;

/** What's wrong with these settings for a release build, as sentences. None: build it. */
export function webReleaseProblems(env: Env): string[] {
  const read = (name: string) => env[name]?.trim() ?? '';
  const problems: string[] = [];

  const release = read('EXPO_PUBLIC_APP_ENV');
  const production = release === 'production';
  if (!production && release !== 'preview') {
    problems.push('EXPO_PUBLIC_APP_ENV must be production or preview.');
  }

  const address = (name: string, required: boolean) => {
    const value = read(name);
    if (!value) {
      if (required) problems.push(`${name} is not set.`);
    } else if (!HTTPS_URL.test(value) || LOCAL_URL.test(value)) {
      problems.push(`${name} must be a public https:// address, not "${value}".`);
    }
  };
  address('EXPO_PUBLIC_SUPABASE_URL', true);
  if (!read('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY')) {
    problems.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set.');
  }
  address('EXPO_PUBLIC_FUNCTIONS_URL', false);
  // The policies' links. The app's default is the example domain.
  address('EXPO_PUBLIC_WEBSITE_URL', production);
  address('EXPO_PUBLIC_SENTRY_DSN', false);
  address('EXPO_PUBLIC_POSTHOG_HOST', false);

  const stripeKey = read('EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY');
  if (!stripeKey) {
    problems.push(
      "EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is not set, so the web app couldn't take payments.",
    );
  } else if (!/^pk_(live|test)_\w+$/.test(stripeKey)) {
    problems.push('EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY must be a Stripe publishable key (pk_…).');
  } else if (production && !stripeKey.startsWith('pk_live_')) {
    problems.push(
      'EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY must be the live key (pk_live_…) in production.',
    );
  }
  if (read('EXPO_PUBLIC_STRIPE_JS_URL')) {
    problems.push(
      'EXPO_PUBLIC_STRIPE_JS_URL is only for development with the fake Stripe. Unset it.',
    );
  }

  const support = read('EXPO_PUBLIC_SUPPORT_EMAIL');
  if (support ? !EMAIL.test(support) : production) {
    problems.push('EXPO_PUBLIC_SUPPORT_EMAIL must be the address students write to.');
  }

  // Ads are optional, but all three settings go together.
  if (ADSENSE.some((name) => read(name))) {
    if (!/^ca-pub-\d{16}$/.test(read('EXPO_PUBLIC_ADSENSE_CLIENT'))) {
      problems.push(
        'EXPO_PUBLIC_ADSENSE_CLIENT must be the AdSense publisher ID (ca-pub- and 16 digits).',
      );
    }
    for (const name of ADSENSE.slice(1)) {
      if (!/^\d+$/.test(read(name))) problems.push(`${name} must be an AdSense ad unit ID.`);
    }
  }
  return problems;
}
